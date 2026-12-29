<template>
  <div class="dashboard__lists">
    <!-- รายงานล่าสุด -->
    <section class="panel" aria-labelledby="reports-title">
      <header class="panel__head">
        <h2 id="reports-title">{{ t('adminDashboard.latestReports') }}</h2>
        <NuxtLink to="/admin/incidents" class="panel__link">{{ t('adminDashboard.viewAll') }}</NuxtLink>
      </header>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th scope="col">{{ t('adminDashboard.th.report') }}</th>
              <th scope="col">{{ t('adminDashboard.th.status') }}</th>
              <th scope="col" class="table__time">{{ t('adminDashboard.th.time') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="report in latestReports" :key="report.id">
              <td>
                <div class="item">
                  <img :src="report.icon" alt="" class="item__icon">
                  <span class="item__text">
                    <strong>{{ report.typeName }}</strong>
                    <span>{{ report.description }}</span>
                  </span>
                </div>
              </td>
              <td>
                <div class="badges">
                  <StatusBadge :tone="report.tone" :label="report.statusLabel" />
                  <span v-if="report.isSuspicious" class="flag">{{ t('adminDashboard.suspicious') }}</span>
                </div>
              </td>
              <td class="table__time">{{ report.time }}</td>
            </tr>
            <tr v-if="hasOverview && !latestReports.length">
              <td colspan="3" class="empty">{{ t('adminDashboard.reportsEmpty') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- คำขอความช่วยเหลือล่าสุด -->
    <section class="panel" aria-labelledby="help-title">
      <header class="panel__head">
        <h2 id="help-title">{{ t('adminDashboard.latestHelp') }}</h2>
      </header>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th scope="col">{{ t('adminDashboard.th.request') }}</th>
              <th scope="col">{{ t('adminDashboard.th.people') }}</th>
              <th scope="col">{{ t('adminDashboard.th.status') }}</th>
              <th scope="col" class="table__time">{{ t('adminDashboard.th.time') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="request in latestHelpRequests" :key="request.id">
              <td>
                <div class="item">
                  <img :src="request.icon" alt="" class="item__icon">
                  <span class="item__text">
                    <strong>{{ request.title }}</strong>
                    <span>{{ request.description }}</span>
                  </span>
                </div>
              </td>
              <td class="table__number">{{ request.people }}</td>
              <td>
                <span class="help-status" :class="`help-status--${request.status}`">{{ request.statusLabel }}</span>
              </td>
              <td class="table__time">{{ request.time }}</td>
            </tr>
            <tr v-if="hasOverview && !latestHelpRequests.length">
              <td colspan="4" class="empty">{{ t('adminDashboard.helpEmpty') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<script setup>
// ตารางรายการล่าสุด (รายงานเหตุการณ์ล่าสุด + คำขอความช่วยเหลือล่าสุด) ในแดชบอร์ดแอดมิน
import StatusBadge from '~/components/common/StatusBadge.vue'

defineProps({
  hasOverview: { type: Boolean, default: false },
  latestReports: { type: Array, default: () => [] },
  latestHelpRequests: { type: Array, default: () => [] },
})

const { t } = useLocale()
</script>

<style scoped>
.dashboard__lists {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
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

.panel__link:focus-visible {
  outline: none;
  box-shadow: var(--gs-focus);
}

.table-wrap {
  overflow-x: auto;
}

.table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}

.table th {
  padding: 10px 20px;
  border-bottom: 1px solid var(--gs-line);
  color: var(--gs-ink-2);
  font-size: 13px;
  font-weight: 700;
  text-align: left;
  white-space: nowrap;
}

.table td {
  padding: 12px 20px;
  border-bottom: 1px solid var(--gs-line);
  color: var(--gs-ink);
  vertical-align: middle;
}

.table tbody tr:last-child td {
  border-bottom: 0;
}

.table__time {
  color: var(--gs-ink-2);
  white-space: nowrap;
}

.table__number {
  font-variant-numeric: tabular-nums;
}

.item {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.item__icon {
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
  object-fit: contain;
}

.item__text {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.item__text strong {
  font-size: 14px;
  font-weight: 700;
  line-height: 1.45;
}

.item__text span {
  display: -webkit-box;
  overflow: hidden;
  color: var(--gs-ink-2);
  font-size: 14px;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
}

.badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.flag {
  padding: 2px 8px;
  border: 1px solid #efc2c0;
  border-radius: var(--gs-radius-sm);
  color: var(--gs-danger-hover);
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
}

.help-status {
  display: inline-block;
  padding: 2px 8px;
  border-radius: var(--gs-radius-sm);
  background: var(--gs-surface-sunken);
  color: var(--gs-ink-2);
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
}

.help-status--pending {
  background: var(--gs-help-tint);
  color: var(--gs-help-hover);
}

.help-status--accepted,
.help-status--in_progress {
  background: var(--gs-action-tint);
  color: var(--gs-action);
}

.empty {
  margin: 0;
  padding: 20px;
  color: var(--gs-ink-2);
  font-size: 14px;
  text-align: center;
}

@media (max-width: 1180px) {
  .dashboard__lists {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .panel__head {
    padding-right: 16px;
    padding-left: 16px;
  }

  .table th,
  .table td {
    padding-right: 16px;
    padding-left: 16px;
  }
}
</style>
