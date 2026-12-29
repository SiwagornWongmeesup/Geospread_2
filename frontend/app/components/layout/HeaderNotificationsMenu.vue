<template>
  <div ref="rootElement" class="header-menu">
    <button
      type="button"
      class="icon-button"
      :aria-label="unreadCount ? t('header.notificationsUnread', { count: unreadCount }) : t('header.notifications')"
      :aria-expanded="open"
      aria-controls="header-notifications"
      @click="emit('toggle')"
    >
      <img src="/icons/Notification.svg" alt="" class="icon-button__icon" />
      <span v-if="unreadCount" class="icon-button__badge">{{ unreadCount }}</span>
    </button>

    <Transition name="header-dropdown">
      <div
        v-if="open"
        id="header-notifications"
        class="header-dropdown header-dropdown--notifications"
      >
        <div class="notifications__head">
          <strong>{{ t('header.notifications') }}</strong>
          <button v-if="unreadCount" type="button" @click="markAllRead">{{ t('header.markAllRead') }}</button>
        </div>
        <ul class="notifications__list">
          <li v-for="item in notifications" :key="item.id">
            <NuxtLink
              :to="item.to"
              class="notification-item"
              :class="{ 'notification-item--unread': !item.read }"
              @click="openNotification(item)"
            >
              <span class="notification-item__dot" :class="`notification-item__dot--${item.tone}`" aria-hidden="true" />
              <span class="notification-item__body">
                <strong>{{ notificationText(item).title }}</strong>
                <span>{{ notificationText(item).detail }}</span>
                <time>{{ notificationText(item).time }}</time>
              </span>
            </NuxtLink>
          </li>
        </ul>
        <NuxtLink to="/notifications" class="header-dropdown__footer" @click="emit('close')">
          {{ t('header.viewAllNotifications') }}
        </NuxtLink>
      </div>
    </Transition>
  </div>
</template>

<script setup>
// เมนูการแจ้งเตือนบน AppHeader (ตอนนี้ใช้ข้อมูลจำลอง รอเชื่อมต่อ API การแจ้งเตือน)
defineProps({
  open: { type: Boolean, default: false },
})

const emit = defineEmits(['toggle', 'close'])

const { t, tm } = useLocale()
const rootElement = ref(null)

// TODO: เปลี่ยนเป็นข้อมูลจาก API การแจ้งเตือนเมื่อ backend พร้อม
const notifications = ref([
  { id: 1, index: 0, tone: 'danger', to: '/incidents', read: false },
  { id: 2, index: 1, tone: 'verified', to: '/incidents', read: false },
  { id: 3, index: 2, tone: 'help', to: '/help-requests', read: false },
  { id: 4, index: 3, tone: 'muted', to: '/incidents', read: true },
])

const notificationText = (item) => tm('header.mockNotifications')?.[item.index] ?? {}
const unreadCount = computed(() => notifications.value.filter((item) => !item.read).length)

const markAllRead = () => {
  for (const item of notifications.value) {
    item.read = true
  }
}

const openNotification = (item) => {
  item.read = true
  emit('close')
}

const containsTarget = (target) => Boolean(rootElement.value && rootElement.value.contains(target))
defineExpose({ containsTarget })
</script>

<style scoped>
.header-menu {
  position: relative;
  flex: 0 0 auto;
}

.icon-button {
  position: relative;
  display: grid;
  width: 40px;
  height: 40px;
  padding: 0;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--gs-ink-2);
  cursor: pointer;
}

.icon-button:hover,
.icon-button[aria-expanded='true'] {
  background: var(--gs-surface-sunken);
  color: var(--gs-ink);
}

.icon-button:focus-visible {
  outline: none;
  box-shadow: var(--gs-focus);
}

.icon-button__icon {
  width: 22px;
  height: 22px;
  object-fit: contain;
}

.icon-button__badge {
  position: absolute;
  top: 0;
  right: -2px;
  display: grid;
  min-width: 20px;
  height: 20px;
  box-sizing: border-box;
  padding: 0 5px;
  place-items: center;
  border: 2px solid #ffffff;
  border-radius: 999px;
  background: var(--gs-danger);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
}

.header-dropdown {
  position: absolute;
  z-index: 200;
  top: calc(100% + 12px);
  right: 0;
  overflow: hidden;
  border: 1px solid var(--gs-line);
  border-radius: var(--gs-radius);
  background: var(--gs-surface);
  box-shadow: 0 12px 28px rgb(23 32 46 / 14%);
}

.header-dropdown--notifications {
  width: min(360px, calc(100vw - 32px));
}

.header-dropdown-enter-active,
.header-dropdown-leave-active {
  transition: opacity 140ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.header-dropdown-enter-from,
.header-dropdown-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (prefers-reduced-motion: reduce) {
  .header-dropdown-enter-active,
  .header-dropdown-leave-active {
    transition: none;
  }
}

.notifications__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px 10px;
  border-bottom: 1px solid var(--gs-line);
  color: var(--gs-ink);
  font-size: 15px;
}

.notifications__head button {
  padding: 0;
  border: 0;
  background: none;
  color: var(--gs-action);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.notifications__head button:hover {
  text-decoration: underline;
}

.notifications__list {
  max-height: 360px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.notifications__list li + li {
  border-top: 1px solid var(--gs-line);
}

.notification-item {
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr);
  gap: 12px;
  padding: 12px 16px;
  color: inherit;
  text-decoration: none;
}

.notification-item--unread {
  background: #f7f9fc;
}

.notification-item:hover,
.notification-item:focus-visible {
  outline: none;
  background: var(--gs-surface-sunken);
}

.notification-item__dot {
  width: 8px;
  height: 8px;
  margin-top: 7px;
  border-radius: 50%;
  background: var(--gs-line-strong);
}

.notification-item__dot--danger {
  background: var(--gs-danger);
}

.notification-item__dot--verified {
  background: var(--gs-verified);
}

.notification-item__dot--help {
  background: var(--gs-help);
}

.notification-item__body {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.notification-item__body strong {
  color: var(--gs-ink);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.45;
}

.notification-item--unread .notification-item__body strong {
  font-weight: 700;
}

.notification-item__body span,
.notification-item__body time {
  color: var(--gs-muted);
  font-size: 13px;
  line-height: 1.4;
}

.header-dropdown__footer {
  display: block;
  padding: 12px 16px;
  border-top: 1px solid var(--gs-line);
  color: var(--gs-action);
  font-size: 14px;
  font-weight: 600;
  text-align: center;
  text-decoration: none;
}

.header-dropdown__footer:hover {
  background: var(--gs-surface-sunken);
}
</style>
