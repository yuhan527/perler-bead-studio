import { computed, ref } from 'vue'
import { TIER_MAP } from '../utils/licenseCrypto'
import {
  activateCardKey,
  activateOwnerSelfPass,
  clearLocalLicenseForTest,
  getEffectiveNow,
  hydrateLicenseState,
  isCloudLicenseEnabled,
  isLicenseCurrentlyActive,
  loadLicenseStateSync,
  type ActiveLicenseInfo,
  type ActivationResult
} from '../utils/licenseService'

const activeLicense = ref<ActiveLicenseInfo | null>(null)
const effectiveNow = ref<number>(Date.now())
const deviceId = ref<string>('')

const showActivationModal = ref(false)
const showAdminModal = ref(false)
const pendingFeatureHint = ref<string>('')
const hasSellerQuery = ref<boolean>(false)

let initialized = false
let ticker: ReturnType<typeof setInterval> | null = null

function syncFromSyncState() {
  const st = loadLicenseStateSync()
  deviceId.value = st.deviceId
  effectiveNow.value = getEffectiveNow(st)
  activeLicense.value = isLicenseCurrentlyActive(st) ? st.activeLicense : st.activeLicense
}

async function refreshHydrated() {
  const st = await hydrateLicenseState()
  deviceId.value = st.deviceId
  effectiveNow.value = getEffectiveNow(st)
  activeLicense.value = st.activeLicense
}

function checkUrlFlags() {
  if (typeof window === 'undefined') return
  const hash = window.location.hash.toLowerCase()
  if (hash === '#admin' || hash === '#/admin') {
    showAdminModal.value = true
  }
  const params = new URLSearchParams(window.location.search)
  hasSellerQuery.value = params.get('mode') === 'seller'
}

function ensureInitialized() {
  if (initialized) return
  initialized = true
  syncFromSyncState()
  void refreshHydrated()
  checkUrlFlags()
  if (typeof window !== 'undefined') {
    window.addEventListener('hashchange', checkUrlFlags)
  }
  if (!ticker && typeof setInterval !== 'undefined') {
    ticker = setInterval(() => {
      effectiveNow.value = Math.max(effectiveNow.value, Date.now())
    }, 30_000)
  }
}

export function useLicense() {
  ensureInitialized()

  const isOwner = computed(() => {
    const lic = activeLicense.value
    return Boolean(lic && (lic.isOwner || lic.isPermanent || lic.tier === 'OWNER'))
  })

  const isSellerMode = computed(() => isOwner.value || hasSellerQuery.value)

  const isPro = computed(() => {
    const lic = activeLicense.value
    if (!lic) return false
    if (lic.isPermanent || lic.tier === 'OWNER') return true
    return lic.expiresAt > effectiveNow.value
  })

  const isExpired = computed(() => {
    const lic = activeLicense.value
    if (!lic) return false
    if (lic.isPermanent || lic.tier === 'OWNER') return false
    return lic.expiresAt <= effectiveNow.value
  })

  const tierLabel = computed(() => {
    const lic = activeLicense.value
    if (!lic) return '免费体验版'
    if (lic.isPermanent || lic.tier === 'OWNER') return '店主永久版'
    return TIER_MAP[lic.tier]?.label ?? 'PRO 会员'
  })

  const remainingMs = computed(() => {
    const lic = activeLicense.value
    if (!lic) return 0
    if (lic.isPermanent || lic.tier === 'OWNER') return Number.MAX_SAFE_INTEGER
    return Math.max(0, lic.expiresAt - effectiveNow.value)
  })

  const remainingShort = computed(() => {
    const lic = activeLicense.value
    if (lic && (lic.isPermanent || lic.tier === 'OWNER')) return '永久版'
    const ms = remainingMs.value
    if (ms <= 0) return ''
    const totalHours = Math.ceil(ms / (60 * 60 * 1000))
    if (totalHours >= 48) {
      const days = Math.ceil(ms / (24 * 60 * 60 * 1000))
      return `剩 ${days} 天`
    }
    if (totalHours >= 1) {
      return `剩 ${totalHours} 小时`
    }
    const mins = Math.max(1, Math.ceil(ms / (60 * 1000)))
    return `剩 ${mins} 分钟`
  })

  const remainingDetailed = computed(() => {
    const lic = activeLicense.value
    if (!lic) return ''
    if (lic.isPermanent || lic.tier === 'OWNER') return '永久有效（无到期限制）'
    const ms = remainingMs.value
    if (ms <= 0) return '已到期'
    const totalMins = Math.max(1, Math.floor(ms / 60_000))
    const days = Math.floor(totalMins / (24 * 60))
    const hours = Math.floor((totalMins % (24 * 60)) / 60)
    const mins = totalMins % 60
    if (days > 0) return `${days} 天 ${hours} 小时 ${mins} 分钟`
    if (hours > 0) return `${hours} 小时 ${mins} 分钟`
    return `${mins} 分钟`
  })

  const expiresAtFormatted = computed(() => {
    const lic = activeLicense.value
    if (!lic) return ''
    if (lic.isPermanent || lic.tier === 'OWNER') return '永久有效（店主专属）'
    const d = new Date(lic.expiresAt)
    const yyyy = d.getFullYear()
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    const hh = String(d.getHours()).padStart(2, '0')
    const mi = String(d.getMinutes()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}`
  })

  function openActivationModal(featureHint = '') {
    pendingFeatureHint.value = featureHint
    showActivationModal.value = true
  }

  function closeActivationModal() {
    showActivationModal.value = false
    pendingFeatureHint.value = ''
  }

  function openAdminModal() {
    showAdminModal.value = true
  }

  function closeAdminModal() {
    showAdminModal.value = false
    if (typeof window !== 'undefined' && window.location.hash.toLowerCase().includes('admin')) {
      history.replaceState(null, '', window.location.pathname + window.location.search)
    }
  }

  /**
   * Checks PRO entitlement before running a gated export/feature.
   * Returns true if allowed; otherwise opens ActivationModal with context and returns false.
   */
  function requirePro(featureLabel: string): boolean {
    effectiveNow.value = Math.max(effectiveNow.value, Date.now())
    if (isPro.value) return true
    openActivationModal(featureLabel)
    return false
  }

  async function redeemKey(rawKey: string): Promise<ActivationResult> {
    const res = await activateCardKey(rawKey)
    if (res.ok && res.license) {
      activeLicense.value = res.license
      effectiveNow.value = Math.max(effectiveNow.value, Date.now())
    }
    return res
  }

  async function grantOwnerPermanentPass() {
    const lic = await activateOwnerSelfPass()
    activeLicense.value = lic
    effectiveNow.value = Math.max(effectiveNow.value, Date.now())
    return lic
  }

  async function resetForGuestTest() {
    await clearLocalLicenseForTest()
    activeLicense.value = null
    effectiveNow.value = Date.now()
  }

  return {
    activeLicense,
    deviceId,
    isOwner,
    isSellerMode,
    isPro,
    isExpired,
    tierLabel,
    remainingMs,
    remainingShort,
    remainingDetailed,
    expiresAtFormatted,
    isCloudMode: isCloudLicenseEnabled(),
    showActivationModal,
    showAdminModal,
    pendingFeatureHint,
    openActivationModal,
    closeActivationModal,
    openAdminModal,
    closeAdminModal,
    requirePro,
    redeemKey,
    grantOwnerPermanentPass,
    resetForGuestTest,
    refreshHydrated
  }
}
