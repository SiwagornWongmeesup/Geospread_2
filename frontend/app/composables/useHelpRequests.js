// composables/useHelpRequests.js
// -------------------------------------------------------------------------
// รวมการเรียก API ของฟีเจอร์ขอความช่วยเหลือ (Help Requests)
// เพื่อไม่ให้ component ยิง $fetch เองโดยตรง
// -------------------------------------------------------------------------

export const useHelpRequests = () => {
  const { authRequest } = useApi()

  // ดึงคำขอของฉันและข้อเสนอที่ฉันส่งไป (หน้าโปรไฟล์)
  const fetchMyHelp = async () => {
    const response = await authRequest('/help-requests/mine')
    return response.data
  }

  // สร้างคำขอความช่วยเหลือใหม่ (รองรับ FormData ที่มีไฟล์รูป)
  const createHelpRequest = async (formData) => {
    const response = await authRequest('/help-requests', {
      method: 'POST',
      body: formData,
    })
    return response.data
  }

  // ตอบข้อเสนอช่วยเหลือ (accept | decline | withdraw)
  const respondToHelpOffer = async ({ helpRequestId, offerId, action, sharePhone = false, shareLine = false }) => {
    const body = { action }
    if (action === 'accept') {
      body.share_phone = sharePhone
      body.share_line = shareLine
    }
    const response = await authRequest(`/help-requests/${helpRequestId}/offers/${offerId}`, {
      method: 'PATCH',
      body,
    })
    return response.data
  }

  // เปลี่ยนสถานะคำขอ (resolve | cancel | release_helper)
  const updateHelpRequestStatus = async ({ helpRequestId, action }) => {
    const response = await authRequest(`/help-requests/${helpRequestId}/status`, {
      method: 'PATCH',
      body: { action },
    })
    return response.data
  }

  // รายงานผู้ใช้ที่น่าสงสัยในคำขอความช่วยเหลือ
  const submitHelpUserReport = async ({ helpRequestId, offerId = null, reason, details = '' }) => {
    return authRequest(`/help-requests/${helpRequestId}/reports`, {
      method: 'POST',
      body: {
        offer_id: offerId,
        reason,
        details: details.trim(),
      },
    })
  }

  return {
    fetchMyHelp,
    createHelpRequest,
    respondToHelpOffer,
    updateHelpRequestStatus,
    submitHelpUserReport,
  }
}
