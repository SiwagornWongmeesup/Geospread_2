// Migration: เจ้าของโพสต์แก้ไข / ลบ (ซ่อน) โพสต์ของตัวเองได้ก่อนมีคนตอบรับ
// - tb_incident_reports: สถานะ withdrawn (ถอนรายงาน) + เวลาที่ถอน + เวลาที่แก้ไขล่าสุด
// - tb_help_requests: สถานะ deleted (ลบคำขอ) + เวลาที่ลบ + เวลาที่แก้ไขล่าสุด
// - tb_help_request_updates: ประวัติรองรับสถานะ deleted
// ข้อมูลยังอยู่ในฐานข้อมูล (ไม่ลบจริง) แต่ไม่แสดงในทุกหน้า
// รันผ่านตัวจัดการ migration: node db/migrate.js
require('dotenv').config();
const { pool } = require('../db');

const runMigration = async () => {
  try {
    await pool.query(`
      ALTER TABLE tb_incident_reports
        ADD COLUMN IF NOT EXISTS withdrawn_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
      ALTER TABLE tb_incident_reports DROP CONSTRAINT IF EXISTS chk_report_status;
      ALTER TABLE tb_incident_reports ADD CONSTRAINT chk_report_status
        CHECK (report_status IN ('pending', 'verified', 'rejected', 'withdrawn'));

      ALTER TABLE tb_help_requests
        ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
      ALTER TABLE tb_help_requests DROP CONSTRAINT IF EXISTS chk_help_request_status;
      ALTER TABLE tb_help_requests ADD CONSTRAINT chk_help_request_status
        CHECK (request_status IN ('pending', 'accepted', 'in_progress', 'resolved', 'cancelled', 'expired', 'deleted'));

      ALTER TABLE tb_help_request_updates DROP CONSTRAINT IF EXISTS chk_help_request_update_status;
      ALTER TABLE tb_help_request_updates ADD CONSTRAINT chk_help_request_update_status
        CHECK (status_after IN ('pending', 'accepted', 'in_progress', 'resolved', 'cancelled', 'expired', 'deleted'));
    `);
    console.log('เพิ่มสถานะ withdrawn / deleted และเวลาที่แก้ไข สำเร็จ');
  } catch (error) {
    console.error('เกิดข้อผิดพลาดในการรัน migration:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
};

runMigration();
