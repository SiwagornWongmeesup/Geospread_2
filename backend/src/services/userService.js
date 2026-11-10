const userRepository = require('../repositories/userRepository');
const trustScoreRepository = require('../repositories/trustScoreRepository');
const incidentMediaService = require('./incidentMediaService');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const AppError = require('../utils/AppError');
const emailVerificationService = require('./emailVerificationService');
const passwordResetService = require('./passwordResetService');

const getAllUsers = async () => {
    // คำนวณคะแนนความน่าเชื่อถือใหม่ทุกคนก่อน หน้าแอดมินจะได้เห็นค่าล่าสุด
    // (สถานะรายงานเหตุเปลี่ยนได้หลายทาง ทั้งระบบรวมเหตุอัตโนมัติและแอดมิน จึงคำนวณตอนอ่านแทน)
    await trustScoreRepository.refreshAllTrustScores();
    const users = await userRepository.getAllUsers();

    // สามารถใส่ Logic อื่นๆ เพิ่มเติมตรงนี้ก่อนส่งกลับไปยัง Controller

    return users;
};

// โปรไฟล์ของผู้ใช้ที่ล็อกอินอยู่ (id มาจาก token ไม่ได้มาจาก URL)
// คะแนนความน่าเชื่อถือคำนวณใหม่จากประวัติจริงทุกครั้งที่เปิดโปรไฟล์ พร้อมที่มาของคะแนน
const getMyProfile = async (userId) => {
    await trustScoreRepository.refreshTrustScore(userId);
    const profile = await userRepository.getProfileById(userId);
    if (!profile) {
        throw new AppError('ไม่เจอผู้ใช้งาน', 404);
    }
    const trustBreakdown = await trustScoreRepository.getTrustBreakdown(userId);
    return { ...profile, trust_breakdown: trustBreakdown };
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

// เปลี่ยนรูปโปรไฟล์: อัปโหลดรูปใหม่ขึ้น Cloudinary บันทึก URL ลง tb_users.profile แล้วลบรูปเก่าทิ้ง
const updateMyAvatar = async (userId, file) => {
    const oldAvatarUrl = await userRepository.getAvatarUrl(userId);
    const uploaded = await incidentMediaService.uploadAvatarImage(file);

    try {
        const updated = await userRepository.updateAvatarUrl(userId, uploaded.media_url);
        if (!updated) {
            throw new AppError('ไม่เจอผู้ใช้งาน', 404);
        }
    } catch (error) {
        // บันทึกไม่สำเร็จ: ลบรูปที่เพิ่งอัปโหลด จะได้ไม่ค้างบน Cloudinary
        await incidentMediaService.deleteAvatarByUrl(uploaded.media_url).catch(() => {});
        throw error;
    }

    await removeOldAvatar(oldAvatarUrl);
    return getMyProfile(userId);
};

// ลบรูปโปรไฟล์: กลับไปใช้ตัวอักษรแรกของชื่อแทน
const removeMyAvatar = async (userId) => {
    const oldAvatarUrl = await userRepository.getAvatarUrl(userId);
    const updated = await userRepository.updateAvatarUrl(userId, null);
    if (!updated) {
        throw new AppError('ไม่เจอผู้ใช้งาน', 404);
    }
    await removeOldAvatar(oldAvatarUrl);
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
    createUser,
    loginUser,
    verifyEmail,
    resendVerification,
    forgotPassword,
    resetPassword
};
