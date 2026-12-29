// Repository สำหรับคิวตรวจสอบและการตัดสินใจของผู้ดูแลระบบ (Admin Review Queue)
const db = require('../config/database');
const { reportMediaJson } = require('./incidentSharedSql');
const {
  createInitialIncident,
  findActiveIncidentMatch,
  updateIncidentForAutoMerge,
  markIncidentVerified,
} = require('./incidentMergeRepository');

const findAdminReviewQueue = async () => {
  const [reportCandidatesResult, candidateGroupsResult, pendingReportsResult] =
    await Promise.all([
      db.query(
        `SELECT
                candidate.candidate_id,
                candidate.distance_m,
                candidate.time_difference_minutes,
                candidate.created_at,
                report.report_id,
                report.description,
                report.user_selected_type_id,
                report.system_suggested_type_id,
                report.type_status,
                report.created_at AS report_created_at,
                ST_Y(report.incident_location) AS report_lat,
                ST_X(report.incident_location) AS report_lng,
                ${reportMediaJson} AS media,
                target.incident_id AS target_incident_id,
                target.title AS target_title,
                target.final_type_id AS target_type_id,
                target_type.type_name AS target_type_name
             FROM tb_incident_report_candidates candidate
             JOIN tb_incident_reports report ON report.report_id = candidate.report_id
             JOIN tb_incidents target ON target.incident_id = candidate.target_incident_id
             LEFT JOIN tb_incident_types target_type ON target_type.type_id = target.final_type_id
             WHERE candidate.candidate_status = 'pending'
               AND report.report_status = 'pending'
               AND target.incident_status = 'active'
             ORDER BY candidate.created_at DESC, candidate.candidate_id DESC`,
      ),
      db.query(
        `SELECT
                candidate_group.candidate_group_id,
                candidate_group.anchor_report_id,
                candidate_group.created_at,
                json_agg(json_build_object(
                    'report_id', report.report_id,
                    'description', report.description,
                    'system_suggested_type_id', report.system_suggested_type_id,
                    'user_selected_type_id', report.user_selected_type_id,
                    'type_status', report.type_status,
                    'created_at', report.created_at,
                    'lat', ST_Y(report.incident_location),
                    'lng', ST_X(report.incident_location),
                    'media', ${reportMediaJson}
                ) ORDER BY report.created_at, report.report_id) AS reports
             FROM tb_incident_candidate_groups candidate_group
             JOIN tb_incident_candidate_group_reports member
               ON member.candidate_group_id = candidate_group.candidate_group_id
             JOIN tb_incident_reports report ON report.report_id = member.report_id
             WHERE candidate_group.candidate_status = 'pending'
               AND report.report_status = 'pending'
             GROUP BY candidate_group.candidate_group_id, candidate_group.anchor_report_id, candidate_group.created_at
             ORDER BY candidate_group.created_at DESC, candidate_group.candidate_group_id DESC`,
      ),
      db.query(
        `SELECT
                report.report_id,
                report.description,
                report.user_selected_type_id,
                report.system_suggested_type_id,
                report.type_status,
                report.created_at,
                ST_Y(report.incident_location) AS lat,
                ST_X(report.incident_location) AS lng,
                ${reportMediaJson} AS media
             FROM tb_incident_reports report
             LEFT JOIN tb_incident_report_candidates candidate ON candidate.report_id = report.report_id
             LEFT JOIN tb_incident_candidate_group_reports member ON member.report_id = report.report_id
             WHERE report.incident_id IS NULL
               AND report.report_status = 'pending'
               AND candidate.report_id IS NULL
               AND member.report_id IS NULL
             ORDER BY report.created_at DESC, report.report_id DESC`,
      ),
    ]);

  return {
    report_candidates: reportCandidatesResult.rows,
    candidate_groups: candidateGroupsResult.rows,
    pending_reports: pendingReportsResult.rows,
  };
};

const acceptOrRejectReportCandidate = async ({ candidateId, adminId, action }) => {
  return db.withTransaction(async (client) => {
    const candidateResult = await client.query(
      `SELECT
                candidate.candidate_id,
                candidate.report_id,
                candidate.target_incident_id,
                candidate.candidate_status,
                report.report_status,
                target.final_type_id,
                target.incident_status
             FROM tb_incident_report_candidates candidate
             JOIN tb_incident_reports report ON report.report_id = candidate.report_id
             JOIN tb_incidents target ON target.incident_id = candidate.target_incident_id
             WHERE candidate.candidate_id = $1
             FOR UPDATE OF report, candidate, target`,
      [candidateId],
    );
    const candidate = candidateResult.rows[0];
    if (!candidate || candidate.candidate_status !== 'pending') {
      throw new Error('ไม่พบ Candidate ที่รอตรวจสอบ');
    }

    if (action === 'accepted') {
      if (candidate.report_status !== 'pending') {
        throw new Error('Report นี้ไม่อยู่ในสถานะรอตรวจสอบแล้ว');
      }
      if (candidate.incident_status !== 'active' || !candidate.final_type_id) {
        throw new Error('Incident เป้าหมายไม่พร้อมให้รวม Report');
      }
      await client.query(
        `UPDATE tb_incident_reports
                 SET incident_id = $1,
                     final_type_id = $2,
                     type_status = 'confirmed',
                     report_status = 'verified',
                     updated_at = CURRENT_TIMESTAMP
                 WHERE report_id = $3`,
        [candidate.target_incident_id, candidate.final_type_id, candidate.report_id],
      );
      await updateIncidentForAutoMerge(candidate.target_incident_id, client);
      await markIncidentVerified(candidate.target_incident_id, client);
    }

    await client.query(
      `UPDATE tb_incident_report_candidates
             SET candidate_status = $1,
                 decided_by = $2,
                 decided_at = CURRENT_TIMESTAMP,
                 updated_at = CURRENT_TIMESTAMP
             WHERE candidate_id = $3`,
      [action, adminId, candidateId],
    );

    return {
      candidate_id: candidateId,
      report_id: candidate.report_id,
      action,
    };
  });
};

const resolveIncidentForCandidateGroup = async ({ targetIncidentId, selectedType, anchor }, client) => {
  if (targetIncidentId) {
    const targetResult = await client.query(
      `SELECT incident_id, final_type_id, incident_status
                 FROM tb_incidents
                 WHERE incident_id = $1
                 FOR UPDATE`,
      [targetIncidentId],
    );
    const incident = targetResult.rows[0] ?? null;
    if (!incident || incident.incident_status !== 'active' || incident.final_type_id !== selectedType.type_id) {
      throw new Error('Incident เป้าหมายต้อง active และมี Type ที่ Administrator เลือก');
    }
    return incident;
  }

  const matchingIncident = await findActiveIncidentMatch(
    {
      typeId: selectedType.type_id,
      lat: anchor.lat,
      lng: anchor.lng,
      referenceTime: anchor.created_at,
    },
    client,
  );

  if (matchingIncident) {
    const matchingResult = await client.query(
      `SELECT incident_id, final_type_id, incident_status
                     FROM tb_incidents
                     WHERE incident_id = $1
                       AND incident_status = 'active'
                     FOR UPDATE`,
      [matchingIncident.incident_id],
    );
    const incident = matchingResult.rows[0] ?? null;
    if (!incident || incident.final_type_id !== selectedType.type_id) {
      throw new Error('Incident ที่ตรงเงื่อนไขไม่พร้อมให้รวม Candidate Group');
    }
    return incident;
  }

  let radiusMeters = selectedType.default_radius_m;
  if (selectedType.display_mode === 'marker') {
    radiusMeters = null;
  }

  return createInitialIncident(
    {
      final_type_id: selectedType.type_id,
      title: `${selectedType.type_name} — รอตรวจสอบ`,
      description: anchor.description,
      lat: anchor.lat,
      lng: anchor.lng,
      display_mode: selectedType.display_mode,
      radius_m: radiusMeters,
      report_count: 0,
    },
    client,
  );
};

const acceptOrRejectCandidateGroup = async ({
  candidateGroupId,
  adminId,
  action,
  selectedType,
  targetIncidentId = null,
}) => {
  return db.withTransaction(async (client) => {
    const groupResult = await client.query(
      `SELECT candidate_group_id, candidate_status
             FROM tb_incident_candidate_groups
             WHERE candidate_group_id = $1
             FOR UPDATE`,
      [candidateGroupId],
    );
    const candidateGroup = groupResult.rows[0];
    if (!candidateGroup || candidateGroup.candidate_status !== 'pending') {
      throw new Error('ไม่พบ Candidate Group ที่รอตรวจสอบ');
    }

    let incident = null;
    if (action === 'accepted') {
      const reportsResult = await client.query(
        `SELECT
                    report.report_id,
                    report.description,
                    report.created_at,
                    ST_Y(report.incident_location) AS lat,
                    ST_X(report.incident_location) AS lng
                 FROM tb_incident_candidate_group_reports member
                 JOIN tb_incident_reports report ON report.report_id = member.report_id
                 WHERE member.candidate_group_id = $1
                   AND report.report_status = 'pending'
                 ORDER BY report.created_at, report.report_id
                 FOR UPDATE OF report`,
        [candidateGroupId],
      );
      const reports = reportsResult.rows;
      if (!reports.length) {
        throw new Error('Candidate Group ไม่มี Report ให้ยืนยัน');
      }

      incident = await resolveIncidentForCandidateGroup(
        { targetIncidentId, selectedType, anchor: reports[0] },
        client,
      );

      const reportIds = reports.map((report) => report.report_id);
      await client.query(
        `UPDATE tb_incident_reports
                 SET incident_id = $1,
                     final_type_id = $2,
                     type_status = 'confirmed',
                     report_status = 'verified',
                     updated_at = CURRENT_TIMESTAMP
                 WHERE report_id = ANY($3::int[])`,
        [incident.incident_id, selectedType.type_id, reportIds],
      );
      await client.query(
        `UPDATE tb_incidents
                 SET report_count = report_count + $2,
                     last_reported_at = CURRENT_TIMESTAMP,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE incident_id = $1`,
        [incident.incident_id, reportIds.length],
      );
      await markIncidentVerified(incident.incident_id, client);
    }

    await client.query(
      `UPDATE tb_incident_candidate_groups
             SET candidate_status = $1,
                 decided_by = $2,
                 decided_at = CURRENT_TIMESTAMP,
                 updated_at = CURRENT_TIMESTAMP
             WHERE candidate_group_id = $3`,
      [action, adminId, candidateGroupId],
    );

    return { candidate_group_id: candidateGroupId, incident, action };
  });
};

const createIncidentFromPendingReport = async ({ reportId, adminId, selectedType }) => {
  return db.withTransaction(async (client) => {
    const reportResult = await client.query(
      `SELECT
                report_id,
                description,
                report_status,
                incident_id,
                created_at,
                ST_Y(incident_location) AS lat,
                ST_X(incident_location) AS lng
             FROM tb_incident_reports
             WHERE report_id = $1
             FOR UPDATE`,
      [reportId],
    );
    const report = reportResult.rows[0];
    if (!report || report.report_status !== 'pending' || report.incident_id) {
      throw new Error('Report นี้ไม่พร้อมให้ยืนยัน Type');
    }

    // หลัง Administrator ยืนยัน Type ให้ Report เดิมกลับมาใช้กติกาเดียวกับ Report
    // ที่ผู้ใช้ยืนยัน Type ตั้งแต่แรก โดยใช้เวลาที่ Report ถูกส่งจริง
    const matchingIncident = await findActiveIncidentMatch(
      {
        typeId: selectedType.type_id,
        lat: report.lat,
        lng: report.lng,
        referenceTime: report.created_at,
      },
      client,
    );

    let incident = null;
    if (matchingIncident) {
      incident = await updateIncidentForAutoMerge(matchingIncident.incident_id, client);
    } else {
      let radiusMeters = selectedType.default_radius_m;
      if (selectedType.display_mode === 'marker') {
        radiusMeters = null;
      }
      incident = await createInitialIncident(
        {
          final_type_id: selectedType.type_id,
          title: `${selectedType.type_name} — รอตรวจสอบ`,
          description: report.description,
          lat: report.lat,
          lng: report.lng,
          display_mode: selectedType.display_mode,
          radius_m: radiusMeters,
        },
        client,
      );
    }

    if (!incident) {
      throw new Error('Incident ที่ตรงเงื่อนไขไม่พร้อมให้รวม Report');
    }

    await client.query(
      `UPDATE tb_incident_reports
             SET incident_id = $1,
                 final_type_id = $2,
                 type_status = 'confirmed',
                 report_status = 'verified',
                 updated_at = CURRENT_TIMESTAMP
             WHERE report_id = $3`,
      [incident.incident_id, selectedType.type_id, reportId],
    );
    await markIncidentVerified(incident.incident_id, client);

    return {
      incident: { ...incident, verification_status: 'verified' },
      report_id: reportId,
      merge_status: matchingIncident ? 'auto_merged' : 'created',
      reviewed_by: adminId,
    };
  });
};

// ใช้กับ Report เดี่ยวในคิวเท่านั้น; Candidate มีการตัดสินของตัวเองเพื่อไม่ให้สับสนว่า
// “ปฏิเสธความสัมพันธ์” กับ “ปฏิเสธ Report” คือสิ่งเดียวกัน
const rejectStandalonePendingReport = async ({ reportId, adminId }) => {
  return db.withTransaction(async (client) => {
    const reportResult = await client.query(
      `SELECT report.report_id
             FROM tb_incident_reports report
             WHERE report.report_id = $1
               AND report.incident_id IS NULL
               AND report.report_status = 'pending'
               AND NOT EXISTS (
                   SELECT 1
                   FROM tb_incident_report_candidates candidate
                   WHERE candidate.report_id = report.report_id
                     AND candidate.candidate_status = 'pending'
               )
               AND NOT EXISTS (
                   SELECT 1
                   FROM tb_incident_candidate_group_reports member
                   JOIN tb_incident_candidate_groups candidate_group
                     ON candidate_group.candidate_group_id = member.candidate_group_id
                    AND candidate_group.candidate_status = 'pending'
                   WHERE member.report_id = report.report_id
               )
             FOR UPDATE`,
      [reportId],
    );
    if (!reportResult.rows[0]) {
      throw new Error('Report นี้ไม่ใช่รายการเดี่ยวที่รอตรวจสอบ');
    }

    await client.query(
      `UPDATE tb_incident_reports
             SET report_status = 'rejected',
                 updated_at = CURRENT_TIMESTAMP
             WHERE report_id = $1`,
      [reportId],
    );

    return {
      report_id: reportId,
      report_status: 'rejected',
      reviewed_by: adminId,
    };
  });
};

const separateReportFromIncident = async ({ reportId, adminId, selectedType }) => {
  return db.withTransaction(async (client) => {
    const reportResult = await client.query(
      `SELECT
                report.report_id,
                report.description,
                report.incident_id,
                report.report_status,
                ST_Y(report.incident_location) AS lat,
                ST_X(report.incident_location) AS lng,
                source_incident.report_count
             FROM tb_incident_reports report
             JOIN tb_incidents source_incident ON source_incident.incident_id = report.incident_id
             WHERE report.report_id = $1
             FOR UPDATE OF report, source_incident`,
      [reportId],
    );
    const report = reportResult.rows[0];
    if (!report || report.report_status === 'withdrawn') {
      throw new Error('ไม่สามารถแยก Report ที่ถูกถอนไปแล้วได้');
    }
    if (report.report_count <= 1) {
      throw new Error('แยก Report ไม่ได้ เพราะ Incident เดิมต้องมี Report เหลืออย่างน้อยหนึ่งรายการ');
    }

    let radiusMeters = selectedType.default_radius_m;
    if (selectedType.display_mode === 'marker') {
      radiusMeters = null;
    }

    const incident = await createInitialIncident(
      {
        final_type_id: selectedType.type_id,
        title: `${selectedType.type_name} — รอตรวจสอบ`,
        description: report.description,
        lat: report.lat,
        lng: report.lng,
        display_mode: selectedType.display_mode,
        radius_m: radiusMeters,
      },
      client,
    );

    await client.query(
      `UPDATE tb_incident_reports
             SET incident_id = $1,
                 final_type_id = $2,
                 type_status = 'confirmed',
                 report_status = 'verified',
                 updated_at = CURRENT_TIMESTAMP
             WHERE report_id = $3`,
      [incident.incident_id, selectedType.type_id, reportId],
    );
    await markIncidentVerified(incident.incident_id, client);
    await client.query(
      `UPDATE tb_incidents
             SET report_count = report_count - 1,
                 updated_at = CURRENT_TIMESTAMP
             WHERE incident_id = $1`,
      [report.incident_id],
    );

    return {
      incident: { ...incident, verification_status: 'verified' },
      report_id: reportId,
      reviewed_by: adminId,
    };
  });
};

module.exports = {
  findAdminReviewQueue,
  acceptOrRejectReportCandidate,
  acceptOrRejectCandidateGroup,
  createIncidentFromPendingReport,
  rejectStandalonePendingReport,
  separateReportFromIncident,
};
