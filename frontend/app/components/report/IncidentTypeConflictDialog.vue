<template>
  <Teleport to="body">
    <div v-if="open" class="incident-type-modal-backdrop" @click.self="emit('close')">
      <section
        ref="dialogRef"
        class="incident-type-modal type-conflict-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="type-conflict-title"
        tabindex="-1"
        @keydown.esc="emit('close')"
      >
        <h2 id="type-conflict-title">{{ t('report.conflictTitle') }}</h2>
        <p>
          {{ t('report.conflictSuggested') }} <strong>{{ suggestedLabel }}</strong><br>
          {{ t('report.conflictChosen') }} <strong>{{ selectedLabel }}</strong>
        </p>
        <div class="type-conflict-modal__actions">
          <button type="button" class="button button--secondary" @click="emit('use-suggested')">
            {{ t('report.conflictChange', { type: suggestedLabel }) }}
          </button>
          <button type="button" class="button button--primary" @click="emit('keep-selected')">
            {{ t('report.conflictKeep', { type: selectedLabel }) }}
          </button>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue'

// หน้าต่างยืนยันเมื่อประเภทที่ผู้ใช้เลือกต่างจากคำแนะนำจากข้อความที่พิมพ์
const props = defineProps({
  open: { type: Boolean, default: false },
  suggestedLabel: { type: String, default: '' },
  selectedLabel: { type: String, default: '' },
})

const emit = defineEmits(['close', 'use-suggested', 'keep-selected'])
const { t } = useLocale()
const dialogRef = ref(null)

// โฟกัสกล่องเมื่อเปิด เพื่อให้กดปุ่ม Escape ปิดได้ทันที
watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      await nextTick()
      dialogRef.value?.focus()
    }
  },
)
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
  width: min(100%, 544px);
  max-height: min(832px, calc(100dvh - 40px));
  overflow: auto;
  padding: 25px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 22px 58px rgb(7 27 62 / 28%);
  animation: modal-enter 180ms cubic-bezier(.2, .8, .2, 1);
}

.incident-type-modal h2 {
  margin: 0;
  color: #102968;
  font-size: 25px;
  line-height: 1.2;
}

.type-conflict-modal > p {
  margin: 13px 0 0;
  color: #60718c;
  line-height: 1.55;
}

.type-conflict-modal__actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-top: 22px;
}

.button {
  min-height: 48px;
  border-radius: 10px;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}

.button--secondary {
  border: 1px solid #b9cae0;
  background: #fff;
  color: #21416f;
}

.button--secondary:hover,
.button--secondary:focus-visible {
  border-color: #1479ef;
  color: #0b61c2;
  outline: none;
}

.button--primary {
  border: 0;
  background: #e8333c;
  color: #fff;
}

.button--primary:hover,
.button--primary:focus-visible {
  background: #cf202a;
  outline: none;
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
  .type-conflict-modal__actions {
    grid-template-columns: 1fr;
  }
}
</style>
