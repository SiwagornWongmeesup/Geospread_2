// Business Logic สำหรับคำขอความช่วยเหลือ (สร้าง, ดูรายละเอียด, แก้ไข, ลบ)
// ส่วนข้อเสนอช่วยเหลือและสถานะคำขอแยกอยู่ใน helpOfferService.js
const AppError = require('../utils/AppError');
const { withTransaction } = require('../config/database');
const helpRequestRepository = require('../repositories/helpRequestRepository');
const incidentMediaService = require('./incidentMediaService');
const helpOfferService = require('./helpOfferService');

const { HELP_LIMITS, isOpenForOffers, withLockedRequest, logStatusChange } = helpOfferService;

// โฟลเดอร์รูปของคำขอความช่วยเหลือบน Cloudinary (แยกจากรูปของรายงานเหตุ)
const HELP_MEDIA_FOLDER = 'geospread/help-requests';
const MAX_HELP_IMAGES = 5;

// ---------------------------------------------------------------------------
// โควตาการส่งคำขอความช่วยเหลือ
// ---------------------------------------------------------------------------

const getRequestQuota = async (userId, client) => {
    const openRequests = await helpRequestRepository.getOpenRequestsByOwner(userId, client);
    const todayCount = await helpRequestRepository.countRequestsInLastDay(userId, client);
    return {
        open_count: openRequests.length,
        open_types: openRequests.map((request) => request.help_type),
        today_count: todayCount,
        max_open: HELP_LIMITS.maxOpenRequests,
        max_per_day: HELP_LIMITS.maxRequestsPerDay,
    };
};

// ประเภท "อื่นๆ" ส่งซ้ำได้ เพราะแต่ละคำขออาจเป็นความต้องการคนละอย่าง
const checkRequestQuota = async (userId, helpType, client) => {
    const quota = await getRequestQuota(userId, client);
    if (quota.today_count >= HELP_LIMITS.maxRequestsPerDay) {
        throw new AppError(`ส่งคำขอได้ไม่เกิน ${HELP_LIMITS.maxRequestsPerDay} ครั้งใน 24 ชั่วโมง หากอันตรายต่อชีวิต โทรสายด่วนได้ทันที`, 429);
    }
    if (quota.open_count >= HELP_LIMITS.maxOpenRequests) {
        throw new AppError(`คุณมีคำขอที่เปิดอยู่ ${HELP_LIMITS.maxOpenRequests} คำขอแล้ว ปิดหรือยกเลิกคำขอเดิมก่อน`, 409);
    }
    if (helpType !== 'other' && quota.open_types.includes(helpType)) {
        throw new AppError('คุณมีคำขอประเภทนี้เปิดอยู่แล้ว แก้ไขรายละเอียดในคำขอเดิมหรือปิดคำขอเดิมก่อน', 409);
    }
};

// ---------------------------------------------------------------------------
// อัปโหลดและลบรูปคำขอความช่วยเหลือ
// ---------------------------------------------------------------------------

const deleteUploadedImages = async (uploadedImages) => {
    for (const media of uploadedImages) {
        try {
            await incidentMediaService.deleteIncidentMedia(media);
        } catch (cleanupError) {
            console.error('ลบรูปคำขอความช่วยเหลือที่อัปโหลดไว้ไม่สำเร็จ', cleanupError);
        }
    }
};

const deleteRemovedImages = async (removedMedia) => {
    for (const media of removedMedia) {
        try {
            await incidentMediaService.deleteMediaByUrl(media.media_url);
        } catch (error) {
            console.error('ลบรูปคำขอที่เอาออกไม่สำเร็จ', error);
        }
    }
};

const uploadHelpImages = async (files) => {
    const uploaded = [];
    try {
        for (const file of files) {
            const media = await incidentMediaService.uploadIncidentMedia(file, HELP_MEDIA_FOLDER);
            uploaded.push(media);
        }
        return uploaded;
    } catch (error) {
        await deleteUploadedImages(uploaded);
        throw error;
    }
};

// ---------------------------------------------------------------------------
// สร้างคำขอความช่วยเหลือ และดึงรายการ
// ---------------------------------------------------------------------------

const saveHelpRequest = async (payload, uploadedImages, userId) => {
    return withTransaction(async (client) => {
        // ล็อกคิวการสร้างคำขอของผู้ใช้คนนี้ใน transaction กันกดส่งซ้ำพร้อมกันจนเกินโควตา
        await client.query("SELECT pg_advisory_xact_lock(hashtext('help_request_owner_' || $1::text))", [userId]);
        await checkRequestQuota(userId, payload.help_type, client);

        const helpRequest = await helpRequestRepository.createHelpRequest(payload, client);

        for (const media of uploadedImages) {
            await helpRequestRepository.createHelpRequestMedia({
                helpRequestId: helpRequest.help_request_id,
                mediaType: media.media_type,
                mediaUrl: media.media_url,
            }, client);
        }

        await logStatusChange({
            helpRequestId: helpRequest.help_request_id,
            userId,
            message: 'สร้างคำขอความช่วยเหลือ',
            statusAfter: 'pending',
        }, client);

        return helpRequest;
    });
};

const createHelpRequestService = async (data, userId, files = []) => {
    const { help_type, custom_help_type } = data;

    if (help_type === 'other' && !custom_help_type?.trim()) {
        throw new AppError('กรุณาระบุรายละเอียดประเภทความช่วยเหลือ', 400);
    }

    let customHelpType = null;
    if (help_type === 'other') {
        customHelpType = custom_help_type.trim();
    }
    const payload = { ...data, user_id: userId, custom_help_type: customHelpType };

    await checkRequestQuota(userId, help_type);

    const uploadedImages = await uploadHelpImages(files);
    try {
        return await saveHelpRequest(payload, uploadedImages, userId);
    } catch (err) {
        await deleteUploadedImages(uploadedImages);
        throw err;
    }
};

const getActiveHelpRequestsService = async () => {
    return helpRequestRepository.getActiveHelpRequests();
};

const getMyHelpService = async (userId) => {
    const requested = await helpRequestRepository.getHelpRequestsByOwner(userId);
    const offered = await helpRequestRepository.getOffersByHelper(userId);
    const requestQuota = await getRequestQuota(userId);
    const activeOfferCount = await helpRequestRepository.countActiveOffersByHelper(userId);
    return {
        requested,
        offered,
        limits: {
            ...requestQuota,
            active_offer_count: activeOfferCount,
            max_active_offers: HELP_LIMITS.maxActiveOffers,
        },
    };
};

// ---------------------------------------------------------------------------
// รายละเอียดคำขอ (ข้อมูลที่ได้เห็นขึ้นกับว่าใครเปิดดู)
// ---------------------------------------------------------------------------

const getViewerInfo = async (request, viewerId) => {
    if (!viewerId) {
        return {
            is_logged_in: false,
            is_owner: false,
            is_accepted_helper: false,
            my_offer: null,
            can_offer: false,
            offer_limit_reached: false,
            can_report_requester: false,
            my_contact: null,
        };
    }

    const isOwner = request.user_id === viewerId;
    const isAcceptedHelper = request.request_status === 'accepted' && request.accepted_by === viewerId;

    let myOffer = null;
    if (!isOwner) {
        myOffer = await helpRequestRepository.findOfferByHelper({
            helpRequestId: request.help_request_id,
            helperId: viewerId,
        }) ?? null;
    }

    let offerLimitReached = false;
    if (!isOwner && !myOffer && isOpenForOffers(request)) {
        const activeOfferCount = await helpRequestRepository.countActiveOffersByHelper(viewerId);
        offerLimitReached = activeOfferCount >= HELP_LIMITS.maxActiveOffers;
    }

    let canOffer = false;
    if (!isOwner && !myOffer && isOpenForOffers(request) && !offerLimitReached) {
        canOffer = true;
    }

    let canReportRequester = false;
    if (myOffer && request.user_id) {
        const reportedIds = await helpRequestRepository.getReportedUserIds({
            reporterId: viewerId,
            helpRequestId: request.help_request_id,
        });
        canReportRequester = !reportedIds.includes(request.user_id);
    }

    let myContact;
    if (isOwner) {
        myContact = {
            has_phone: Boolean(request.requester_phone),
            has_line: Boolean(request.requester_line_id),
        };
    } else {
        myContact = await helpRequestRepository.getUserContactFlags(viewerId);
    }

    return {
        is_logged_in: true,
        is_owner: isOwner,
        is_accepted_helper: isAcceptedHelper,
        my_offer: myOffer,
        can_offer: canOffer,
        offer_limit_reached: offerLimitReached,
        can_report_requester: canReportRequester,
        my_contact: myContact,
    };
};

const getRequesterContact = (request) => {
    let phone = null;
    if (request.share_phone) {
        phone = request.requester_phone;
    }
    let lineId = null;
    if (request.share_line) {
        lineId = request.requester_line_id;
    }
    return { name: request.requester_name, phone, line_id: lineId };
};

const toOwnerOfferView = (offer, reportedIds) => {
    const { helper_id, helper_phone, helper_line_id, ...rest } = offer;
    let contact = null;
    if (offer.offer_status === 'accepted') {
        contact = { phone: helper_phone, line_id: helper_line_id };
    }
    return { ...rest, helper_id, contact, is_reported: reportedIds.includes(helper_id) };
};

const getHelpRequestDetailService = async (helpRequestId, viewerId = null) => {
    const request = await helpRequestRepository.getHelpRequestById(helpRequestId);
    if (!request || request.request_status === 'deleted') {
        throw new AppError('ไม่พบคำขอความช่วยเหลือนี้', 404);
    }

    const media = await helpRequestRepository.getHelpRequestMedia(helpRequestId);
    const viewer = await getViewerInfo(request, viewerId);
    viewer.can_edit = viewer.is_owner && isOpenForOffers(request);

    let offers = null;
    if (viewer.is_owner) {
        const allOffers = await helpRequestRepository.getOffersForRequest(helpRequestId);
        const reportedIds = await helpRequestRepository.getReportedUserIds({ reporterId: viewerId, helpRequestId });
        offers = allOffers.map((offer) => toOwnerOfferView(offer, reportedIds));
    }

    let contact = null;
    if (viewer.is_accepted_helper) {
        contact = getRequesterContact(request);
    }

    let lat = request.approx_lat;
    let lng = request.approx_lng;
    let locationIsApproximate = true;
    if (viewer.is_owner || viewer.is_accepted_helper) {
        lat = request.lat;
        lng = request.lng;
        locationIsApproximate = false;
    }

    const {
        user_id, accepted_by, requester_phone, requester_line_id,
        approx_lat, approx_lng, lat: exactLat, lng: exactLng,
        ...publicFields
    } = request;

    return {
        ...publicFields,
        requester_id: user_id,
        lat,
        lng,
        location_is_approximate: locationIsApproximate,
        media,
        offers,
        contact,
        viewer,
    };
};

// ---------------------------------------------------------------------------
// เจ้าของแก้ไข / ลบ คำขอ (ได้เฉพาะตอนยังรอความช่วยเหลือ)
// ---------------------------------------------------------------------------

const checkCanEditRequest = (request, userId) => {
    if (!request || request.request_status === 'deleted') {
        throw new AppError('ไม่พบคำขอความช่วยเหลือนี้', 404);
    }
    if (request.user_id !== userId) {
        throw new AppError('แก้ไขหรือลบได้เฉพาะคำขอของตัวเอง', 403);
    }
    if (request.request_status !== 'pending') {
        throw new AppError('แก้ไขหรือลบไม่ได้แล้ว เพราะมีผู้ช่วยตอบรับหรือคำขอปิดไปแล้ว', 409);
    }
    if (request.is_expired) {
        throw new AppError('คำขอนี้หมดอายุแล้ว ไม่สามารถแก้ไขหรือลบได้', 409);
    }
};

const updateHelpRequestService = async ({ helpRequestId, userId, changes, files = [] }) => {
    const current = await helpRequestRepository.getHelpRequestById(helpRequestId);
    checkCanEditRequest(current, userId);

    // ตัดรหัสไฟล์ซ้ำออกก่อนนับ กันส่ง remove_media_ids ซ้ำเพื่อข้ามลิมิตไฟล์
    const uniqueRemoveIds = Array.from(new Set(changes.removeMediaIds));
    const currentMedia = await helpRequestRepository.getHelpRequestMedia(helpRequestId);
    const removeIds = uniqueRemoveIds.filter((id) => currentMedia.some((media) => media.media_id === id));
    const imageCountAfter = currentMedia.length - removeIds.length + files.length;
    if (imageCountAfter > MAX_HELP_IMAGES) {
        throw new AppError(`แนบรูปได้สูงสุด ${MAX_HELP_IMAGES} รูปต่อคำขอ`, 400);
    }

    const uploadedImages = await uploadHelpImages(files);
    let removedMedia = [];
    try {
        await withLockedRequest(helpRequestId, async (client, request) => {
            checkCanEditRequest(request, userId);

            // ตรวจจำนวนรูปซ้ำภายใต้การล็อกคำขอ กันส่งคำขอแก้ไขพร้อมกันจนเกินจำนวนสูงสุด
            const latestMedia = await helpRequestRepository.getHelpRequestMedia(helpRequestId, client);
            const lockedRemoveIds = uniqueRemoveIds.filter((id) => latestMedia.some((media) => media.media_id === id));
            const lockedImageCount = latestMedia.length - lockedRemoveIds.length + uploadedImages.length;
            if (lockedImageCount > MAX_HELP_IMAGES) {
                throw new AppError(`แนบรูปได้สูงสุด ${MAX_HELP_IMAGES} รูปต่อคำขอ`, 400);
            }

            await helpRequestRepository.updateHelpRequestContent({
                helpRequestId,
                description: changes.description ?? null,
                peopleCount: changes.peopleCount ?? null,
                lat: changes.lat ?? null,
                lng: changes.lng ?? null,
                locationSource: changes.locationSource ?? null,
            }, client);

            removedMedia = await helpRequestRepository.deleteHelpRequestMedia({ helpRequestId, mediaIds: lockedRemoveIds }, client);
            for (const media of uploadedImages) {
                await helpRequestRepository.createHelpRequestMedia({
                    helpRequestId,
                    mediaType: media.media_type,
                    mediaUrl: media.media_url,
                }, client);
            }

            await logStatusChange({ helpRequestId, userId, message: 'ผู้ขอแก้ไขคำขอ', statusAfter: 'pending' }, client);
        });
    } catch (error) {
        await deleteUploadedImages(uploadedImages);
        throw error;
    }

    await deleteRemovedImages(removedMedia);
    return getHelpRequestDetailService(helpRequestId, userId);
};

const deleteHelpRequestService = async ({ helpRequestId, userId }) => {
    await withLockedRequest(helpRequestId, async (client, request) => {
        checkCanEditRequest(request, userId);
        await helpRequestRepository.declineOtherPendingOffers({ helpRequestId, acceptedOfferId: 0 }, client);
        await helpRequestRepository.markHelpRequestDeleted(helpRequestId, client);
        await logStatusChange({ helpRequestId, userId, message: 'ผู้ขอลบคำขอ', statusAfter: 'deleted' }, client);
    });
    return { help_request_id: helpRequestId, request_status: 'deleted' };
};

// ส่งต่อให้ helpOfferService แล้วคืนรายละเอียดคำขอล่าสุดกลับไปที่หน้าเว็บ
const respondToOfferService = async (params) => {
    await helpOfferService.respondToOffer(params);
    return getHelpRequestDetailService(params.helpRequestId, params.userId);
};

const updateRequestStatusService = async (params) => {
    await helpOfferService.updateRequestStatus(params);
    return getHelpRequestDetailService(params.helpRequestId, params.userId);
};

module.exports = {
    createHelpRequestService,
    getActiveHelpRequestsService,
    getMyHelpService,
    getHelpRequestDetailService,
    createOfferService: helpOfferService.createOfferService,
    respondToOfferService,
    updateRequestStatusService,
    createUserReportService: helpOfferService.createUserReportService,
    updateHelpRequestService,
    deleteHelpRequestService,
};
