<script setup>
// หน้าแก้ไขคำขอความช่วยเหลือของตัวเอง (/help-requests/:id/edit)
// แก้ได้: ข้อความ จำนวนคน รูป และตำแหน่ง เฉพาะตอนคำขอยังรอความช่วยเหลือ (ยังไม่ได้รับข้อเสนอใคร)
// ข้อมูลเดิมจาก GET /help-requests/:id บันทึกด้วย PATCH /help-requests/:id
import PostEditForm from '~/components/common/PostEditForm.vue'
import { getApiErrorMessage } from '~/utils/apiError'

definePageMeta({
  showRightPanel: false,
})

const route = useRoute()
const config = useRuntimeConfig()
const { t } = useLocale()
const { getToken, isLoggedIn } = useAuth()

const helpRequestId = computed(() => Number(route.params.helpRequestId))
const request = ref(null)
const isLoading = ref(true)
const loadError = ref('')
const isSaving = ref(false)
const saveError = ref('')

useHead(() => ({ title: `${t('postEdit.helpTitle')} | GeoSpread` }))

const detailPath = computed(() => `/help-requests/${helpRequestId.value}`)

const loadRequest = async () => {
  isLoading.value = true
  loadError.value = ''
  saveError.value = ''
  request.value = null
  try {
    const response = await $fetch(`${config.public.apiBase}/help-requests/${helpRequestId.value}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
    request.value = response.data
    if (!response.data.viewer?.can_edit) {
      loadError.value = t('postEdit.cannotEditHelp')
    }
  } catch (error) {
    loadError.value = getApiErrorMessage(error, t('postEdit.loadFailed'))
  } finally {
    isLoading.value = false
  }
}

// ค่าเดิมส่งให้ฟอร์ม (เจ้าของได้พิกัดจริงจาก API อยู่แล้ว)
const initial = computed(() => {
  if (!request.value) {
    return null
  }
  return {
    description: request.value.description,
    peopleCount: request.value.people_count,
    lat: Number(request.value.lat),
    lng: Number(request.value.lng),
    media: request.value.media ?? [],
  }
})

const save = async (changes) => {
  isSaving.value = true
  saveError.value = ''
  try {
    const formData = new FormData()
    if (changes.description !== undefined) formData.append('description', changes.description)
    if (changes.peopleCount !== undefined) formData.append('people_count', String(changes.peopleCount))
    if (changes.lat !== undefined) {
      formData.append('lat', String(changes.lat))
      formData.append('lng', String(changes.lng))
      formData.append('location_source', 'map')
    }
    for (const mediaId of changes.removeMediaIds) {
      formData.append('remove_media_ids', String(mediaId))
    }
    for (const file of changes.newFiles) {
      formData.append('media', file)
    }

    await $fetch(`${config.public.apiBase}/help-requests/${helpRequestId.value}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${getToken()}` },
      body: formData,
    })
    navigateTo(detailPath.value)
  } catch (error) {
    saveError.value = getApiErrorMessage(error, t('postEdit.saveFailed'))
  } finally {
    isSaving.value = false
  }
}

onMounted(() => {
  if (!isLoggedIn.value) {
    navigateTo({ path: '/login', query: { redirect: route.fullPath } })
    return
  }
  loadRequest()
})

// ถ้าเปลี่ยนรหัสคำขอใน URL ให้โหลดข้อมูลคำขอใหม่ทันที
watch(helpRequestId, (newId, oldId) => {
  if (newId && newId !== oldId && isLoggedIn.value) {
    loadRequest()
  }
})
</script>

<template>
  <main class="edit-page">
    <div class="edit-page__content">
      <NuxtLink :to="detailPath" class="edit-page__back">
        <img src="/icons/Previous-item.svg" alt="" aria-hidden="true">
        {{ t('postEdit.backToPost') }}
      </NuxtLink>

      <section class="edit-page__card" aria-labelledby="edit-title">
        <h1 id="edit-title">{{ t('postEdit.helpTitle') }}</h1>

        <p v-if="isLoading" class="edit-page__state" aria-live="polite">{{ t('postEdit.loading') }}</p>
        <p v-else-if="loadError" class="edit-page__state edit-page__state--error" role="alert">{{ loadError }}</p>

        <PostEditForm
          v-else-if="initial"
          :key="helpRequestId"
          :initial="initial"
          :max-media="5"
          accept-types="image/jpeg,image/png"
          :is-saving="isSaving"
          :error-message="saveError"
          @submit="save"
          @cancel="navigateTo(detailPath)"
        />
      </section>
    </div>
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

@media (max-width: 640px) {
  .edit-page {
    padding: 16px;
  }

  .edit-page__card {
    padding: 20px 18px;
  }
}
</style>
