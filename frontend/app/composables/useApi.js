// composables/useApi.js
// -------------------------------------------------------------------------
// ตัวกลางเรียก Backend API ของ GeoSpread
// รวมการอ่าน apiBase และการแนบ Authorization: Bearer <token> ไว้จุดเดียว
// -------------------------------------------------------------------------

export const useApi = () => {
  const config = useRuntimeConfig()
  const apiBase = config.public.apiBase || 'http://localhost:5000'
  const { getToken } = useAuth()

  // เรียก API แบบทั่วไป (ไม่บังคับแนบ token)
  const request = (path, options = {}) => {
    return $fetch(`${apiBase}${path}`, options)
  }

  // เรียก API ที่ต้องยืนยันตัวตนด้วย Bearer token
  // ถ้าส่ง requireToken: true แล้วไม่มี token จะ throw error ทันทีโดยไม่ยิง request เปล่า
  const authRequest = (path, options = {}) => {
    const { requireToken = false, missingTokenMessage = 'กรุณาเข้าสู่ระบบก่อน', headers = {}, ...fetchOptions } = options
    const token = getToken()

    if (requireToken && !token) {
      const error = new Error(missingTokenMessage)
      error.isMissingToken = true
      throw error
    }

    const requestHeaders = { ...headers }
    if (token) {
      requestHeaders.Authorization = `Bearer ${token}`
    }

    return $fetch(`${apiBase}${path}`, {
      ...fetchOptions,
      headers: requestHeaders,
    })
  }

  return {
    apiBase,
    request,
    authRequest,
  }
}
