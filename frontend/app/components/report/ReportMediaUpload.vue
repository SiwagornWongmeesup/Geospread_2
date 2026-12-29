<template>
  <section class="report-incident-form__section report-incident-form__upload" aria-labelledby="upload-heading">
    <h2 id="upload-heading">{{ t('report.mediaHeading') }} <span>{{ t('report.optional') }}</span></h2>
    <p>{{ t('report.mediaHint') }}</p>
    <input
      ref="fileInput"
      type="file"
      multiple
      accept="image/jpeg,image/png,video/mp4"
      class="sr-only"
      :disabled="disabled"
      @change="onSelectFiles"
    >
    <button type="button" class="upload-zone" :disabled="disabled" @click="fileInput?.click()">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 2v12h16V6H4Zm3 10 3.2-4.1 2.4 2.9 1.7-2.1L18 16H7Zm3-5.5A1.5 1.5 0 1 0 10 7.5a1.5 1.5 0 0 0 0 3Z" fill="currentColor" />
      </svg>
      <span>
        <strong>{{ selectedMediaLabel }}</strong>
        <small>{{ files.length ? t('report.mediaUploadOnSubmit') : t('report.mediaLimits') }}</small>
      </span>
    </button>

    <ul v-if="files.length" class="selected-media" :aria-label="t('report.selectedFiles')">
      <li v-for="(item, index) in files" :key="`${item.file.name}-${item.file.lastModified}`" :title="item.file.name">
        <img v-if="item.previewUrl" :src="item.previewUrl" :alt="t('report.previewOf', { name: item.file.name })">
        <span v-else class="selected-media__video">{{ t('report.video') }}</span>
        <span class="selected-media__details">
          <strong>{{ item.file.name }}</strong>
          <small>{{ formatFileSize(item.file.size) }}</small>
        </span>
        <button
          type="button"
          :disabled="disabled"
          :aria-label="t('report.removeFile', { name: item.file.name })"
          @click="removeFile(index)"
        >
          {{ t('report.remove') }}
        </button>
      </li>
    </ul>
  </section>
</template>

<script setup>
// ส่วนแนบรูปภาพและวิดีโอของฟอร์มแจ้งเหตุ (ตรวจสอบจำนวน/ขนาด และแสดงตัวอย่างก่อนส่ง)
const props = defineProps({
  files: { type: Array, required: true },
  disabled: { type: Boolean, default: false },
  maxFiles: { type: Number, default: 5 },
  maxFileSizeBytes: { type: Number, default: 20 * 1024 * 1024 },
})

const emit = defineEmits(['add-files', 'remove-file', 'error'])

const { t } = useLocale()
const fileInput = ref(null)

const selectedMediaLabel = computed(() => {
  if (!props.files.length) {
    return t('report.chooseMedia')
  }
  if (props.files.length === 1) {
    return props.files[0].file.name
  }
  return t('report.filesSelected', { count: props.files.length })
})

const formatFileSize = (size) => `${Math.max(1, Math.round((size / 1024 / 1024) * 10) / 10)} MB`

const onSelectFiles = (event) => {
  const pickedFiles = Array.from(event.target.files ?? [])

  if (props.files.length + pickedFiles.length > props.maxFiles) {
    emit('error', t('report.tooManyFiles', { count: props.maxFiles }))
    event.target.value = ''
    return
  }

  const hasOversizedFile = pickedFiles.some((file) => file.size > props.maxFileSizeBytes)
  if (hasOversizedFile) {
    emit('error', t('report.fileTooLarge'))
    event.target.value = ''
    return
  }

  emit('add-files', pickedFiles)
  // ล้างค่า input เพื่อเลือกไฟล์เดิมซ้ำได้หากผู้ใช้ลบแล้วต้องการเพิ่มใหม่
  event.target.value = ''
}

const removeFile = (index) => {
  emit('remove-file', index)
  if (props.files.length <= 1 && fileInput.value) {
    fileInput.value.value = ''
  }
}

const resetInput = () => {
  if (fileInput.value) {
    fileInput.value.value = ''
  }
}

defineExpose({ resetInput })
</script>

<style scoped>
.report-incident-form__section {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.report-incident-form__upload {
  padding-top: 16px;
  border-top: 1px solid #dce6f1;
}

.report-incident-form__upload h2 {
  margin: 0;
  color: #142d5b;
  font-size: 17px;
  font-weight: 800;
}

.report-incident-form__upload h2 span {
  color: #71809a;
  font-size: 13px;
  font-weight: 600;
}

.report-incident-form__upload > p {
  margin: 5px 0 12px;
  color: #60718c;
  font-size: 13px;
  line-height: 1.45;
}

.upload-zone {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 13px;
  width: 100%;
  min-height: 76px;
  padding: 10px 12px;
  border: 1px dashed #89a8cf;
  border-radius: 11px;
  background: #fbfdff;
  color: #2b5b9a;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.upload-zone:hover,
.upload-zone:focus-visible {
  border-color: #1479ef;
  background: #f4f9ff;
  outline: none;
}

.upload-zone svg {
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
}

.upload-zone strong,
.upload-zone small {
  display: block;
}

.upload-zone strong {
  color: #1b3b70;
  font-size: 13px;
}

.upload-zone small {
  margin-top: 3px;
  color: #52708b;
  font-size: 12px;
}

.selected-media {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 7px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.selected-media li {
  position: relative;
  display: grid;
  grid-template-rows: 52px auto;
  gap: 5px;
  min-width: 0;
  padding: 5px;
  border: 1px solid #dbe6f2;
  border-radius: 8px;
  background: #f9fbff;
}

.selected-media li > img,
.selected-media__video {
  display: grid;
  width: 100%;
  height: 52px;
  min-width: 0;
  place-items: center;
  border-radius: 5px;
  background: #e4efff;
  color: #345a9f;
  object-fit: cover;
  font-size: 12px;
  font-weight: 800;
}

.selected-media__details {
  min-width: 0;
}

.selected-media strong,
.selected-media small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.selected-media strong {
  color: #29457a;
  font-size: 12px;
}

.selected-media small {
  margin-top: 2px;
  color: #7284a9;
  font-size: 12px;
}

.selected-media button {
  position: absolute;
  top: 7px;
  right: 7px;
  border: 0;
  border-radius: 4px;
  background: rgb(130 35 45 / 88%);
  color: #fff;
  font: inherit;
  font-size: 12px;
  font-weight: 800;
  line-height: 1;
  padding: 4px 5px;
  cursor: pointer;
}

.selected-media button:focus-visible {
  outline: 2px solid #1479ef;
  outline-offset: 2px;
}

.selected-media button:disabled {
  opacity: .5;
  cursor: not-allowed;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (min-width: 928px) {
  .upload-zone {
    min-height: 100px;
  }
}
</style>
