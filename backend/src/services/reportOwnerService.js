// เจ้าของรายงานแก้ไข / ถอน (ซ่อน) รายงานของตัวเอง
// - ทำได้เฉพาะตอนรายงานยัง "รอตรวจสอบ" (ยืนยันแล้วถูกนับในเหตุการณ์ แก้ทีหลังจะทำให้ข้อมูลเหตุการณ์เพี้ยน)
// - ย้ายตำแหน่งได้ไม่เกิน 300 ม. (ระบบจับกลุ่มรายงานด้วยระยะ ย้ายไกลจะทำให้กลุ่มผิด → ให้ถอนแล้วรายงานใหม่)
// - ถอน = ซ่อน ไม่ลบข้อมูล และไม่หักคะแนนความน่าเชื่อถือ
const AppError = require('../utils/AppError');
const { withTransaction } = require('../config/database');
const reportOwnerRepository = require('../repositories/reportOwnerRepository');
const incidentRepository = require('../repositories/incidentRepository');
const incidentMediaService = require('./incidentMediaService');
const { MAX_INCIDENT_MEDIA_COUNT } = require('../constants/incidentMedia');

const MAX_MOVE_DISTANCE_METERS = 300;

// เปิด transaction + ล็อกรายงาน แล้วเช็คว่าเป็นเจ้าของ และรายงานยังรอตรวจสอบ
const withOwnReport = async ({ reportId, userId }, work) => {
    return withTransaction(async (client) => {
        const report = await reportOwnerRepository.lockReport(reportId, client);
        checkCanEditReport(report, userId);
        return work(client, report);
    });
};

const checkCanEditReport = (report, userId) => {
    if (!report || report.report_status === 'withdrawn') {
        throw new AppError('ไม่พบรายงานนี้', 404);
    }
    if (report.user_id !== userId) {
        throw new AppError('แก้ไขหรือลบได้เฉพาะรายงานของตัวเอง', 403);
    }
    if (report.report_status !== 'pending') {
        throw new AppError('แก้ไขหรือลบไม่ได้แล้ว เพราะรายงานนี้ได้รับการตรวจสอบแล้ว', 409);
    }
};

// อัปโหลดไฟล์ใหม่ทั้งหมด อัปโหลดไม่ครบให้ลบที่ขึ้นไปแล้วทิ้ง
const uploadNewMedia = async (files) => {
    const uploaded = [];
    try {
        for (const file of files) {
            uploaded.push(await incidentMediaService.uploadIncidentMedia(file));
        }
        return uploaded;
    } catch (error) {
        await deleteUploadedMedia(uploaded);
        throw error;
    }
};

const deleteUploadedMedia = async (uploadedMedia) => {
    for (const media of uploadedMedia) {
        try {
            await incidentMediaService.deleteIncidentMedia(media);
        } catch (cleanupError) {
            console.error('ลบไฟล์รายงานที่อัปโหลดไว้ไม่สำเร็จ', cleanupError);
        }
    }
};

const deleteRemovedMedia = async (removedMedia) => {
    for (const media of removedMedia) {
        try {
            await incidentMediaService.deleteMediaByUrl(media.media_url);
        } catch (error) {
            console.error('ลบไฟล์รายงานที่เอาออกไม่สำเร็จ', error);
        }
    }
};

// changes: { description?, lat?, lng?, removeMediaIds: [] }
const updateOwnReport = async ({ reportId, userId, changes, files = [] }) => {
    // เช็คก่อนอัปโหลด จะได้ไม่อัปโหลดเปล่าๆ ถ้าแก้ไม่ได้อยู่แล้ว
    const precheck = await withOwnReport({ reportId, userId }, async (client) => {
        const currentMedia = await reportOwnerRepository.getReportMedia(reportId, client);
        let moveDistance = 0;
        if (changes.lat !== undefined && changes.lng !== undefined) {
            moveDistance = await reportOwnerRepository.getMoveDistanceMeters({ reportId, lat: changes.lat, lng: changes.lng }, client);
        }
        return { currentMedia, moveDistance };
    });

    if (precheck.moveDistance > MAX_MOVE_DISTANCE_METERS) {
        throw new AppError(`ย้ายตำแหน่งได้ไม่เกิน ${MAX_MOVE_DISTANCE_METERS} เมตร ถ้าจุดเกิดเหตุอยู่ไกลกว่านี้ ให้ลบรายงานนี้แล้วรายงานใหม่`, 400);
    }

    // ตัดรหัสไฟล์ซ้ำออกก่อนนับ กันส่ง remove_media_ids ซ้ำเพื่อข้ามลิมิตไฟล์
    const uniqueRemoveIds = Array.from(new Set(changes.removeMediaIds));
    const removeIds = uniqueRemoveIds.filter((id) => precheck.currentMedia.some((media) => media.media_id === id));
    const mediaCountAfter = precheck.currentMedia.length - removeIds.length + files.length;
    if (mediaCountAfter > MAX_INCIDENT_MEDIA_COUNT) {
        throw new AppError(`แนบไฟล์ได้สูงสุด ${MAX_INCIDENT_MEDIA_COUNT} ไฟล์ต่อรายงาน`, 400);
    }

    const uploadedMedia = await uploadNewMedia(files);
    let removedMedia = [];
    try {
        await withOwnReport({ reportId, userId }, async (client, report) => {
            // ตรวจซ้ำภายใต้การล็อกแถวรายงาน กันส่งคำขอแก้ไขพร้อมกันแล้วเกินระยะหรือเกินจำนวนไฟล์
            if (changes.lat !== undefined && changes.lng !== undefined) {
                const lockedMoveDistance = await reportOwnerRepository.getMoveDistanceMeters({
                    reportId,
                    lat: changes.lat,
                    lng: changes.lng,
                }, client);
                if (lockedMoveDistance > MAX_MOVE_DISTANCE_METERS) {
                    throw new AppError(`ย้ายตำแหน่งได้ไม่เกิน ${MAX_MOVE_DISTANCE_METERS} เมตร ถ้าจุดเกิดเหตุอยู่ไกลกว่านี้ ให้ลบรายงานนี้แล้วรายงานใหม่`, 400);
                }
            }

            const latestMedia = await reportOwnerRepository.getReportMedia(reportId, client);
            const lockedRemoveIds = uniqueRemoveIds.filter((id) => latestMedia.some((media) => media.media_id === id));
            const lockedMediaCount = latestMedia.length - lockedRemoveIds.length + uploadedMedia.length;
            if (lockedMediaCount > MAX_INCIDENT_MEDIA_COUNT) {
                throw new AppError(`แนบไฟล์ได้สูงสุด ${MAX_INCIDENT_MEDIA_COUNT} ไฟล์ต่อรายงาน`, 400);
            }

            await reportOwnerRepository.updateReportContent({
                reportId,
                description: changes.description ?? null,
                lat: changes.lat ?? null,
                lng: changes.lng ?? null,
            }, client);

            if (report.incident_id) {
                await reportOwnerRepository.syncSingleReportIncident({
                    incidentId: report.incident_id,
                    description: changes.description ?? null,
                    lat: changes.lat ?? null,
                    lng: changes.lng ?? null,
                }, client);
            }

            removedMedia = await reportOwnerRepository.deleteReportMedia({ reportId, mediaIds: lockedRemoveIds }, client);
            await incidentRepository.saveIncidentMedia({ reportId, media: uploadedMedia }, client);
        });
    } catch (error) {
        await deleteUploadedMedia(uploadedMedia);
        throw error;
    }

    await deleteRemovedMedia(removedMedia);
    return { report_id: Number(reportId), edited: true };
};

// ถอนรายงาน: ซ่อนจากทุกหน้า + เคลียร์สิ่งที่รอแอดมินตัดสิน + ลดจำนวนรายงานของเหตุการณ์
const withdrawOwnReport = async ({ reportId, userId }) => {
    return withOwnReport({ reportId, userId }, async (client, report) => {
        await reportOwnerRepository.markReportWithdrawn(reportId, client);
        await reportOwnerRepository.rejectPendingCandidates(reportId, client);
        await reportOwnerRepository.removeFromPendingGroups(Number(reportId), client);
        if (report.incident_id) {
            await reportOwnerRepository.decrementIncidentReportCount(report.incident_id, client);
        }
        return { report_id: Number(reportId), report_status: 'withdrawn' };
    });
};

// ข้อมูลรายงานของตัวเองสำหรับหน้าแก้ไข (ข้อความ ตำแหน่ง ไฟล์แนบ และแก้ได้ไหม)
const getOwnReportForEdit = async ({ reportId, userId }) => {
    const report = await reportOwnerRepository.getReportForEdit(reportId);
    if (!report || report.report_status === 'withdrawn') {
        throw new AppError('ไม่พบรายงานนี้', 404);
    }
    if (report.user_id !== userId) {
        throw new AppError('ดูหน้าแก้ไขได้เฉพาะรายงานของตัวเอง', 403);
    }
    const media = await reportOwnerRepository.getReportMedia(reportId);
    const { user_id, ...fields } = report;
    return {
        ...fields,
        media,
        can_edit: report.report_status === 'pending',
        max_media: MAX_INCIDENT_MEDIA_COUNT,
        max_move_meters: MAX_MOVE_DISTANCE_METERS,
    };
};

module.exports = {
    getOwnReportForEdit,
    updateOwnReport,
    withdrawOwnReport,
    MAX_MOVE_DISTANCE_METERS,
};
