<template>
  <!-- ป้ายความน่าเชื่อถือของคนโพสต์ เช่น "คะแนนความน่าเชื่อถือ 25"
       แบบเบาๆ ไม่มีพื้นหลัง สีบอกระดับ ชื่อระดับอยู่ใน tooltip
       รับข้อความมาจากหน้าแม่ (popup บนแผนที่ถูก mount แยก เรียก useLocale เองไม่ได้) -->
  <span
    v-if="hasScore"
    class="trust-badge"
    :class="`trust-badge--${levelKey}`"
    :title="fullTitle"
    :aria-label="fullTitle"
  >
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 1.5 2.5 3.8v3.9c0 3.2 2.3 5.9 5.5 6.8 3.2-.9 5.5-3.6 5.5-6.8V3.8L8 1.5Z" />
    </svg>
    <span>{{ levels.label }}</span>
    <strong>{{ roundedScore }}</strong>
  </span>
</template>

<script setup>
import { getTrustLevelKey } from '~/utils/trustLevel'

const props = defineProps({
  // คะแนน 0–100 (null = ไม่มีเจ้าของโพสต์ เช่น รายงานไม่ระบุตัวตน → ไม่แสดงป้าย)
  score: { type: Number, default: null },
  // ข้อความที่แปลแล้วจาก getTrustLevelLabels(t): { label, new, building, trusted }
  levels: { type: Object, required: true },
  // ข้อความเต็มสำหรับ tooltip / โปรแกรมอ่านหน้าจอ เช่น "คะแนนความน่าเชื่อถือ 25 จาก 100"
  title: { type: String, default: '' },
})

const hasScore = computed(() => props.score !== null && props.score !== undefined && Number.isFinite(Number(props.score)))
const roundedScore = computed(() => Math.round(Number(props.score)))
const levelKey = computed(() => getTrustLevelKey(roundedScore.value))

// tooltip: "คะแนนความน่าเชื่อถือ 25 จาก 100 · เริ่มน่าเชื่อถือ"
const fullTitle = computed(() => {
  const levelLabel = props.levels[levelKey.value]
  if (!levelLabel) {
    return props.title
  }
  return `${props.title} · ${levelLabel}`
})
</script>

<style scoped>
.trust-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
  cursor: help;
}

.trust-badge svg {
  width: 12px;
  height: 12px;
  flex: 0 0 auto;
  fill: currentColor;
}

.trust-badge strong {
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

/* สีบอกระดับ: ผู้ใช้ใหม่ใช้สีเทาฟ้าธรรมดา ไม่ใช่สีเตือน (คนเพิ่งสมัครไม่ได้แปลว่าไม่น่าเชื่อถือ) */
.trust-badge--new { color: #5b6f8c; }
.trust-badge--building { color: #9a6400; }
.trust-badge--trusted { color: #1f7a4d; }
</style>
