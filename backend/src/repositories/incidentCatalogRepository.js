// Repository สำหรับหมวดหมู่ ประเภทเหตุการณ์ และคำสำคัญที่ใช้แนะนำประเภท
const db = require('../config/database');

// คืนประเภทที่มี keyword อยู่ในข้อความ โดยให้คำที่เฉพาะเจาะจงกว่ามาก่อน
const findSuggestedTypes = async (description, limit) => {
  const result = await db.query(
    `WITH matching_keywords AS (
            SELECT
                keyword.type_id,
                MAX(CHAR_LENGTH(keyword.keyword)) AS matched_keyword_length
            FROM tb_incident_keywords keyword
            WHERE keyword.is_active = TRUE
              AND POSITION(LOWER(keyword.keyword) IN LOWER($1)) > 0
            GROUP BY keyword.type_id
        )
        SELECT
            incident_type.type_id,
            incident_type.type_code,
            incident_type.type_name,
            incident_type.icon_name,
            incident_type.marker_color,
            incident_type.is_quick,
            incident_type.display_mode,
            incident_type.default_radius_m,
            category.category_id,
            category.category_code,
            category.category_name
        FROM matching_keywords
        JOIN tb_incident_types incident_type ON incident_type.type_id = matching_keywords.type_id
        JOIN tb_incident_categories category ON category.category_id = incident_type.category_id
        WHERE incident_type.is_active = TRUE
          AND category.is_active = TRUE
        ORDER BY matching_keywords.matched_keyword_length DESC, incident_type.sort_order, incident_type.type_id
        LIMIT $2`,
    [description, limit],
  );

  return result.rows;
};

const findActiveIncidentTypeById = async (typeId) => {
  const result = await db.query(
    `SELECT
            incident_type.type_id,
            incident_type.type_name,
            incident_type.display_mode,
            incident_type.default_radius_m
         FROM tb_incident_types incident_type
         JOIN tb_incident_categories category ON category.category_id = incident_type.category_id
         WHERE incident_type.type_id = $1
           AND incident_type.is_active = TRUE
           AND category.is_active = TRUE`,
    [typeId],
  );

  return result.rows[0] ?? null;
};

// catalog สำหรับหน้าเลือกประเภท: แหล่งข้อมูลเดียวคือ Category และ Type ที่ active ในฐานข้อมูล
const findActiveIncidentCatalogRows = async () => {
  const result = await db.query(
    `SELECT
            category.category_id,
            category.category_code,
            category.category_name,
            category.icon_name AS category_icon_name,
            category.sort_order AS category_sort_order,
            incident_type.type_id,
            incident_type.type_code,
            incident_type.type_name,
            incident_type.icon_name AS type_icon_name,
            incident_type.marker_color,
            incident_type.is_quick,
            incident_type.display_mode,
            incident_type.default_radius_m,
            incident_type.sort_order AS type_sort_order
        FROM tb_incident_categories category
        JOIN tb_incident_types incident_type ON incident_type.category_id = category.category_id
        WHERE category.is_active = TRUE
          AND incident_type.is_active = TRUE
        ORDER BY category.sort_order, category.category_id, incident_type.sort_order, incident_type.type_id`,
  );

  return result.rows;
};

// Cache สำหรับหน้า Report: Database ยังคงเป็นแหล่งข้อมูลจริง แต่ frontend ใช้ข้อมูลชุดนี้
// จับ keyword ในหน่วยความจำระหว่างผู้ใช้กำลังพิมพ์ได้โดยไม่ต้อง query ซ้ำ
const findActiveIncidentKeywordRows = async () => {
  const result = await db.query(
    `SELECT
            keyword.keyword,
            incident_type.type_id,
            incident_type.type_code,
            incident_type.type_name,
            incident_type.icon_name,
            incident_type.marker_color,
            incident_type.is_quick,
            incident_type.display_mode,
            incident_type.default_radius_m
         FROM tb_incident_keywords keyword
         JOIN tb_incident_types incident_type ON incident_type.type_id = keyword.type_id
         JOIN tb_incident_categories category ON category.category_id = incident_type.category_id
         WHERE keyword.is_active = TRUE
           AND incident_type.is_active = TRUE
           AND category.is_active = TRUE
         -- เรียงเหมือน findSuggestedTypes เพื่อให้ Warning ฝั่งหน้าและการตรวจ Conflict ฝั่ง server เห็น Type แรกตรงกัน
         ORDER BY CHAR_LENGTH(keyword.keyword) DESC, incident_type.sort_order, incident_type.type_id, keyword.keyword`,
  );

  return result.rows;
};

module.exports = {
  findSuggestedTypes,
  findActiveIncidentTypeById,
  findActiveIncidentCatalogRows,
  findActiveIncidentKeywordRows,
};
