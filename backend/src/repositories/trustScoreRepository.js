// คะแนนความน่าเชื่อถือ (0–100) คำนวณจากประวัติจริงของผู้ใช้ทุกครั้ง ไม่บวกลบสะสมเอง
// คำนวณแล้วเขียนเก็บลง tb_users.trust_score ไว้ด้วย หน้าอื่นจะได้อ่านค่าล่าสุดได้ทันที
//
// เริ่มต้นที่ 0 แล้วได้คะแนนจากสิ่งที่ทำ:
//   ช่วยเหลือสำเร็จ (ผู้ขอกด "ได้รับความช่วยเหลือแล้ว")   +10 ต่อครั้ง
//     - ช่วยผู้ขอคนเดิม นับแค่ครั้งแรก (กันสร้างบัญชีที่สองมาให้ตัวเองช่วย)
//     - นับได้ไม่เกิน 3 ครั้งต่อวัน
//   รายงานเหตุแล้วได้รับการยืนยัน                        +5 ต่อครั้ง
//   มีทั้งเบอร์โทรและ LINE ID ในโปรไฟล์                   +5 (ครั้งเดียว)
//   รายงานเหตุแล้วถูกปฏิเสธ                              -10 ต่อครั้ง
//   ถูกรายงานแล้วแอดมินยืนยันว่าผิดจริง                    -20 ต่อครั้ง
const db = require('../../db/db');

const TRUST_POINTS = {
    perHelp: 10,
    maxHelpsPerDay: 3,
    perVerifiedReport: 5,
    contactBonus: 5,
    perRejectedReport: -10,
    perConfirmedUserReport: -20,
};

// ส่วนประกอบของคะแนน เขียนเป็น SQL ที่รับ "ช่องที่เป็น id ผู้ใช้" เข้ามา
// เช่น userIdSql = '$1' (ผู้ใช้คนเดียว) หรือ 'u.id' (ทุกคนในตาราง tb_users u)
const helpCountSql = (userIdSql) => `(
    SELECT COALESCE(SUM(per_day.help_count), 0)::int
    FROM (
        SELECT LEAST(COUNT(*), ${TRUST_POINTS.maxHelpsPerDay}) AS help_count
        FROM (
            SELECT DISTINCT ON (helped.user_id)
                helped.user_id,
                COALESCE(helped.resolved_at, helped.updated_at) AS helped_at
            FROM tb_help_requests helped
            WHERE helped.accepted_by = ${userIdSql}
              AND helped.request_status = 'resolved'
              AND helped.user_id IS NOT NULL
              AND helped.user_id <> ${userIdSql}
            ORDER BY helped.user_id, COALESCE(helped.resolved_at, helped.updated_at)
        ) first_help_per_requester
        GROUP BY (first_help_per_requester.helped_at AT TIME ZONE 'Asia/Bangkok')::date
    ) per_day
)`;

const reportCountSql = (userIdSql, status) => `(
    SELECT COUNT(*)::int
    FROM tb_incident_reports report
    WHERE report.user_id = ${userIdSql}
      AND report.report_status = '${status}'
)`;

const hasContactSql = (userIdSql) => `(
    SELECT (NULLIF(TRIM(contact.phone), '') IS NOT NULL AND NULLIF(TRIM(contact.line_id), '') IS NOT NULL)
    FROM tb_users contact
    WHERE contact.id = ${userIdSql}
)`;

const confirmedUserReportCountSql = (userIdSql) => `(
    SELECT COUNT(*)::int
    FROM tb_user_reports user_report
    WHERE user_report.reported_user_id = ${userIdSql}
      AND user_report.report_status = 'confirmed'
)`;

// คะแนนรวม บังคับให้อยู่ในช่วง 0–100
const trustScoreSql = (userIdSql) => `GREATEST(0, LEAST(100,
    ${TRUST_POINTS.perHelp} * ${helpCountSql(userIdSql)}
    + ${TRUST_POINTS.perVerifiedReport} * ${reportCountSql(userIdSql, 'verified')}
    + CASE WHEN COALESCE(${hasContactSql(userIdSql)}, FALSE) THEN ${TRUST_POINTS.contactBonus} ELSE 0 END
    + ${TRUST_POINTS.perRejectedReport} * ${reportCountSql(userIdSql, 'rejected')}
    + ${TRUST_POINTS.perConfirmedUserReport} * ${confirmedUserReportCountSql(userIdSql)}
))`;

// คำนวณคะแนนรวมจากตัวเลข breakdown ใน JS (สูตรเดียวกับ trustScoreSql เพื่อไม่ต้อง query ซ้ำ)
const calculateTrustScoreFromBreakdown = (row) => {
    let contactBonus = 0;
    if (row.has_contact) {
        contactBonus = TRUST_POINTS.contactBonus;
    }
    const rawScore =
        TRUST_POINTS.perHelp * row.help_count
        + TRUST_POINTS.perVerifiedReport * row.verified_report_count
        + contactBonus
        + TRUST_POINTS.perRejectedReport * row.rejected_report_count
        + TRUST_POINTS.perConfirmedUserReport * row.confirmed_user_report_count;

    if (rawScore < 0) return 0;
    if (rawScore > 100) return 100;
    return rawScore;
};

// บันทึกคะแนนที่คำนวณได้แล้วลง tb_users (ใช้เมื่อคะแนนเปลี่ยนจริงเท่านั้น)
const saveTrustScore = async (userId, trustScore, queryable = db) => {
    await queryable.query(
        'UPDATE tb_users SET trust_score = $2 WHERE id = $1 AND trust_score IS DISTINCT FROM $2',
        [userId, trustScore],
    );
};

// คำนวณคะแนนใหม่ของผู้ใช้ 1 คน แล้วเขียนลง tb_users คืนคะแนนล่าสุด
// queryable = db หรือ client ใน transaction
const refreshTrustScore = async (userId, queryable = db) => {
    const result = await queryable.query(
        `UPDATE tb_users
         SET trust_score = ${trustScoreSql('$1')}
         WHERE id = $1
         RETURNING trust_score`,
        [userId],
    );
    return result.rows[0]?.trust_score ?? 0;
};

// คำนวณคะแนนใหม่ของทุกคนในครั้งเดียวด้วย CTE (ไม่ประเมิน subquery ซ้ำสองรอบต่อแถว)
const refreshAllTrustScores = async (queryable = db) => {
    const result = await queryable.query(
        `WITH calculated AS (
            SELECT u.id, ${trustScoreSql('u.id')} AS new_score
            FROM tb_users u
        )
        UPDATE tb_users u
        SET trust_score = calculated.new_score
        FROM calculated
        WHERE u.id = calculated.id
          AND u.trust_score IS DISTINCT FROM calculated.new_score`,
    );
    return result.rowCount;
};

// ที่มาของคะแนน ไว้แสดงในหน้าโปรไฟล์ เช่น "ช่วยสำเร็จ 2 ครั้ง +20"
// คำนวณ trust_score คืนมาด้วยในรอบเดียว เพื่อไม่ต้องเขียน UPDATE บน GET
const getTrustBreakdown = async (userId) => {
    const result = await db.query(
        `SELECT
            ${helpCountSql('$1')} AS help_count,
            ${reportCountSql('$1', 'verified')} AS verified_report_count,
            COALESCE(${hasContactSql('$1')}, FALSE) AS has_contact,
            ${reportCountSql('$1', 'rejected')} AS rejected_report_count,
            ${confirmedUserReportCountSql('$1')} AS confirmed_user_report_count`,
        [userId],
    );
    const row = result.rows[0];
    return {
        help_count: row.help_count,
        verified_report_count: row.verified_report_count,
        has_contact: row.has_contact,
        rejected_report_count: row.rejected_report_count,
        confirmed_user_report_count: row.confirmed_user_report_count,
        trust_score: calculateTrustScoreFromBreakdown(row),
        points: TRUST_POINTS,
    };
};

module.exports = {
    TRUST_POINTS,
    trustScoreSql,
    confirmedUserReportCountSql,
    calculateTrustScoreFromBreakdown,
    saveTrustScore,
    refreshTrustScore,
    refreshAllTrustScores,
    getTrustBreakdown,
};
