<script setup>
// หน้าแก้ไขรายงานเหตุของตัวเอง (/reports/:id/edit)
// แก้ได้: ข้อความ ไฟล์แนบ และตำแหน่ง (ย้ายได้ไม่เกิน 300 ม.) เฉพาะตอนรายงานยัง "รอตรวจสอบ"
// มีปุ่มลบรายงานด้วย เพราะเปิดมาจาก popup บนแผนที่ได้ (รายงานที่ยังไม่มีหน้ารายละเอียด)
// ข้อมูลเดิมจาก GET /incidents/reports/:id บันทึกด้วย PATCH / ลบด้วย DELETE ที่ path เดียวกัน
import PostEditForm from '~/components/common/PostEditForm.vue'
import { getApiErrorMessage } from '~/utils/apiError'

definePageMeta({
  showRightPanel: false,
})

const route = useRoute()
const config = useRuntimeConfig()
const { t } = useLocale()
const { getToken, isLoggedIn } = useAuth()

const reportId = computed(() => Number(route.params.reportId))
const report = ref(null)
const isLoading = ref(true)
const loadError = ref('')
const isSaving = ref(false)
const saveError = ref('')
const isDeleting = ref(false)
const deleteError = ref('')
const confirmDialog = ref(null)

useHead(() => ({ title: `${t('postEdit.reportTitle')} | GeoSpread` }))

const reportApi = computed(() => `${config.public.apiBase}/incidents/reports/${reportId.value}`)
const authHeaders = () => ({ Authorization: `Bearer ${getToken()}` })

// แก้เสร็จกลับไปหน้ารายละเอียดรายงาน (ถ้ามี) ไม่มีหน้ารายละเอียดก็กลับหน้าหลัก
const returnPath = computed(() => {
  if (report.value?.incident_id) {
    return `/incidents/${report.value.incident_id}/reports/${reportId.value}`
  }
  return '/'
})

const loadReport = async () => {
  isLoading.value = true
  loadError.value = ''
  saveError.value = ''
  report.value = null
  try {
    const response = await $fetch(reportApi.value, { headers: authHeaders() })
    report.value = response.data
    if (!response.data.can_edit) {
      loadError.value = t('postEdit.cannotEditReport')
    }
  } catch (error) {
    loadError.value = getApiErrorMessage(error, t('postEdit.loadFailed'))
  } finally {
    isLoading.value = false
  }
}

const initial = computed(() => {
  if (!report.value) {
    return null
  }
  return {
    description: report.value.description,
    peopleCount: null,
    lat: Number(report.value.lat),
    lng: Number(report.value.lng),
    media: report.value.media ?? [],
  }
})

const save = async (changes) => {
  isSaving.value = true
  saveError.value = ''
  try {
    const formData = new FormData()
    if (changes.description !== undefined) formData.append('description', changes.description)
    if (changes.lat !== undefined) {
      formData.append('lat', String(changes.lat))
      formData.append('lng', String(changes.lng))
    }
    for (const mediaId of changes.removeMediaIds) {
      formData.append('remove_media_ids', String(mediaId))
    }
    for (const file of changes.newFiles) {
      formData.append('media', file)
    }
    await $fetch(reportApi.value, { method: 'PATCH', headers: authHeaders(), body: formData })
    navigateTo(returnPath.value)
  } catch (error) {
    saveError.value = getApiErrorMessage(error, t('postEdit.saveFailed'))
  } finally {
    isSaving.value = false
  }
}

// ---- ลบรายงาน (ซ่อน) ต้องกดยืนยันก่อน ----

const openConfirm = () => {
  deleteError.value = ''
  confirmDialog.value?.showModal()
}

const deleteReport = async () => {
  isDeleting.value = true
  deleteError.value = ''
  try {
    await $fetch(reportApi.value, { method: 'DELETE', headers: authHeaders() })
    confirmDialog.value?.close()
    navigateTo('/')
  } catch (error) {
    deleteError.value = getApiErrorMessage(error, t('postActions.deleteFailed'))
  } finally {
    isDeleting.value = false
  }
}

onMounted(() => {
  if (!isLoggedIn.value) {
    navigateTo({ path: '/login', query: { redirect: route.fullPath } })
    return
  }
  loadReport()
})

// ถ้าเปลี่ยนรหัสรายงานใน URL ให้โหลดข้อมูลรายงานใหม่ทันที
watch(reportId, (newId, oldId) => {
  if (newId && newId !== oldId && isLoggedIn.value) {
    loadReport()
  }
})
</script>

<template>
  <main class="edit-page">
    <div class="edit-page__content">
      <NuxtLink :to="returnPath" class="edit-page__back">
        <img src="/icons/Previous-item.svg" alt="" aria-hidden="true">
        {{ t('postEdit.backToPost') }}
      </NuxtLink>

      <section class="edit-page__card" aria-labelledby="edit-title">
        <h1 id="edit-title">{{ t('postEdit.reportTitle') }}</h1>

        <p v-if="isLoading" class="edit-page__state" aria-live="polite">{{ t('postEdit.loading') }}</p>
        <p v-else-if="loadError" class="edit-page__state edit-page__state--error" role="alert">{{ loadError }}</p>

        <template v-else-if="initial">
          <PostEditForm
            :key="reportId"
            :initial="initial"
            :max-media="report.max_media"
            :max-move-meters="report.max_move_meters"
            accept-types="image/jpeg,image/png,video/mp4"
            :is-saving="isSaving"
            :error-message="saveError"
            @submit="save"
            @cancel="navigateTo(returnPath)"
          />

          <!-- ลบรายงาน: แยกไว้ล่างสุด ห่างจากปุ่มบันทึก กันกดผิด -->
          <div class="edit-page__danger">
            <div>
              <h2>{{ t('postEdit.deleteReportTitle') }}</h2>
              <p>{{ t('postEdit.deleteReportHint') }}</p>
            </div>
            <button type="button" class="edit-page__delete" @click="openConfirm">{{ t('postActions.delete') }}</button>
          </div>
        </template>
      </section>
    </div>

    <dialog ref="confirmDialog" class="edit-page__dialog" aria-labelledby="confirm-delete-title">
      <h2 id="confirm-delete-title">{{ t('postActions.confirmReportTitle') }}</h2>
      <p>{{ t('postActions.confirmReportText') }}</p>
      <p v-if="deleteError" class="edit-page__dialog-error" role="alert">{{ deleteError }}</p>
      <div class="edit-page__dialog-actions">
        <button type="button" class="edit-page__dialog-button" :disabled="isDeleting" @click="confirmDialog?.close()">{{ t('postActions.keep') }}</button>
        <button type="button" class="edit-page__dialog-button edit-page__dialog-button--danger" :disabled="isDeleting" @click="deleteReport">
          {{ isDeleting ? t('postActions.deleting') : t('postActions.confirmDelete') }}
        </button>
      </div>
    </dialog>
  </main>
</template>

<style scoped>
.edit-page {
  min-height: 100%;
  padding: 24px;
  background: var(--gs-paper);
}

.edit-page__content {
  width: min(760px, 100%);
  margin: 0 auto;
}

.edit-page__back {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  color: var(--gs-action);
  font-size: 15px;
  font-weight: 700;
  text-decoration: none;
}

.edit-page__back img {
  width: 20px;
  height: 20px;
}

.edit-page__back:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}

.edit-page__card {
  display: grid;
  gap: 20px;
  margin-top: 12px;
  padding: 28px 32px;
  border: 1px solid var(--gs-line);
  border-radius: var(--gs-radius);
  background: var(--gs-surface);
}

.edit-page__card h1 {
  margin: 0;
  color: var(--gs-ink);
  font-size: 24px;
  font-weight: 700;
  line-height: 1.35;
}

.edit-page__state {
  margin: 0;
  color: var(--gs-muted);
}

.edit-page__state--error {
  padding: 12px 14px;
  border-radius: var(--gs-radius-sm);
  background: var(--gs-pending-tint);
  color: var(--gs-pending);
  font-weight: 600;
}

/* ส่วนลบรายงาน */
.edit-page__danger {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 20px;
  margin-top: 8px;
  padding-top: 20px;
  border-top: 1px solid var(--gs-line);
}

.edit-page__danger h2 {
  margin: 0;
  color: var(--gs-ink);
  font-size: 15px;
  font-weight: 700;
}

.edit-page__danger p {
  margin: 4px 0 0;
  color: var(--gs-muted);
  font-size: 13px;
  line-height: 1.5;
}

.edit-page__delete {
  min-height: 42px;
  padding: 0 18px;
  border: 1px solid var(--gs-danger);
  border-radius: var(--gs-radius-sm);
  background: var(--gs-surface);
  color: var(--gs-danger);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.edit-page__delete:hover {
  background: var(--gs-danger-tint);
}

.edit-page__delete:focus-visible,
.edit-page__dialog-button:focus-visible {
  outline: none;
  box-shadow: var(--gs-focus);
}

/* หน้าต่างยืนยันลบ */
.edit-page__dialog {
  width: min(400px, calc(100vw - 32px));
  padding: 24px;
  border: 0;
  border-radius: var(--gs-radius);
  background: var(--gs-surface);
  color: var(--gs-ink);
  box-shadow: 0 24px 64px rgb(23 32 46 / 24%);
}

.edit-page__dialog::backdrop {
  background: rgb(23 32 46 / 45%);
}

.edit-page__dialog h2 {
  margin: 0;
  font-size: 19px;
}

.edit-page__dialog p {
  margin: 10px 0 0;
  color: var(--gs-ink-2);
  font-size: 14px;
  line-height: 1.6;
}

.edit-page__dialog .edit-page__dialog-error {
  color: var(--gs-danger);
}

.edit-page__dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}

.edit-page__dialog-button {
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

.edit-page__dialog-button--danger {
  border-color: var(--gs-danger);
  background: var(--gs-danger);
  color: #ffffff;
}

.edit-page__dialog-button:disabled {
  cursor: wait;
  opacity: 0.6;
}

@media (max-width: 640px) {
  .edit-page {
    padding: 16px;
  }

  .edit-page__card {
    padding: 20px 18px;
  }
}
</style>
