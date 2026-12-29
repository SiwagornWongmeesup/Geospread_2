// Repository สำหรับดึงข้อมูลเหตุการณ์บนแผนที่ หน้ารายละเอียด และการแจ้งเหตุการณ์เท็จ
const db = require('../config/database');
const {
  reporterTrustScoreSql,
  incidentExpiresAtSql,
  pendingReportExpiresAtSql,
  reportMediaJson,
} = require('./incidentSharedSql');

const findActiveIncidentById = async (incidentId) => {
  const result = await db.query(
    `SELECT incident_id
         FROM tb_incidents
         WHERE incident_id = $1
           AND incident_status = 'active'`,
    [incidentId],
  );

  return result.rows[0] ?? null;
};

const createFalseIncidentReport = async ({ incidentId, userId }) => {
  const result = await db.query(
    `INSERT INTO tb_incident_false_reports (incident_id, user_id)
         VALUES ($1, $2)
         ON CONFLICT (incident_id, user_id) DO NOTHING
         RETURNING false_report_id, incident_id, user_id, created_at`,
    [incidentId, userId],
  );

  return result.rows[0] ?? null;
};

const findPublicIncidentDetailById = async (incidentId) => {
  const incidentResult = await db.query(
    `SELECT
                incident.incident_id,
                incident.title,
                incident.final_type_id,
                incident.display_mode,
                incident.radius_m,
                incident.report_count,
                incident.verification_status,
                incident.incident_status,
                incident.last_reported_at,
                ${incidentExpiresAtSql} AS expires_at,
                ${incidentExpiresAtSql} <= CURRENT_TIMESTAMP AS is_expired,
                ST_Y(incident.incident_location) AS lat,
                ST_X(incident.incident_location) AS lng,
                incident_type.type_code,
                incident_type.type_name,
                incident_type.icon_name
              FROM tb_incidents incident
              LEFT JOIN tb_incident_types incident_type
                ON incident_type.type_id = incident.final_type_id
              WHERE incident.incident_id = $1
                AND incident.incident_status = 'active'
              LIMIT 1`,
    [incidentId],
  );

  const incident = incidentResult.rows[0];
  if (!incident) {
    return null;
  }

  const reportsResult = await db.query(
    `SELECT
              report.report_id,
              report.description,
              report.report_status,
              report.created_at,
              COALESCE(
                  NULLIF(TRIM(CONCAT_WS(' ', reporter.name, reporter.lastname)), ''),
                  'ไม่ระบุชื่อ'
              ) AS reporter_name,
              ${reporterTrustScoreSql} AS reporter_trust_score,
              report.user_id AS reporter_id,
              (
                SELECT COUNT(*)::int
                FROM tb_incident_media media
                WHERE media.report_id = report.report_id
                  AND media.media_type = 'image'
              ) AS image_count
            FROM tb_incident_reports report
            LEFT JOIN tb_users reporter ON reporter.id = report.user_id
            WHERE report.incident_id = $1
              AND report.report_status <> 'withdrawn'
            ORDER BY report.created_at DESC, report.report_id DESC`,
    [incidentId],
  );

  return {
    incident,
    reports: reportsResult.rows,
  };
};

const findPublicReportById = async (incidentId, reportId) => {
  const reportById = await db.query(
    `SELECT
              report.report_id,
              report.description,
              report.type_status,
              report.report_status,
              report.created_at,
              ST_Y(report.incident_location) AS lat,
              ST_X(report.incident_location) AS lng,
              NULLIF(TRIM(CONCAT_WS(' ', reporter.name, reporter.lastname)), '') AS reporter_name,
              ${reporterTrustScoreSql} AS reporter_trust_score,
              report.user_id AS reporter_id,
              report.edited_at,
              ${reportMediaJson} AS media
            FROM tb_incident_reports report
            LEFT JOIN tb_users reporter ON reporter.id = report.user_id
            WHERE report.incident_id = $1
              AND report.report_id = $2
              AND report.report_status <> 'withdrawn'`,
    [incidentId, reportId],
  );

  return reportById.rows[0] ?? null;
};

const findPublicMapItems = async () => {
  const [incidentsResult, pendingReportsResult] = await Promise.all([
    db.query(
      `SELECT
                incident.incident_id,
                incident.title,
                incident.description,
                incident.final_type_id,
                incident.display_mode,
                incident.radius_m,
                incident.report_count,
                incident.verification_status,
                incident.incident_status,
                incident.last_reported_at,
                ST_Y(incident.incident_location) AS lat,
                ST_X(incident.incident_location) AS lng,
                incident_type.type_code,
                incident_type.type_name,
                incident_type.icon_name,
                incident_type.marker_color,
                cover_image.image_url,
                image_stats.image_count
             FROM tb_incidents incident
             LEFT JOIN tb_incident_types incident_type ON incident_type.type_id = incident.final_type_id
             -- รูปปกของการ์ด: รูปจากรายงานล่าสุดในเหตุการณ์นี้ที่มีรูป (ไม่เอารายงานที่ถูกปฏิเสธหรือถอน)
             LEFT JOIN LATERAL (
                SELECT media.media_url AS image_url
                FROM tb_incident_reports report
                JOIN tb_incident_media media ON media.report_id = report.report_id
                WHERE report.incident_id = incident.incident_id
                  AND report.report_status NOT IN ('rejected', 'withdrawn')
                  AND media.media_type = 'image'
                ORDER BY report.created_at DESC, media.media_id ASC
                LIMIT 1
             ) cover_image ON TRUE
             -- จำนวนรูปทั้งหมดในเหตุการณ์นี้ ใช้แสดงป้ายบนการ์ด
             LEFT JOIN LATERAL (
                SELECT COUNT(*)::int AS image_count
                FROM tb_incident_reports report
                JOIN tb_incident_media media ON media.report_id = report.report_id
                WHERE report.incident_id = incident.incident_id
                  AND report.report_status NOT IN ('rejected', 'withdrawn')
                  AND media.media_type = 'image'
             ) image_stats ON TRUE
             WHERE incident.incident_status = 'active'
               AND ${incidentExpiresAtSql} > CURRENT_TIMESTAMP
             ORDER BY incident.last_reported_at DESC, incident.incident_id DESC`,
    ),
    db.query(
      `SELECT
                report.report_id,
                report.description,
                report.type_status,
                report.report_status,
                report.created_at,
                ST_Y(report.incident_location) AS lat,
                ST_X(report.incident_location) AS lng,
                NULLIF(TRIM(CONCAT_WS(' ', reporter.name, reporter.lastname)), '') AS reporter_name,
                ${reporterTrustScoreSql} AS reporter_trust_score,
                report.user_id AS reporter_id,
                first_image.image_url,
                (
                  SELECT COUNT(*)::int
                  FROM tb_incident_media media
                  WHERE media.report_id = report.report_id
                    AND media.media_type = 'image'
                ) AS image_count
             FROM tb_incident_reports report
             LEFT JOIN tb_users reporter ON reporter.id = report.user_id
             LEFT JOIN LATERAL (
                SELECT media.media_url AS image_url
                FROM tb_incident_media media
                WHERE media.report_id = report.report_id
                  AND media.media_type = 'image'
                ORDER BY media.media_id ASC
                LIMIT 1
             ) first_image ON TRUE
             WHERE report.incident_id IS NULL
               AND report.report_status = 'pending'
               AND ${pendingReportExpiresAtSql} > CURRENT_TIMESTAMP
             ORDER BY report.created_at DESC, report.report_id DESC`,
    ),
  ]);

  return {
    incidents: incidentsResult.rows,
    pending_reports: pendingReportsResult.rows,
  };
};

module.exports = {
  findActiveIncidentById,
  createFalseIncidentReport,
  findPublicIncidentDetailById,
  findPublicReportById,
  findPublicMapItems,
};
