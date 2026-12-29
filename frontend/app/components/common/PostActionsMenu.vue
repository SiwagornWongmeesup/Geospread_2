<template>
  <!-- ปุ่ม ⋮ ของเจ้าของโพสต์: แก้ไข / ลบ
       ลบต้องกดยืนยันในหน้าต่าง <dialog> ก่อน หน้าแม่เป็นคนเรียก API (รับ event confirm-delete) -->
  <div ref="root" class="post-menu">
    <button
      ref="toggleButton"
      type="button"
      class="post-menu__toggle"
      :aria-label="t('postActions.menuLabel')"
      aria-haspopup="menu"
      :aria-expanded="isOpen"
      @click="toggleMenu"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="5" r="1.9" />
        <circle cx="12" cy="12" r="1.9" />
        <circle cx="12" cy="19" r="1.9" />
      </svg>
    </button>

    <div v-if="isOpen" class="post-menu__list" role="menu" @keydown="handleMenuKeys">
      <NuxtLink ref="firstItem" :to="editTo" class="post-menu__item" role="menuitem" @click="closeMenu">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></svg>
        {{ t('postActions.edit') }}
      </NuxtLink>
      <button type="button" class="post-menu__item post-menu__item--danger" role="menuitem" @click="openConfirm">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3" /></svg>
        {{ t('postActions.delete') }}
      </button>
    </div>

    <dialog ref="confirmDialog" class="post-menu__dialog" :aria-labelledby="dialogTitleId" @close="emit('dialog-closed')">
      <h2 :id="dialogTitleId">{{ confirmTitle }}</h2>
      <p>{{ confirmText }}</p>
      <p v-if="errorMessage" class="post-menu__error" role="alert">{{ errorMessage }}</p>
      <div class="post-menu__actions">
        <button type="button" class="post-menu__button" :disabled="isDeleting" @click="closeConfirm">{{ t('postActions.keep') }}</button>
        <button type="button" class="post-menu__button post-menu__button--danger" :disabled="isDeleting" @click="emit('confirm-delete')">
          {{ isDeleting ? t('postActions.deleting') : t('postActions.confirmDelete') }}
        </button>
      </div>
    </dialog>
  </div>
</template>

<script setup>
const props = defineProps({
  // หน้าแก้ไขของโพสต์นี้ เช่น /help-requests/12/edit
  editTo: { type: String, required: true },
  // ข้อความในหน้าต่างยืนยันลบ
  confirmTitle: { type: String, required: true },
  confirmText: { type: String, required: true },
  // หน้าแม่กำลังเรียก API ลบ / ข้อความ error ถ้าลบไม่สำเร็จ
  isDeleting: { type: Boolean, default: false },
  errorMessage: { type: String, default: '' },
})

const emit = defineEmits(['confirm-delete', 'dialog-closed'])

const { t } = useLocale()
const dialogTitleId = useId()
const root = ref(null)
const toggleButton = ref(null)
const firstItem = ref(null)
const confirmDialog = ref(null)
const isOpen = ref(false)

const closeMenu = () => {
  isOpen.value = false
}

const toggleMenu = async () => {
  isOpen.value = !isOpen.value
  if (isOpen.value) {
    // เปิดเมนูแล้วย้ายโฟกัสไปรายการแรก ใช้คีย์บอร์ดต่อได้เลย
    await nextTick()
    firstItem.value?.$el?.focus()
  }
}

// Esc ปิดเมนูแล้วโฟกัสกลับที่ปุ่ม ⋮ / ลูกศรขึ้นลงเลื่อนระหว่างรายการ
const handleMenuKeys = (event) => {
  if (event.key === 'Escape') {
    closeMenu()
    toggleButton.value?.focus()
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
    return
  }
  event.preventDefault()
  const items = [...root.value.querySelectorAll('.post-menu__item')]
  const index = items.indexOf(document.activeElement)
  let next = index + 1
  if (event.key === 'ArrowUp') {
    next = index - 1
  }
  items[(next + items.length) % items.length]?.focus()
}

// กดที่อื่นนอกเมนู = ปิดเมนู
const handleOutsideClick = (event) => {
  if (isOpen.value && root.value && !root.value.contains(event.target)) {
    closeMenu()
  }
}

const openConfirm = () => {
  closeMenu()
  confirmDialog.value?.showModal()
}

const closeConfirm = () => {
  confirmDialog.value?.close()
}

// หน้าแม่ลบสำเร็จแล้วเรียก closeConfirm ผ่าน ref ได้
defineExpose({ closeConfirm })

onMounted(() => document.addEventListener('click', handleOutsideClick))
onBeforeUnmount(() => document.removeEventListener('click', handleOutsideClick))
</script>

<style scoped>
.post-menu {
  position: relative;
}

.post-menu__toggle {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--gs-muted);
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.post-menu__toggle:hover,
.post-menu__toggle[aria-expanded='true'] {
  background: var(--gs-surface-sunken);
  color: var(--gs-ink);
}

.post-menu__toggle svg {
  width: 20px;
  height: 20px;
  fill: currentColor;
}

.post-menu__list {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 20;
  display: grid;
  min-width: 168px;
  padding: 6px;
  border: 1px solid var(--gs-line);
  border-radius: var(--gs-radius-sm);
  background: var(--gs-surface);
  box-shadow: 0 12px 28px rgb(23 32 46 / 14%);
}

.post-menu__item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 0 12px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--gs-ink);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}

.post-menu__item svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.post-menu__item:hover,
.post-menu__item:focus-visible {
  outline: none;
  background: var(--gs-surface-sunken);
}

.post-menu__item--danger {
  color: var(--gs-danger);
}

.post-menu__toggle:focus-visible,
.post-menu__button:focus-visible {
  outline: none;
  box-shadow: var(--gs-focus);
}

/* หน้าต่างยืนยันลบ */
.post-menu__dialog {
  width: min(400px, calc(100vw - 32px));
  padding: 24px;
  border: 0;
  border-radius: var(--gs-radius);
  background: var(--gs-surface);
  color: var(--gs-ink);
  box-shadow: 0 24px 64px rgb(23 32 46 / 24%);
}

.post-menu__dialog::backdrop {
  background: rgb(23 32 46 / 45%);
}

.post-menu__dialog h2 {
  margin: 0;
  font-size: 19px;
  line-height: 1.4;
}

.post-menu__dialog p {
  margin: 10px 0 0;
  color: var(--gs-ink-2);
  font-size: 14px;
  line-height: 1.6;
}

.post-menu__dialog .post-menu__error {
  color: var(--gs-danger);
}

.post-menu__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}

.post-menu__button {
  min-height: 42px;
  padding: 0 16px;
  border: 1px solid var(--gs-line-strong);
  border-radius: var(--gs-radius-sm);
  background: var(--gs-surface);
  color: var(--gs-ink);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.post-menu__button--danger {
  border-color: var(--gs-danger);
  background: var(--gs-danger);
  color: #ffffff;
}

.post-menu__button:disabled {
  cursor: wait;
  opacity: 0.6;
}
</style>
