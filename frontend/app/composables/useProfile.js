// composables/useProfile.js
// -------------------------------------------------------------------------
// ข้อมูลส่วนตัวของผู้ใช้ที่ล็อกอินอยู่ (หน้าโปรไฟล์)
// - ข้อมูลจริงมาจาก GET /users/me (ชื่อ อีเมล เบอร์ คะแนน สถานะอีเมล วันที่สมัคร จำนวนรายงาน)
// - กดบันทึก: ชื่อ นามสกุล เบอร์ LINE ID Instagram ส่งไปที่ PATCH /users/me (เก็บในฐานข้อมูล)
// - รูปโปรไฟล์: อัปโหลดไปที่ PUT /users/me/avatar (เก็บบน Cloudinary, URL อยู่ใน tb_users.profile)
//   ลบรูปด้วย DELETE /users/me/avatar
// - อีเมลแก้ที่นี่ไม่ได้ (ต้องมีขั้นยืนยันอีเมลใหม่ก่อน)
// -------------------------------------------------------------------------

// เดิมรูปโปรไฟล์เก็บใน localStorage (ยังไม่มี API) ตอนนี้ไม่ใช้แล้ว ลบทิ้ง จะได้ไม่เอารูปเก่ามาทับรูปจริง
const OLD_STORAGE_KEY = 'geospread-profile-edits'
const clearOldStoredEdits = () => {
  try {
    localStorage.removeItem(OLD_STORAGE_KEY)
  } catch {
    // เข้าถึง localStorage ไม่ได้ (เช่น โหมดไม่ระบุตัวตน) ไม่เป็นไร
  }
}

// แปลงข้อมูลเป็นรูปแบบที่หน้าจอใช้
// isLoaded = false คือยังมีแค่ข้อมูลจาก cookie (ยังไม่รู้คะแนน สถานะอีเมล จำนวนรายงาน) หน้าจอต้องไม่แสดงค่าพวกนั้น
const toProfile = (user, isLoaded) => {
  return {
    isLoaded,
    id: user.id,
    name: user.name ?? '',
    lastname: user.lastname ?? '',
    email: user.email ?? '',
    phone: user.phone ?? '',
    lineId: user.line_id ?? '',
    instagram: user.instagram ?? '',
    avatarUrl: user.profile ?? null,
    role: user.role ?? 'user',
    trustScore: user.trust_score ?? null,
    // ที่มาของคะแนน (จำนวนครั้งที่ช่วยสำเร็จ รายงานที่ยืนยัน ฯลฯ) จาก GET /users/me
    trustBreakdown: user.trust_breakdown ?? null,
    emailVerified: user.email_verified === true,
    createdAt: user.created_at ?? null,
    reports: {
      total: user.report_count ?? 0,
      verified: user.verified_report_count ?? 0,
      pending: user.pending_report_count ?? 0,
      rejected: user.rejected_report_count ?? 0,
    },
  }
}

export const useProfile = () => {
  const { authRequest } = useApi()
  const { getUser } = useAuth()
  const { t } = useLocale()
  const profile = useState('profile-data', () => null)
  const isLoadingProfile = useState('profile-loading', () => false)
  const isSaving = ref(false)

  // cookie user เก็บได้ 2 แบบ: { user: {...} } หรือ {...} ตรงๆ
  const cookieUser = () => {
    const saved = getUser()
    return saved?.user ?? saved ?? null
  }

  const loadProfile = async () => {
    const user = cookieUser()
    if (!user) {
      profile.value = null
      return
    }

    // ระหว่างรอ API แสดงเท่าที่รู้จาก cookie ก่อน (อีเมลและสิทธิ์)
    if (!profile.value) {
      profile.value = toProfile({ id: user.id, email: user.email, role: user.role, name: user.name }, false)
    }

    // ดึงข้อมูลจริงได้เฉพาะในเบราว์เซอร์ (ต้องใช้ token)
    if (!import.meta.client) {
      return
    }

    isLoadingProfile.value = true
    try {
      const response = await authRequest('/users/me')
      clearOldStoredEdits()
      profile.value = toProfile(response.data, true)
    } catch (error) {
      // โหลดไม่สำเร็จ: ยังแสดงข้อมูลจาก cookie ต่อ ไม่แต่งข้อมูลอื่นขึ้นมาเอง
      console.error('Unable to load profile', error)
    } finally {
      isLoadingProfile.value = false
    }
  }

  // ข้อความ error ตอนบันทึกไม่สำเร็จ (ว่าง = ไม่มี error)
  const saveError = ref('')

  // ข้อความ error จาก API: ถ้าข้อมูลไม่ผ่านการตรวจ ใช้ข้อความของช่องแรกที่ผิด
  const getSaveErrorMessage = (error) => {
    const fieldErrors = error?.data?.errors
    if (Array.isArray(fieldErrors) && fieldErrors.length > 0) {
      return fieldErrors[0].message
    }
    if (error?.statusCode === 401) {
      return t('profilePage.errors.sessionExpired')
    }
    // error อื่นจาก backend เช่น "รูปโปรไฟล์ต้องมีขนาดไม่เกิน 2 MB"
    if (error?.data?.message) {
      return error.data.message
    }
    return t('profilePage.errors.saveFailed')
  }

  // ช่องที่ฟอร์มไม่ได้ส่งมา (เช่น ผู้ใช้ทั่วไปไม่มีช่อง LINE/Instagram) ใช้ค่าเดิม จะได้ไม่ถูกลบทิ้ง
  const pickValue = (changes, field) => {
    if (field in changes) {
      return changes[field]
    }
    return profile.value[field]
  }

  // ส่งรูปโปรไฟล์ไป API (คืนคำตอบของ API หรือ null ถ้าไม่ได้เปลี่ยนรูป)
  const saveAvatar = async (changes) => {
    if (changes.avatarFile) {
      const formData = new FormData()
      formData.append('avatar', changes.avatarFile)
      return authRequest('/users/me/avatar', { method: 'PUT', body: formData })
    }
    const hadAvatar = Boolean(profile.value?.avatarUrl)
    if ('avatarUrl' in changes && !changes.avatarUrl && hadAvatar) {
      return authRequest('/users/me/avatar', { method: 'DELETE' })
    }
    return null
  }

  // changes: ช่องจากฟอร์มแก้ไข คืน true ถ้าบันทึกสำเร็จ
  const saveProfile = async (changes) => {
    isSaving.value = true
    saveError.value = ''
    try {
      const body = {
        name: pickValue(changes, 'name'),
        lastname: pickValue(changes, 'lastname'),
        phone: pickValue(changes, 'phone'),
        line_id: pickValue(changes, 'lineId'),
        instagram: pickValue(changes, 'instagram'),
      }
      const response = await authRequest('/users/me', {
        method: 'PATCH',
        body,
      })

      // อัปเดตข้อมูลข้อความลงหน้าจอก่อน เผื่อขั้นตอนอัปโหลด/ลบรูปล้มเหลว ข้อมูลที่บันทึกแล้วจะได้ไม่ค้างเป็นค่าเก่า
      profile.value = toProfile(response.data, true)

      // รูปโปรไฟล์: เลือกรูปใหม่ = อัปโหลด, กดลบรูป = ลบ, ไม่ได้แตะ = ไม่ต้องทำอะไร
      const avatarResponse = await saveAvatar(changes)
      if (avatarResponse) {
        profile.value = toProfile(avatarResponse.data, true)
      }
      return true
    } catch (error) {
      console.error('Unable to save profile', error)
      saveError.value = getSaveErrorMessage(error)
      return false
    } finally {
      isSaving.value = false
    }
  }

  return { profile, isLoadingProfile, isSaving, saveError, loadProfile, saveProfile }
}
