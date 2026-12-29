<template>
  <section
    class="queue"
    :class="{ 'queue--clear': summary && summary.pending_reports === 0 }"
    aria-labelledby="queue-title"
    :aria-busy="isLoading"
  >
    <div class="queue__main">
      <template v-if="summary">
        <h2 v-if="summary.pending_reports > 0" id="queue-title">
          {{ t('adminDashboard.queueTitle', { count: summary.pending_reports }) }}
        </h2>
        <h2 v-else id="queue-title">{{ t('adminDashboard.queueEmpty') }}</h2>
        <p v-if="summary.pending_reports > 0">{{ oldestPendingText }}</p>
        <p v-else>{{ t('adminDashboard.queueEmptyHint') }}</p>
      </template>
      <template v-else>
        <h2 id="queue-title">{{ t('adminDashboard.loading') }}</h2>
        <p class="skeleton-line" aria-hidden="true"></p>
      </template>
    </div>

    <NuxtLink to="/admin/incidents" class="button button--primary">
      {{ t('adminDashboard.queueAction') }}
    </NuxtLink>

    <dl class="ledger" :aria-label="t('adminDashboard.summaryLabel')">
      <div>
        <dt>{{ t('adminDashboard.stats.activeIncidents') }}</dt>
        <dd>{{ summary ? summary.active_incidents : '–' }}</dd>
      </div>
      <div>
        <dt>{{ t('adminDashboard.stats.openHelp') }}</dt>
        <dd>{{ summary ? summary.open_help_requests : '–' }}</dd>
      </div>
      <div>
        <dt>{{ t('adminDashboard.stats.users') }}</dt>
        <dd>
          {{ summary ? summary.total_users : '–' }}
          <small v-if="summary">{{ t('adminDashboard.stats.newUsers', { count: summary.new_users_7d }) }}</small>
        </dd>
      </div>
    </dl>
  </section>
</template>

<script setup>
// แถบสรุปงานรอตรวจสอบและตัวเลขสถานการณ์ปัจจุบันด้านบนของแดชบอร์ดแอดมิน
import { formatRelativeTime } from '~/composables/useHomeDashboard'

const props = defineProps({
  summary: { type: Object, default: null },
  isLoading: { type: Boolean, default: false },
})

const { t } = useLocale()

const oldestPendingText = computed(() => {
  if (!props.summary?.oldest_pending_at) {
    return ''
  }
  const time = formatRelativeTime(props.summary.oldest_pending_at, t)
  return t('adminDashboard.queueOldest', { time })
})
</script>

<style scoped>
.queue {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px 24px;
  padding: 20px 24px;
  border: 1px solid #ecd9b0;
  border-radius: var(--gs-radius);
  background: var(--gs-pending-tint);
}

.queue--clear {
  border-color: var(--gs-line);
  background: var(--gs-surface);
}

.queue__main {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.queue h2 {
  margin: 0;
  color: var(--gs-ink);
  font-size: 22px;
  font-weight: 800;
  line-height: 1.35;
}

.queue p {
  margin: 0;
  color: var(--gs-ink-2);
  font-size: 15px;
  line-height: 1.5;
}

.ledger {
  display: flex;
  flex-wrap: wrap;
  grid-column: 1 / -1;
  gap: 12px 0;
  margin: 0;
  padding-top: 16px;
  border-top: 1px solid rgb(138 81 0 / 18%);
}

.queue--clear .ledger {
  border-top-color: var(--gs-line);
}

.ledger > div {
  display: grid;
  gap: 2px;
  min-width: 160px;
  padding: 0 24px;
  border-left: 1px solid rgb(138 81 0 / 18%);
}

.queue--clear .ledger > div {
  border-left-color: var(--gs-line);
}

.ledger > div:first-child {
  padding-left: 0;
  border-left: 0;
}

.ledger dt {
  color: var(--gs-ink-2);
  font-size: 14px;
  font-weight: 600;
}

.ledger dd {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  margin: 0;
  color: var(--gs-ink);
  font-size: 24px;
  font-weight: 800;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.ledger small {
  color: var(--gs-ink-2);
  font-size: 14px;
  font-weight: 600;
}

.button {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  justify-content: center;
  padding: 0 18px;
  border: 1px solid var(--gs-action);
  border-radius: var(--gs-radius-sm);
  background: var(--gs-action);
  color: #fff;
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
}

.button:hover {
  background: var(--gs-action-hover);
}

.button:focus-visible {
  outline: none;
  box-shadow: var(--gs-focus);
}

.skeleton-line {
  width: 240px;
  height: 18px;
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
  .skeleton-line {
    animation: none;
  }
}

@media (max-width: 640px) {
  .queue {
    grid-template-columns: minmax(0, 1fr);
    padding: 16px;
  }

  .queue h2 {
    font-size: 19px;
  }

  .queue .button {
    width: 100%;
  }

  .ledger > div {
    min-width: 0;
    flex: 1 1 100%;
    padding: 8px 0 0;
    border-left: 0;
  }
}
</style>
