const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const {
    registerValidator,
    loginValidator,
    verifyEmailValidator,
    resendVerificationValidator,
    forgotPasswordValidator,
    resetPasswordValidator,
    getUserByIdValidator,
    getMyProfileValidator,
    updateMyProfileValidator
} = require('../validators/userValidator');
const authMiddleware = require('../middlewares/authMiddleware');
const checkRole = require('../middlewares/checkRole');
const uploadAvatar = require('../middlewares/uploadAvatar');

// ---------------------------------------------------------------------------
// Public Routes (ไม่ต้อง login)
// ---------------------------------------------------------------------------

// POST /users — สมัครสมาชิก
router.post('/', registerValidator, userController.createUser);

// POST /users/login — เข้าสู่ระบบ
router.post('/login', loginValidator, userController.loginUser);

// POST /users/verify-email — ยืนยันอีเมลด้วยรหัส 6 หลัก
router.post('/verify-email', verifyEmailValidator, userController.verifyEmail);

// POST /users/resend-verification — ขอรหัสยืนยันใหม่ (รอได้ทุก 60 วินาที)
router.post('/resend-verification', resendVerificationValidator, userController.resendVerification);

// POST /users/forgot-password — ขอรหัสตั้งรหัสผ่านใหม่ (ส่งทางอีเมล รอได้ทุก 60 วินาที)
router.post('/forgot-password', forgotPasswordValidator, userController.forgotPassword);

// POST /users/reset-password — ตั้งรหัสผ่านใหม่ด้วยรหัส 6 หลัก
router.post('/reset-password', resetPasswordValidator, userController.resetPassword);

// ---------------------------------------------------------------------------
// Protected Routes (ต้อง login)
// ---------------------------------------------------------------------------

// GET /users — ดูรายชื่อผู้ใช้ทั้งหมด (เฉพาะ admin)
router.get('/', authMiddleware, checkRole('admin'), userController.getAllUsers);

// GET /users/me — โปรไฟล์ของผู้ใช้ที่ล็อกอินอยู่ (ต้องอยู่ก่อน /:id ไม่งั้น "me" จะถูกมองเป็น id)
router.get('/me', authMiddleware, getMyProfileValidator, userController.getMyProfile);

// PATCH /users/me — แก้ข้อมูลส่วนตัว (ชื่อ นามสกุล เบอร์ LINE ID Instagram) ของผู้ใช้ที่ล็อกอินอยู่
router.patch('/me', authMiddleware, updateMyProfileValidator, userController.updateMyProfile);

// PUT /users/me/avatar — เปลี่ยนรูปโปรไฟล์ (multipart ช่อง avatar: JPG/PNG/WebP ไม่เกิน 2 MB เก็บบน Cloudinary)
router.put('/me/avatar', authMiddleware, uploadAvatar, userController.updateMyAvatar);

// DELETE /users/me/avatar — ลบรูปโปรไฟล์
router.delete('/me/avatar', authMiddleware, userController.removeMyAvatar);

// GET /users/:id/public — โปรไฟล์สาธารณะ: ชื่อ รูป วันที่สมัคร คะแนนความน่าเชื่อถือ (ไม่ต้อง login ไม่มีอีเมล/เบอร์)
router.get('/:id/public', getUserByIdValidator, userController.getPublicProfile);

// GET /users/:id — ดูข้อมูลผู้ใช้ตาม ID (ต้อง login)
router.get('/:id', authMiddleware, getUserByIdValidator, userController.getUserById);

module.exports = router;
