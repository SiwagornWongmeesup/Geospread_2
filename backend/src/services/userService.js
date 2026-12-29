const userRepository = require('../repositories/userRepository');
const trustScoreRepository = require('../repositories/trustScoreRepository');
const incidentMediaService = require('./incidentMediaService');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const AppError = require('../utils/AppError');
const emailVerificationService = require('./emailVerificationService');
const passwordResetService = require('./passwordResetService');

const getAllUsers = async () => {
    // อ่านข้อมูลผู้ใช้พร้อมคะแนนความน่าเชื่อถือล่าสุดแบบ read-only (ไม่ล็อกตารางด้วย UPDATE บน GET)
    const users = await userRepository.getAllUsers();
    return users;
};

// โปรไฟล์ของผู้ใช้ที่ล็อกอินอยู่ (id มาจาก token ไม่ได้มาจาก URL)
// คำนวณที่มาของคะแนนครั้งเดียว แล้วอัปเดตคอลัมน์เก็บไว้เฉพาะเมื่อคะแนนเปลี่ยนจริง
const getMyProfile = async (userId) => {
    const profile = await userRepository.getProfileById(userId);
    if (!profile) {
        throw new AppError('ไม่เจอผู้ใช้งาน', 404);
    }
    const { trust_score: latestTrustScore, ...trustBreakdown } = await trustScoreRepository.getTrustBreakdown(userId);
    if (profile.trust_score !== latestTrustScore) {
        await trustScoreRepository.saveTrustScore(userId, latestTrustScore);
    }
    return { ...profile, trust_score: latestTrustScore, trust_breakdown: trustBreakdown };
};

// ช่องที่ไม่ได้กรอก (ข้อความว่าง) เก็บเป็น null ในฐานข้อมูล
const emptyToNull = (value) => {
    if (value === undefined || value === null) {
        return null;
    }
    const text = String(value).trim();
    if (text === '') {
        return null;
    }
    return text;
};

// แก้ข้อมูลส่วนตัว แล้วส่งโปรไฟล์ล่าสุดกลับไป (รูปแบบเดียวกับ GET /users/me)
const updateMyProfile = async (userId, profileData) => {
    // Instagram เก็บแบบไม่มี @ นำหน้า
    let instagram = emptyToNull(profileData.instagram);
    if (instagram) {
        instagram = instagram.replace(/^@+/, '');
    }

    const cleanData = {
        name: emptyToNull(profileData.name),
        lastname: emptyToNull(profileData.lastname),
        phone: emptyToNull(profileData.phone),
        lineId: emptyToNull(profileData.line_id),
        instagram: emptyToNull(instagram),
    };

    const updated = await userRepository.updateMyProfile(userId, cleanData);
    if (!updated) {
        throw new AppError('ไม่เจอผู้ใช้งาน', 404);
    }
    return getMyProfile(userId);
};

// โปรไฟล์สาธารณะ (ใครก็ดูได้): ชื่อ รูป วันที่สมัคร คะแนนความน่าเชื่อถือ และผลงานที่เป็นบวก
// ไม่บอกจำนวนรายงานที่ถูกปฏิเสธหรือถูกรายงาน (แสดงแค่คะแนนรวม) และอ่านอย่างเดียวไม่เขียน UPDATE บน GET
const getPublicProfile = async (userId) => {
    const user = await userRepository.getPublicProfileById(userId);
    if (!user) {
        throw new AppError('ไม่พบผู้ใช้นี้', 404);
    }
    const breakdown = await trustScoreRepository.getTrustBreakdown(userId);
    return {
        id: user.id,
        name: user.name,
        lastname: user.lastname,
        profile: user.profile,
        is_admin: user.role === 'admin',
        trust_score: breakdown.trust_score,
        created_at: user.created_at,
        help_count: breakdown.help_count,
        verified_report_count: breakdown.verified_report_count,
        // คะแนนต่อครั้งของแต่ละอย่าง (หน้าโปรไฟล์ใช้แสดง "ช่วยสำเร็จ 2 ครั้ง +20")
        trust_points: breakdown.points,
    };
};

// เปลี่ยนรูปโปรไฟล์: ตรวจว่ามีผู้ใช้จริงก่อนอัปโหลดขึ้น Cloudinary แล้วสลับ URL แบบล็อกแถวเพื่อลบรูปเก่าให้ถูกใบ
const updateMyAvatar = async (userId, file) => {
    const existingUser = await userRepository.getUserById(userId);
    if (!existingUser) {
        throw new AppError('ไม่เจอผู้ใช้งาน', 404);
    }

    const uploaded = await incidentMediaService.uploadAvatarImage(file);
    let updated;
    try {
        updated = await userRepository.updateAvatarUrl(userId, uploaded.media_url);
        if (!updated) {
            throw new AppError('ไม่เจอผู้ใช้งาน', 404);
        }
    } catch (error) {
        // บันทึกไม่สำเร็จ: ลบรูปที่เพิ่งอัปโหลดด้วย public_id โดยตรง จะได้ไม่ค้างบน Cloudinary
        await incidentMediaService.deleteAvatarByPublicId(uploaded.public_id).catch(() => {});
        throw error;
    }

    await removeOldAvatar(updated.old_profile);
    return getMyProfile(userId);
};

// ลบรูปโปรไฟล์: กลับไปใช้ตัวอักษรแรกของชื่อแทน
const removeMyAvatar = async (userId) => {
    const updated = await userRepository.updateAvatarUrl(userId, null);
    if (!updated) {
        throw new AppError('ไม่เจอผู้ใช้งาน', 404);
    }
    await removeOldAvatar(updated.old_profile);
    return getMyProfile(userId);
};

// ลบรูปเก่าไม่สำเร็จไม่เป็นไร (รูปใหม่บันทึกแล้ว) แค่เขียน log ไว้
const removeOldAvatar = async (oldAvatarUrl) => {
    try {
        await incidentMediaService.deleteAvatarByUrl(oldAvatarUrl);
    } catch (error) {
        console.error('ลบรูปโปรไฟล์เก่าไม่สำเร็จ', error);
    }
};

const getUserById = async (id) => {
    const user = await userRepository.getUserById(id);
    if (!user) {
        throw new AppError('ไม่เจอผู้ใช้งาน', 404);
    }
    return user;
}

// ส่งรหัสยืนยัน ถ้าส่งอีเมลไม่สำเร็จไม่ให้การสมัครล้มทั้งหมด (บัญชีสร้างแล้ว ผู้ใช้กดส่งรหัสใหม่ได้)
const sendVerificationSafely = async (user, respectCooldown) => {
    try {
        const retryAfterSeconds = respectCooldown
            ? await emailVerificationService.sendCodeRespectingCooldown(user)
            : await emailVerificationService.sendCode(user);
        return { emailSent: true, retryAfterSeconds };
    } catch (error) {
        if (error.code !== 'EMAIL_SEND_FAILED') throw error;
        return { emailSent: false, retryAfterSeconds: 0 };
    }
};

const createUser = async (userData) => {
    const { email, password } = userData;

    // 1. แปลงรหัสผ่านให้เป็น String เสมอ ป้องกัน Error จาก bcrypt กรณีที่ส่งตัวเลขล้วนๆ มา
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(String(password), salt);

    // 2. เช็คอีเมลซ้ำ (สำคัญมาก)
    const existingUser = await userRepository.getUserByEmail(email);
    if (existingUser?.email_verified) {
        // อีเมลนี้มีบัญชีที่ยืนยันแล้ว สร้างซ้ำไม่ได้
        throw new AppError('อีเมลนี้ถูกใช้งานแล้ว', 400, [], 'EMAIL_TAKEN');
    }

    // 3. เคยสมัครไว้แต่ยังไม่ยืนยัน: อัปเดตข้อมูลเป็นค่าล่าสุดแล้วส่งรหัสใหม่ (ไม่ต้องสร้างบัญชีซ้ำ)
    if (existingUser) {
        const user = await userRepository.updateUnverifiedUser(existingUser.id, {
            password: hashedPassword,
            name: userData.name,
        });
        const delivery = await sendVerificationSafely(existingUser, true);
        return { user, requiresVerification: true, ...delivery };
    }

    // 4. บัญชีใหม่ ยังไม่ยืนยันอีเมล ส่งรหัส 6 หลักไปที่อีเมล
    const user = await userRepository.createUser({ ...userData, password: hashedPassword });
    const delivery = await sendVerificationSafely(user, false);
    return { user, requiresVerification: true, ...delivery };
};



const loginUser = async ({ email, password }) => {
    // 1. หา user จาก email
    const user = await userRepository.getUserByEmail(email);
    if (!user) {
        throw new AppError('อีเมลหรือรหัสผ่านไม่ถูกต้อง', 401);
    }

    // 2. เปรียบเทียบรหัสผ่าน
    const isPasswordValid = await bcrypt.compare(String(password), user.password);
    if (!isPasswordValid) {
        throw new AppError('อีเมลหรือรหัสผ่านไม่ถูกต้อง', 401);
    }

    // 3. ต้องยืนยันอีเมลก่อน (เช็คหลังรหัสผ่านถูก เพื่อไม่บอกสถานะบัญชีให้คนที่ไม่รู้รหัสผ่าน)
    if (!user.email_verified) {
        throw new AppError('กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ', 403, [], 'EMAIL_NOT_VERIFIED');
    }

    // 4. สร้าง JWT Token
    const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
    );

    // 5. ส่งกลับ token + ข้อมูล user (ไม่ส่ง password)
    return {
        token,
        user: {
            id: user.id,
            email: user.email,
            role: user.role
        }
    };
};

const verifyEmail = ({ email, code }) => emailVerificationService.verify(email, code);

const resendVerification = ({ email }) => emailVerificationService.resend(email);

const forgotPassword = ({ email }) => passwordResetService.requestReset(email);

const resetPassword = ({ email, code, password }) => passwordResetService.resetPassword(email, code, password);

module.exports = {
    getAllUsers,
    getUserById,
    getMyProfile,
    updateMyProfile,
    updateMyAvatar,
    removeMyAvatar,
    getPublicProfile,
    createUser,
    loginUser,
    verifyEmail,
    resendVerification,
    forgotPassword,
    resetPassword
};
