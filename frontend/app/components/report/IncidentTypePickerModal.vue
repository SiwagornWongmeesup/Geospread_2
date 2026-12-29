<template>
  <Teleport to="body">
    <div v-if="open" class="incident-type-modal-backdrop" @click.self="emit('close')">
      <section
        class="incident-type-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="type-picker-title"
        @keydown.esc="emit('close')"
      >
        <header class="incident-type-modal__header">
          <div>
            <h2 id="type-picker-title">{{ t('report.pickerTitle') }}</h2>
            <p>{{ t('report.pickerHint') }}</p>
          </div>
          <button
            type="button"
            class="modal-close-button"
            :aria-label="t('report.pickerClose')"
            @click="emit('close')"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" />
            </svg>
          </button>
        </header>

        <label class="type-search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m20 20-4.2-4.2m1.2-4.8a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" />
          </svg>
          <input ref="searchInput" v-model="searchQuery" type="search" :placeholder="t('report.pickerSearch')">
        </label>
        <p class="type-search__hint">{{ t('report.pickerSearchHint') }}</p>

        <div v-if="filteredGroups.length" class="type-picker-groups">
          <section
            v-for="group in filteredGroups"
            :key="group.id"
            class="type-picker-group"
            :aria-labelledby="`type-group-${group.id}`"
          >
            <header class="type-picker-group__heading">
              <span class="type-picker-group__icon" :style="{ backgroundColor: groupColor(group.id) }" aria-hidden="true">
                <img :src="group.iconUrl || '/icons/Alert.svg'" alt="">
              </span>
              <h3 :id="`type-group-${group.id}`">{{ categoryLabel(group) }}</h3>
              <span class="type-picker-group__count">{{ t('report.typeCount', { count: group.types.length }) }}</span>
            </header>
            <div class="type-picker-grid">
              <button
                v-for="incidentType in group.types"
                :key="incidentType.id"
                type="button"
                class="type-picker-option"
                :class="{ 'type-picker-option--selected': selectedTypeId === incidentType.id }"
                :aria-pressed="selectedTypeId === incidentType.id"
                @click="emit('select', incidentType)"
              >
                <span class="type-picker-option__icon" :style="{ backgroundColor: iconColor(incidentType) }" aria-hidden="true">
                  <img :src="incidentType.iconUrl || '/icons/Alert.svg'" alt="">
                </span>
                <span>{{ typeLabel(incidentType) }}</span>
                <svg
                  v-if="selectedTypeId === incidentType.id"
                  class="type-picker-option__check"
                  viewBox="0 0 24 24"
                  :aria-label="t('report.selected')"
                >
                  <path d="m7.5 12.5 3 3 6-7" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.3" />
                </svg>
              </button>
            </div>
          </section>
        </div>
        <p v-else-if="isLoading" class="type-picker-empty">{{ t('report.pickerLoading') }}</p>
        <p v-else-if="loadError" class="type-picker-empty">{{ t('report.pickerLoadError') }}</p>
        <p v-else class="type-picker-empty">{{ t('report.pickerNoResults') }}</p>

        <p class="type-picker-footnote">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 15h-2v-6h2v6Zm0-8h-2V7h2v2Z" fill="currentColor" />
          </svg>
          {{ t('report.pickerFooter') }}
        </p>
      </section>
    </div>
  </Teleport>
</template>

<script setup>
// หน้าต่างเลือกประเภทเหตุการณ์ทั้งหมดแบบค้นหาได้ (เปิดจากปุ่ม "ดูเพิ่มเติม" ในฟอร์มแจ้งเหตุ)
const props = defineProps({
  open: { type: Boolean, default: false },
  groups: { type: Array, default: () => [] },
  selectedTypeId: { type: String, default: null },
  isLoading: { type: Boolean, default: false },
  loadError: { type: Boolean, default: false },
  typeLabel: { type: Function, required: true },
  categoryLabel: { type: Function, required: true },
  iconColor: { type: Function, required: true },
})

const emit = defineEmits(['close', 'select'])

const { t } = useLocale()
const searchQuery = ref('')
const searchInput = ref(null)

const groupColor = (categoryCode) => {
  if (categoryCode === 'natural_disaster' || categoryCode === 'environment') {
    return '#2ca86a'
  }
  return '#1479ef'
}

const normalizedSearch = computed(() => searchQuery.value.trim().toLocaleLowerCase())

const filteredGroups = computed(() => {
  const result = []
  for (const group of props.groups) {
    const matchesCategory = !normalizedSearch.value
      || props.categoryLabel(group).toLocaleLowerCase().includes(normalizedSearch.value)

    let matchingTypes = group.types
    if (!matchesCategory) {
      matchingTypes = group.types.filter((type) => (
        props.typeLabel(type).toLocaleLowerCase().includes(normalizedSearch.value)
      ))
    }

    if (matchingTypes.length > 0) {
      result.push({ ...group, types: matchingTypes })
    }
  }
  return result
})

// เปิดหน้าต่างใหม่: ล้างคำค้นหาแล้วโฟกัสช่องค้นหาให้อัตโนมัติ
watch(() => props.open, async (isOpen) => {
  if (!isOpen) {
    return
  }
  searchQuery.value = ''
  await nextTick()
  searchInput.value?.focus()
})
</script>

<style scoped>
.incident-type-modal-backdrop {
  position: fixed;
  z-index: 1000;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgb(14 34 66 / 48%);
  backdrop-filter: blur(3px);
}

.incident-type-modal {
  width: min(100%, 720px);
  max-height: min(832px, calc(100dvh - 40px));
  overflow: auto;
  padding: 25px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 22px 58px rgb(7 27 62 / 28%);
  animation: modal-enter 180ms cubic-bezier(.2, .8, .2, 1);
}

.incident-type-modal__header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
}

.incident-type-modal h2 {
  margin: 0;
  color: #102968;
  font-size: 25px;
  line-height: 1.2;
}

.incident-type-modal__header p {
  margin: 6px 0 0;
  color: #60718c;
  font-size: 14px;
  line-height: 1.4;
}

.modal-close-button {
  display: grid;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  padding: 0;
  place-items: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #527096;
  cursor: pointer;
}

.modal-close-button:hover {
  background: #eff5fc;
  color: #163b70;
}

.modal-close-button:focus-visible {
  outline: 3px solid rgb(20 121 239 / 20%);
}

.modal-close-button svg {
  width: 22px;
  height: 22px;
}

.type-search {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 16px;
  padding: 0 13px;
  border: 1px solid #c9d8ea;
  border-radius: 10px;
  color: #6d82a0;
}

.type-search:focus-within {
  border-color: #1479ef;
  outline: 3px solid rgb(20 121 239 / 14%);
}

.type-search svg {
  width: 21px;
  height: 21px;
  flex: 0 0 auto;
}

.type-search input {
  width: 100%;
  min-height: 42px;
  border: 0;
  outline: 0;
  background: transparent;
  color: #17345f;
  font: inherit;
  font-size: 14px;
}

.type-search input::placeholder {
  color: #8291a8;
}

.type-search__hint {
  margin: 6px 0 0;
  color: #74849b;
  font-size: 12px;
}

.type-picker-groups {
  display: grid;
  gap: 18px;
  margin-top: 20px;
}

.type-picker-group__heading {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 9px;
}

.type-picker-group__icon {
  display: grid;
  width: 30px;
  height: 30px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 999px;
}

.type-picker-group__icon img {
  width: 17px;
  height: 17px;
  object-fit: contain;
  filter: brightness(0) invert(1);
}

.type-picker-group h3 {
  margin: 0;
  color: #17345f;
  font-size: 16px;
}

.type-picker-group__count {
  padding: 3px 9px;
  border-radius: 999px;
  background: #f0f4f9;
  color: #7a899d;
  font-size: 12px;
  font-weight: 700;
}

.type-picker-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding-left: 39px;
}

.type-picker-option {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 45px;
  padding: 9px 10px;
  border: 1px solid #dbe6f2;
  border-radius: 10px;
  background: #fbfdff;
  color: #314866;
  font: inherit;
  font-size: 12px;
  font-weight: 750;
  text-align: left;
  cursor: pointer;
  transition: border-color 160ms ease, background 160ms ease;
}

.type-picker-option__icon {
  display: grid;
  width: 25px;
  height: 25px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 999px;
}

.type-picker-option__icon img {
  width: 15px;
  height: 15px;
  object-fit: contain;
  filter: brightness(0) invert(1);
}

.type-picker-option:hover {
  border-color: #8bbcf2;
  background: #f4f9ff;
}

.type-picker-option:focus-visible {
  outline: 3px solid rgb(20 121 239 / 20%);
  outline-offset: 1px;
}

.type-picker-option--selected {
  border-color: #1479ef;
  background: #eff7ff;
  color: #096bdc;
}

.type-picker-option__check {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 16px;
  height: 16px;
  color: #1479ef;
}

.type-picker-empty {
  margin: 24px 0;
  padding: 16px;
  border-radius: 10px;
  background: #f5f8fc;
  color: #5e728f;
  font-size: 14px;
  text-align: center;
}

.type-picker-footnote {
  display: flex;
  gap: 9px;
  align-items: center;
  margin: 20px 0 0;
  padding: 11px 14px;
  border-radius: 10px;
  background: #eaf4ff;
  color: #3670bd;
  font-size: 12px;
  font-weight: 650;
  line-height: 1.4;
}

.type-picker-footnote svg {
  width: 19px;
  height: 19px;
  flex: 0 0 auto;
  color: #1479ef;
}

@keyframes modal-enter {
  from {
    opacity: 0;
    transform: translateY(12px) scale(.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (max-width: 608px) {
  .incident-type-modal-backdrop {
    padding: 11px;
  }
  .incident-type-modal {
    max-height: calc(100dvh - 22px);
    padding: 18px;
    border-radius: 13px;
  }
  .incident-type-modal h2 {
    font-size: 21px;
  }
  .type-picker-group__heading {
    align-items: flex-start;
    flex-wrap: wrap;
  }
  .type-picker-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    padding-left: 0;
  }
}
</style>
