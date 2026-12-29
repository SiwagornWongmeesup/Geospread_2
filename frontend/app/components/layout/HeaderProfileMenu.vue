<template>
  <div ref="rootElement" class="header-menu">
    <button
      type="button"
      class="avatar-button"
      :aria-label="t('header.accountMenu', { name: displayName })"
      :aria-expanded="open"
      aria-controls="header-profile"
      @click="emit('toggle')"
    >
      <span class="profile-avatar">
        <img v-if="avatarUrl" :src="avatarUrl" alt="" class="profile-avatar__image" />
        <template v-else>{{ initial }}</template>
      </span>
      <span class="profile-avatar__status" aria-hidden="true" />
    </button>

    <Transition name="header-dropdown">
      <div
        v-if="open"
        id="header-profile"
        class="header-dropdown header-dropdown--profile"
      >
        <div class="profile-card">
          <span class="profile-card__avatar">
            <span class="profile-avatar">
              <img v-if="avatarUrl" :src="avatarUrl" alt="" class="profile-avatar__image" />
              <template v-else>{{ initial }}</template>
            </span>
            <span class="profile-avatar__status" aria-hidden="true" />
          </span>
          <span class="profile-card__text">
            <strong>{{ displayName }}</strong>
            <span>{{ roleLabel }}</span>
          </span>
        </div>
        <div class="profile-menu">
          <NuxtLink :to="profilePath" class="profile-menu__item" @click="emit('close')">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="10" r="3" />
              <path d="M6.5 18.5a6.5 6.5 0 0 1 11 0" />
            </svg>
            {{ t('header.personalInfo') }}
          </NuxtLink>
          <button type="button" class="profile-menu__item profile-menu__item--danger" @click="emit('logout')">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 3v8" />
              <path d="M7.5 6.5a7 7 0 1 0 9 0" />
            </svg>
            {{ t('header.logout') }}
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup>
// เมนูโปรไฟล์บน AppHeader (แสดงรูป/ชื่อย่อ ลิงก์โปรไฟล์ และปุ่มออกจากระบบ)
defineProps({
  open: { type: Boolean, default: false },
  displayName: { type: String, required: true },
  roleLabel: { type: String, required: true },
  avatarUrl: { type: String, default: null },
  initial: { type: String, required: true },
  profilePath: { type: String, required: true },
})

const emit = defineEmits(['toggle', 'close', 'logout'])

const { t } = useLocale()
const rootElement = ref(null)

const containsTarget = (target) => Boolean(rootElement.value && rootElement.value.contains(target))
defineExpose({ containsTarget })
</script>

<style scoped>
.header-menu {
  position: relative;
  flex: 0 0 auto;
}

.avatar-button {
  position: relative;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
}

.avatar-button:focus-visible {
  outline: none;
  box-shadow: var(--gs-focus);
}

.profile-avatar {
  display: grid;
  width: 42px;
  height: 42px;
  overflow: hidden;
  place-items: center;
  border-radius: 50%;
  background: var(--gs-action);
  color: #ffffff;
  font-size: 16px;
  font-weight: 700;
}

.profile-avatar__image {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.profile-avatar__status {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 12px;
  height: 12px;
  box-sizing: border-box;
  border: 2px solid #ffffff;
  border-radius: 50%;
  background: #2f9e57;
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

.header-dropdown--profile {
  width: 280px;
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

.profile-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  border-bottom: 1px solid var(--gs-line);
  background: var(--gs-action-tint);
}

.profile-card__avatar {
  position: relative;
  flex: 0 0 auto;
}

.profile-card__avatar .profile-avatar {
  width: 48px;
  height: 48px;
  font-size: 18px;
}

.profile-card__text {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.profile-card__text strong {
  overflow: hidden;
  color: var(--gs-ink);
  font-size: 15px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-card__text span {
  color: var(--gs-muted);
  font-size: 13px;
}

.profile-menu {
  display: grid;
  padding: 6px 0;
}

.profile-menu__item {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 12px;
  padding: 12px 18px;
  border: 0;
  background: none;
  color: var(--gs-ink-2);
  font-size: 15px;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}

.profile-menu__item:hover,
.profile-menu__item:focus-visible {
  outline: none;
  background: var(--gs-surface-sunken);
  color: var(--gs-ink);
}

.profile-menu__item--danger:hover,
.profile-menu__item--danger:focus-visible {
  background: var(--gs-danger-tint);
  color: var(--gs-danger-hover);
}

.profile-menu__item svg {
  width: 20px;
  height: 20px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}
</style>
