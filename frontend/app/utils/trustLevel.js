// ระดับความน่าเชื่อถือจากคะแนน 0–100 (คะแนนเริ่มที่ 0 แล้วได้จากสิ่งที่ทำจริง)
// ใช้ร่วมกันในหน้าโปรไฟล์ และรายการข้อเสนอที่ผู้ขอเห็น
//   0–19  = ผู้ใช้ใหม่ (new)
//   20–49 = เริ่มน่าเชื่อถือ (building)
//   50+   = น่าเชื่อถือ (trusted)
export const TRUST_LEVEL_STEPS = { building: 20, trusted: 50 }

export const getTrustLevelKey = (score) => {
  const value = Number(score) || 0
  if (value >= TRUST_LEVEL_STEPS.trusted) {
    return 'trusted'
  }
  if (value >= TRUST_LEVEL_STEPS.building) {
    return 'building'
  }
  return 'new'
}
