// Business Logic สำหรับข้อเสนอช่วยเหลือ (Offers), การเปลี่ยนสถานะคำขอ และการรายงานผู้ใช้
const AppError = require('../utils/AppError');
const { withTransaction } = require('../config/database');
const helpRequestRepository = require('../repositories/helpRequestRepository');
const trustScoreRepository = require('../repositories/trustScoreRepository');

// ข้อจำกัดการใช้งาน กันส่งซ้ำ ส่งรัวๆ และกดเสนอช่วยทุกคำขอบนแผนที่
// - ผู้ขอ: เปิดค้างไว้ได้ไม่เกิน 2 คำขอ (ต้องคนละประเภท) และส่งได้ไม่เกิน 5 คำขอใน 24 ชม.
// - ผู้ช่วย: มีข้อเสนอที่ยังมีผล (รอตอบ / กำลังไปช่วย) ได้ไม่เกิน 5 คำขอพร้อมกัน
const HELP_LIMITS = {
    maxOpenRequests: 2,
    maxRequestsPerDay: 5,
    maxActiveOffers: 5,
};

// คำขอยังรับข้อเสนอได้ไหม: ต้องยังรอความช่วยเหลือและยังไม่หมดอายุ
const isOpenForOffers = (request) => {
    if (request.request_status !== 'pending') {
        return false;
    }
    if (request.is_expired) {
        return false;
    }
    return true;
};

// เปิด transaction + ล็อกแถวคำขอ แล้วเรียก work(client, request)
// กันสองคนกดเปลี่ยนสถานะคำขอเดียวกันพร้อมกัน
const withLockedRequest = async (helpRequestId, work) => {
    return withTransaction(async (client) => {
        const request = await helpRequestRepository.lockHelpRequest(helpRequestId, client);
        if (!request) {
            throw new AppError('ไม่พบคำขอความช่วยเหลือนี้', 404);
        }
        return work(client, request);
    });
};

const logStatusChange = async ({ helpRequestId, userId, message, statusAfter }, client) => {
    await helpRequestRepository.createHelpRequestUpdate({
        help_request_id: helpRequestId,
        user_id: userId,
        message,
        status_after: statusAfter,
    }, client);
};

// ---------------------------------------------------------------------------
// เสนอช่วยเหลือ
// ---------------------------------------------------------------------------

const createOfferService = async (helpRequestId, helperId, message) => {
    let cleanMessage = null;
    if (message && message.trim()) {
        cleanMessage = message.trim();
    }

    try {
        return await withLockedRequest(helpRequestId, async (client, request) => {
            // ล็อกคิวการเสนอช่วยของผู้ช่วยคนนี้ใน transaction กันกดเสนอหลายคำขอพร้อมกันจนเกินลิมิต
            await client.query("SELECT pg_advisory_xact_lock(hashtext('help_offer_helper_' || $1::text))", [helperId]);

            if (request.request_status === 'deleted') {
                throw new AppError('ไม่พบคำขอความช่วยเหลือนี้', 404);
            }
            if (request.user_id === helperId) {
                throw new AppError('เสนอช่วยคำขอของตัวเองไม่ได้', 400);
            }
            if (!isOpenForOffers(request)) {
                throw new AppError('คำขอนี้ไม่รับข้อเสนอแล้ว', 409);
            }

            const existingOffer = await helpRequestRepository.findOfferByHelper({ helpRequestId, helperId }, client);
            if (existingOffer) {
                throw new AppError('คุณเสนอช่วยคำขอนี้ไปแล้ว', 409);
            }

            // ผู้ช่วยต้องมีทั้งเบอร์โทรและ LINE ID ในโปรไฟล์ ผู้ขอจะได้ติดต่อกลับได้เสมอ
            const helperContact = await helpRequestRepository.getUserContactFlags(helperId, client);
            if (!helperContact.has_phone || !helperContact.has_line) {
                throw new AppError('ต้องมีทั้งเบอร์โทรและ LINE ID ในโปรไฟล์ก่อนเสนอช่วย', 400);
            }

            const activeOfferCount = await helpRequestRepository.countActiveOffersByHelper(helperId, client);
            if (activeOfferCount >= HELP_LIMITS.maxActiveOffers) {
                throw new AppError(`คุณเสนอช่วยไว้แล้ว ${HELP_LIMITS.maxActiveOffers} คำขอ รอผู้ขอตอบ หรือถอนข้อเสนอเดิมก่อน`, 409);
            }

            const offer = await helpRequestRepository.createOffer({ helpRequestId, helperId, message: cleanMessage }, client);
            await logStatusChange({
                helpRequestId,
                userId: helperId,
                message: 'มีผู้เสนอช่วยเหลือ',
                statusAfter: 'pending',
            }, client);
            return offer;
        });
    } catch (err) {
        // กดเสนอพร้อมกันสองครั้ง: ฐานข้อมูลกันซ้ำไว้ (unique) ตอบเหมือนเสนอซ้ำ
        if (err.code === '23505') {
            throw new AppError('คุณเสนอช่วยคำขอนี้ไปแล้ว', 409);
        }
        throw err;
    }
};

// ---------------------------------------------------------------------------
// ตอบข้อเสนอ: เจ้าของ รับ / ปฏิเสธ, ผู้ช่วย ถอนตัว
// ---------------------------------------------------------------------------

const checkShareChoice = async ({ helpRequestId, helperId, sharePhone, shareLine }, client) => {
    const detail = await helpRequestRepository.getHelpRequestById(helpRequestId, client);
    if (sharePhone && !detail.requester_phone) {
        throw new AppError('ยังไม่มีเบอร์โทรในโปรไฟล์ของคุณ', 400);
    }
    if (shareLine && !detail.requester_line_id) {
        throw new AppError('ยังไม่มี LINE ID ในโปรไฟล์ของคุณ', 400);
    }

    const ownerHasContact = Boolean(detail.requester_phone || detail.requester_line_id);
    if (ownerHasContact) {
        if (!sharePhone && !shareLine) {
            throw new AppError('กรุณาเลือกช่องทางติดต่ออย่างน้อย 1 ช่องทาง', 400);
        }
        return;
    }

    const helperContact = await helpRequestRepository.getUserContactFlags(helperId, client);
    if (!helperContact.has_phone && !helperContact.has_line) {
        throw new AppError('ทั้งคุณและผู้ช่วยยังไม่มีเบอร์โทรหรือ LINE ในโปรไฟล์ เพิ่มในโปรไฟล์ของคุณก่อนจึงจะรับข้อเสนอได้', 400);
    }
};

const acceptOffer = async ({ request, offer, userId, sharePhone, shareLine }, client) => {
    if (!isOpenForOffers(request)) {
        throw new AppError('คำขอนี้ไม่รับข้อเสนอแล้ว', 409);
    }
    await checkShareChoice({
        helpRequestId: request.help_request_id,
        helperId: offer.helper_id,
        sharePhone,
        shareLine,
    }, client);

    await helpRequestRepository.updateOfferStatus({ offerId: offer.offer_id, offerStatus: 'accepted' }, client);
    await helpRequestRepository.declineOtherPendingOffers({
        helpRequestId: request.help_request_id,
        acceptedOfferId: offer.offer_id,
    }, client);
    await helpRequestRepository.markHelpRequestAccepted({
        helpRequestId: request.help_request_id,
        helperId: offer.helper_id,
        sharePhone,
        shareLine,
    }, client);
    await logStatusChange({
        helpRequestId: request.help_request_id,
        userId,
        message: 'ผู้ขอรับข้อเสนอความช่วยเหลือแล้ว',
        statusAfter: 'accepted',
    }, client);
};

const withdrawOffer = async ({ request, offer, userId }, client) => {
    if (offer.offer_status !== 'pending' && offer.offer_status !== 'accepted') {
        throw new AppError('ข้อเสนอนี้ถอนไม่ได้แล้ว', 409);
    }
    const wasAccepted = offer.offer_status === 'accepted';
    await helpRequestRepository.updateOfferStatus({ offerId: offer.offer_id, offerStatus: 'withdrawn' }, client);

    if (wasAccepted && request.request_status === 'accepted') {
        await helpRequestRepository.reopenHelpRequest(request.help_request_id, client);
        await logStatusChange({
            helpRequestId: request.help_request_id,
            userId,
            message: 'ผู้ช่วยถอนตัว คำขอกลับไปรอความช่วยเหลือ',
            statusAfter: 'pending',
        }, client);
    }
};

const respondToOffer = async ({ helpRequestId, offerId, userId, action, sharePhone = false, shareLine = false }) => {
    await withLockedRequest(helpRequestId, async (client, request) => {
        const offer = await helpRequestRepository.findOfferById({ helpRequestId, offerId }, client);
        if (!offer) {
            throw new AppError('ไม่พบข้อเสนอนี้', 404);
        }

        if (action === 'withdraw') {
            if (offer.helper_id !== userId) {
                throw new AppError('ถอนได้เฉพาะข้อเสนอของตัวเอง', 403);
            }
            await withdrawOffer({ request, offer, userId }, client);
            return;
        }

        if (request.user_id !== userId) {
            throw new AppError('เฉพาะเจ้าของคำขอเท่านั้นที่ตอบข้อเสนอได้', 403);
        }
        if (offer.offer_status !== 'pending') {
            throw new AppError('ตอบข้อเสนอนี้ไปแล้ว', 409);
        }

        if (action === 'accept') {
            await acceptOffer({ request, offer, userId, sharePhone, shareLine }, client);
        } else {
            await helpRequestRepository.updateOfferStatus({ offerId, offerStatus: 'declined' }, client);
        }
    });
};

// ---------------------------------------------------------------------------
// เจ้าของเปลี่ยนสถานะคำขอ: ได้รับความช่วยเหลือแล้ว / ยกเลิก / ปลดผู้ช่วย
// ---------------------------------------------------------------------------

const resolveRequest = async ({ request, userId }, client) => {
    if (request.request_status !== 'accepted') {
        throw new AppError('ปิดคำขอได้หลังจากรับข้อเสนอแล้วเท่านั้น', 409);
    }
    await helpRequestRepository.markHelpRequestResolved(request.help_request_id, client);
    await logStatusChange({
        helpRequestId: request.help_request_id,
        userId,
        message: 'ผู้ขอได้รับความช่วยเหลือแล้ว',
        statusAfter: 'resolved',
    }, client);

    // ผู้ช่วยช่วยสำเร็จ: คำนวณคะแนนความน่าเชื่อถือของผู้ช่วยใหม่ทันที
    const acceptedOffer = await helpRequestRepository.findAcceptedOffer(request.help_request_id, client);
    if (acceptedOffer) {
        await trustScoreRepository.refreshTrustScore(acceptedOffer.helper_id, client);
    }
};

const cancelRequest = async ({ request, userId }, client) => {
    if (request.request_status !== 'pending' && request.request_status !== 'accepted') {
        throw new AppError('คำขอนี้ปิดไปแล้ว', 409);
    }
    await helpRequestRepository.declineOtherPendingOffers({
        helpRequestId: request.help_request_id,
        acceptedOfferId: 0,
    }, client);
    await helpRequestRepository.markHelpRequestCancelled(request.help_request_id, client);
    await logStatusChange({
        helpRequestId: request.help_request_id,
        userId,
        message: 'ผู้ขอยกเลิกคำขอ',
        statusAfter: 'cancelled',
    }, client);
};

const releaseHelper = async ({ request, userId }, client) => {
    if (request.request_status !== 'accepted') {
        throw new AppError('คำขอนี้ยังไม่มีผู้ช่วย', 409);
    }
    const acceptedOffer = await helpRequestRepository.findAcceptedOffer(request.help_request_id, client);
    if (acceptedOffer) {
        await helpRequestRepository.updateOfferStatus({ offerId: acceptedOffer.offer_id, offerStatus: 'released' }, client);
    }
    await helpRequestRepository.reopenHelpRequest(request.help_request_id, client);
    await logStatusChange({
        helpRequestId: request.help_request_id,
        userId,
        message: 'ผู้ขอเปลี่ยนผู้ช่วย คำขอกลับไปรอความช่วยเหลือ',
        statusAfter: 'pending',
    }, client);
};

const updateRequestStatus = async ({ helpRequestId, userId, action }) => {
    await withLockedRequest(helpRequestId, async (client, request) => {
        if (request.user_id !== userId) {
            throw new AppError('เฉพาะเจ้าของคำขอเท่านั้นที่เปลี่ยนสถานะได้', 403);
        }

        if (action === 'resolve') {
            await resolveRequest({ request, userId }, client);
        } else if (action === 'cancel') {
            await cancelRequest({ request, userId }, client);
        } else {
            await releaseHelper({ request, userId }, client);
        }
    });
};

// ---------------------------------------------------------------------------
// รายงานผู้ใช้ที่น่าสงสัย
// ---------------------------------------------------------------------------

const findReportedUserId = async ({ request, reporterId, offerId }) => {
    if (offerId) {
        if (request.user_id !== reporterId) {
            throw new AppError('รายงานผู้ช่วยได้เฉพาะเจ้าของคำขอ', 403);
        }
        const offer = await helpRequestRepository.findOfferById({ helpRequestId: request.help_request_id, offerId });
        if (!offer) {
            throw new AppError('ไม่พบข้อเสนอนี้', 404);
        }
        return offer.helper_id;
    }

    const myOffer = await helpRequestRepository.findOfferByHelper({
        helpRequestId: request.help_request_id,
        helperId: reporterId,
    });
    if (!myOffer) {
        throw new AppError('รายงานผู้ขอได้เฉพาะคนที่เคยเสนอช่วยคำขอนี้', 403);
    }
    if (!request.user_id) {
        throw new AppError('ไม่พบผู้ขอของคำขอนี้', 404);
    }
    return request.user_id;
};

const createUserReportService = async ({ helpRequestId, reporterId, offerId, reason, details }) => {
    const request = await helpRequestRepository.getHelpRequestById(helpRequestId);
    if (!request) {
        throw new AppError('ไม่พบคำขอความช่วยเหลือนี้', 404);
    }

    const reportedUserId = await findReportedUserId({ request, reporterId, offerId });

    let cleanDetails = null;
    if (details && details.trim()) {
        cleanDetails = details.trim();
    }

    try {
        return await helpRequestRepository.createUserReport({
            reporterId,
            reportedUserId,
            helpRequestId,
            reason,
            details: cleanDetails,
        });
    } catch (err) {
        if (err.code === '23505') {
            throw new AppError('คุณรายงานผู้ใช้นี้ในคำขอนี้ไปแล้ว', 409);
        }
        throw err;
    }
};

module.exports = {
    HELP_LIMITS,
    isOpenForOffers,
    withLockedRequest,
    logStatusChange,
    createOfferService,
    respondToOffer,
    updateRequestStatus,
    createUserReportService,
};
