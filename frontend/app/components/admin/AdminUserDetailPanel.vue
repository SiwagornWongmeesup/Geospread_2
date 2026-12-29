<template>
  <aside class="detail" aria-labelledby="user-detail-title">
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
    <header class="detail__head">
      <span class="avatar avatar--large" aria-hidden="true">{{ user.initials }}</span>
      <div>
        <h2 id="user-detail-title">{{ user.name }}</h2>
        <p>{{ user.email }}</p>
      </div>
    </header>

    <dl class="facts">
      <div>
        <dt>{{ t('usersTrust.role') }}</dt>
        <dd>{{ roleLabel }}</dd>
      </div>
      <div>
        <dt>{{ t('usersTrust.emailStatus') }}</dt>
        <dd :class="{ 'facts__ok': user.emailVerified }">{{ emailLabel }}</dd>
      </div>
      <div>
        <dt>{{ t('usersTrust.phone') }}</dt>
        <dd>{{ user.phone || t('usersTrust.notSet') }}</dd>
      </div>
      <div>
        <dt>{{ t('usersTrust.joined') }}</dt>
        <dd>{{ user.joined }}</dd>
      </div>
    </dl>

    <section class="detail__section" aria-labelledby="user-score-title">
      <h3 id="user-score-title">{{ t('usersTrust.th.trust') }}</h3>
      <template v-if="user.isScored">
        <p class="score">
          <strong>{{ user.trust }}</strong> / 100
          <span class="level" :class="`level--${user.tone}`">{{ user.level }}</span>
        </p>
        <div class="meter" aria-hidden="true">
          <span :class="`meter--${user.tone}`" :style="{ width: trustWidth }"></span>
        </div>
      </template>
      <p v-else class="muted">{{ t('usersTrust.noScoreHint') }}</p>
    </section>

    <section class="detail__section" aria-labelledby="user-reports-title">
      <h3 id="user-reports-title">{{ t('usersTrust.scoreSources') }}</h3>
      <ul class="breakdown">
        <li v-for="item in breakdown" :key="item[0]">
          <span>{{ item[0] }}</span>
          <b :class="`breakdown--${item[2]}`">{{ item[1] }}</b>
        </li>
      </ul>
      <p class="muted">
        {{ t('usersTrust.lastReport') }}: {{ user.lastActivity }}
      </p>
    </section>
  </aside>
</template>

<script setup>
// แผงรายละเอียดผู้ใช้ที่เลือกในหน้าจัดการผู้ใช้ของแอดมิน
const props = defineProps({
  user: { type: Object, required: true },
  announcement: { type: String, default: '' },
})

const { t } = useLocale()

const roleLabel = computed(() => {
  if (props.user.role === 'admin') {
    return t('usersTrust.roles.admin')
  }
  return t('usersTrust.roles.user')
})

const emailLabel = computed(() => {
  if (props.user.emailVerified) {
    return t('usersTrust.emailVerified')
  }
  return t('usersTrust.emailUnverified')
})

// แถบคะแนน: กว้างอย่างน้อย 4% ให้ยังเห็นสีแม้คะแนนต่ำมาก
const trustWidth = computed(() => {
  let width = props.user.trust
  if (width < 4) {
    width = 4
  }
  if (width > 100) {
    width = 100
  }
  return `${width}%`
})

const breakdown = computed(() => [
  [t('usersTrust.breakdown.totalReports'), props.user.reports, 'neutral'],
  [t('usersTrust.breakdown.verifiedReports'), props.user.verified, 'positive'],
  [t('usersTrust.breakdown.rejectedReports'), props.user.rejected, 'negative'],
  [t('usersTrust.breakdown.suspiciousReports'), props.user.suspicious, 'negative'],
])
</script>

<style scoped>
.detail {
  position: sticky;
  top: 0;
  display: grid;
  gap: 16px;
  min-width: 0;
  padding: 20px;
  border: 1px solid var(--gs-line);
  border-radius: var(--gs-radius);
  background: var(--gs-surface);
}

.detail__head {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.detail__head > div {
  min-width: 0;
}

.detail__head h2 {
  margin: 0;
  overflow: hidden;
  font-size: 18px;
  font-weight: 800;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail__head p {
  margin: 0;
  overflow: hidden;
  color: var(--gs-ink-2);
  font-size: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.avatar {
  display: grid;
  width: 52px;
  height: 52px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 50%;
  background: var(--gs-action-tint);
  color: var(--gs-action);
  font-size: 18px;
  font-weight: 800;
}

.facts {
  display: grid;
  margin: 0;
}

.facts > div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
  border-top: 1px solid var(--gs-line);
  font-size: 14px;
}

.facts dt {
  color: var(--gs-ink-2);
}

.facts dd {
  margin: 0;
  font-weight: 700;
  text-align: right;
}

.facts .facts__ok {
  color: var(--gs-verified);
}

.detail__section {
  display: grid;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--gs-line);
}

.detail__section h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
}

.detail__section .muted {
  margin: 0;
  color: var(--gs-ink-2);
  font-size: 14px;
  line-height: 1.5;
}

.score {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
  margin: 0;
  color: var(--gs-ink-2);
  font-size: 14px;
}

.score strong {
  color: var(--gs-ink);
  font-size: 28px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.level {
  display: inline-block;
  padding: 2px 8px;
  border-radius: var(--gs-radius-sm);
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
}

.level--trusted {
  background: #e3f1e8;
  color: var(--gs-verified);
}

.level--active {
  background: var(--gs-action-tint);
  color: var(--gs-action);
}

.level--watchlist {
  background: var(--gs-pending-tint);
  color: var(--gs-pending);
}

.level--risk {
  background: var(--gs-danger-tint);
  color: var(--gs-danger-hover);
}

.level--unscored {
  background: var(--gs-surface-sunken);
  color: var(--gs-ink-2);
  box-shadow: inset 0 0 0 1px var(--gs-line);
}

.meter {
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--gs-surface-sunken);
}

.meter span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--gs-action);
}

.meter .meter--trusted {
  background: var(--gs-verified);
}

.meter .meter--watchlist {
  background: var(--gs-pending);
}

.meter .meter--risk {
  background: var(--gs-danger);
}

.breakdown {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.breakdown li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
  font-size: 14px;
}

.breakdown b {
  font-variant-numeric: tabular-nums;
}

.breakdown .breakdown--positive {
  color: var(--gs-verified);
}

.breakdown .breakdown--negative {
  color: var(--gs-danger-hover);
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
  .detail {
    position: static;
  }
}
</style>
