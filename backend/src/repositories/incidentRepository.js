// จุดรวม (Facade) ของ Incident Repositories ที่แยกตามหน้าที่แล้ว
// - incidentCatalogRepository: หมวดหมู่ ประเภท และคำสำคัญแนะนำประเภท
// - incidentPublicRepository: แผนที่สาธารณะ หน้ารายละเอียด และการแจ้งเท็จ
// - incidentMergeRepository: สร้างรายงาน จับคู่รวมอัตโนมัติ และจัดการไฟล์แนบ
// - adminReviewRepository: คิวตรวจและการตัดสินใจของแอดมิน
const incidentCatalogRepository = require('./incidentCatalogRepository');
const incidentPublicRepository = require('./incidentPublicRepository');
const incidentMergeRepository = require('./incidentMergeRepository');
const adminReviewRepository = require('./adminReviewRepository');

module.exports = {
  ...incidentCatalogRepository,
  ...incidentPublicRepository,
  ...incidentMergeRepository,
  ...adminReviewRepository,
};
