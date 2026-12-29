const reportOwnerService = require('../services/reportOwnerService');

// ช่องจาก multipart: ส่งมาครั้งเดียวได้ข้อความ ส่งหลายครั้งได้ array → แปลงเป็น array ของตัวเลขเสมอ
const toIdList = (value) => {
    if (value === undefined || value === null || value === '') {
        return [];
    }
    let list = value;
    if (!Array.isArray(value)) {
        list = [value];
    }
    return list.map(Number).filter((id) => Number.isInteger(id) && id > 0);
};

// PATCH /incidents/reports/:reportId — เจ้าของแก้ไขรายงาน (ข้อความ ตำแหน่ง ไฟล์แนบ)
const updateOwnReport = async (req, res, next) => {
    try {
        let files = [];
        if (Array.isArray(req.files)) {
            files = req.files;
        }
        const result = await reportOwnerService.updateOwnReport({
            reportId: req.params.reportId,
            userId: req.user.id,
            changes: {
                description: req.body.description,
                lat: req.body.lat,
                lng: req.body.lng,
                removeMediaIds: toIdList(req.body.remove_media_ids),
            },
            files,
        });
        res.status(200).json({ success: true, message: 'แก้ไขรายงานแล้ว', data: result });
    } catch (error) {
        next(error);
    }
};

// DELETE /incidents/reports/:reportId — เจ้าของถอนรายงาน (ซ่อน เก็บประวัติไว้)
const withdrawOwnReport = async (req, res, next) => {
    try {
        const result = await reportOwnerService.withdrawOwnReport({
            reportId: req.params.reportId,
            userId: req.user.id,
        });
        res.status(200).json({ success: true, message: 'ลบรายงานแล้ว', data: result });
    } catch (error) {
        next(error);
    }
};

// GET /incidents/reports/:reportId — ข้อมูลรายงานของตัวเองสำหรับหน้าแก้ไข
const getOwnReportForEdit = async (req, res, next) => {
    try {
        const report = await reportOwnerService.getOwnReportForEdit({
            reportId: req.params.reportId,
            userId: req.user.id,
        });
        res.status(200).json({ success: true, data: report });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    getOwnReportForEdit,
    updateOwnReport,
    withdrawOwnReport,
};
