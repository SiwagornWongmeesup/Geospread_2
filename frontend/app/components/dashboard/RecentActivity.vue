<template>
  <section class="recent-activity" aria-labelledby="recent-activity-heading">
    <!-- ไม่มีปุ่ม "ดูทั้งหมด": รายการนี้รวมเหตุการณ์กับคำขอความช่วยเหลือ ยังไม่มีหน้าไหนแสดงแบบรวม
         ให้กดแต่ละรายการแทน -->
    <header class="recent-activity__header">
      <h2 id="recent-activity-heading">{{ headingText }}</h2>
    </header>

    <p v-if="!activities.length" class="recent-activity__empty">
      {{ emptyText }}
    </p>

    <ol v-else class="recent-activity__list">
      <li v-for="activity in activities" :key="activity.id">
        <!-- คำขอความช่วยเหลือ: ไปหน้ารายละเอียด -->
        <NuxtLink
          v-if="activity.kind === 'help_request'"
          :to="`/help-requests/${activity.helpRequestId}`"
          class="recent-activity__row"
        >
          <span class="recent-activity__marker" :class="`recent-activity__marker--${markerTone(activity)}`" aria-hidden="true" />
          <span class="recent-activity__text">
            <span class="recent-activity__kind">{{ kindLabel(activity) }}</span>
            {{ activity.title }}
          </span>
          <time :datetime="activity.occurredAt">{{ activity.time }}</time>
        </NuxtLink>

        <!-- เหตุการณ์ / รายงาน: เปิดหมุดนั้นบนแผนที่ด้านบน (หน้าแม่เป็นคนเปิด) -->
        <button
          v-else
          type="button"
          class="recent-activity__row"
          :aria-label="t('activity.showOnMap', { title: activity.title })"
          @click="emit('select', activity)"
        >
          <span class="recent-activity__marker" :class="`recent-activity__marker--${markerTone(activity)}`" aria-hidden="true" />
          <span class="recent-activity__text">
            <span class="recent-activity__kind">{{ kindLabel(activity) }}</span>
            {{ activity.title }}
          </span>
          <time :datetime="activity.occurredAt">{{ activity.time }}</time>
        </button>
      </li>
    </ol>
  </section>
</template>

<script setup>
const props = defineProps({ title: { type: String, default: '' } })
// select: กดเหตุการณ์/รายงาน ให้หน้าแม่เปิดหมุดนั้นบนแผนที่
const emit = defineEmits(['select'])
const { t } = useLocale()

// ความเคลื่อนไหวของทุกคนบนแผนที่ (ไม่ใช่กิจกรรมของผู้ใช้คนนี้)
// รู้ตำแหน่งผู้ใช้ = เฉพาะในรัศมีใกล้คุณ / ไม่รู้ = ทั้งหมด
const { recentActivity: activities, isRecentActivityNearby, nearbyRadiusMeters } = useHomeDashboard()

const headingText = computed(() => {
  if (props.title) {
    return props.title
  }
  if (isRecentActivityNearby.value) {
    return t('activity.titleNearby')
  }
  return t('activity.title')
})

const emptyText = computed(() => {
  if (isRecentActivityNearby.value) {
    return t('activity.emptyNearby', { km: nearbyRadiusMeters.value / 1000 })
  }
  return t('activity.empty')
})

const kindLabel = (activity) => {
  if (activity.kind === 'help_request') return `${t('help.category')}:`
  if (activity.kind === 'pending_report') return `${t('incident.newReport')}:`
  return `${activity.statusLabel}:`
}

const markerTone = (activity) => {
  if (activity.kind === 'help_request') return 'help'
  if (activity.statusTone === 'verified') return 'verified'
  if (activity.statusTone === 'ongoing') return 'ongoing'
  return 'pending'
}
</script>

<style scoped>
.recent-activity {
  padding: 1.1rem 1.25rem 1.25rem;
  border: 1px solid var(--gs-line);
  border-radius: var(--gs-radius);
  background: var(--gs-surface);
}

.recent-activity__header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.5rem;
}

.recent-activity h2 {
  margin: 0;
  color: var(--gs-ink);
  font-size: 1.05rem;
  font-weight: 700;
}

.recent-activity__list {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.recent-activity__list li + li {
  border-top: 1px solid var(--gs-line);
}

/* ทั้งแถวกดได้ (ลิงก์หรือปุ่ม) ขยายพื้นที่กดออกไปซ้ายขวาเล็กน้อย แต่ข้อความยังตรงกับหัวข้อ */
.recent-activity__row {
  display: grid;
  grid-template-columns: 0.5rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.7rem;
  width: calc(100% + 16px);
  min-height: 44px;
  margin: 0 -8px;
  padding: 0.6rem 8px;
  border: 0;
  border-radius: var(--gs-radius-sm);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 140ms ease;
}

.recent-activity__row:hover {
  background: var(--gs-surface-sunken);
}

.recent-activity__row:hover .recent-activity__text {
  color: var(--gs-ink);
}

.recent-activity__row:focus-visible {
  outline: none;
  box-shadow: var(--gs-focus);
}

.recent-activity__marker {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
}

.recent-activity__marker--verified {
  background: var(--gs-verified);
}

.recent-activity__marker--ongoing {
  background: var(--gs-action);
}

.recent-activity__marker--pending {
  box-sizing: border-box;
  border: 1.5px solid var(--gs-pending);
}

.recent-activity__marker--help {
  background: var(--gs-help);
}

.recent-activity__kind {
  color: var(--gs-muted);
  font-weight: 600;
}

.recent-activity__empty {
  margin: 0.5rem 0 0;
  color: var(--gs-muted);
  font-size: 0.875rem;
}

.recent-activity__text {
  overflow: hidden;
  color: var(--gs-ink-2);
  font-size: 0.875rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.recent-activity time {
  color: var(--gs-muted);
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}
</style>
