// เส้นทาง API สำหรับผู้ดูแลระบบทั้งหมด (mount ที่ /admin)
// ทุกเส้นทางต้องล็อกอินและมีบทบาทเป็น admin เท่านั้น
const express = require('express');
const router = express.Router();
const incidentController = require('../controllers/incidentController');
const adminOverviewController = require('../controllers/adminOverviewController');
const authMiddleware = require('../middlewares/authMiddleware');
const checkRole = require('../middlewares/checkRole');
const {
    adminOverviewValidator,
    adminReviewQueueValidator,
    candidateDecisionValidator,
    candidateGroupDecisionValidator,
    createIncidentFromPendingReportValidator,
    rejectStandalonePendingReportValidator,
    separateReportValidator,
} = require('../validators/incidentValidator');

// บังคับตรวจสิทธิ์แอดมินกับทุก route ใต้ /admin
router.use(authMiddleware, checkRole('admin'));

// GET /admin/overview — ข้อมูลสรุปสำหรับแดชบอร์ดผู้ดูแลระบบ (รายงาน, เหตุการณ์, คำขอช่วยเหลือ, ผู้ใช้)
router.get('/overview', adminOverviewValidator, adminOverviewController.getAdminOverview);

// GET /admin/review-queue — คิวตรวจสอบรายงานเหตุการณ์ (Candidate, Candidate Group, Pending Report)
router.get('/review-queue', adminReviewQueueValidator, incidentController.getAdminReviewQueue);

// PATCH /admin/report-candidates/:candidateId — อนุมัติหรือปฏิเสธการรวมรายงานเข้าเหตุการณ์
router.patch('/report-candidates/:candidateId', candidateDecisionValidator, incidentController.reviewReportCandidate);

// PATCH /admin/candidate-groups/:candidateGroupId — อนุมัติหรือปฏิเสธกลุ่มรายงานที่รอรวม
router.patch('/candidate-groups/:candidateGroupId', candidateGroupDecisionValidator, incidentController.reviewCandidateGroup);

// POST /admin/pending-reports/:reportId/confirm-type — ยืนยันประเภทของรายงานเดี่ยวและสร้างเหตุการณ์
router.post('/pending-reports/:reportId/confirm-type', createIncidentFromPendingReportValidator, incidentController.createIncidentFromPendingReport);

// PATCH /admin/pending-reports/:reportId/reject — ปฏิเสธรายงานเดี่ยวที่รอตรวจสอบ
router.patch('/pending-reports/:reportId/reject', rejectStandalonePendingReportValidator, incidentController.rejectStandalonePendingReport);

// POST /admin/reports/:reportId/separate — แยกรายงานออกจากเหตุการณ์เดิม
router.post('/reports/:reportId/separate', separateReportValidator, incidentController.separateReportFromIncident);

module.exports = router;
