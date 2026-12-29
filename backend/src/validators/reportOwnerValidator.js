const { body, param } = require('express-validator');
const validateRequest = require('../middlewares/validateRequest');

const reportIdParam = param('reportId')
    .isInt({ min: 1 }).withMessage('รหัสรายงานไม่ถูกต้อง')
    .toInt();

// PATCH /incidents/reports/:reportId — ทุกช่องไม่บังคับ (ส่งเฉพาะที่แก้)
const updateOwnReportValidator = [
    reportIdParam,
    body('description')
        .optional()
        .isString().withMessage('รายละเอียดรายงานต้องเป็นข้อความ')
        .bail()
        .trim()
        .isLength({ min: 5, max: 1000 }).withMessage('รายละเอียดรายงานต้องมี 5 ถึง 1000 ตัวอักษร'),
    body('lat')
        .optional()
        .isFloat({ min: -90, max: 90 }).withMessage('ละติจูดไม่ถูกต้อง')
        .toFloat(),
    body('lng')
        .optional()
        .isFloat({ min: -180, max: 180 }).withMessage('ลองจิจูดไม่ถูกต้อง')
        .toFloat(),
    // ย้ายหมุดต้องส่งทั้ง lat และ lng
    body('lng').custom((lng, { req }) => {
        const hasLat = req.body.lat !== undefined;
        const hasLng = lng !== undefined;
        if (hasLat !== hasLng) {
            throw new Error('ต้องส่งทั้งละติจูดและลองจิจูด');
        }
        return true;
    }),
    validateRequest,
];

// DELETE /incidents/reports/:reportId
const withdrawOwnReportValidator = [
    reportIdParam,
    validateRequest,
];

module.exports = {
    updateOwnReportValidator,
    withdrawOwnReportValidator,
};
