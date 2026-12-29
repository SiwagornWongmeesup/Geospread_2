// ค่าตั้งต้นและชิ้นส่วน SQL ที่ใช้ร่วมกันในกลุ่ม Repository ของเหตุการณ์
const trustScoreRepository = require('./trustScoreRepository');

// คะแนนความน่าเชื่อถือปัจจุบันของคนรายงาน (สูตรเดียวกับหน้าโปรไฟล์) ไม่มีเจ้าของรายงาน = null
const reporterTrustScoreSql = `CASE WHEN report.user_id IS NULL THEN NULL
  ELSE ${trustScoreRepository.trustScoreSql('report.user_id')} END`;

const configuredPositiveInteger = (value, fallback) => {
  const parsed = Number(value);
  if (Number.isInteger(parsed) && parsed > 0) {
    return parsed;
  }
  return fallback;
};

// เก็บเป็น config เพื่อปรับหลัง MVP ได้ โดยไม่ทำให้ matching มีหลายระดับหรือมีคะแนน
const matchingConfig = {
  distanceMeters: configuredPositiveInteger(process.env.INCIDENT_MATCH_DISTANCE_M, 300),
  timeMinutes: configuredPositiveInteger(process.env.INCIDENT_MATCH_TIME_MINUTES, 30),
};

// อายุของเหตุบนแผนที่: นับจากรายงานล่าสุด ตามชั่วโมงที่ตั้งไว้ในแต่ละประเภท (ไม่มีประเภท = 24 ชม.)
// ต้องใช้กับ query ที่ LEFT JOIN tb_incident_types ด้วยชื่อ incident_type
const defaultExpiryHours = 24;
const incidentExpiresAtSql = `(incident.last_reported_at
  + make_interval(hours => COALESCE(incident_type.default_expiry_hours, ${defaultExpiryHours})))`;

// รายงานที่ยังไม่ระบุประเภทยังไม่มีเหตุแม่ ใช้อายุค่าเริ่มต้นนับจากเวลาที่แจ้ง
const pendingReportExpiresAtSql = `(report.created_at + INTERVAL '${defaultExpiryHours} hours')`;

// รวมไฟล์แนบของรายงานเป็น JSON array
const reportMediaJson = `COALESCE((
    SELECT json_agg(json_build_object(
        'media_id', media.media_id,
        'media_type', media.media_type,
        'media_url', media.media_url
    ) ORDER BY media.media_id)
    FROM tb_incident_media media
    WHERE media.report_id = report.report_id
), '[]'::json)`;

module.exports = {
  matchingConfig,
  reporterTrustScoreSql,
  incidentExpiresAtSql,
  pendingReportExpiresAtSql,
  reportMediaJson,
};
