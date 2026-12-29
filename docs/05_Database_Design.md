# 05 — การออกแบบฐานข้อมูล (Database Design)

> **วัตถุประสงค์ของเอกสาร:** อธิบายกลยุทธ์การจัดการฐานข้อมูล โครงสร้าง Schema รูปแบบข้อมูลเชิงพื้นที่ (Geospatial) และเอนทิตีต่างๆ (Entities) ที่ใช้ในระบบ GeoSpread

---

## สารบัญ

1. [ข้อมูลทั่วไป (Database Stack)](#1-ข้อมูลทั่วไป-database-stack)
2. [แนวทางการออกแบบ (Design Principles)](#2-แนวทางการออกแบบ-design-principles)
3. [ข้อมูลเชิงพื้นที่ (Geospatial Strategy)](#3-ข้อมูลเชิงพื้นที่-geospatial-strategy)
4. [เอนทิตีหลัก (Core Entities)](#4-เอนทิตีหลัก-core-entities)
5. [แนวทางการปรับแก้โครงสร้างฐานข้อมูล (Schema Modification & Migration)](#5-แนวทางการปรับแก้โครงสร้างฐานข้อมูล-schema-modification--migration)

---

## 1. ข้อมูลทั่วไป (Database Stack)

- **ฐานข้อมูล:** PostgreSQL (ใช้ Supabase หรือ Neon)
- **ส่วนขยาย (Extension):** PostGIS
- **Query:** ใช้ Raw SQL ผ่านไลบรารี `pg` ทั้งหมด
- **การ Migration:** ใช้สคริปต์ `schema.sql` เป็นศูนย์กลางความจริง (Source of Truth)

## 2. แนวทางการออกแบบ (Design Principles)

- ต้องใช้ข้อมูลแบบ **Normalized** หลีกเลี่ยงการเก็บข้อมูลซ้ำซ้อน
- **PostGIS First:** ฟิลด์สถานที่ทั้งหมด (Location) ต้องถูกเก็บเป็น `GEOMETRY(Point, 4326)` เสมอ

## 3. ข้อมูลเชิงพื้นที่ (Geospatial Strategy)

- ค้นหารัศมีด้วย `ST_DWithin()`
- จัดเก็บพิกัด: `ST_SetSRID(ST_MakePoint(lng, lat), 4326)`
- การดึงข้อมูลออกมาใช้: `ST_AsGeoJSON(location)`

## 4. เอนทิตีหลัก (Core Entities)

อิงตามข้อมูลจาก DOCX ระบบจะประกอบด้วยเอนทิตีหลักๆ ดังนี้:

| เอนทิตี (Entity) | ชื่อตาราง (Table Name) | คำอธิบาย |
|--------|-------------|-------------|
| **User** | `tb_users` | ผู้ใช้งานระบบ (id, email, password, name, lastname, profile, phone, line_id, instagram, role, trust_score (0–100 เริ่มที่ 0 คำนวณจากประวัติจริง ดู docs/06 หัวข้อคะแนนความน่าเชื่อถือ — migration: `backend/db/migrations/013_trust_score.js`), created_at, updated_at, last_login_at) — `line_id` VARCHAR(20) และ `instagram` VARCHAR(30) เป็นช่องติดต่อที่ผู้ใช้กรอกเองในหน้าโปรไฟล์ ไม่บังคับ (migration: `backend/db/migrations/010_profile_contacts.js`) |
| **IncidentCategory** | `tb_incident_categories` | หมวดใหญ่สำหรับจัดกลุ่ม Type (code, name, icon, active, sort order) |
| **IncidentType** | `tb_incident_types` | Type มาตรฐานที่กำหนด icon, marker color, display mode และ default radius |
| **IncidentKeyword** | `tb_incident_keywords` | Keyword ที่เสนอ Type จากข้อความของผู้ใช้ |
| **IncidentReport** | `tb_incident_reports` | ข้อมูลดิบที่ผู้ใช้ส่ง พร้อม Type ที่เลือก/ระบบเสนอ, PostGIS location และสถานะ Report (`pending` / `verified` / `rejected` / `withdrawn`) — `withdrawn` = เจ้าของถอน (ซ่อน เก็บประวัติไว้) บันทึก `withdrawn_at` ส่วน `edited_at` = เจ้าของแก้ไขล่าสุด (migration: `backend/db/migrations/014_post_edit_delete.js`) |
| **IncidentMedia** | `tb_incident_media` | รูปภาพหรือวิดีโอหลายไฟล์ของ IncidentReport |
| **Incident** | `tb_incidents` | เหตุการณ์หลักที่รวม Report หนึ่งรายการหรือหลายรายการ พร้อม severity, credibility, verification และสถานะเหตุ |
| **HelpRequest** | `tb_help_requests` | คำขอความช่วยเหลือที่ระบุพิกัด (id, user_id, help_type, description, people_count, help_location, request_status, accepted_by, accepted_at, resolved_at, cancelled_at, share_phone, share_line, expires_at) — สถานะ: `pending` → `accepted` → `resolved` หรือ `cancelled` / หมดเวลา ถ้าผู้ช่วยถอนตัวหรือผู้ขอปลดผู้ช่วย จะกลับเป็น `pending` และต่ออายุ 24 ชม. เจ้าของลบคำขอ = `deleted` (ซ่อน เก็บประวัติไว้ บันทึก `deleted_at`) ส่วน `edited_at` = เจ้าของแก้ไขล่าสุด (migration: `backend/db/migrations/014_post_edit_delete.js`) `share_phone` / `share_line` คือช่องทางในโปรไฟล์ที่ผู้ขอเลือกแชร์ให้ผู้ช่วยตอนรับข้อเสนอ — migration: `backend/db/migrations/012_help_lifecycle.js` |
| **HelpRequestMedia** | `tb_help_request_media` | รูปที่แนบกับคำขอความช่วยเหลือ (media_id, help_request_id, media_type = 'image', media_url, created_at) โครงเดียวกับ `tb_incident_media` |
| **HelpOffer** | `tb_help_offers` | ข้อเสนอช่วยเหลือ (offer_id, help_request_id, helper_id, message ≤ 500 ตัว, offer_status = pending / accepted / declined / withdrawn / released, created_at, updated_at) 1 คนเสนอได้ครั้งเดียวต่อคำขอ (`UNIQUE (help_request_id, helper_id)`) ถอนตัว (`withdrawn`) หรือถูกปลด (`released`) แล้วก็เสนอซ้ำไม่ได้ เมื่อเจ้าของรับข้อเสนอ คำขอจะเป็น `accepted` และบันทึก `accepted_by` — migration: `backend/db/migrations/011_help_offers_and_media.js`, `backend/db/migrations/012_help_lifecycle.js` |
| **UserReport** | `tb_user_reports` | รายงานผู้ใช้ที่น่าสงสัยจากคำขอความช่วยเหลือ (report_id, reporter_id, reported_user_id, help_request_id, reason = asked_money / no_show / fake_request / harassment / other, details ≤ 500 ตัว, report_status = open / confirmed (แอดมินยืนยันว่าผิดจริง หักคะแนนผู้ถูกรายงาน 20) / dismissed, created_at) รายงานคนเดิมในคำขอเดิมได้ครั้งเดียว — migration: `backend/db/migrations/012_help_lifecycle.js`, `backend/db/migrations/013_trust_score.js` |
| **Event** | `tb_events` | ศูนย์กลางเหตุการณ์ใหญ่ (รวบรวมหลาย Incident) (id, category, severity, status) |
| **EventIncident** | `tb_event_incidents` | ตารางเชื่อม (Join table) ผูก Incident ย่อยเข้ากับ Event ใหญ่ |
| **ChatMessage** | `tb_chat_messages` | ข้อความใน Event Room (id, event_id, user_id, message, created_at) |
| **FollowedArea** | `tb_followed_areas` | พื้นที่ หรือ Event ที่ผู้ใช้กดติดตาม (id, user_id, event_id, geometry) |
| **Notification** | `tb_notifications` | แจ้งเตือนของผู้ใช้ (id, user_id, type, message, read_at) |

---

## 5. แนวทางการปรับแก้โครงสร้างฐานข้อมูล (Schema Modification & Migration)

เมื่อต้องการเพิ่มคอลัมน์ (Column) หรือแก้ไขโครงสร้างตารางเดิมในระบบที่มีข้อมูลอยู่แล้ว **ห้ามลบตารางทิ้ง (`DROP TABLE`)** ให้ใช้แนวทางดังต่อไปนี้:

### 5.1 การเขียนคำสั่ง SQL (`ALTER TABLE`)

ใช้คำสั่ง `ALTER TABLE` พร้อมเงื่อนไข `IF NOT EXISTS` เพื่อป้องกันข้อผิดพลาด:

```sql
-- ตัวอย่าง: เพิ่มคอลัมน์ในตาราง users โดยไม่ลบตารางและไม่กระทบข้อมูลเดิม
ALTER TABLE users 
ADD COLUMN IF NOT EXISTS phone VARCHAR(20),
ADD COLUMN IF NOT EXISTS profile TEXT;
```

### 5.2 การสร้างไฟล์ Script และวิธีรัน (Migration Runner)

ไฟล์ Migration ย่อยทั้งหมดเก็บเรียงตามลำดับเลขใน `backend/db/migrations/` (เช่น `001_simplified_incident_reporting.js` … `014_post_edit_delete.js`) และรันผ่านตัวรันหลัก `backend/db/migrate.js` ซึ่งจะบันทึกประวัติไฟล์ที่รันแล้วลงตาราง `schema_migrations` เพื่อไม่ให้รันซ้ำหรือพลาดลำดับ

1. **เพิ่มไฟล์ Migration ใหม่:** สร้างไฟล์ใน `backend/db/migrations/` โดยตั้งชื่อต่อเลขลำดับล่าสุด เช่น `015_add_feature_column.js` (เชื่อมต่อฐานข้อมูลผ่าน `require('../db')`)
2. **คำสั่งสำหรับรัน (ปรับ `schema.sql` และรันเฉพาะ migration ที่ยังไม่เคยรัน):**
   ```bash
   cd backend
   npm run migrate
   ```

### 5.3 ข้อตกลงที่ต้องทำควบคู่กัน (Checklist)

* [ ] รันคำสั่ง `ALTER TABLE` เพื่ออัปเดต Database จริง
* [ ] อัปเดตไฟล์ `backend/db/schema.sql` ให้มีฟิลด์ใหม่ (รักษา Source of Truth)
* [ ] อัปเดตเอกสาร `docs/05_Database_Design.md` ในตาราง Core Entities ให้มีฟิลด์ใหม่ตรงกัน
