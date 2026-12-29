// Repository สำหรับสร้างรายงานเหตุการณ์, จับคู่รวมอัตโนมัติ (auto-merge) และสร้าง Candidate
const db = require('../config/database');
const trustScoreRepository = require('./trustScoreRepository');
const { matchingConfig } = require('./incidentSharedSql');

// บันทึกข้อมูลดิบที่ผู้ใช้รายงาน โดยไม่บังคับ Type หรือ Severity
const createIncidentReport = async (reportData, queryable = db) => {
  const {
    user_id,
    reporter_trust_score = 0,
    incident_id,
    description,
    user_selected_type_id = null,
    system_suggested_type_id = null,
    final_type_id = null,
    type_status = final_type_id ? 'confirmed' : 'pending',
    report_status = 'pending',
    lat,
    lng,
    incident_source = 'unknown',
    reporter_lat = null,
    reporter_lng = null,
    reporter_accuracy_m = null,
    reporter_captured_at = null,
  } = reportData;

  const result = await queryable.query(
    `INSERT INTO tb_incident_reports (
            user_id, reporter_trust_score, incident_id, description,
            user_selected_type_id, system_suggested_type_id, final_type_id,
            type_status, report_status, incident_location, incident_location_source,
            reporter_location, reporter_accuracy_m, reporter_captured_at, distance_from_reporter
        )
        VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9,
            ST_SetSRID(ST_MakePoint($10, $11), 4326), $12,
            CASE WHEN $13::numeric IS NULL OR $14::numeric IS NULL THEN NULL
                 ELSE ST_SetSRID(ST_MakePoint($13, $14), 4326)
            END,
            $15, $16,
            CASE WHEN $13::numeric IS NULL OR $14::numeric IS NULL THEN NULL
                 ELSE ST_Distance(
                    ST_SetSRID(ST_MakePoint($10, $11), 4326)::geography,
                    ST_SetSRID(ST_MakePoint($13, $14), 4326)::geography
                 )
            END
        )
        RETURNING
            report_id,
            incident_id,
            description,
            reporter_trust_score,
            user_selected_type_id,
            system_suggested_type_id,
            final_type_id,
            type_status,
            report_status,
            is_suspicious,
            ST_X(incident_location) AS lng,
            ST_Y(incident_location) AS lat,
            incident_location_source,
            reporter_accuracy_m,
            reporter_captured_at,
            distance_from_reporter,
            created_at`,
    [
      user_id,
      reporter_trust_score,
      incident_id,
      description,
      user_selected_type_id,
      system_suggested_type_id,
      final_type_id,
      type_status,
      report_status,
      lng,
      lat,
      incident_source,
      reporter_lng,
      reporter_lat,
      reporter_accuracy_m,
      reporter_captured_at,
    ],
  );

  return result.rows[0];
};

const createInitialIncident = async (incidentData, queryable = db) => {
  const {
    final_type_id = null,
    title,
    description,
    lat,
    lng,
    display_mode,
    radius_m = null,
    report_count = 1,
  } = incidentData;

  const result = await queryable.query(
    `INSERT INTO tb_incidents (
            final_type_id, title, description, incident_location,
            display_mode, radius_m, report_count
        )
        VALUES (
            $1, $2, $3, ST_SetSRID(ST_MakePoint($4, $5), 4326),
            $6, $7, $8
        )
        RETURNING
            incident_id,
            final_type_id,
            title,
            description,
            ST_X(incident_location) AS lng,
            ST_Y(incident_location) AS lat,
            display_mode,
            radius_m,
            severity,
            confidence_score,
            verification_status,
            incident_status,
            report_count,
            first_reported_at,
            last_reported_at,
            created_at`,
    [
      final_type_id,
      title,
      description,
      lng,
      lat,
      display_mode,
      radius_m,
      report_count,
    ],
  );

  return result.rows[0];
};

// คะแนนความน่าเชื่อถือของคนรายงาน ณ ตอนส่ง (คำนวณใหม่จากประวัติจริงก่อนบันทึกเป็นสำเนาไว้กับรายงาน)
const getReporterTrustScore = async (userId, queryable = db) => {
  return trustScoreRepository.refreshTrustScore(userId, queryable);
};

// referenceTime ทำให้การยืนยัน Type ภายหลังยังเทียบ "เวลาที่ Report ถูกส่ง" จริง ๆ
// ไม่ใช่เวลาที่ Administrator มากดตรวจในภายหลัง
const findActiveIncidentMatch = async (
  { typeId, lat, lng, referenceTime = null },
  queryable = db,
) => {
  const result = await queryable.query(
    `SELECT
            incident.incident_id,
            ROUND(ST_Distance(
                incident.incident_location::geography,
                ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography
            )::numeric, 2) AS distance_m,
            ROUND((ABS(EXTRACT(EPOCH FROM (
                incident.last_reported_at - COALESCE($4::timestamp, CURRENT_TIMESTAMP)
            ))) / 60)::numeric, 2)
                AS time_difference_minutes
        FROM tb_incidents incident
        WHERE incident.incident_status = 'active'
          AND incident.final_type_id = $1
          AND ST_DWithin(
                incident.incident_location::geography,
                ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography,
                ${matchingConfig.distanceMeters}
          )
          AND incident.last_reported_at BETWEEN
                COALESCE($4::timestamp, CURRENT_TIMESTAMP) - INTERVAL '${matchingConfig.timeMinutes} minutes'
            AND COALESCE($4::timestamp, CURRENT_TIMESTAMP) + INTERVAL '${matchingConfig.timeMinutes} minutes'
        ORDER BY distance_m ASC, time_difference_minutes ASC, incident.incident_id ASC
        LIMIT 1`,
    [typeId, lng, lat, referenceTime],
  );

  return result.rows[0] ?? null;
};

const findNearbyActiveIncident = async ({ lat, lng }, queryable = db) => {
  const result = await queryable.query(
    `SELECT
            incident.incident_id,
            ROUND(ST_Distance(
                incident.incident_location::geography,
                ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
            )::numeric, 2) AS distance_m,
            ROUND((EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - incident.last_reported_at)) / 60)::numeric, 2)
                AS time_difference_minutes
        FROM tb_incidents incident
        WHERE incident.incident_status = 'active'
          AND incident.final_type_id IS NOT NULL
          AND ST_DWithin(
                incident.incident_location::geography,
                ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
                ${matchingConfig.distanceMeters}
          )
          AND incident.last_reported_at >= CURRENT_TIMESTAMP - INTERVAL '${matchingConfig.timeMinutes} minutes'
        ORDER BY distance_m ASC, time_difference_minutes ASC, incident.incident_id ASC
        LIMIT 1`,
    [lng, lat],
  );

  return result.rows[0] ?? null;
};

const updateIncidentForAutoMerge = async (incidentId, queryable = db) => {
  const result = await queryable.query(
    `UPDATE tb_incidents
         SET report_count = report_count + 1,
             last_reported_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE incident_id = $1
           AND incident_status = 'active'
         RETURNING
            incident_id,
            final_type_id,
            title,
            description,
            ST_X(incident_location) AS lng,
            ST_Y(incident_location) AS lat,
            display_mode,
            radius_m,
            severity,
            confidence_score,
            verification_status,
            incident_status,
            report_count,
            first_reported_at,
            last_reported_at,
            created_at`,
    [incidentId],
  );

  return result.rows[0] ?? null;
};

// แอดมินยืนยัน Report แล้ว = Incident ที่ Report นั้นอยู่ถือว่ายืนยันแล้วด้วย
// เรียกใน transaction เดียวกับการอัปเดต report_status เพื่อไม่ให้สองตารางไม่ตรงกัน
const markIncidentVerified = async (incidentId, queryable = db) => {
  await queryable.query(
    `UPDATE tb_incidents
         SET verification_status = 'verified',
             updated_at = CURRENT_TIMESTAMP
         WHERE incident_id = $1`,
    [incidentId],
  );
};

const createReportCandidate = async ({ reportId, targetIncidentId, match }, queryable = db) => {
  const result = await queryable.query(
    `INSERT INTO tb_incident_report_candidates (
            report_id, target_incident_id, distance_m, time_difference_minutes
        )
        VALUES ($1, $2, $3, $4)
        RETURNING
            candidate_id,
            report_id,
            target_incident_id,
            distance_m,
            time_difference_minutes,
            candidate_status,
            created_at`,
    [reportId, targetIncidentId, match.distance_m, match.time_difference_minutes],
  );

  return result.rows[0];
};

const findNearbyCandidateGroup = async ({ lat, lng }, queryable = db) => {
  const result = await queryable.query(
    `SELECT
            candidate_group.candidate_group_id,
            ROUND(ST_Distance(
                anchor_report.incident_location::geography,
                ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
            )::numeric, 2) AS distance_m,
            ROUND((EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - anchor_report.created_at)) / 60)::numeric, 2)
                AS time_difference_minutes
         FROM tb_incident_candidate_groups candidate_group
         JOIN tb_incident_reports anchor_report ON anchor_report.report_id = candidate_group.anchor_report_id
         WHERE candidate_group.candidate_status = 'pending'
           AND anchor_report.incident_id IS NULL
           AND anchor_report.final_type_id IS NULL
           AND anchor_report.report_status = 'pending'
           AND ST_DWithin(
                anchor_report.incident_location::geography,
                ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
                ${matchingConfig.distanceMeters}
           )
           AND anchor_report.created_at >= CURRENT_TIMESTAMP - INTERVAL '${matchingConfig.timeMinutes} minutes'
         ORDER BY distance_m ASC, time_difference_minutes ASC, candidate_group.candidate_group_id ASC
         LIMIT 1`,
    [lng, lat],
  );

  return result.rows[0] ?? null;
};

const findNearbyUngroupedUnclassifiedReport = async ({ reportId, lat, lng }, queryable = db) => {
  const result = await queryable.query(
    `SELECT
            report.report_id,
            ROUND(ST_Distance(
                report.incident_location::geography,
                ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography
            )::numeric, 2) AS distance_m,
            ROUND((EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - report.created_at)) / 60)::numeric, 2)
                AS time_difference_minutes
         FROM tb_incident_reports report
         LEFT JOIN tb_incident_candidate_group_reports group_member ON group_member.report_id = report.report_id
         WHERE report.report_id <> $1
           AND report.incident_id IS NULL
           AND report.final_type_id IS NULL
           AND report.type_status = 'pending'
           AND report.report_status = 'pending'
           AND group_member.report_id IS NULL
           AND ST_DWithin(
                report.incident_location::geography,
                ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography,
                ${matchingConfig.distanceMeters}
           )
           AND report.created_at >= CURRENT_TIMESTAMP - INTERVAL '${matchingConfig.timeMinutes} minutes'
         ORDER BY distance_m ASC, time_difference_minutes ASC, report.report_id ASC
         LIMIT 1`,
    [reportId, lng, lat],
  );

  return result.rows[0] ?? null;
};

const createCandidateGroup = async ({ anchorReportId, reportId }, queryable = db) => {
  const groupResult = await queryable.query(
    `INSERT INTO tb_incident_candidate_groups (anchor_report_id)
         VALUES ($1)
         RETURNING candidate_group_id, anchor_report_id, candidate_status, created_at`,
    [anchorReportId],
  );
  const candidateGroup = groupResult.rows[0];

  await queryable.query(
    `INSERT INTO tb_incident_candidate_group_reports (candidate_group_id, report_id)
         VALUES ($1, $2), ($1, $3)`,
    [candidateGroup.candidate_group_id, anchorReportId, reportId],
  );

  return candidateGroup;
};

const addReportToCandidateGroup = async ({ candidateGroupId, reportId }, queryable = db) => {
  await queryable.query(
    `INSERT INTO tb_incident_candidate_group_reports (candidate_group_id, report_id)
         VALUES ($1, $2)`,
    [candidateGroupId, reportId],
  );
  return candidateGroupId;
};

const saveIncidentMedia = async ({ reportId, media }, queryable = db) => {
  const savedMedia = [];

  for (const file of media) {
    const result = await queryable.query(
      `INSERT INTO tb_incident_media (report_id, media_type, media_url)
             VALUES ($1, $2, $3)
             RETURNING media_id, report_id, media_type, media_url, created_at`,
      [reportId, file.media_type, file.media_url],
    );
    savedMedia.push(result.rows[0]);
  }

  return savedMedia;
};

// จัดการจับคู่ Candidate / Candidate Group สำหรับรายงานที่ยังไม่ได้ระบุประเภท
const linkUnclassifiedReportCandidate = async ({ report, reportData }, client) => {
  const nearbyIncident = await findNearbyActiveIncident(
    { lat: reportData.lat, lng: reportData.lng },
    client,
  );
  if (nearbyIncident) {
    const reportCandidate = await createReportCandidate(
      {
        reportId: report.report_id,
        targetIncidentId: nearbyIncident.incident_id,
        match: nearbyIncident,
      },
      client,
    );
    return { resultStatus: 'candidate', reportCandidate, candidateGroup: null };
  }

  const nearbyGroup = await findNearbyCandidateGroup(
    { lat: reportData.lat, lng: reportData.lng },
    client,
  );
  if (nearbyGroup) {
    await addReportToCandidateGroup(
      {
        candidateGroupId: nearbyGroup.candidate_group_id,
        reportId: report.report_id,
      },
      client,
    );
    return { resultStatus: 'candidate_group', reportCandidate: null, candidateGroup: nearbyGroup };
  }

  const nearbyReport = await findNearbyUngroupedUnclassifiedReport(
    {
      reportId: report.report_id,
      lat: reportData.lat,
      lng: reportData.lng,
    },
    client,
  );
  if (nearbyReport) {
    const candidateGroup = await createCandidateGroup(
      {
        anchorReportId: nearbyReport.report_id,
        reportId: report.report_id,
      },
      client,
    );
    return { resultStatus: 'candidate_group', reportCandidate: null, candidateGroup };
  }

  return { resultStatus: 'pending', reportCandidate: null, candidateGroup: null };
};

// Incident, Report, Candidate และ metadata ของไฟล์แนบต้องสำเร็จพร้อมกัน หรือไม่บันทึกทั้งชุด
const createIncidentReportWithMerge = async ({ incidentData, reportData, media = [] }) => {
  return db.withTransaction(async (client) => {
    const reporterTrustScore = await getReporterTrustScore(reportData.user_id, client);

    let typeStatus = reportData.type_status;
    if (!typeStatus) {
      typeStatus = reportData.final_type_id ? 'confirmed' : 'pending';
    }
    const canAutoMerge = typeStatus === 'confirmed' && Boolean(reportData.final_type_id);

    let matchingIncident = null;
    if (canAutoMerge) {
      matchingIncident = await findActiveIncidentMatch(
        {
          typeId: reportData.final_type_id,
          lat: reportData.lat,
          lng: reportData.lng,
        },
        client,
      );
    }

    let incident = null;
    let resultStatus = 'pending';
    let reportCandidate = null;
    let candidateGroup = null;

    if (canAutoMerge && matchingIncident) {
      incident = await updateIncidentForAutoMerge(matchingIncident.incident_id, client);
      if (!incident) {
        throw new Error('ไม่สามารถรวมรายงานเข้ากับ Incident ที่เลือกได้');
      }
      resultStatus = 'auto_merged';
    } else if (canAutoMerge) {
      incident = await createInitialIncident(incidentData, client);
      resultStatus = 'created';
    }

    const report = await createIncidentReport(
      {
        ...reportData,
        incident_id: incident ? incident.incident_id : null,
        reporter_trust_score: reporterTrustScore,
        type_status: typeStatus,
        report_status: 'pending',
      },
      client,
    );

    if (!canAutoMerge && typeStatus === 'pending') {
      const candidateOutcome = await linkUnclassifiedReportCandidate({ report, reportData }, client);
      resultStatus = candidateOutcome.resultStatus;
      reportCandidate = candidateOutcome.reportCandidate;
      candidateGroup = candidateOutcome.candidateGroup;
    }

    const savedMedia = await saveIncidentMedia({ reportId: report.report_id, media }, client);

    return {
      ...report,
      incident,
      media: savedMedia,
      merge_status: resultStatus,
      candidate: reportCandidate,
      candidate_group: candidateGroup,
    };
  });
};

module.exports = {
  createInitialIncident,
  findActiveIncidentMatch,
  updateIncidentForAutoMerge,
  markIncidentVerified,
  saveIncidentMedia,
  createIncidentReportWithMerge,
};
