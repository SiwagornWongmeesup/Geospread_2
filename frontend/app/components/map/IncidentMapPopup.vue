<script setup>
import { computed } from "vue";
import StatusBadge from "~/components/common/StatusBadge.vue";
import TrustBadge from "~/components/common/TrustBadge.vue";
import { formatRelativeTime, getReportStatusTone } from "~/composables/useHomeDashboard";
import { getTrustLevelLabels } from "~/utils/trustLevel";

const props = defineProps({
  incident: { type: Object, required: true },
  incidentDetail: { type: Object, default: null },
  // ฟังก์ชันจาก usePlaceNames ที่ MapboxMap ส่งมาให้ ใช้หาชื่อสถานที่ของหมุด
  getPlaceLabel: { type: Function, default: null },
  // true = แสดงอยู่ใน bottom sheet บนมือถือ (กว้างเต็มจอ แทนกล่อง popup)
  inSheet: { type: Boolean, default: false },
  // ฟังก์ชันแปลภาษา: popup ถูก mount ด้วย createApp แยกจาก Nuxt จึงเรียก useLocale เองไม่ได้
  t: { type: Function, required: true },
  // id ของผู้ใช้ที่ล็อกอินอยู่ ใช้เช็กว่าแสดงปุ่มแก้ไขในรายงานของตัวเองได้ไหม
  currentUserId: { type: [Number, String], default: null },
});
const t = (...args) => props.t(...args);

// ป้ายระดับคะแนนความน่าเชื่อถือที่แปลแล้ว ส่งต่อให้ TrustBadge
const trustLevels = computed(() => getTrustLevelLabels(t));

// ชื่อสถานที่ของหมุดนี้ พอ Mapbox ส่งชื่อมา ค่านี้จะเปลี่ยนเองอัตโนมัติ
const placeLabel = computed(() => {
  if (!props.getPlaceLabel) {
    return t("place.reportedArea");
  }
  return props.getPlaceLabel(props.incident);
});

const emit = defineEmits(["close", "open-report", "open-profile", "edit-report"]);

const openReport = (report) => {
  // ID ของกลุ่ม Marker
  const incidentId = props.incident.incidentId;
  // ID ของรายงานคนนั้น
  const reportId = report.report_id;
  // ส่งข้อมูลไปให้หน้าอื่นใช้งาน
  emit("open-report", {
    incidentId,
    reportId,
  });
};

const openProfile = (userId) => {
  if (!userId) {
    return;
  }
  emit("open-profile", userId);
};

const editReport = (reportId) => {
  if (!reportId) {
    return;
  }
  emit("edit-report", reportId);
};

// เจ้าของรายงานแก้หรือถอนรายงานของตัวเองได้เฉพาะตอนยังรอตรวจสอบ
const canEditReport = (report) => {
  if (props.currentUserId === null || props.currentUserId === undefined) {
    return false;
  }
  if (!report.reporter_id || report.report_status !== "pending") {
    return false;
  }
  return Number(report.reporter_id) === Number(props.currentUserId);
};

const isPendingReport = computed(() => props.incident.kind === "pending_report");

const reports = computed(() => {
  // รายงานที่ยังไม่ระบุประเภทไม่มีเหตุการณ์แม่ จึงใช้ข้อมูลจากหมุดแสดงเป็นการ์ดเดียวกัน
  if (isPendingReport.value) {
    return [{
      report_id: props.incident.reportId,
      description: props.incident.description,
      report_status: "pending",
      created_at: props.incident.occurredAt,
      reporter_id: props.incident.reporterId ?? null,
      reporter_name: props.incident.reporterName,
      reporter_trust_score: props.incident.reporterTrustScore ?? null,
      image_count: props.incident.imageCount,
    }];
  }

  const reportList = props.incidentDetail?.reports;
  if (!Array.isArray(reportList)) return [];

  return [...reportList].sort((firstReport, secondReport) => {
    return new Date(secondReport.created_at) - new Date(firstReport.created_at);
  });
});

const reportCount = computed(() => {
  const countFromDetail = Number(props.incidentDetail?.incident?.report_count);
  if (Number.isFinite(countFromDetail) && countFromDetail > 0) {
    return countFromDetail;
  }

  return reports.value.length || Number(props.incident?.reportCount) || 1;
});

const getReporterInitial = (reporterName) => {
  const name = String(reporterName || "").trim();
  return name ? name.slice(0, 1).toUpperCase() : "?";
};

const getRelativeTime = (createdAt) => formatRelativeTime(createdAt, t);

const getImageLabel = (imageCount) => t("units.photos", { count: Number(imageCount) || 0 });

const getTrustTitle = (score) => {
  return t("trustBadge.title", { score: Math.round(Number(score)) });
};

const hasTrustScore = (report) => {
  return report.reporter_trust_score !== null && report.reporter_trust_score !== undefined;
};

const incidentSummary = (incident) => {
  return (
    String(incident?.description || "").trim() || t("incident.noDetails")
  );
};
</script>

<template>
  <div
    class="incident-map-popup"
    :class="{ 'incident-map-popup--sheet': props.inSheet }"
    aria-live="polite"
  >
    <header class="incident-map-popup__header">
      <div class="incident-map-popup__group-title">
        <img :src="props.incident.iconUrl || '/icons/Alert.svg'" alt="" />
        <div>
          <h2>{{ t("popup.groupTitle", { category: props.incident.category || t("incident.generic") }) }}</h2>
          <p>{{ t("popup.reportsInArea", { count: reportCount }) }}</p>
        </div>
      </div>

      <button
        class="incident-map-popup__close"
        type="button"
        :aria-label="t('popup.close')"
        @click="$emit('close')"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m7 7 10 10M17 7 7 17" />
        </svg>
      </button>
    </header>

    <section
      class="incident-map-popup__context"
      :aria-label="t('popup.areaInfo')"
    >
      <p>
        <img src="/icons/Location.svg" alt="" aria-hidden="true" />
        {{ placeLabel }}
      </p>
      <!-- แสดงระยะทางเฉพาะเมื่อรู้ตำแหน่งผู้ใช้แล้ว -->
      <p
        v-if="props.incident.distanceFromUserLabel"
        class="incident-map-popup__distance"
      >
        {{ props.incident.distanceFromUserLabel }}
      </p>
    </section>

    <section
      v-if="props.incident.kind === 'incident' || isPendingReport"
      class="incident-map-popup__reports"
      :aria-label="t('popup.reportsInGroup')"
    >
      <span v-if="!isPendingReport" class="incident-map-popup__reports-heading">{{ t("popup.latestFirst") }}</span>

      <p v-if="!reports.length" class="incident-map-popup__loading">
        {{ t("popup.loadingReports") }}
      </p>

      <div
        v-for="report in reports"
        :key="report.report_id"
        class="incident-map-popup__report"
      >
        <div class="incident-map-popup__avatar" aria-hidden="true">
          <img
            v-if="report.reporter_profile"
            :src="report.reporter_profile"
            alt=""
          />
          <span v-else>{{ getReporterInitial(report.reporter_name) }}</span>
        </div>

        <div class="incident-map-popup__report-content">
          <div class="incident-map-popup__report-meta">
            <div class="incident-map-popup__reporter-block">
              <p>
                <button
                  v-if="report.reporter_id"
                  type="button"
                  class="incident-map-popup__reporter-link"
                  @click="openProfile(report.reporter_id)"
                >
                  {{ report.reporter_name || t("common.unknownName") }}
                </button>
                <strong v-else>{{ report.reporter_name || t("common.unknownName") }}</strong>
                <span aria-hidden="true">·</span>
                {{ getRelativeTime(report.created_at) }}
              </p>
              <TrustBadge
                v-if="hasTrustScore(report)"
                :score="Number(report.reporter_trust_score)"
                :levels="trustLevels"
                :title="getTrustTitle(report.reporter_trust_score)"
              />
            </div>
            <StatusBadge
              :tone="getReportStatusTone(report.report_status)"
              :label="t(`status.${getReportStatusTone(report.report_status)}`)"
            />
          </div>

          <p class="incident-map-popup__report-description">
            {{ report.description || t("incident.noDetails") }}
          </p>
          <div class="incident-map-popup__report-footer">
            <div
              v-if="Number(report.image_count) > 0"
              class="incident-map-popup__report-media"
            >
              <img src="/icons/Photo.svg" alt="" aria-hidden="true" />
              {{ getImageLabel(report.image_count) }}
            </div>
            <div class="incident-map-popup__report-actions">
              <button
                v-if="canEditReport(report)"
                class="incident-map-popup__report-edit"
                type="button"
                @click="editReport(report.report_id)"
              >
                {{ isPendingReport ? t("postActions.editOrDelete") : t("postActions.edit") }}
              </button>
              <button
                v-if="!isPendingReport"
                class="incident-map-popup__report-link"
                type="button"
                @click="openReport(report)"
              >
                {{ t("popup.moreDetails") }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section v-else class="incident-map-popup__single-report">
      <p>{{ incidentSummary(props.incident) }}</p>
    </section>
  </div>
</template>

<style scoped>
.incident-map-popup {
  width: min(360px, calc(100vw - 32px));
  max-height: min(560px, calc(100dvh - 96px));
  overflow: hidden;
  color: #102968;
  font-family: inherit;
}

.incident-map-popup__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.incident-map-popup__group-title {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}

.incident-map-popup__group-title > img {
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  object-fit: contain;
}
.incident-map-popup__group-title h2 {
  margin: 0;
  overflow: hidden;
  color: #123b78;
  font-size: 18px;
  font-weight: 800;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.incident-map-popup__group-title p {
  margin: 3px 0 0;
  color: #6480a8;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.3;
}

.incident-map-popup__close {
  display: grid;
  width: 40px;
  height: 40px;
  flex: 0 0 auto;
  padding: 0;
  place-items: center;
  border: 0;
  border-radius: 12px;
  background: #f1f6fc;
  color: #58719a;
  cursor: pointer;
}

.incident-map-popup__close:hover {
  background: #e2efff;
  color: #1d63c9;
}
.incident-map-popup__close:focus-visible {
  outline: 3px solid rgb(37 99 235 / 35%);
  outline-offset: 2px;
}
.incident-map-popup__close svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 2;
}

.incident-map-popup__context {
  display: grid;
  gap: 4px;
  margin-top: 14px;
  padding: 12px 0 14px;
  border-bottom: 1px solid #dce8f6;
}

.incident-map-popup__context p {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  color: #426b9f;
  font-size: 14px;
  font-weight: 750;
  line-height: 1.35;
}
.incident-map-popup__context img {
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
  object-fit: contain;
}
.incident-map-popup__context .incident-map-popup__distance {
  padding-left: 25px;
  color: #5c7da9;
}

.incident-map-popup__reports {
  max-height: 340px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: #b7cbe4 transparent;
}
.incident-map-popup__reports-heading {
  display: block;
  padding: 12px 0 8px;
  color: #6a84a6;
  font-size: 12px;
  font-weight: 750;
  text-align: right;
}
.incident-map-popup__loading {
  margin: 0;
  padding: 18px 0;
  color: #6b82a3;
  font-size: 14px;
  text-align: center;
}

.incident-map-popup__report {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 10px;
  padding: 13px 0;
  border-top: 1px solid #e1ebf7;
}
.incident-map-popup__avatar {
  display: grid;
  width: 40px;
  height: 40px;
  overflow: hidden;
  place-items: center;
  border-radius: 50%;
  background: #dcecff;
  color: #1e5cae;
  font-size: 15px;
  font-weight: 800;
}
.incident-map-popup__avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.incident-map-popup__report-content {
  min-width: 0;
}
.incident-map-popup__report-meta {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.incident-map-popup__reporter-block {
  display: grid;
  min-width: 0;
  gap: 2px;
}
.incident-map-popup__report-meta p {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  color: #6681a6;
  font-size: 13px;
  font-weight: 650;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.incident-map-popup__report-meta strong {
  color: #163c77;
  font-weight: 800;
}
.incident-map-popup__reporter-link {
  padding: 0;
  border: 0;
  background: transparent;
  color: #163c77;
  cursor: pointer;
  font: inherit;
  font-weight: 800;
  text-decoration: underline;
  text-decoration-color: rgb(22 60 119 / 35%);
  text-underline-offset: 2px;
}
.incident-map-popup__reporter-link:hover,
.incident-map-popup__reporter-link:focus-visible {
  color: #1d63c9;
  text-decoration-color: currentColor;
  outline: none;
}
.incident-map-popup__report-meta p span {
  padding: 0 2px;
  color: #a4b4c8;
}
.incident-map-popup__report-description {
  display: -webkit-box;
  margin: 5px 0 0;
  overflow: hidden;
  color: #214878;
  font-size: 14px;
  font-weight: 750;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.incident-map-popup__report-footer {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 24px;
  margin-top: 6px;
}
.incident-map-popup__report-media {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 0;
  color: #5275a2;
  font-size: 13px;
  font-weight: 750;
  line-height: 1.25;
}
.incident-map-popup__report-media img {
  width: 17px;
  height: 17px;
  object-fit: contain;
}
.incident-map-popup__report-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;
}
.incident-map-popup__report-edit {
  padding: 3px 0;
  border: 0;
  background: transparent;
  color: #426b9f;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  font-weight: 750;
  line-height: 1.25;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.incident-map-popup__report-edit:hover,
.incident-map-popup__report-edit:focus-visible {
  color: #163c77;
  outline: none;
}
.incident-map-popup__report-link {
  padding: 3px 0;
  border: 0;
  background: transparent;
  color: #2378df;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  font-weight: 800;
  line-height: 1.25;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.incident-map-popup__single-report {
  margin-top: 14px;
  color: #527198;
  font-size: 14px;
  font-weight: 650;
  line-height: 1.45;
}
.incident-map-popup__single-report p {
  margin: 0;
}

/* แบบ bottom sheet: กว้างเต็ม sheet และให้รายการรายงานเลื่อนได้ในความสูงที่เหลือ */
.incident-map-popup--sheet {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: none;
  height: 100%;
}
.incident-map-popup--sheet .incident-map-popup__reports {
  flex: 1;
  min-height: 0;
  max-height: none;
}

@media (max-width: 420px) {
  .incident-map-popup:not(.incident-map-popup--sheet) {
    width: calc(100vw - 36px);
    max-height: min(520px, calc(100dvh - 80px));
  }
  .incident-map-popup__reports {
    max-height: 300px;
  }
  .incident-map-popup__group-title h2 {
    font-size: 17px;
  }
}
</style>
