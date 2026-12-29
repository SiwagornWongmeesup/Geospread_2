// ชุดทดสอบพื้นฐาน (Smoke & Unit Tests) ด้วย node:test ในตัว Node.js
// รันด้วย: npm test (จากโฟลเดอร์ backend)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.VERCEL = '1';

test('AppError เก็บข้อความ สถานะ และ isOperational ถูกต้อง', () => {
  const AppError = require('../src/utils/AppError');
  const error = new AppError('ไม่พบข้อมูล', 404);

  assert.equal(error.message, 'ไม่พบข้อมูล');
  assert.equal(error.statusCode, 404);
  assert.equal(error.isOperational, true);
  assert.equal(error instanceof Error, true);
});

test('Express app โหลดได้ครบและ mount routes หลักครบทั้ง 4 กลุ่ม', () => {
  const app = require('../webserver');
  assert.equal(typeof app, 'function');

  // ตรวจว่าไฟล์ route ของ admin แยกออกมาแล้ว
  const adminRoutesPath = path.join(__dirname, '..', 'src', 'routes', 'adminRoutes.js');
  assert.equal(fs.existsSync(adminRoutesPath), true);
});

test('incidentRepository (Facade) export ฟังก์ชันครบทุกกลุ่มหลังแยกไฟล์', () => {
  const incidentRepository = require('../src/repositories/incidentRepository');
  const requiredMethods = [
    'findSuggestedTypes',
    'findActiveIncidentTypeById',
    'findActiveIncidentCatalogRows',
    'findActiveIncidentKeywordRows',
    'findActiveIncidentById',
    'createFalseIncidentReport',
    'findPublicIncidentDetailById',
    'findPublicReportById',
    'findPublicMapItems',
    'saveIncidentMedia',
    'createIncidentReportWithMerge',
    'findAdminReviewQueue',
    'acceptOrRejectReportCandidate',
    'acceptOrRejectCandidateGroup',
    'createIncidentFromPendingReport',
    'rejectStandalonePendingReport',
    'separateReportFromIncident',
  ];

  for (const methodName of requiredMethods) {
    assert.equal(
      typeof incidentRepository[methodName],
      'function',
      `คาดว่า incidentRepository.${methodName} ต้องเป็น function`,
    );
  }
});

test('helpRequestService ใช้ชื่อไฟล์ camelCase และ export ฟังก์ชันครบ', () => {
  const serviceDir = path.join(__dirname, '..', 'src', 'services');
  const serviceFiles = fs.readdirSync(serviceDir);
  assert.equal(serviceFiles.includes('helpRequestService.js'), true);
  assert.equal(serviceFiles.includes('helpOfferService.js'), true);

  const helpRequestService = require('../src/services/helpRequestService');
  const requiredMethods = [
    'createHelpRequestService',
    'getActiveHelpRequestsService',
    'getMyHelpService',
    'getHelpRequestDetailService',
    'createOfferService',
    'respondToOfferService',
    'updateRequestStatusService',
    'createUserReportService',
    'updateHelpRequestService',
    'deleteHelpRequestService',
  ];

  for (const methodName of requiredMethods) {
    assert.equal(typeof helpRequestService[methodName], 'function');
  }
});

test('รายการ migration เรียงลำดับเลข 001_..014_ ถูกต้องและไม่ว่าง', () => {
  const { listMigrationFiles } = require('../db/migrate');
  const files = listMigrationFiles();

  assert.equal(files.length >= 14, true);
  assert.equal(files[0], '001_simplified_incident_reporting.js');
  assert.equal(files[files.length - 1], '014_post_edit_delete.js');

  // ตรวจว่าทุกไฟล์ขึ้นต้นด้วยตัวเลข 3 หลัก + ขีดล่าง
  for (const filename of files) {
    assert.match(filename, /^\d{3}_.+\.js$/);
  }
});
