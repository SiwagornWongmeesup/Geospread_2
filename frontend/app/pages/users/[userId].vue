<script setup>
// โปรไฟล์สาธารณะของผู้ใช้ (/users/:id) เปิดจากการกดชื่อคนโพสต์ในรายงาน คำขอ หรือข้อเสนอช่วย
// แสดงเฉพาะข้อมูลที่ช่วยตัดสินความน่าเชื่อถือ: ชื่อ รูป สมาชิกตั้งแต่ คะแนน และผลงานที่เป็นบวก
// ไม่มีอีเมล เบอร์ LINE หรือรายการโพสต์ของคนนั้น (ข้อมูลจาก GET /users/:id/public)
import ProfileSummary from '~/components/profile/ProfileSummary.vue'
import { TRUST_LEVEL_STEPS } from '~/utils/trustLevel'

definePageMeta({
  showRightPanel: false,
})

const route = useRoute()
const { fetchPublicProfile } = usePublicProfile()
const { t } = useLocale()

const userId = computed(() => Number(route.params.userId))
const profile = ref(null)
const isLoading = ref(true)
const errorMessage = ref('')

const loadProfile = async () => {
  errorMessage.value = ''
  if (!Number.isInteger(userId.value) || userId.value < 1) {
    isLoading.value = false
    errorMessage.value = t('publicProfile.notFound')
    return
  }

  isLoading.value = true
  try {
    profile.value = await fetchPublicProfile(userId.value)
  } catch (error) {
    profile.value = null
    if (error?.statusCode === 404) {
      errorMessage.value = t('publicProfile.notFound')
    } else {
      errorMessage.value = t('publicProfile.loadFailed')
    }
  } finally {
    isLoading.value = false
  }
}

// แปลงเป็นรูปแบบเดียวกับโปรไฟล์ของตัวเอง จะได้ใช้ ProfileSummary การ์ดเดียวกัน
// ที่มาของคะแนนส่งแค่ส่วนที่เป็นบวก (ช่วยสำเร็จ รายงานที่ยืนยัน) ไม่เปิดเผยส่วนที่ถูกหัก
const account = computed(() => {
  const user = profile.value
  if (!user) {
    return null
  }
  const fullName = [user.name, user.lastname].filter(Boolean).join(' ')
  return {
    isLoaded: true,
    id: user.id,
    name: user.name ?? '',
    lastname: user.lastname ?? '',
    // ProfileSummary ใช้ email แทนชื่อเมื่อไม่มีชื่อ โปรไฟล์สาธารณะไม่มีอีเมล จึงใส่ "ผู้ใช้ไม่ระบุชื่อ" แทน
    email: t('publicProfile.unnamed'),
    displayName: fullName || t('publicProfile.unnamed'),
    avatarUrl: user.profile ?? null,
    role: user.is_admin ? 'admin' : 'user',
    trustScore: user.trust_score ?? 0,
    createdAt: user.created_at,
    trustBreakdown: {
      help_count: user.help_count,
      verified_report_count: user.verified_report_count,
      points: user.trust_points,
    },
  }
})

// ชื่อแท็บ: ใช้ชื่อผู้ใช้เมื่อโหลดเสร็จ (ต้องอยู่หลัง account เพราะอ้างถึง account)
useHead(() => {
  if (account.value) {
    return { title: `${account.value.displayName} | GeoSpread` }
  }
  return { title: `${t('publicProfile.pageTitle')} | GeoSpread` }
})

// วิธีได้คะแนน (แสดงให้คนดูเข้าใจว่าคะแนนมาจากไหน)
const earnWays = computed(() => {
  const points = profile.value?.trust_points
  if (!points) {
    return []
  }
  return [
    { key: 'help', points: points.perHelp },
    { key: 'verified', points: points.perVerifiedReport },
    { key: 'contact', points: points.contactBonus },
    { key: 'rejected', points: points.perRejectedReport },
    { key: 'reported', points: points.perConfirmedUserReport },
  ]
})

const formatPoints = (value) => {
  if (value > 0) {
    return `+${value}`
  }
  return `−${Math.abs(value)}`
}

const goBack = () => {
  if (window.history.state?.back) {
    window.history.back()
    return
  }
  navigateTo('/')
}

onMounted(loadProfile)
watch(userId, loadProfile)
</script>

<template>
  <main class="public-profile-page">
    <div class="public-profile-page__content">
      <button type="button" class="public-profile-page__back" @click="goBack">
        <img src="/icons/Previous-item.svg" alt="" aria-hidden="true">
        {{ t('publicProfile.back') }}
      </button>

      <p v-if="isLoading && !profile" class="public-profile-page__state" aria-live="polite">{{ t('publicProfile.loading') }}</p>

      <section v-else-if="errorMessage" class="public-profile-page__state" role="alert">
        <h1>{{ errorMessage }}</h1>
        <button type="button" class="public-profile-page__retry" @click="loadProfile">{{ t('publicProfile.retry') }}</button>
      </section>

      <div v-else-if="account" class="public-profile">
        <ProfileSummary :account="account" class="public-profile__summary" />

        <!-- คะแนนคิดจากอะไร: ให้คนที่เปิดดูเข้าใจตัวเลขก่อนตัดสินใจ -->
        <section class="public-profile__explain" aria-labelledby="trust-explain-title">
          <h2 id="trust-explain-title">{{ t('publicProfile.howTitle') }}</h2>
          <p class="public-profile__intro">{{ t('publicProfile.howIntro') }}</p>

          <ul class="public-profile__ways">
            <li v-for="way in earnWays" :key="way.key">
              <span>{{ t(`publicProfile.ways.${way.key}`) }}</span>
              <strong :class="{ 'is-negative': way.points < 0 }">{{ formatPoints(way.points) }}</strong>
            </li>
          </ul>

          <h3>{{ t('publicProfile.levelsTitle') }}</h3>
          <dl class="public-profile__levels">
            <div class="public-profile__level public-profile__level--new">
              <dt>{{ t('trustLevels.new') }}</dt>
              <dd>0–{{ TRUST_LEVEL_STEPS.building - 1 }}</dd>
            </div>
            <div class="public-profile__level public-profile__level--building">
              <dt>{{ t('trustLevels.building') }}</dt>
              <dd>{{ TRUST_LEVEL_STEPS.building }}–{{ TRUST_LEVEL_STEPS.trusted - 1 }}</dd>
            </div>
            <div class="public-profile__level public-profile__level--trusted">
              <dt>{{ t('trustLevels.trusted') }}</dt>
              <dd>{{ TRUST_LEVEL_STEPS.trusted }}–100</dd>
            </div>
          </dl>
          <p class="public-profile__note">{{ t('publicProfile.newUserNote') }}</p>
        </section>
      </div>
    </div>
  </main>
</template>

<style scoped>
.public-profile-page {
  min-height: 100%;
  padding: 24px;
  background: var(--gs-paper);
}

.public-profile-page__content {
  width: min(1080px, 100%);
  margin: 0 auto;
}

.public-profile-page__back {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--gs-action);
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}

.public-profile-page__back img {
  width: 20px;
  height: 20px;
}

.public-profile-page__back:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}

.public-profile-page__back:focus-visible,
.public-profile-page__retry:focus-visible {
  outline: none;
  box-shadow: var(--gs-focus);
}

.public-profile-page__state {
  margin: 16px 0 0;
  padding: 32px;
  border: 1px solid var(--gs-line);
  border-radius: var(--gs-radius);
  background: var(--gs-surface);
  color: var(--gs-muted);
  text-align: center;
}

.public-profile-page__state h1 {
  margin: 0;
  color: var(--gs-ink);
  font-size: 20px;
}

.public-profile-page__retry {
  margin-top: 16px;
  min-height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: var(--gs-radius-sm);
  background: var(--gs-action);
  color: #ffffff;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

/* จอคอม: การ์ดโปรไฟล์ซ้าย | คำอธิบายคะแนนขวา  มือถือ: เรียงลงมา */
.public-profile {
  display: grid;
  grid-template-columns: minmax(300px, 380px) minmax(0, 1fr);
  align-items: start;
  gap: 20px;
  margin-top: 12px;
}

.public-profile__explain {
  display: grid;
  gap: 12px;
  padding: 24px 28px;
  border: 1px solid var(--gs-line);
  border-radius: var(--gs-radius);
  background: var(--gs-surface);
}

.public-profile__explain h2 {
  margin: 0;
  color: var(--gs-ink);
  font-size: 18px;
  font-weight: 700;
}

.public-profile__explain h3 {
  margin: 8px 0 0;
  color: var(--gs-ink);
  font-size: 15px;
  font-weight: 700;
}

.public-profile__intro,
.public-profile__note {
  margin: 0;
  color: var(--gs-muted);
  font-size: 14px;
  line-height: 1.6;
}

.public-profile__ways {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.public-profile__ways li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 0;
  color: var(--gs-ink-2);
  font-size: 14px;
}

.public-profile__ways li + li {
  border-top: 1px solid var(--gs-line);
}

.public-profile__ways strong {
  color: var(--gs-verified);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.public-profile__ways strong.is-negative {
  color: var(--gs-danger);
}

.public-profile__levels {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
}

.public-profile__level {
  display: grid;
  gap: 2px;
  padding: 10px 12px;
  border-radius: var(--gs-radius-sm);
}

.public-profile__level dt {
  font-size: 13px;
  font-weight: 700;
}

.public-profile__level dd {
  margin: 0;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.public-profile__level--new { background: var(--gs-action-tint); color: var(--gs-action); }
.public-profile__level--building { background: var(--gs-pending-tint); color: var(--gs-pending); }
.public-profile__level--trusted { background: #e3f1e8; color: var(--gs-verified); }

@media (max-width: 820px) {
  .public-profile {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .public-profile-page {
    padding: 16px;
  }

  .public-profile__explain {
    padding: 20px 18px;
  }

  .public-profile__levels {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
