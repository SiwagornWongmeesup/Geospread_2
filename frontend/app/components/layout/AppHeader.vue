<template>
  <header class="app-header" :class="{ 'app-header--standalone': standalone }">
    <!-- หน้าที่ไม่มี sidebar (login, register): แสดงโลโก้เต็มแทนชื่อหน้า -->
    <NuxtLink v-if="standalone" to="/" class="app-header__brand">
      <img src="/logos/logo.png" alt="" class="app-header__brand-logo" />
      <span class="app-header__brand-text">
        <span class="app-header__brand-name">GeoSpread</span>
      </span>
    </NuxtLink>

    <!-- ชื่อหน้าที่กำลังเปิดอยู่ -->
    <h1 v-else class="app-header__title">{{ pageTitle }}</h1>

    <!-- ช่องค้นหาแสดงเฉพาะตอนเข้าสู่ระบบแล้ว -->
    <div v-if="isLoggedIn" class="app-header__search">
      <span class="search-icon">⌕</span>
      <input
        type="text"
        :placeholder="t('header.searchPlaceholder')"
        :aria-label="t('header.searchLabel')"
      />
    </div>

    <!-- สลับภาษา: กดแล้วเปลี่ยนทั้งแอปทันที และจำไว้ใน cookie -->
    <div class="language-switch" role="group" :aria-label="t('common.switchLanguage')">
      <button
        v-for="option in locales"
        :key="option.code"
        type="button"
        class="language-switch__option"
        :aria-pressed="locale === option.code"
        :lang="option.code"
        :title="option.label"
        @click="setLocale(option.code)"
      >
        {{ option.short }}
      </button>
    </div>

    <template v-if="isLoggedIn">
      <HeaderNotificationsMenu
        ref="notificationMenu"
        :open="openMenu === 'notifications'"
        @toggle="toggleMenu('notifications')"
        @close="closeMenu"
      />

      <HeaderProfileMenu
        ref="profileMenu"
        :open="openMenu === 'profile'"
        :display-name="userDisplayName"
        :role-label="userRoleLabel"
        :avatar-url="userAvatarUrl"
        :initial="userInitial"
        :profile-path="profilePath"
        @toggle="toggleMenu('profile')"
        @close="closeMenu"
        @logout="handleLogout"
      />
    </template>

    <template v-else>
      <div class="auth-buttons">
        <NuxtLink
          to="/login"
          class="btn-login"
          :class="{ 'btn-auth--current': currentAuthPage === 'login' }"
          :aria-current="currentAuthPage === 'login' ? 'page' : undefined"
        >{{ t('header.login') }}</NuxtLink>
        <NuxtLink
          to="/register"
          class="btn-register"
          :class="{ 'btn-auth--current': currentAuthPage === 'register', 'btn-register--outline': currentAuthPage === 'login' }"
          :aria-current="currentAuthPage === 'register' ? 'page' : undefined"
        >{{ t('header.register') }}</NuxtLink>
      </div>
    </template>
  </header>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useAuth } from '~/composables/useAuth'
import HeaderNotificationsMenu from '~/components/layout/HeaderNotificationsMenu.vue'
import HeaderProfileMenu from '~/components/layout/HeaderProfileMenu.vue'

defineProps({
  // true = ใช้ในหน้าที่ไม่มี sidebar (login, register) จะแสดงโลโก้เต็มและเป็นแถบเต็มความกว้าง
  standalone: { type: Boolean, default: false },
})

const route = useRoute()
const { isLoggedIn, getUser, logout } = useAuth()
const { t, locale, locales, setLocale } = useLocale()

// ชื่อหน้าที่แสดงใน header ใช้ชื่อเดียวกับเมนูใน sidebar
const pageTitles = {
  '/': 'nav.home',
  '/incidents': 'nav.incidents',
  '/help-requests': 'nav.helpRequests',
  '/report-incident': 'nav.reportIncident',
  '/request-help': 'nav.requestHelp',
  '/followed-locations': 'nav.followedLocations',
  '/notifications': 'nav.notifications',
  '/safety-guide': 'nav.safetyGuide',
  '/profile': 'nav.profile',
  '/settings': 'nav.settings',
  '/terms': 'termsPage.title',
  '/admin': 'admin.menu.dashboard',
  '/admin/incidents': 'admin.menu.incidents',
  '/admin/users': 'admin.menu.users',
  '/admin/profile': 'nav.profile',
  '/admin/help-requests': 'admin.menu.requests',
  '/admin/events': 'admin.menu.events',
  '/admin/guides': 'admin.menu.guides',
  '/admin/analytics': 'admin.menu.analytics',
  '/admin/notifications': 'admin.menu.notifications',
  '/admin/settings': 'admin.menu.settings',
}

const pageTitle = computed(() => {
  const title = pageTitles[route.path]
  if (title) {
    return t(title)
  }
  if (route.path.startsWith('/incidents/')) {
    return t('nav.reportDetail')
  }
  return 'GeoSpread'
})

useHead({
  title: () => {
    if (pageTitle.value === 'GeoSpread') return 'GeoSpread'
    return `${pageTitle.value} | GeoSpread`
  },
})

const profilePath = computed(() => {
  if (route.path.startsWith('/admin')) {
    return '/admin/profile'
  }
  return '/profile'
})

const currentAuthPage = computed(() => {
  if (route.path === '/login') return 'login'
  if (route.path === '/register') return 'register'
  return null
})

const currentUser = computed(() => getUser()?.user)
const { profile, loadProfile } = useProfile()

const userDisplayName = computed(() => {
  const fullName = [profile.value?.name, profile.value?.lastname].filter(Boolean).join(' ')
  if (fullName) {
    return fullName
  }
  if (profile.value?.email) {
    return profile.value.email
  }
  if (currentUser.value?.email) {
    return currentUser.value.email
  }
  return t('common.user')
})

const userAvatarUrl = computed(() => profile.value?.avatarUrl ?? null)
const userInitial = computed(() => userDisplayName.value.charAt(0).toUpperCase())
const userRoleLabel = computed(() => {
  if (currentUser.value?.role === 'admin') {
    return t('header.roleAdmin')
  }
  return t('header.roleMember')
})

// เปิดได้ทีละเมนู: 'notifications' | 'profile' | null
const openMenu = ref(null)
const notificationMenu = ref(null)
const profileMenu = ref(null)

const toggleMenu = (name) => {
  if (openMenu.value === name) {
    openMenu.value = null
  } else {
    openMenu.value = name
  }
}

const closeMenu = () => {
  openMenu.value = null
}

const handleDocumentClick = (event) => {
  const insideNotification = notificationMenu.value?.containsTarget(event.target)
  const insideProfile = profileMenu.value?.containsTarget(event.target)
  if (!insideNotification && !insideProfile) {
    closeMenu()
  }
}

const handleKeydown = (event) => {
  if (event.key === 'Escape') {
    closeMenu()
  }
}

onMounted(() => {
  if (isLoggedIn.value && !profile.value?.isLoaded) {
    loadProfile()
  }
  document.addEventListener('click', handleDocumentClick)
  document.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocumentClick)
  document.removeEventListener('keydown', handleKeydown)
})

const handleLogout = () => {
  closeMenu()
  if (confirm(t('header.logoutConfirm'))) {
    logout()
  }
}
</script>

<style scoped>
/* header เป็นการ์ดสีขาวมุมโค้ง ลอยอยู่เหนือเนื้อหา (อยู่ด้านขวาของ sidebar) */
.app-header {
  z-index: 100;
  flex: 0 0 auto;
  height: 64px;
  display: flex;
  align-items: center;
  gap: 16px;
  margin: 12px 16px 12px;
  padding: 0 16px 0 24px;
  border: 1px solid var(--gs-line);
  border-radius: var(--gs-radius);
  background: #ffffff;
  font-family: var(--gs-font);
}

/* แบบ standalone (login, register): เป็นแถบเต็มความกว้างติดขอบบน */
.app-header--standalone {
  height: 72px;
  margin: 0;
  padding: 0 18px 0 8px;
  border-width: 0 0 1px;
  border-radius: 0;
}

.app-header__brand {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 4px;
  min-width: 0;
  text-decoration: none;
}

.app-header__brand-logo {
  width: 72px;
  height: 72px;
  object-fit: contain;
}

.app-header__brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.1;
}

.app-header__brand-name {
  color: var(--gs-ink);
  font-size: 25px;
  font-weight: 800;
  letter-spacing: -0.8px;
}

.app-header__title {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  color: var(--gs-ink);
  font-size: 22px;
  font-weight: 800;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.app-header__search {
  flex: 0 1 280px;
  min-width: 160px;
  height: 40px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 16px;
  background: var(--gs-surface-sunken);
  border: 1px solid transparent;
  border-radius: var(--gs-radius-sm);
  transition: 0.2s ease;
}

.app-header__search:focus-within {
  border-color: var(--gs-action);
  background: #ffffff;
  box-shadow: var(--gs-focus);
}

.search-icon {
  color: var(--gs-ink);
  font-size: 29px;
  line-height: 1;
  transform: rotate(-20deg);
}

.app-header__search input {
  width: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--gs-ink);
  font-family: inherit;
  font-size: 14px;
}

.app-header__search input::placeholder {
  color: var(--gs-muted);
}

.language-switch {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 2px;
  padding: 3px;
  border-radius: var(--gs-radius-sm);
  background: var(--gs-surface-sunken);
  box-shadow: inset 0 0 0 1px var(--gs-line);
}

.language-switch__option {
  min-width: 36px;
  height: 30px;
  padding: 0 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--gs-muted);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.02em;
  cursor: pointer;
}

.language-switch__option:hover {
  color: var(--gs-ink);
}

.language-switch__option[aria-pressed='true'] {
  background: var(--gs-surface);
  color: var(--gs-ink);
  box-shadow: 0 1px 2px rgb(23 32 46 / 12%), inset 0 0 0 1px var(--gs-line);
}

.language-switch__option:focus-visible {
  outline: none;
  box-shadow: var(--gs-focus);
}

.auth-buttons {
  display: flex;
  align-items: center;
  gap: 10px;
}

.btn-login,
.btn-register {
  padding: 8px 16px;
  border-radius: var(--gs-radius-sm);
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
  transition: 0.15s ease;
}

.btn-login {
  color: var(--gs-action);
  background: var(--gs-surface);
  border: 1px solid var(--gs-line-strong);
}

.btn-login:hover {
  background: var(--gs-action-tint);
}

.btn-register {
  color: #ffffff;
  background: var(--gs-action);
}

.btn-register:hover {
  background: var(--gs-action-hover);
}

.btn-login:active,
.btn-register:active {
  transform: scale(0.96);
}

.btn-login:focus-visible,
.btn-register:focus-visible {
  outline: 3px solid var(--gs-action-tint);
  outline-offset: 2px;
}

.btn-register--outline {
  color: var(--gs-action);
  background: var(--gs-surface);
  box-shadow: inset 0 0 0 1px var(--gs-line-strong);
}

.btn-register--outline:hover {
  background: var(--gs-action-tint);
}

.btn-login.btn-auth--current,
.btn-register.btn-auth--current {
  color: #ffffff;
  background: var(--gs-action);
  border-color: var(--gs-action);
  box-shadow: none;
}
</style>
