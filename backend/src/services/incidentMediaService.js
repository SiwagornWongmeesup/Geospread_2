const cloudinary = require('cloudinary').v2;
const AppError = require('../utils/AppError');
const { allowedMediaMimeTypes, getMediaType } = require('../constants/incidentMedia');

const cloudinaryConfiguration = {
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
};

cloudinary.config(cloudinaryConfiguration);

const isCloudinaryConfigured = () => Object.values(cloudinaryConfiguration).every(Boolean);

// แปลง error จาก Cloudinary ตอนไฟล์เสียหรือรูปแบบไม่รองรับให้เป็น 400 แทน 500
const toUploadError = (error) => {
    const httpCode = Number(error?.http_code);
    if (httpCode >= 400 && httpCode < 500) {
        return new AppError('ไฟล์รูปภาพหรือวิดีโอไม่ถูกต้องหรือเสียหาย', 400);
    }
    return error;
};

// folder = โฟลเดอร์บน Cloudinary (คำขอความช่วยเหลือใช้ 'geospread/help-requests')
const uploadIncidentMedia = async (file, folder = 'geospread/incident-reports') => {
    if (!file) return null;

    if (!allowedMediaMimeTypes.has(file.mimetype)) {
        throw new AppError('รองรับเฉพาะไฟล์ JPG, PNG และ MP4', 400);
    }

    if (!isCloudinaryConfigured()) {
        throw new AppError('ระบบอัปโหลดไฟล์ยังไม่ได้ตั้งค่า', 503);
    }

    const mediaType = getMediaType(file.mimetype);

    const result = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
            {
                folder,
                resource_type: mediaType,
                use_filename: true,
                unique_filename: true,
            },
            (error, uploadResult) => {
                if (error) return reject(toUploadError(error));
                return resolve(uploadResult);
            },
        );

        stream.end(file.buffer);
    });

    return {
        media_type: mediaType,
        media_url: result.secure_url,
        public_id: result.public_id,
    };
};

const deleteIncidentMedia = async (media) => {
    if (!media?.public_id || !isCloudinaryConfigured()) return;

    await cloudinary.uploader.destroy(media.public_id, {
        resource_type: media.media_type,
        invalidate: true,
    });
};

// โฟลเดอร์รูปโปรไฟล์บน Cloudinary
const AVATAR_FOLDER = 'geospread/avatars';

// อัปโหลดรูปโปรไฟล์: ตัดเป็นสี่เหลี่ยมจัตุรัส 400x400 (เน้นใบหน้า) ไฟล์จะเล็กและโหลดเร็ว
// ชนิดไฟล์ตรวจไว้แล้วที่ middleware uploadAvatar (JPG, PNG, WebP)
const uploadAvatarImage = async (file) => {
    if (!file) return null;

    if (!isCloudinaryConfigured()) {
        throw new AppError('ระบบอัปโหลดไฟล์ยังไม่ได้ตั้งค่า', 503);
    }

    const result = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
            {
                folder: AVATAR_FOLDER,
                resource_type: 'image',
                unique_filename: true,
                transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face' }],
            },
            (error, uploadResult) => {
                if (error) return reject(toUploadError(error));
                return resolve(uploadResult);
            },
        );

        stream.end(file.buffer);
    });

    return { media_url: result.secure_url, public_id: result.public_id };
};

// ลบรูปโปรไฟล์จาก public_id โดยตรง (ใช้ตอนย้อนกลับหลังบันทึกฐานข้อมูลไม่สำเร็จ)
const deleteAvatarByPublicId = async (publicId) => {
    if (!publicId || !isCloudinaryConfigured()) return;

    await cloudinary.uploader.destroy(publicId, { resource_type: 'image', invalidate: true });
};

// ลบรูปโปรไฟล์เก่าจาก URL (ลบเฉพาะรูปในโฟลเดอร์รูปโปรไฟล์ของเราเท่านั้น)
// URL เช่น https://res.cloudinary.com/<cloud>/image/upload/v123/geospread/avatars/abc.jpg
const deleteAvatarByUrl = async (url) => {
    if (!url || !isCloudinaryConfigured()) return;

    const match = String(url).match(/\/upload\/(?:[^/]+\/)*?(?:v\d+\/)?(geospread\/avatars\/.+)\.\w+$/);
    if (!match) return;

    await cloudinary.uploader.destroy(match[1], { resource_type: 'image', invalidate: true });
};

// ลบรูป/วิดีโอบน Cloudinary จาก URL (ใช้ตอนเจ้าของแก้โพสต์แล้วเอารูปออก)
// ลบเฉพาะไฟล์ในโฟลเดอร์ geospread/ ของเราเท่านั้น (รองรับชื่อไฟล์ที่มีจุด เช่น photo.v1.jpg)
// URL เช่น https://res.cloudinary.com/<cloud>/video/upload/v123/geospread/incident-reports/abc.mp4
const deleteMediaByUrl = async (url) => {
    if (!url || !isCloudinaryConfigured()) return;

    const match = String(url).match(/\/(image|video)\/upload\/(?:[^/]+\/)*?(?:v\d+\/)?(geospread\/.+)\.\w+$/);
    if (!match) return;

    await cloudinary.uploader.destroy(match[2], { resource_type: match[1], invalidate: true });
};

module.exports = {
    uploadIncidentMedia,
    deleteIncidentMedia,
    deleteMediaByUrl,
    uploadAvatarImage,
    deleteAvatarByPublicId,
    deleteAvatarByUrl,
};
