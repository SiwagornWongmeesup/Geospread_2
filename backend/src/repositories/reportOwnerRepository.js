// เจ้าของรายงานแก้ไข / ถอน (ซ่อน) รายงานของตัวเอง ได้เฉพาะตอนรายงานยัง "รอตรวจสอบ"
// แยกไฟล์จาก incidentRepository.js (ไฟล์นั้นยาวมากแล้ว) ทุกฟังก์ชันรับ client ของ transaction
const db = require('../../db/db');

// ล็อกแถวรายงานระหว่างแก้ไข/ถอน กันแอดมินตรวจรายงานพร้อมกัน
const lockReport = async (reportId, client) => {
    const result = await client.query(
        `SELECT
            report_id,
            user_id,
            incident_id,
            report_status,
            ST_Y(incident_location) AS lat,
            ST_X(incident_location) AS lng
         FROM tb_incident_reports
         WHERE report_id = $1
         FOR UPDATE`,
        [reportId],
    );
    return result.rows[0];
};

// ข้อมูลรายงานสำหรับหน้าแก้ไข (เจ้าของเท่านั้น service เป็นคนเช็ค)
const getReportForEdit = async (reportId) => {
    const result = await db.query(
        `SELECT
            report_id,
            user_id,
            incident_id,
            description,
            report_status,
            ST_Y(incident_location) AS lat,
            ST_X(incident_location) AS lng,
            created_at,
            edited_at
         FROM tb_incident_reports
         WHERE report_id = $1`,
        [reportId],
    );
    return result.rows[0];
};

// ระยะห่าง (เมตร) จากตำแหน่งเดิมของรายงาน ไปยังตำแหน่งใหม่
const getMoveDistanceMeters = async ({ reportId, lat, lng }, client = db) => {
    const result = await client.query(
        `SELECT ST_Distance(
            incident_location::geography,
            ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography
         ) AS distance_m
         FROM tb_incident_reports
         WHERE report_id = $1`,
        [reportId, lat, lng],
    );
    return Number(result.rows[0]?.distance_m ?? 0);
};

const getReportMedia = async (reportId, client = db) => {
    const result = await client.query(
        `SELECT media_id, media_type, media_url
         FROM tb_incident_media
         WHERE report_id = $1
         ORDER BY media_id ASC`,
        [reportId],
    );
    return result.rows;
};

// แก้ข้อความและตำแหน่ง (ช่องที่ไม่ได้ส่งมาใช้ค่าเดิม)
const updateReportContent = async ({ reportId, description, lat, lng }, client) => {
    await client.query(
        `UPDATE tb_incident_reports
         SET description = COALESCE($2, description),
             incident_location = CASE
                 WHEN $3::float IS NULL OR $4::float IS NULL THEN incident_location
                 ELSE ST_SetSRID(ST_MakePoint($4, $3), 4326)
             END,
             edited_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE report_id = $1`,
        [reportId, description, lat, lng],
    );
};

// เหตุการณ์ที่มีรายงานนี้รายงานเดียวและยังไม่ยืนยัน: ข้อความ/ตำแหน่งของเหตุการณ์ตามรายงานด้วย
const syncSingleReportIncident = async ({ incidentId, description, lat, lng }, client) => {
    await client.query(
        `UPDATE tb_incidents
         SET description = COALESCE($2, description),
             incident_location = CASE
                 WHEN $3::float IS NULL OR $4::float IS NULL THEN incident_location
                 ELSE ST_SetSRID(ST_MakePoint($4, $3), 4326)
             END,
             updated_at = CURRENT_TIMESTAMP
         WHERE incident_id = $1
           AND report_count = 1
           AND verification_status <> 'verified'`,
        [incidentId, description, lat, lng],
    );
};

// ลบรูปของรายงาน (เฉพาะรูปของรายงานนี้จริง) คืนรูปที่ลบไป เพื่อเอาไปลบบน Cloudinary ต่อ
const deleteReportMedia = async ({ reportId, mediaIds }, client) => {
    if (!mediaIds.length) {
        return [];
    }
    const result = await client.query(
        `DELETE FROM tb_incident_media
         WHERE report_id = $1 AND media_id = ANY($2::int[])
         RETURNING media_id, media_type, media_url`,
        [reportId, mediaIds],
    );
    return result.rows;
};

// ---- ถอนรายงาน ----

const markReportWithdrawn = async (reportId, client) => {
    await client.query(
        `UPDATE tb_incident_reports
         SET report_status = 'withdrawn',
             withdrawn_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE report_id = $1`,
        [reportId],
    );
};

// รายงานที่รอแอดมินตัดสินว่าจะรวมเข้าเหตุการณ์ไหน: ถอนแล้วไม่ต้องตัดสิน
const rejectPendingCandidates = async (reportId, client) => {
    await client.query(
        `UPDATE tb_incident_report_candidates
         SET candidate_status = 'rejected'
         WHERE report_id = $1 AND candidate_status = 'pending'`,
        [reportId],
    );
};

// เอารายงานออกจากกลุ่มที่รอแอดมินตรวจ
// ถ้ารายงานนี้เป็นตัวตั้งต้นของกลุ่ม หรือกลุ่มเหลือไม่ถึง 2 รายงาน → ปิดกลุ่ม (รายงานที่เหลือกลับเป็นรายการเดี่ยว)
const removeFromPendingGroups = async (reportId, client) => {
    const groupsResult = await client.query(
        `SELECT candidate_group.candidate_group_id, candidate_group.anchor_report_id
         FROM tb_incident_candidate_group_reports member
         JOIN tb_incident_candidate_groups candidate_group
           ON candidate_group.candidate_group_id = member.candidate_group_id
         WHERE member.report_id = $1
           AND candidate_group.candidate_status = 'pending'
         FOR UPDATE OF candidate_group`,
        [reportId],
    );

    for (const group of groupsResult.rows) {
        await client.query(
            `DELETE FROM tb_incident_candidate_group_reports
             WHERE candidate_group_id = $1 AND report_id = $2`,
            [group.candidate_group_id, reportId],
        );
        const countResult = await client.query(
            `SELECT COUNT(*)::int AS count
             FROM tb_incident_candidate_group_reports
             WHERE candidate_group_id = $1`,
            [group.candidate_group_id],
        );
        const isAnchor = group.anchor_report_id === reportId;
        if (isAnchor || countResult.rows[0].count < 2) {
            await client.query(
                `UPDATE tb_incident_candidate_groups
                 SET candidate_status = 'rejected'
                 WHERE candidate_group_id = $1`,
                [group.candidate_group_id],
            );
            // สมาชิกที่เหลือกลับไปเป็นรายการเดี่ยวในคิวแอดมิน
            await client.query(
                `DELETE FROM tb_incident_candidate_group_reports WHERE candidate_group_id = $1`,
                [group.candidate_group_id],
            );
        }
    }
};

// ลดจำนวนรายงานของเหตุการณ์ ถ้าไม่เหลือรายงานเลย ปิดเหตุการณ์ (หายจากแผนที่)
const decrementIncidentReportCount = async (incidentId, client) => {
    await client.query(
        `UPDATE tb_incidents
         SET report_count = GREATEST(report_count - 1, 0),
             incident_status = CASE WHEN report_count - 1 <= 0 THEN 'resolved' ELSE incident_status END,
             updated_at = CURRENT_TIMESTAMP
         WHERE incident_id = $1`,
        [incidentId],
    );
};

module.exports = {
    getReportForEdit,
    lockReport,
    getMoveDistanceMeters,
    getReportMedia,
    updateReportContent,
    syncSingleReportIncident,
    deleteReportMedia,
    markReportWithdrawn,
    rejectPendingCandidates,
    removeFromPendingGroups,
    decrementIncidentReportCount,
};
