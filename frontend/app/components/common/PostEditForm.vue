<template>
  <!-- ฟอร์มแก้ไขโพสต์ของตัวเอง ใช้ร่วมกันทั้งคำขอความช่วยเหลือและรายงานเหตุ
       หน้าแม่เป็นคนเรียก API (รับ event submit) -->
  <form class="edit-form" novalidate @submit.prevent="submit">
    <!-- ข้อความ -->
    <label class="edit-form__field">
      <span class="edit-form__label">{{ t('postEdit.descriptionLabel') }}</span>
      <textarea
        v-model="description"
        rows="5"
        maxlength="1000"
        :aria-invalid="Boolean(descriptionError)"
        :aria-describedby="descriptionError ? errorIds.description : undefined"
      ></textarea>
      <span class="edit-form__hint">{{ description.trim().length }}/1000</span>
      <span v-if="descriptionError" :id="errorIds.description" class="edit-form__error">{{ descriptionError }}</span>
    </label>

    <!-- จำนวนคน (เฉพาะคำขอความช่วยเหลือ) -->
    <label v-if="initial.peopleCount !== null && initial.peopleCount !== undefined" class="edit-form__field edit-form__field--narrow">
      <span class="edit-form__label">{{ t('postEdit.peopleLabel') }}</span>
      <input
        v-model.number="peopleCount"
        type="number"
        min="1"
        max="999"
        inputmode="numeric"
        :aria-invalid="Boolean(peopleError)"
      >
      <span v-if="peopleError" class="edit-form__error">{{ peopleError }}</span>
    </label>

    <!-- รูป / ไฟล์แนบ: รูปเดิมกดเอาออกได้ เพิ่มรูปใหม่ได้จนครบจำนวน -->
    <fieldset class="edit-form__field">
      <legend class="edit-form__label">{{ t('postEdit.mediaLabel', { max: maxMedia }) }}</legend>
      <ul class="edit-form__media">
        <li v-for="media in keptMedia" :key="`old-${media.media_id}`">
          <video v-if="media.media_type === 'video'" :src="media.media_url" muted playsinline></video>
          <img v-else :src="media.media_url" :alt="t('postEdit.existingPhoto')">
          <button type="button" class="edit-form__remove" :aria-label="t('postEdit.removePhoto')" @click="removeExisting(media.media_id)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>
          </button>
        </li>
        <li v-for="(item, index) in newFiles" :key="`new-${item.previewUrl}`">
          <video v-if="item.file.type.startsWith('video/')" :src="item.previewUrl" muted playsinline></video>
          <img v-else :src="item.previewUrl" :alt="item.file.name">
          <span class="edit-form__new-badge">{{ t('postEdit.newBadge') }}</span>
          <button type="button" class="edit-form__remove" :aria-label="t('postEdit.removePhoto')" @click="removeNew(index)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>
          </button>
        </li>
        <li v-if="mediaCount < maxMedia" class="edit-form__add">
          <label>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            <span>{{ t('postEdit.addPhoto') }}</span>
            <input type="file" multiple :accept="acceptTypes" class="visually-hidden" @change="addFiles">
          </label>
        </li>
      </ul>
      <span v-if="mediaError" class="edit-form__error">{{ mediaError }}</span>
    </fieldset>

    <!-- ตำแหน่ง: แตะแผนที่หรือลากหมุดเพื่อย้าย -->
    <fieldset class="edit-form__field">
      <legend class="edit-form__label">{{ t('postEdit.locationLabel') }}</legend>
      <p class="edit-form__hint">
        <template v-if="maxMoveMeters">{{ t('postEdit.locationHintLimited', { meters: maxMoveMeters }) }}</template>
        <template v-else>{{ t('postEdit.locationHint') }}</template>
      </p>
      <div class="edit-form__map">
        <MapboxMap
          :center="[initial.lng, initial.lat]"
          :zoom="15"
          :editable-location="location"
          :allow-location-selection="true"
          :show-popup="false"
          @location-select="setLocation"
        />
      </div>
      <p class="edit-form__move" :class="{ 'is-too-far': isTooFar }">
        <template v-if="movedMeters < 1">{{ t('postEdit.notMoved') }}</template>
        <template v-else>{{ t('postEdit.moved', { meters: Math.round(movedMeters) }) }}</template>
        <button v-if="movedMeters >= 1" type="button" class="edit-form__link" @click="resetLocation">{{ t('postEdit.resetLocation') }}</button>
      </p>
      <span v-if="isTooFar" class="edit-form__error">{{ t('postEdit.tooFar', { meters: maxMoveMeters }) }}</span>
    </fieldset>

    <p v-if="errorMessage" class="edit-form__error edit-form__error--block" role="alert">{{ errorMessage }}</p>

    <div class="edit-form__actions">
      <button type="button" class="edit-form__button" :disabled="isSaving" @click="emit('cancel')">{{ t('postEdit.cancel') }}</button>
      <button type="submit" class="edit-form__button edit-form__button--primary" :disabled="isSaving || isTooFar || !hasChanges">
        {{ isSaving ? t('postEdit.saving') : t('postEdit.save') }}
      </button>
    </div>
  </form>
</template>

<script setup>
import MapboxMap from '~/components/map/MapboxMap.vue'

const props = defineProps({
  // ค่าเดิมของโพสต์ { description, peopleCount (null = ไม่มีช่องนี้), lat, lng, media: [{ media_id, media_type, media_url }] }
  initial: { type: Object, required: true },
  maxMedia: { type: Number, default: 5 },
  // ย้ายหมุดได้ไกลสุดกี่เมตร (null = ไม่จำกัด)
  maxMoveMeters: { type: Number, default: null },
  acceptTypes: { type: String, default: 'image/jpeg,image/png' },
  maxFileBytes: { type: Number, default: 20 * 1024 * 1024 },
  isSaving: { type: Boolean, default: false },
  errorMessage: { type: String, default: '' },
})

// submit: { description?, peopleCount?, lat?, lng?, removeMediaIds, newFiles } ส่งเฉพาะช่องที่เปลี่ยน
const emit = defineEmits(['submit', 'cancel'])

const { t } = useLocale()
const errorIds = { description: useId() }

const description = ref(props.initial.description ?? '')
const peopleCount = ref(props.initial.peopleCount ?? null)
const removedIds = ref([])
const newFiles = ref([])
const location = ref({ lat: props.initial.lat, lng: props.initial.lng })
const descriptionError = ref('')
const peopleError = ref('')
const mediaError = ref('')

const keptMedia = computed(() => (props.initial.media ?? []).filter((media) => !removedIds.value.includes(media.media_id)))
const mediaCount = computed(() => keptMedia.value.length + newFiles.value.length)

// ---- รูป ----

const removeExisting = (mediaId) => {
  removedIds.value = [...removedIds.value, mediaId]
}

const removeNew = (index) => {
  URL.revokeObjectURL(newFiles.value[index].previewUrl)
  newFiles.value = newFiles.value.filter((_, itemIndex) => itemIndex !== index)
}

const addFiles = (event) => {
  const input = event.target
  const files = [...(input.files ?? [])]
  input.value = ''
  mediaError.value = ''
  const allowed = props.acceptTypes.split(',')

  for (const file of files) {
    if (mediaCount.value >= props.maxMedia) {
      mediaError.value = t('postEdit.mediaLimit', { max: props.maxMedia })
      break
    }
    if (!allowed.includes(file.type)) {
      mediaError.value = t('postEdit.mediaType')
      continue
    }
    if (file.size > props.maxFileBytes) {
      mediaError.value = t('postEdit.mediaSize', { mb: Math.round(props.maxFileBytes / 1024 / 1024) })
      continue
    }
    newFiles.value = [...newFiles.value, { file, previewUrl: URL.createObjectURL(file) }]
  }
}

onBeforeUnmount(() => {
  for (const item of newFiles.value) {
    URL.revokeObjectURL(item.previewUrl)
  }
})

// ---- ตำแหน่ง ----

const setLocation = (point) => {
  location.value = { lat: point.lat, lng: point.lng }
}

const resetLocation = () => {
  location.value = { lat: props.initial.lat, lng: props.initial.lng }
}

// ระยะทางบนผิวโลก (เมตร) ระหว่างตำแหน่งเดิมกับตำแหน่งใหม่
const distanceMeters = (from, to) => {
  if (!Number.isFinite(from.lat) || !Number.isFinite(from.lng) || !Number.isFinite(to.lat) || !Number.isFinite(to.lng)) {
    return 0
  }
  const toRad = (degree) => (degree * Math.PI) / 180
  const earthRadius = 6371000
  const dLat = toRad(to.lat - from.lat)
  const dLng = toRad(to.lng - from.lng)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(dLng / 2) ** 2
  const clamped = Math.min(1, Math.max(0, a))
  return 2 * earthRadius * Math.asin(Math.sqrt(clamped))
}

const movedMeters = computed(() => distanceMeters({ lat: props.initial.lat, lng: props.initial.lng }, location.value))
const isTooFar = computed(() => Boolean(props.maxMoveMeters) && movedMeters.value > props.maxMoveMeters)

// ---- ส่งฟอร์ม ----

const hasChanges = computed(() => {
  if (description.value.trim() !== (props.initial.description ?? '').trim()) return true
  if (peopleCount.value !== (props.initial.peopleCount ?? null)) return true
  if (removedIds.value.length || newFiles.value.length) return true
  return movedMeters.value >= 1
})

const validate = () => {
  descriptionError.value = ''
  peopleError.value = ''
  const text = description.value.trim()
  if (text.length < 5 || text.length > 1000) {
    descriptionError.value = t('postEdit.descriptionLength')
  }
  if (peopleCount.value !== null) {
    const people = Number(peopleCount.value)
    if (!Number.isInteger(people) || people < 1 || people > 999) {
      peopleError.value = t('postEdit.peopleRange')
    }
  }
  return !descriptionError.value && !peopleError.value
}

const submit = () => {
  if (!validate() || isTooFar.value) {
    return
  }
  const changes = {
    removeMediaIds: removedIds.value,
    newFiles: newFiles.value.map((item) => item.file),
  }
  const text = description.value.trim()
  if (text !== (props.initial.description ?? '').trim()) {
    changes.description = text
  }
  if (peopleCount.value !== null && peopleCount.value !== props.initial.peopleCount) {
    changes.peopleCount = Number(peopleCount.value)
  }
  if (movedMeters.value >= 1) {
    changes.lat = location.value.lat
    changes.lng = location.value.lng
  }
  emit('submit', changes)
}
</script>

<style scoped>
.edit-form {
  display: grid;
  gap: 22px;
}

.edit-form__field {
  display: grid;
  gap: 8px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.edit-form__field--narrow {
  max-width: 200px;
}

.edit-form__label {
  padding: 0;
  color: var(--gs-ink);
  font-size: 15px;
  font-weight: 700;
}

.edit-form textarea,
.edit-form input[type='number'] {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--gs-line-strong);
  border-radius: var(--gs-radius-sm);
  background: var(--gs-surface);
  color: var(--gs-ink);
  font: inherit;
  font-size: 15px;
  line-height: 1.6;
}

.edit-form textarea {
  resize: vertical;
}

.edit-form textarea:focus-visible,
.edit-form input:focus-visible {
  outline: none;
  border-color: var(--gs-action);
  box-shadow: var(--gs-focus);
}

.edit-form [aria-invalid='true'] {
  border-color: var(--gs-danger);
}

.edit-form__hint {
  margin: 0;
  color: var(--gs-muted);
  font-size: 13px;
  line-height: 1.5;
}

.edit-form__error {
  color: var(--gs-danger);
  font-size: 13px;
  font-weight: 600;
}

.edit-form__error--block {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--gs-radius-sm);
  background: var(--gs-danger-tint);
  font-size: 14px;
}

/* รูป: ตารางสี่เหลี่ยมจัตุรัส */
.edit-form__media {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.edit-form__media li {
  position: relative;
  overflow: hidden;
  aspect-ratio: 1;
  border-radius: var(--gs-radius-sm);
  background: var(--gs-surface-sunken);
}

.edit-form__media img,
.edit-form__media video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.edit-form__remove {
  position: absolute;
  top: 6px;
  right: 6px;
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgb(23 32 46 / 70%);
  color: #ffffff;
  cursor: pointer;
}

.edit-form__remove svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.4;
  stroke-linecap: round;
}

.edit-form__remove:focus-visible,
.edit-form__add label:focus-within {
  outline: none;
  box-shadow: var(--gs-focus);
}

.edit-form__new-badge {
  position: absolute;
  bottom: 6px;
  left: 6px;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--gs-action);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
}

.edit-form__add {
  border: 1px dashed var(--gs-line-strong);
  background: var(--gs-paper) !important;
}

.edit-form__add label {
  display: grid;
  height: 100%;
  place-content: center;
  justify-items: center;
  gap: 4px;
  color: var(--gs-action);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.edit-form__add svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
}

/* ซ่อนช่องเลือกไฟล์ แต่ยังกดผ่าน label และใช้คีย์บอร์ดได้ */
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

/* แผนที่ปักหมุด */
.edit-form__map {
  overflow: hidden;
  height: 300px;
  border: 1px solid var(--gs-line);
  border-radius: var(--gs-radius-sm);
  background: var(--gs-surface-sunken);
}

.edit-form__map > * {
  width: 100%;
  height: 100%;
}

.edit-form__move {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin: 0;
  color: var(--gs-muted);
  font-size: 13px;
}

.edit-form__move.is-too-far {
  color: var(--gs-danger);
  font-weight: 600;
}

.edit-form__link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--gs-action);
  font: inherit;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

/* ปุ่ม */
.edit-form__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
}

.edit-form__button {
  min-height: 44px;
  padding: 0 20px;
  border: 1px solid var(--gs-line-strong);
  border-radius: var(--gs-radius-sm);
  background: var(--gs-surface);
  color: var(--gs-ink);
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}

.edit-form__button--primary {
  border-color: var(--gs-action);
  background: var(--gs-action);
  color: #ffffff;
}

.edit-form__button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.edit-form__button:focus-visible,
.edit-form__link:focus-visible {
  outline: none;
  box-shadow: var(--gs-focus);
}

@media (max-width: 640px) {
  .edit-form__map {
    height: 240px;
  }

  .edit-form__actions .edit-form__button {
    flex: 1;
  }
}
</style>
