// Migration: คะแนนความน่าเชื่อถือเริ่มที่ 0 และคำนวณจากประวัติจริง
// - tb_users.trust_score ค่าเริ่มต้น 100 → 0 แล้วคำนวณใหม่ให้ผู้ใช้ทุกคนจากประวัติ
// - tb_incident_reports.reporter_trust_score ค่าเริ่มต้น 100 → 0 (เป็นแค่สำเนาคะแนนตอนส่งรายงาน)
// - tb_user_reports: สถานะ reviewed → confirmed (แอดมินยืนยันว่าผิดจริง) / dismissed (ไม่ผิด)
//   รายงานที่ confirmed จะหักคะแนนผู้ถูกรายงาน
// รันผ่านตัวจัดการ migration: node db/migrate.js
require('dotenv').config();
const { pool } = require('../db');
const { refreshAllTrustScores } = require('../../src/repositories/trustScoreRepository');

const runMigration = async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      ALTER TABLE tb_users ALTER COLUMN trust_score SET DEFAULT 0;
      ALTER TABLE tb_incident_reports ALTER COLUMN reporter_trust_score SET DEFAULT 0;

      ALTER TABLE tb_user_reports DROP CONSTRAINT IF EXISTS chk_user_report_status;
      UPDATE tb_user_reports SET report_status = 'dismissed' WHERE report_status = 'reviewed';
      ALTER TABLE tb_user_reports ADD CONSTRAINT chk_user_report_status
        CHECK (report_status IN ('open', 'confirmed', 'dismissed'));
    `);
    const updatedCount = await refreshAllTrustScores(client);
    await client.query('COMMIT');
    console.log(`ตั้งค่าเริ่มต้นคะแนนเป็น 0 และคำนวณคะแนนใหม่ ${updatedCount} คน สำเร็จ`);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('เกิดข้อผิดพลาดในการรัน migration:', error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
};

runMigration();
