const express = require('express');
const router = express.Router();
const incidentController = require('../controllers/incidentController');
const authMiddleware = require('../middlewares/authMiddleware');
const reportRateLimit = require('../middlewares/reportRateLimit');
const uploadIncidentMedia = require('../middlewares/uploadIncidentMedia');
const optionalAuthMiddleware = require('../middlewares/optionalAuthMiddleware');
const reportOwnerController = require('../controllers/reportOwnerController');
const { updateOwnReportValidator, withdrawOwnReportValidator } = require('../validators/reportOwnerValidator');
const {
    incidentIdValidator,
    incidentReportIdValidator,
    incidentCatalogValidator,
    publicMapValidator,
    reportTypeSuggestionCacheValidator,
    reportValidator,
    suggestedTypesValidator,
} = require('../validators/incidentValidator');

// Public: ใช้แนะนำเท่านั้น จึงไม่ต้อง login และไม่สร้างข้อมูลใด ๆ
router.get('/catalog', incidentCatalogValidator, incidentController.getIncidentTypeCatalog);
router.get('/report-type-cache', reportTypeSuggestionCacheValidator, incidentController.getReportTypeSuggestionCache);
router.get('/suggestions', suggestedTypesValidator, incidentController.getSuggestedIncidentTypes);
router.get('/map', publicMapValidator, incidentController.getPublicMapItems);

// ล็อกอินหรือไม่ก็ได้: ถ้าล็อกอินจะบอกว่าเป็นเจ้าของรายงาน และแก้ไข/ลบได้ไหม
router.get('/:incidentId/reports/:reportId', optionalAuthMiddleware, incidentReportIdValidator, incidentController.getReportDetail);

// GET /incidents/reports/:reportId — ข้อมูลรายงานของตัวเองสำหรับหน้าแก้ไข (เฉพาะเจ้าของ)
router.get('/reports/:reportId', authMiddleware, withdrawOwnReportValidator, reportOwnerController.getOwnReportForEdit);

// PATCH /incidents/reports/:reportId — เจ้าของแก้ไขรายงาน (multipart: description, lat, lng, remove_media_ids, media) ได้เฉพาะตอนรอตรวจสอบ
router.patch('/reports/:reportId', authMiddleware, uploadIncidentMedia, updateOwnReportValidator, reportOwnerController.updateOwnReport);

// DELETE /incidents/reports/:reportId — เจ้าของถอนรายงาน (ซ่อน เก็บประวัติไว้) ได้เฉพาะตอนรอตรวจสอบ
router.delete('/reports/:reportId', authMiddleware, withdrawOwnReportValidator, reportOwnerController.withdrawOwnReport);

router.get('/:incidentId', incidentIdValidator, incidentController.getIncidentDetail);
router.post('/:incidentId/false-reports', authMiddleware, reportRateLimit, incidentIdValidator, incidentController.reportFalseIncident);

// รายงานสร้างข้อมูลและไฟล์จริง จึงต้องผูกกับบัญชีผู้ใช้และจำกัดความถี่การส่ง
router.post('/', authMiddleware, reportRateLimit, uploadIncidentMedia, reportValidator, incidentController.createIncident);

module.exports = router;
