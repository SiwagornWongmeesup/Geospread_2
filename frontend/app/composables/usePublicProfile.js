// composables/usePublicProfile.js
// -------------------------------------------------------------------------
// โหลดข้อมูลโปรไฟล์สาธารณะของผู้ใช้จาก GET /users/:id/public
// -------------------------------------------------------------------------

export const usePublicProfile = () => {
  const { request } = useApi()

  const fetchPublicProfile = async (userId) => {
    const response = await request(`/users/${userId}/public`)
    return response.data
  }

  return {
    fetchPublicProfile,
  }
}
