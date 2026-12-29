const multer = require('multer');
const AppError = require('../utils/AppError');

// รูปโปรไฟล์: 1 รูปในช่อง avatar, JPG / PNG / WebP, ไม่เกิน 2 MB (ตรงกับที่หน้าโปรไฟล์ตรวจ)
const MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024;
const allowedAvatarTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_AVATAR_SIZE_BYTES, files: 1 },
    fileFilter: (req, file, callback) => {
        if (!allowedAvatarTypes.has(file.mimetype)) {
            callback(new AppError('รองรับเฉพาะรูป JPG, PNG และ WebP', 400));
            return;
        }
        callback(null, true);
    },
});

// แปลง error ของ Multer เป็นข้อความที่หน้าเว็บแสดงได้ตรงไปตรงมา
const uploadAvatar = (req, res, next) => {
    upload.single('avatar')(req, res, (error) => {
        if (!error) {
            if (!req.file) {
                return next(new AppError('กรุณาเลือกรูปโปรไฟล์', 400));
            }
            return next();
        }
        if (error instanceof multer.MulterError) {
            if (error.code === 'LIMIT_FILE_SIZE') {
                return next(new AppError('รูปโปรไฟล์ต้องมีขนาดไม่เกิน 2 MB', 400));
            }
            if (error.code === 'LIMIT_FILE_COUNT') {
                return next(new AppError('อัปโหลดรูปโปรไฟล์ได้ครั้งละ 1 รูปเท่านั้น', 400));
            }
            return next(new AppError('รูปแบบการอัปโหลดรูปโปรไฟล์ไม่ถูกต้อง', 400));
        }
        return next(error);
    });
};

module.exports = uploadAvatar;
