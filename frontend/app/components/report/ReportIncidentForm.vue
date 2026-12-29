<template>
  <form class="report-incident-form" :class="{ 'report-incident-form--wizard': isWizard }" @submit.prevent="onFormSubmit">
    <header class="report-incident-form__intro">
      <h1>{{ t('report.title') }}</h1>
      <p>{{ t('report.subtitle') }}</p>
    </header>

    <!-- ยังไม่ได้เข้าสู่ระบบ: บอกตั้งแต่แรก และเก็บข้อความที่กรอกไว้ก่อนไปหน้าเข้าสู่ระบบ -->
    <LoginRequiredNotice
      v-if="!isLoggedIn"
      :message="t('report.loginRequired')"
      redirect="/report-incident"
      @before-login="saveLoginDraft"
    />

    <!-- อันตรายต่อชีวิต: โทรก่อน แล้วค่อยแจ้งในแอป -->
    <EmergencyCallStrip v-if="!isWizard || currentStep === 0" />

    <!-- มือถือ: แบ่งฟอร์มเป็นขั้นตอน แถบนี้บอกว่าอยู่ขั้นไหนและเหลืออีกกี่ขั้นถึงส่งรายงาน -->
    <FormSteps v-if="isWizard" ref="stepStatus" :steps="wizardSteps" :current="currentStep" :label="t('report.stepsLabel')" />

    <div class="report-incident-form__body">
      <div class="report-incident-form__fields" :class="{ 'report-incident-form__fields--fill': isWizard && currentStepId === 'details' }">
        <label v-show="showStep('details')" class="report-incident-form__section report-incident-form__details">
          <span>{{ t('report.whatHappened') }} <b aria-hidden="true">*</b></span>
          <textarea
            ref="detailsInput"
            v-model="details"
            rows="4"
            maxlength="500"
            required
            :placeholder="t('report.detailsPlaceholder')"
            :aria-invalid="stepErrorField === 'details' ? 'true' : undefined"
            :aria-describedby="stepErrorField === 'details' ? 'report-feedback' : undefined"
          />
          <em>{{ details.length }}/500</em>
        </label>

        <section v-show="showStep('type')" class="report-incident-form__section incident-suggestions" aria-labelledby="suggested-types-heading">
          <header class="incident-suggestions__heading">
            <div>
              <h2 id="suggested-types-heading">{{ t('report.typeHeading') }} <span>{{ t('report.optional') }}</span></h2>
              <p>{{ suggestionNote }}</p>
            </div>
            <button ref="moreTypesButton" type="button" class="more-types-button" @click="openTypePicker">
              {{ t('report.seeMore') }}
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h13m-5-5 5 5-5 5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" />
              </svg>
            </button>
          </header>

          <div v-if="visibleIncidentTypes.length" class="suggested-type-grid" role="group" :aria-label="t('report.quickTypesLabel')">
            <button
              v-for="incidentType in visibleIncidentTypes"
              :key="incidentType.id"
              type="button"
              class="suggested-type"
              :class="{ 'suggested-type--selected': userSelectedTypeId === incidentType.id }"
              :aria-pressed="userSelectedTypeId === incidentType.id"
              @click="selectIncidentType(incidentType)"
            >
              <span class="suggested-type__icon" :style="{ backgroundColor: iconColor(incidentType) }" aria-hidden="true">
                <img :src="incidentType.iconUrl || '/icons/Alert.svg'" alt="">
              </span>
              <span>{{ typeLabel(incidentType) }}</span>
              <svg v-if="userSelectedTypeId === incidentType.id" class="suggested-type__check" viewBox="0 0 24 24" :aria-label="t('report.selected')">
                <path d="m7.5 12.5 3 3 6-7" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.3" />
              </svg>
            </button>
          </div>
        </section>

        <ReportMediaUpload
          v-show="showStep('media')"
          ref="mediaUpload"
          :files="selectedFiles"
          :disabled="isSubmitting"
          :max-files="maxMediaFiles"
          :max-file-size-bytes="maxMediaFileSizeBytes"
          @add-files="addSelectedFiles"
          @remove-file="removeSelectedFile"
          @error="handleMediaError"
        />

        <div
          v-if="feedback"
          id="report-feedback"
          class="report-incident-form__feedback"
          :class="{ 'report-incident-form__feedback--error': stepErrorField }"
          role="status"
        >
          <span>{{ feedback }}</span>
          <button v-if="needsLogin" type="button" class="feedback-login" @click="goToLogin">{{ t('header.login') }}</button>
        </div>
      </div>

      <ReportIncidentRightPanel ref="locationPanel" v-show="showStep('location')" class="report-incident-form__location">
        <template v-if="!isWizard" #action>
          <footer class="report-incident-form__action-row">
            <button type="button" class="button button--secondary" :disabled="isSubmitting" @click="saveMockDraft">{{ t('report.saveDraft') }}</button>
            <button v-if="isLoggedIn" type="submit" class="button button--primary" :disabled="isSubmitting">{{ isSubmitting ? t('report.submitting') : t('report.submit') }}</button>
            <button v-else type="button" class="button button--primary" @click="showLoginPrompt()">{{ t('report.loginToSubmit') }}</button>
          </footer>
        </template>
      </ReportIncidentRightPanel>
    </div>

    <!-- ปุ่มย้อนกลับ / ถัดไป ของแต่ละขั้น ขั้นสุดท้ายเป็นปุ่มส่งรายงาน -->
    <FormStepActions
      v-if="isWizard"
      :is-first="currentStep === 0"
      :is-last="isLastStep"
      :disabled="isSubmitting"
      @cancel="cancelReport"
      @back="goToStep(currentStep - 1)"
      @next="nextStep"
    >
      <template #submit>
        <button v-if="isLoggedIn" type="submit" class="step-actions__button step-actions__button--primary" :disabled="isSubmitting">
          {{ isSubmitting ? t('report.submitting') : t('report.submit') }}
        </button>
        <button v-else type="button" class="step-actions__button step-actions__button--primary" @click="showLoginPrompt()">{{ t('report.loginToSubmit') }}</button>
      </template>
    </FormStepActions>
  </form>

  <IncidentTypePickerModal
    :open="isTypePickerOpen"
    :groups="incidentTypeGroups"
    :selected-type-id="userSelectedTypeId"
    :is-loading="isLoadingTypeCache"
    :load-error="catalogLoadError"
    :type-label="typeLabel"
    :category-label="categoryLabel"
    :icon-color="iconColor"
    @close="closeTypePicker"
    @select="(type) => selectIncidentType(type, true)"
  />

  <IncidentTypeConflictDialog
    :open="isTypeConflictDialogOpen"
    :suggested-label="typeLabel(detectedSuggestion)"
    :selected-label="typeLabel(userSelectedType)"
    @close="closeTypeConflictDialog"
    @use-suggested="changeToSuggestedType"
    @keep-selected="confirmSelectedTypeDespiteConflict"
  />
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { getRecommendedIncidentTypes, toDisplayIncidentCategory, toDisplayKeywordType } from '~/composables/useReportIncident'
import ReportIncidentRightPanel from '~/components/report/ReportIncidentRightPanel.vue'
import ReportMediaUpload from '~/components/report/ReportMediaUpload.vue'
import IncidentTypePickerModal from '~/components/report/IncidentTypePickerModal.vue'
import IncidentTypeConflictDialog from '~/components/report/IncidentTypeConflictDialog.vue'
import FormSteps from '~/components/common/FormSteps.vue'
import LoginRequiredNotice from '~/components/common/LoginRequiredNotice.vue'
import EmergencyCallStrip from '~/components/common/EmergencyCallStrip.vue'
import FormStepActions from '~/components/common/FormStepActions.vue'

const {
  userSelectedTypeId,
  userSelectedType,
  incidentLocation,
  reporterLocation,
  selectUserSelectedType,
  clearUserSelectedType,
  restoreLocations,
  fetchReportTypeCache: loadReportTypeCacheApi,
  submitIncidentReport,
} = useReportIncident()
const { t } = useLocale()
const { getToken, isLoggedIn } = useAuth()
const { setPendingMapFocus } = useHomeDashboard()
const { isMobile } = useResponsiveView()

// ชื่อประเภท/หมวดมาจาก Database (ภาษาไทย) ถ้ามีคำแปลใน locale ตาม type_code จะใช้คำแปลแทน
const localizedLabel = (prefix, item) => {
  if (!item) return ''
  const key = `${prefix}.${item.id}`
  const translated = t(key)
  if (translated === key) {
    return item.label
  }
  return translated
}
const typeLabel = (incidentType) => localizedLabel('incidentTypes', incidentType)
const categoryLabel = (category) => localizedLabel('incidentCategories', category)

// ---- ขั้นตอนบนมือถือ: เกิดอะไรขึ้น → ประเภท → ตำแหน่ง → รูปภาพและส่ง ----
const isWizard = computed(() => isMobile.value)
const wizardSteps = [
  { id: 'details', label: 'report.stepDetails' },
  { id: 'type', label: 'report.stepType' },
  { id: 'location', label: 'report.stepLocation' },
  { id: 'media', label: 'report.stepMedia' },
]
const currentStep = ref(0)
const stepStatus = ref(null)
const detailsInput = ref(null)
const locationPanel = ref(null)
const mediaUpload = ref(null)
const moreTypesButton = ref(null)
const stepErrorField = ref('')

const isLastStep = computed(() => currentStep.value === wizardSteps.length - 1)
const currentStepId = computed(() => wizardSteps[currentStep.value].id)
const showStep = (id) => !isWizard.value || wizardSteps[currentStep.value].id === id

const details = ref('')
const selectedFiles = useState('report-incident-selected-media', () => [])
const feedback = ref('')
const isSubmitting = ref(false)
const isTypePickerOpen = ref(false)
const keywordTypeCache = ref([])
const incidentTypeGroups = ref([])
const isLoadingTypeCache = ref(false)
const catalogLoadError = ref(false)
const isTypeConflictDialogOpen = ref(false)
const allowTypeConflict = ref(false)
const needsLogin = ref(false)

const maxMediaFiles = 5
const maxMediaFileSizeBytes = 20 * 1024 * 1024
const loginDraftKey = 'geospread-report-incident-login-draft'

const iconColorByType = {
  flood: '#1479ef', storm: '#6d5dfb', drought: '#f0b429', wildfire: '#e8333c', tsunami: '#1479ef', earthquake: '#e8333c',
  traffic_accident: '#1479ef', vehicle_obstruction: '#596b8a', road_damage: '#53678a', road_obstruction: '#e8333c', building_fire: '#e84431',
  violent_incident: '#e8333c', lost_item: '#1479ef', missing_person: '#f47b22', dangerous_animal: '#9a5131',
  pm25: '#67809f', chemical_odor: '#14a6a2', power_outage: '#f0a72c', water_supply_outage: '#1479ef',
}
const iconColor = (incidentType) => incidentType.markerColor ?? iconColorByType[incidentType.id] ?? '#1479ef'

const recommendedTypes = computed(() => getRecommendedIncidentTypes(details.value, keywordTypeCache.value))
const detectedSuggestion = computed(() => recommendedTypes.value[0] ?? null)
const quickIncidentTypes = computed(() => incidentTypeGroups.value
  .flatMap((group) => group.types)
  .filter((type) => type.isQuick)
  .slice(0, 4))

const visibleIncidentTypes = computed(() => {
  const prioritized = [userSelectedType.value, ...recommendedTypes.value].filter(Boolean)
  let typesToShow = prioritized.length ? prioritized : quickIncidentTypes.value
  if (isWizard.value) {
    typesToShow = [...prioritized, ...quickIncidentTypes.value]
  }
  return [...new Map(typesToShow.map((type) => [type.id, type])).values()]
})

const hasTypeConflict = computed(() => Boolean(
  userSelectedType.value?.databaseTypeId
  && detectedSuggestion.value?.databaseTypeId
  && userSelectedType.value.databaseTypeId !== detectedSuggestion.value.databaseTypeId,
))

const suggestionNote = computed(() => {
  if (userSelectedType.value) return t('report.noteSelected', { type: typeLabel(userSelectedType.value) })
  if (details.value.trim().length < 2) return t('report.noteStart')
  if (isLoadingTypeCache.value) return t('report.noteLoading')
  if (detectedSuggestion.value) return t('report.noteSuggested', { type: typeLabel(detectedSuggestion.value) })
  if (catalogLoadError.value) return t('report.noteLoadError')
  return t('report.noteDefault')
})

const scrollPageToTop = () => {
  window.scrollTo({ top: 0 })
  const pageScroller = document.querySelector('.desktop-shell__main')
  if (pageScroller) {
    pageScroller.scrollTo({ top: 0 })
  }
}

const locateIfEmpty = () => {
  if (!incidentLocation.value) {
    locationPanel.value?.locate()
  }
}

const goToStep = async (index) => {
  currentStep.value = Math.min(Math.max(index, 0), wizardSteps.length - 1)
  feedback.value = ''
  stepErrorField.value = ''
  needsLogin.value = false
  await nextTick()
  scrollPageToTop()
  stepStatus.value?.focus()
  if (wizardSteps[currentStep.value].id === 'location') {
    locateIfEmpty()
  }
}

const showStepError = (field, message) => {
  stepErrorField.value = field
  feedback.value = message
  if (field === 'details') {
    detailsInput.value?.focus()
  }
}

const nextStep = () => {
  const stepId = wizardSteps[currentStep.value].id
  if (stepId === 'details' && details.value.trim().length < 5) {
    showStepError('details', t('report.needDetails'))
    return
  }
  if (stepId === 'location' && !incidentLocation.value) {
    showStepError('location', t('report.needLocation'))
    return
  }
  void goToStep(currentStep.value + 1)
}

const cancelReport = () => {
  if (details.value.trim()) {
    saveLoginDraft()
  }
  navigateTo('/')
}

const rememberReportForMapFocus = (responseData, submittedLocation) => {
  let itemId = null
  if (responseData?.incident_id) {
    itemId = `incident-${responseData.incident_id}`
  } else if (responseData?.report_id) {
    itemId = `report-${responseData.report_id}`
  }
  setPendingMapFocus({ itemId, lat: submittedLocation.lat, lng: submittedLocation.lng })
}

const onFormSubmit = () => {
  if (isWizard.value && !isLastStep.value) {
    nextStep()
    return
  }
  void submitReport()
}

// โหลด Database snapshot เพียงครั้งเดียวเมื่อเปิดหน้า แล้วใช้ keywordTypeCache ระหว่างพิมพ์
const fetchReportTypeCache = async () => {
  isLoadingTypeCache.value = true
  catalogLoadError.value = false

  try {
    const cacheData = await loadReportTypeCacheApi()
    incidentTypeGroups.value = (cacheData?.categories ?? []).map(toDisplayIncidentCategory)
    keywordTypeCache.value = (cacheData?.keywords ?? []).map(toDisplayKeywordType)
  } catch {
    incidentTypeGroups.value = []
    keywordTypeCache.value = []
    catalogLoadError.value = true
  } finally {
    isLoadingTypeCache.value = false
  }
}

watch(details, () => {
  if (stepErrorField.value === 'details') {
    stepErrorField.value = ''
    feedback.value = ''
  }
  allowTypeConflict.value = false
})

onMounted(async () => {
  restoreLoginDraft()
  void fetchReportTypeCache()
  if (!isWizard.value) {
    await nextTick()
    locateIfEmpty()
  }
})

const selectIncidentType = (incidentType, closePicker = false) => {
  allowTypeConflict.value = false
  selectUserSelectedType(incidentType)
  if (closePicker) {
    void closeTypePicker()
  }
}

const openTypePicker = () => {
  isTypePickerOpen.value = true
}

const closeTypePicker = async () => {
  isTypePickerOpen.value = false
  await nextTick()
  moreTypesButton.value?.focus()
}

const closeTypeConflictDialog = () => {
  isTypeConflictDialogOpen.value = false
}

const changeToSuggestedType = () => {
  if (detectedSuggestion.value) {
    selectUserSelectedType(detectedSuggestion.value)
  }
  allowTypeConflict.value = false
  closeTypeConflictDialog()
}

const confirmSelectedTypeDespiteConflict = () => {
  allowTypeConflict.value = true
  closeTypeConflictDialog()
  void submitReport()
}

const addSelectedFiles = (pickedFiles) => {
  const newItems = pickedFiles.map((file) => ({
    file,
    previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
  }))
  selectedFiles.value.push(...newItems)
}

const handleMediaError = (message) => {
  feedback.value = message
}

const clearSelectedFiles = () => {
  for (const item of selectedFiles.value) {
    if (item.previewUrl) {
      URL.revokeObjectURL(item.previewUrl)
    }
  }
  selectedFiles.value = []
}

const removeSelectedFile = (index) => {
  const [removed] = selectedFiles.value.splice(index, 1)
  if (removed?.previewUrl) {
    URL.revokeObjectURL(removed.previewUrl)
  }
}

const saveMockDraft = () => {
  saveLoginDraft()
  feedback.value = t('report.draftSaved')
}

const showLoginPrompt = (message = t('report.loginRequired')) => {
  feedback.value = message
  needsLogin.value = true
}

const saveLoginDraft = () => {
  if (!import.meta.client) return
  const draft = {
    details: details.value,
    selectedType: userSelectedType.value,
    incidentLocation: incidentLocation.value,
    reporterLocation: reporterLocation.value,
  }
  sessionStorage.setItem(loginDraftKey, JSON.stringify(draft))
}

const restoreLoginDraft = () => {
  if (!import.meta.client) return
  try {
    const savedDraft = sessionStorage.getItem(loginDraftKey)
    if (!savedDraft) return
    const draft = JSON.parse(savedDraft)
    details.value = String(draft.details ?? '')
    if (draft.selectedType?.id) selectUserSelectedType(draft.selectedType)
    restoreLocations({ incident: draft.incidentLocation, reporter: draft.reporterLocation })
    feedback.value = t('report.draftRestored')
  } catch {
    sessionStorage.removeItem(loginDraftKey)
  }
}

const clearLoginDraft = () => {
  if (import.meta.client) {
    sessionStorage.removeItem(loginDraftKey)
  }
}

const goToLogin = () => {
  saveLoginDraft()
  navigateTo({ path: '/login', query: { redirect: '/report-incident' } })
}

const buildReportFormData = (description) => {
  const formData = new FormData()
  formData.append('description', description)
  formData.append('incident_lat', String(incidentLocation.value.lat))
  formData.append('incident_lng', String(incidentLocation.value.lng))
  formData.append('incident_source', incidentLocation.value.source ?? 'unknown')

  if (reporterLocation.value) {
    formData.append('reporter_lat', String(reporterLocation.value.lat))
    formData.append('reporter_lng', String(reporterLocation.value.lng))
    if (reporterLocation.value.accuracyM !== null) {
      formData.append('reporter_accuracy_m', String(reporterLocation.value.accuracyM))
    }
    if (reporterLocation.value.capturedAt) {
      formData.append('reporter_captured_at', reporterLocation.value.capturedAt)
    }
  }

  if (userSelectedType.value?.databaseTypeId) {
    formData.append('user_selected_type_id', String(userSelectedType.value.databaseTypeId))
  }

  for (const item of selectedFiles.value) {
    formData.append('media', item.file)
  }
  return formData
}

const submitReport = async () => {
  if (!incidentLocation.value) {
    if (isWizard.value) await goToStep(wizardSteps.findIndex((step) => step.id === 'location'))
    feedback.value = t('report.needLocation')
    return
  }

  if (!getToken()) {
    showLoginPrompt()
    return
  }

  if (hasTypeConflict.value && !allowTypeConflict.value) {
    isTypeConflictDialogOpen.value = true
    return
  }

  const description = details.value.trim()
  if (description.length < 5) {
    if (isWizard.value) await goToStep(0)
    feedback.value = t('report.needDetails')
    return
  }

  const formData = buildReportFormData(description)
  const submittedLocation = {
    lat: incidentLocation.value.lat,
    lng: incidentLocation.value.lng,
  }

  isSubmitting.value = true
  feedback.value = ''
  needsLogin.value = false

  try {
    const response = await submitIncidentReport(formData)
    const reportId = response.data?.report_id
    if (reportId) {
      feedback.value = t('report.submittedWithId', { id: reportId })
    } else {
      feedback.value = t('report.submitted')
    }
    rememberReportForMapFocus(response.data, submittedLocation)
    details.value = ''
    clearSelectedFiles()
    mediaUpload.value?.resetInput()
    clearUserSelectedType()
    clearLoginDraft()
    allowTypeConflict.value = false
    setTimeout(() => {
      navigateTo('/')
    }, 1500)
  } catch (error) {
    if (error?.statusCode === 401) {
      showLoginPrompt(t('report.sessionExpired'))
      return
    }
    feedback.value = error?.data?.message ?? t('report.submitFailed')
  } finally {
    isSubmitting.value = false
  }
}
</script>

<style scoped>
.report-incident-form {
  display: grid;
  gap: 16px;
  width: 100%;
  max-width: 1472px;
  margin: 0 auto;
  padding: 20px;
  border: 1px solid #dce8f5;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 10px 29px rgb(31 72 125 / 8%);
}

.report-incident-form h1,
.report-incident-form h2,
.report-incident-form p {
  margin: 0;
}

.report-incident-form h1 {
  color: #102968;
  font-size: 26px;
}

.report-incident-form__intro p {
  margin-top: 8px;
  color: #60718c;
  font-size: 14px;
}

.report-incident-form__body {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  gap: 18px;
  align-items: stretch;
}

.report-incident-form__fields {
  display: grid;
  gap: 16px;
  min-width: 0;
}

.report-incident-form__location {
  min-width: 0;
  padding-left: 18px;
  border-left: 1px solid #e0eaf6;
}

.report-incident-form__section {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.report-incident-form__details {
  position: relative;
  display: grid;
}

.report-incident-form__details > span,
.incident-suggestions h2 {
  color: #142d5b;
  font-size: 17px;
  font-weight: 800;
}

.incident-suggestions h2 span {
  color: #52708b;
  font-size: 12px;
  font-weight: 650;
}

.report-incident-form__details b {
  color: #e8333c;
}

.report-incident-form__details textarea {
  min-height: 100px;
  margin-top: 11px;
  padding: 14px 14px 29px;
  border: 1px solid #cdd9e8;
  border-radius: 12px;
  background: #fff;
  color: #17345f;
  font: inherit;
  font-size: 14px;
  line-height: 1.55;
  resize: vertical;
}

.report-incident-form__details textarea::placeholder {
  color: #8291a8;
  opacity: 1;
}

.report-incident-form__details textarea:focus-visible {
  border-color: #1479ef;
  outline: 3px solid rgb(20 121 239 / 16%);
}

.report-incident-form__details textarea[aria-invalid='true'] {
  border-color: var(--gs-danger);
  box-shadow: 0 0 0 1px var(--gs-danger);
}

.report-incident-form__details em {
  position: absolute;
  right: 13px;
  bottom: 10px;
  color: #52708b;
  font-size: 12px;
  font-style: normal;
}

.incident-suggestions {
  padding-top: 16px;
  border-top: 1px solid #dce6f1;
}

.incident-suggestions__heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 15px;
}

.incident-suggestions__heading p {
  margin-top: 4px;
  color: #60718c;
  font-size: 13px;
  line-height: 1.45;
}

.more-types-button {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 6px;
  padding: 4px 0;
  border: 0;
  background: transparent;
  color: #1479ef;
  font: inherit;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
}

.more-types-button svg {
  width: 18px;
  height: 18px;
  transition: transform 160ms ease;
}

.more-types-button:hover svg {
  transform: translateX(3px);
}

.more-types-button:focus-visible {
  border-radius: 5px;
  outline: 3px solid rgb(20 121 239 / 20%);
  outline-offset: 3px;
}

.suggested-type-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
}

.suggested-type {
  position: relative;
  display: flex;
  align-items: center;
  gap: 13px;
  min-height: 59px;
  padding: 10px 11px;
  border: 1px solid #d8e3f0;
  border-radius: 13px;
  background: #fff;
  color: #1c355d;
  font: inherit;
  font-size: 13px;
  font-weight: 800;
  text-align: left;
  cursor: pointer;
  transition: border-color 160ms ease, background 160ms ease, box-shadow 160ms ease, transform 160ms ease;
}

.suggested-type__icon {
  display: grid;
  width: 27px;
  height: 27px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 999px;
  box-shadow: 0 0 0 4px rgb(20 121 239 / 8%);
}

.suggested-type__icon img {
  width: 16px;
  height: 16px;
  object-fit: contain;
  filter: brightness(0) invert(1);
}

.suggested-type:hover {
  border-color: #8bbcf2;
  background: #f8fbff;
  transform: translateY(-1px);
}

.suggested-type:focus-visible {
  outline: 3px solid rgb(20 121 239 / 20%);
  outline-offset: 2px;
}

.suggested-type--selected {
  border-color: #1479ef;
  background: #f1f7ff;
  box-shadow: inset 0 0 0 1px #1479ef;
  color: #096bdc;
}

.suggested-type__check {
  position: absolute;
  top: 50%;
  right: 11px;
  width: 27px;
  height: 27px;
  margin: 0;
  padding: 4px;
  box-sizing: border-box;
  transform: translateY(-50%);
  border-radius: 50%;
  background: #1479ef;
  color: #fff;
}

.report-incident-form__feedback {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: -6px 0 0;
  padding: 11px 13px;
  border-radius: 10px;
  background: #edf6ff;
  color: #24558e;
  font-size: 13px;
  line-height: 1.4;
}

.report-incident-form__feedback--error {
  background: var(--gs-danger-tint);
  color: #8f1d22;
  font-weight: 650;
}

.feedback-login {
  flex: 0 0 auto;
  padding: 7px 11px;
  border: 1px solid #71a9e6;
  border-radius: 7px;
  background: #fff;
  color: #0b61c2;
  font: inherit;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
}

.feedback-login:hover,
.feedback-login:focus-visible {
  border-color: #1479ef;
  background: #f4f9ff;
  outline: none;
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
  background: var(--gs-action);
  color: #fff;
  box-shadow: 0 6px 13px rgb(29 53 87 / 18%);
}

.button--primary:hover,
.button--primary:focus-visible {
  background: #cf202a;
  outline: none;
}

.report-incident-form__action-row {
  display: grid;
  grid-template-columns: .92fr 1.28fr;
  gap: 10px;
  width: 100%;
  margin: 0;
}

.report-incident-form__action-row .button {
  width: 100%;
  min-height: 48px;
  font-size: 14px;
}

@media (min-width: 928px) {
  .report-incident-form__fields {
    height: auto;
    align-content: start;
  }

  .report-incident-form__details textarea {
    min-height: 128px;
    font-size: 16px;
  }

  .suggested-type-grid {
    grid-auto-rows: minmax(59px, auto);
    align-content: start;
  }

  .suggested-type {
    min-height: 59px;
    padding: 10px 48px 10px 11px;
    font-size: 13px;
  }
}

@media (min-width: 1200px) {
  .report-incident-form__action-row {
    order: -1;
    padding-bottom: 14px;
    border-bottom: 1px solid #e0eaf6;
  }
}

@media (max-width: 1199px) {
  .report-incident-form__body {
    grid-template-columns: minmax(0, 1fr);
  }

  .report-incident-form__location {
    padding: 16px 0 0;
    border-top: 1px solid #e0eaf6;
    border-left: 0;
  }

  .report-incident-form__action-row {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 608px) {
  .report-incident-form {
    padding: 16px;
  }

  .incident-suggestions__heading {
    align-items: flex-end;
  }

  .incident-suggestions__heading p {
    max-width: 29ch;
  }

  .suggested-type {
    min-height: 76px;
    padding: 12px;
    font-size: 13px;
  }

  .suggested-type__icon {
    width: 26px;
    height: 26px;
  }
}

@media (max-width: 416px) {
  .suggested-type-grid {
    grid-template-columns: 1fr;
  }

  .more-types-button {
    font-size: 13px;
  }
}

/* ฟอร์มทีละขั้นบนมือถือ: เต็มจอ ไม่มีกรอบการ์ดและเงา */
.report-incident-form--wizard {
  display: flex;
  flex: 1;
  flex-direction: column;
  border: 0;
  border-radius: 0;
  box-shadow: none;
}

.report-incident-form--wizard .report-incident-form__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 16px;
}

.report-incident-form--wizard .report-incident-form__location {
  flex: 1;
  padding-top: 0;
  border-top: 0;
}

.report-incident-form__fields--fill {
  display: flex;
  flex: 1;
  flex-direction: column;
}

.report-incident-form__fields--fill .report-incident-form__details {
  display: flex;
  flex: 1;
  flex-direction: column;
}

.report-incident-form__fields--fill .report-incident-form__details textarea {
  flex: 1;
  resize: none;
}
</style>
