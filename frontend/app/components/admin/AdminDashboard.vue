<script setup>
// ---------------------------------------------------------------------------
// แดชบอร์ดผู้ดูแลระบบ: แสดงเฉพาะข้อมูลจริง
// - ตัวเลขสรุป กราฟ และรายการล่าสุด มาจาก GET /admin/overview (ส่งมาจาก pages/admin/index.vue)
// - แผนที่ใช้ Mapbox และข้อมูลชุดเดียวกับหน้าแรกของผู้ใช้ (useHomeDashboard)
// ลำดับบนหน้า: งานที่ต้องทำก่อน (รายงานรอตรวจ) → แผนที่ + กราฟ → รายการล่าสุด
// ---------------------------------------------------------------------------
import AdminSummaryBanner from '~/components/admin/AdminSummaryBanner.vue'
import AdminLatestLists from '~/components/admin/AdminLatestLists.vue'
import MapboxMap from '~/components/map/MapboxMap.vue'
import MapGroupPanel from '~/components/map/MapGroupPanel.vue'
import { formatRelativeTime, openHelpRequestPage, openUserProfile, openReportEditor } from '~/composables/useHomeDashboard'
import { getIncidentIconUrl } from '~/composables/useIncidentIcon'
import { getHelpRequestIcon, getHelpRequestLabel } from '~/composables/useHelpRequestIcon'

// กราฟใช้ Unovis ซึ่งทำงานได้เฉพาะบนเบราว์เซอร์ จึงโหลดแบบ async และครอบด้วย <ClientOnly>
const IncidentTrendChart = defineAsyncComponent(() => import('~/components/admin/charts/IncidentTrendChart.vue'))
const IncidentTypeChart = defineAsyncComponent(() => import('~/components/admin/charts/IncidentTypeChart.vue'))

const props = defineProps({
  overview: { type: Object, default: null },
  isLoading: { type: Boolean, default: false },
  errorKey: { type: String, default: '' },
})

const emit = defineEmits(['retry'])

const { t, locale } = useLocale()
const summary = computed(() => props.overview?.summary ?? null)

// ---- กราฟรายงานรายวัน ----

const formatDayLabel = (isoDay, isLastDay) => {
  if (isLastDay) {
    return t('adminDashboard.today')
  }
  let dateLocale = 'th-TH'
  if (locale.value === 'en') {
    dateLocale = 'en-GB'
  }
  const date = new Date(`${isoDay}T12:00:00`)
  return new Intl.DateTimeFormat(dateLocale, { day: 'numeric', month: 'short' }).format(date)
}

const trendRows = computed(() => {
  const days = props.overview?.daily_reports ?? []
  return days.map((day, index) => {
    const isLastDay = index === days.length - 1
    return {
      label: formatDayLabel(day.day, isLastDay),
      verified: day.verified,
      pending: day.pending,
      rejected: day.rejected,
    }
  })
})

const trendConfig = computed(() => ({
  verified: { label: t('adminDashboard.keyVerified'), color: 'var(--gs-verified)' },
  pending: { label: t('adminDashboard.keyPending'), color: 'var(--gs-pending-mark)' },
  rejected: { label: t('adminDashboard.keyRejected'), color: 'var(--gs-line-strong)' },
}))

// ---- กราฟประเภทเหตุการณ์ ----

const typeColors = ['var(--gs-action)', 'var(--gs-help)', 'var(--gs-pending-mark)', 'var(--gs-verified)', '#7a6a99', 'var(--gs-line-strong)']

const typeRows = computed(() => {
  const types = props.overview?.reports_by_type ?? []

  let total = 0
  for (const type of types) {
    total = total + type.total
  }

  return types.map((type, index) => {
    let label = type.type_name
    if (!label) {
      label = t('adminDashboard.unknownType')
    }
    let percent = 0
    if (total > 0) {
      percent = Math.round((type.total / total) * 100)
    }
    return {
      label,
      count: type.total,
      percent,
      icon: getIncidentIconUrl({ typeCode: type.type_code }),
      color: typeColors[index % typeColors.length],
    }
  })
})

const typesTotal = computed(() => {
  let total = 0
  for (const type of typeRows.value) {
    total = total + type.count
  }
  return total
})

// ---- รายการล่าสุด ----

const reportTone = (status) => {
  if (status === 'verified') return 'verified'
  if (status === 'rejected') return 'rejected'
  return 'pending'
}

const reportStatusLabel = (status) => {
  if (status === 'verified') return t('status.verified')
  if (status === 'rejected') return t('status.rejected')
  return t('status.pending')
}

const latestReports = computed(() => {
  const reports = props.overview?.latest_reports ?? []
  return reports.map((report) => {
    let typeName = report.type_name
    if (!typeName) {
      typeName = t('adminDashboard.unknownType')
    }
    return {
      id: report.report_id,
      description: report.description,
      typeName,
      icon: getIncidentIconUrl({ typeCode: report.type_code }),
      tone: reportTone(report.report_status),
      statusLabel: reportStatusLabel(report.report_status),
      isSuspicious: report.is_suspicious,
      time: formatRelativeTime(report.created_at, t),
    }
  })
})

const latestHelpRequests = computed(() => {
  const requests = props.overview?.latest_help_requests ?? []
  return requests.map((request) => {
    let title = getHelpRequestLabel(request.help_type, t)
    if (request.help_type === 'other' && request.custom_help_type) {
      title = request.custom_help_type
    }
    return {
      id: request.help_request_id,
      title,
      description: request.description,
      icon: getHelpRequestIcon(request.help_type),
      people: request.people_count,
      status: request.request_status,
      statusLabel: t(`adminDashboard.helpStatus.${request.request_status}`),
      time: formatRelativeTime(request.created_at, t),
    }
  })
})

// ---- แผนที่ (ข้อมูลจริงชุดเดียวกับหน้าแรกของผู้ใช้) ----

const {
  selectedIncident, selectedIncidentPreview, selectedIncidentDetail, publicMapItems, mapError, mapCenter,
  selectIncident, clearSelectedIncident, fetchPublicMapItems,
} = useHomeDashboard()

const selectedGroupItems = ref([])
const focusedCenter = ref(null)

const activeMapCenter = computed(() => {
  if (focusedCenter.value) {
    return focusedCenter.value
  }
  return mapCenter.value
})

watch(selectedIncident, (incident) => {
  if (incident) {
    focusedCenter.value = [incident.lng, incident.lat]
  }
})

const showGroupItems = (items) => {
  clearSelectedIncident()
  selectedGroupItems.value = items
}

const selectMapItem = (item) => {
  selectedGroupItems.value = []
  selectIncident(item)
}

const openReportDetail = ({ incidentId, reportId }) => {
  navigateTo(`/incidents/${incidentId}/reports/${reportId}`)
}

onMounted(() => {
  fetchPublicMapItems()
})

onBeforeUnmount(clearSelectedIncident)
</script>

<template>
  <div class="dashboard">
    <!-- โหลดไม่สำเร็จ / ไม่มีสิทธิ์ -->
    <div v-if="errorKey" class="dashboard__error" role="alert">
      <span>{{ t(errorKey) }}</span>
      <button type="button" class="button" @click="emit('retry')">{{ t('adminDashboard.retry') }}</button>
    </div>

    <AdminSummaryBanner :summary="summary" :is-loading="isLoading" />

    <div class="dashboard__grid">
      <!-- แผนที่ -->
      <section class="panel panel--map" aria-labelledby="map-title">
        <header class="panel__head">
          <h2 id="map-title">{{ t('adminDashboard.mapTitle') }}</h2>
          <NuxtLink to="/admin/incidents" class="panel__link">{{ t('adminDashboard.viewAll') }}</NuxtLink>
        </header>
        <div class="map" :aria-label="t('adminDashboard.mapLabel')">
          <MapboxMap
            :center="activeMapCenter"
            :zoom="11"
            :map-items="publicMapItems"
            :selected-item-id="selectedIncident?.id"
            :selected-item="selectedIncidentPreview"
            :selected-incident-detail="selectedIncidentDetail"
            :popup-padding="{ top: 300, right: 24, bottom: 24, left: 24 }"
            class="map__canvas"
            @select-item="selectMapItem"
            @select-group="showGroupItems"
            @close-popup="clearSelectedIncident"
            @open-report="openReportDetail"
            @open-help-request="openHelpRequestPage"
            @open-profile="openUserProfile"
            @edit-report="openReportEditor"
          />
          <MapGroupPanel
            v-if="selectedGroupItems.length"
            :items="selectedGroupItems"
            :selected-item-id="selectedIncident?.id"
            @select="selectIncident"
            @close="selectedGroupItems = []"
          />
          <p v-if="mapError" class="map__status" role="status">{{ mapError }}</p>
        </div>
      </section>

      <div class="dashboard__charts">
        <!-- กราฟรายงานรายวัน -->
        <section class="panel" aria-labelledby="trend-title">
          <header class="panel__head">
            <h2 id="trend-title">{{ t('adminDashboard.trendTitle', { days: overview?.trend_days ?? 7 }) }}</h2>
          </header>
          <div class="panel__body">
            <ClientOnly>
              <IncidentTrendChart v-if="trendRows.length" :data="trendRows" :config="trendConfig" :height="180" aria-hidden="true" />
              <template #fallback><div class="skeleton-block" style="height: 210px"></div></template>
            </ClientOnly>
            <div v-if="!trendRows.length" class="skeleton-block" style="height: 210px"></div>
            <table class="sr-only">
              <caption>{{ t('adminDashboard.trendLabel') }}</caption>
              <thead>
                <tr>
                  <th scope="col">{{ t('adminDashboard.day') }}</th>
                  <th scope="col">{{ t('adminDashboard.keyVerified') }}</th>
                  <th scope="col">{{ t('adminDashboard.keyPending') }}</th>
                  <th scope="col">{{ t('adminDashboard.keyRejected') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in trendRows" :key="row.label">
                  <th scope="row">{{ row.label }}</th>
                  <td>{{ row.verified }}</td>
                  <td>{{ row.pending }}</td>
                  <td>{{ row.rejected }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- สัดส่วนประเภทที่ถูกรายงาน -->
        <section class="panel" aria-labelledby="types-title">
          <header class="panel__head">
            <h2 id="types-title">{{ t('adminDashboard.typesTitle', { days: overview?.type_days ?? 30 }) }}</h2>
          </header>
          <div class="panel__body">
            <p v-if="overview && !typeRows.length" class="empty">{{ t('adminDashboard.typesEmpty') }}</p>
            <ClientOnly v-else-if="typeRows.length">
              <IncidentTypeChart :data="typeRows" :central-label="String(typesTotal)" :central-sub-label="t('adminDashboard.typesTotal')" />
              <template #fallback><div class="skeleton-block" style="height: 150px"></div></template>
            </ClientOnly>
            <div v-else class="skeleton-block" style="height: 150px"></div>
          </div>
        </section>
      </div>
    </div>

    <AdminLatestLists
      :has-overview="Boolean(overview)"
      :latest-reports="latestReports"
      :latest-help-requests="latestHelpRequests"
    />
  </div>
</template>

<style scoped>
.dashboard {
  --gs-pending-mark: #c2841a;
  display: grid;
  gap: 16px;
  color: var(--gs-ink);
}

.dashboard__error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border: 1px solid #efc2c0;
  border-radius: var(--gs-radius);
  background: var(--gs-danger-tint);
  color: var(--gs-danger-hover);
  font-size: 15px;
  font-weight: 700;
}

.button {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  justify-content: center;
  padding: 0 18px;
  border: 1px solid var(--gs-line-strong);
  border-radius: var(--gs-radius-sm);
  background: var(--gs-surface);
  color: var(--gs-action);
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
}

.button:hover {
  background: var(--gs-action-tint);
}

.button:focus-visible,
.panel__link:focus-visible {
  outline: none;
  box-shadow: var(--gs-focus);
}

.dashboard__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(320px, 1fr);
  gap: 16px;
}

.dashboard__charts {
  display: grid;
  gap: 16px;
  min-width: 0;
}

.panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--gs-line);
  border-radius: var(--gs-radius);
  background: var(--gs-surface);
}

.panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 56px;
  padding: 12px 20px;
  border-bottom: 1px solid var(--gs-line);
}

.panel__head h2 {
  margin: 0;
  color: var(--gs-ink);
  font-size: 17px;
  font-weight: 800;
  line-height: 1.4;
}

.panel__link {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  padding: 0 4px;
  border-radius: var(--gs-radius-sm);
  color: var(--gs-action);
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
}

.panel__link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.panel__body {
  padding: 16px 20px;
}

.panel--map {
  min-height: 520px;
}

.map {
  position: relative;
  flex: 1;
  min-height: 460px;
  background: var(--gs-surface-sunken);
}

.map__canvas {
  position: absolute;
  inset: 0;
}

.map__status {
  position: absolute;
  top: 12px;
  left: 50%;
  z-index: 2;
  margin: 0;
  padding: 8px 12px;
  border: 1px solid var(--gs-line);
  border-radius: var(--gs-radius-sm);
  background: var(--gs-surface);
  color: var(--gs-danger);
  font-size: 14px;
  font-weight: 700;
  transform: translateX(-50%);
}

.empty {
  margin: 0;
  padding: 20px;
  color: var(--gs-ink-2);
  font-size: 14px;
  text-align: center;
}

.skeleton-block {
  border-radius: var(--gs-radius-sm);
  background: linear-gradient(90deg, var(--gs-surface-sunken), var(--gs-line), var(--gs-surface-sunken));
  background-size: 200% 100%;
  animation: skeleton 1.4s ease-in-out infinite;
}

@keyframes skeleton {
  from { background-position: 100% 0; }
  to { background-position: -100% 0; }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-block {
    animation: none;
  }
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

@media (max-width: 1180px) {
  .dashboard__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .panel__head,
  .panel__body {
    padding-right: 16px;
    padding-left: 16px;
  }

  .panel--map {
    min-height: 380px;
  }

  .map {
    min-height: 320px;
  }
}
</style>
