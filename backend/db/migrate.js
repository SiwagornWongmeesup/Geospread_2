// ตัวรัน Migration หลักของ GeoSpread
// 1) สร้างและปรับตารางฐานตาม schema.sql
// 2) รันไฟล์ใน db/migrations/ เรียงตามลำดับเลข เฉพาะไฟล์ที่ยังไม่เคยรัน (บันทึกไว้ในตาราง schema_migrations)
// วิธีรัน: npm run migrate (จากโฟลเดอร์ backend)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { pool } = require('./db');

const schemaPath = path.join(__dirname, 'schema.sql');
const migrationsDir = path.join(__dirname, 'migrations');

// สร้างตาราง schema_migrations เพื่อจำว่าไฟล์ migration ไหนรันไปแล้วบ้าง
async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

// ดึงรายชื่อไฟล์ migration ที่เคยรันสำเร็จแล้ว
async function getAppliedMigrations(client) {
  const result = await client.query('SELECT filename FROM schema_migrations');
  const applied = new Set();
  for (const row of result.rows) {
    applied.add(row.filename);
  }
  return applied;
}

// อ่านรายชื่อไฟล์ .js ทั้งหมดใน db/migrations/ แล้วเรียงตามชื่อ (001_..., 002_...)
function listMigrationFiles() {
  if (!fs.existsSync(migrationsDir)) {
    return [];
  }

  const allEntries = fs.readdirSync(migrationsDir);
  const jsFiles = [];
  for (const entry of allEntries) {
    if (entry.endsWith('.js')) {
      jsFiles.push(entry);
    }
  }
  jsFiles.sort();
  return jsFiles;
}

async function applyBaseSchema(client) {
  console.log('กำลังรัน base schema (schema.sql)...');
  await client.query('BEGIN');

  const legacyUsers = await client.query("SELECT to_regclass('public.users') AS table_name");
  const currentUsers = await client.query("SELECT to_regclass('public.tb_users') AS table_name");
  if (legacyUsers.rows[0].table_name && !currentUsers.rows[0].table_name) {
    await client.query('ALTER TABLE users RENAME TO tb_users');
  }

  await client.query(fs.readFileSync(schemaPath, 'utf8'));
  await ensureMigrationsTable(client);
  await client.query('COMMIT');
  console.log('ปรับ base schema สำเร็จ');
}

async function runPendingMigrations(client) {
  const appliedSet = await getAppliedMigrations(client);
  const migrationFiles = listMigrationFiles();

  let ranCount = 0;
  for (const filename of migrationFiles) {
    if (appliedSet.has(filename)) {
      continue;
    }

    const fullPath = path.join(migrationsDir, filename);
    console.log(`กำลังรัน migration: ${filename}`);

    // รันไฟล์ migration ด้วย Node process แยก เพื่อให้โครงสร้างเดิมของแต่ละไฟล์ทำงานได้ครบเหมือนเดิม
    execFileSync(process.execPath, [fullPath], {
      cwd: path.join(__dirname, '..'),
      stdio: 'inherit',
    });

    await client.query(
      'INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING',
      [filename]
    );
    ranCount += 1;
  }

  if (ranCount === 0) {
    console.log('ไม่มี migration ใหม่ที่ต้องรัน');
  } else {
    console.log(`รัน migration ใหม่สำเร็จทั้งหมด ${ranCount} ไฟล์`);
  }
}

async function runMigration() {
  const client = await pool.connect();

  try {
    await applyBaseSchema(client);
    await runPendingMigrations(client);
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (_rollbackError) {
      // ถ้าไม่ได้อยู่ใน transaction ก็ข้ามได้
    }
    console.error('เกิดข้อผิดพลาดในการรัน migration:', error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  runMigration();
}

module.exports = {
  listMigrationFiles,
};
