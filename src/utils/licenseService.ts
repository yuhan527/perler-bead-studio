import {
  hmacSha256,
  sha256Hex,
  TIER_MAP,
  verifySignedCardKey,
  type LicenseTier
} from './licenseCrypto'

const STORAGE_KEY = 'perler_bead_studio_license_v1'
const ADMIN_BATCH_LOG_KEY = 'perler_bead_studio_admin_batches_v1'
const IDB_NAME = 'perler_bead_studio_license_idb'
const IDB_STORE = 'kv'
const DAY_MS = 24 * 60 * 60 * 1000

export interface ActiveLicenseInfo {
  keyMasked: string
  keyHash: string
  tier: LicenseTier
  activatedAt: number
  expiresAt: number
  mode: 'offline' | 'cloud'
  isPermanent?: boolean
  isOwner?: boolean
  boundDevices?: number
  maxDevices?: number
}

interface PersistedLicenseState {
  deviceId: string
  activeLicense: ActiveLicenseInfo | null
  redeemedKeyHashes: string[]
  lastSeenAt: number
  seal: string
}

export interface ActivationResult {
  ok: boolean
  message: string
  license?: ActiveLicenseInfo
  stackedDays?: number
}

export interface AdminBatchRecord {
  id: string
  createdAt: number
  tier: LicenseTier
  count: number
  note: string
  keys: string[]
  syncedCloud: boolean
}

export function getLicenseApiBase(): string {
  const raw = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_LICENSE_API_BASE
  return raw ? raw.trim().replace(/\/+$/, '') : ''
}

export function isCloudLicenseEnabled(): boolean {
  return getLicenseApiBase().length > 0
}

function generateDeviceId(): string {
  const bytes = new Uint8Array(12)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return `dev_${hex}`
}

function maskKey(normalizedKey: string): string {
  const parts = normalizedKey.split('-')
  if (parts.length !== 4) return normalizedKey
  return `${parts[0]}-${parts[1]}-****-${parts[3]}`
}

function computeStateSeal(state: Omit<PersistedLicenseState, 'seal'>): string {
  const lic = state.activeLicense
  const payload = [
    state.deviceId,
    lic ? `${lic.keyHash}|${lic.tier}|${lic.activatedAt}|${lic.expiresAt}|${lic.mode}` : 'NONE',
    state.redeemedKeyHashes.slice(-40).join(','),
    String(Math.floor(state.lastSeenAt / 60000))
  ].join('#')
  const mac = hmacSha256('pbs-local-seal-v1', payload)
  return Array.from(mac.slice(0, 12))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function verifyStateIntegrity(raw: PersistedLicenseState | null): PersistedLicenseState | null {
  if (!raw || typeof raw !== 'object' || typeof raw.deviceId !== 'string') return null
  const { seal, ...rest } = raw
  if (typeof seal !== 'string') return null
  const expected = computeStateSeal(rest)
  if (seal !== expected) return null
  return raw
}

function openLicenseDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function readIdbState(): Promise<PersistedLicenseState | null> {
  const db = await openLicenseDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly')
      const req = tx.objectStore(IDB_STORE).get('state')
      req.onsuccess = () => resolve((req.result as PersistedLicenseState) ?? null)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function writeIdbState(state: PersistedLicenseState): Promise<void> {
  const db = await openLicenseDb()
  if (!db) return
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).put(state, 'state')
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

function readLocalStorageState(): PersistedLicenseState | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as PersistedLicenseState
  } catch {
    return null
  }
}

function createFreshState(): PersistedLicenseState {
  const base: Omit<PersistedLicenseState, 'seal'> = {
    deviceId: generateDeviceId(),
    activeLicense: null,
    redeemedKeyHashes: [],
    lastSeenAt: Date.now()
  }
  return { ...base, seal: computeStateSeal(base) }
}

function saveStateSync(state: Omit<PersistedLicenseState, 'seal'>): PersistedLicenseState {
  const sealed: PersistedLicenseState = {
    ...state,
    seal: computeStateSeal(state)
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sealed))
    } catch {
      // ignore storage quota
    }
  }
  void writeIdbState(sealed)
  return sealed
}

export function loadLicenseStateSync(): PersistedLicenseState {
  const ls = verifyStateIntegrity(readLocalStorageState())
  if (ls) {
    const now = Date.now()
    if (now > ls.lastSeenAt + 60_000) {
      return saveStateSync({ ...ls, lastSeenAt: now })
    }
    return ls
  }
  const fresh = createFreshState()
  return saveStateSync(fresh)
}

export async function hydrateLicenseState(): Promise<PersistedLicenseState> {
  const ls = verifyStateIntegrity(readLocalStorageState())
  const idb = verifyStateIntegrity(await readIdbState())
  const now = Date.now()

  let chosen: PersistedLicenseState | null = null
  if (ls && idb) {
    // Merge redeemed hashes and pick highest lastSeenAt & longest valid license
    const mergedHashes = Array.from(new Set([...ls.redeemedKeyHashes, ...idb.redeemedKeyHashes]))
    const maxSeen = Math.max(now, ls.lastSeenAt, idb.lastSeenAt)
    const lsExp = ls.activeLicense?.expiresAt ?? 0
    const idbExp = idb.activeLicense?.expiresAt ?? 0
    chosen = saveStateSync({
      deviceId: ls.deviceId || idb.deviceId,
      activeLicense: lsExp >= idbExp ? ls.activeLicense : idb.activeLicense,
      redeemedKeyHashes: mergedHashes,
      lastSeenAt: maxSeen
    })
  } else if (ls || idb) {
    const src = (ls ?? idb)!
    chosen = saveStateSync({
      ...src,
      lastSeenAt: Math.max(now, src.lastSeenAt)
    })
  } else {
    chosen = saveStateSync(createFreshState())
  }

  return chosen
}

export function getEffectiveNow(state: PersistedLicenseState): number {
  return Math.max(Date.now(), state.lastSeenAt)
}

export function isLicenseCurrentlyActive(state: PersistedLicenseState): boolean {
  const lic = state.activeLicense
  if (!lic) return false
  if (lic.isPermanent || lic.tier === 'OWNER') return true
  return lic.expiresAt > getEffectiveNow(state)
}

export async function activateCardKey(rawInput: string): Promise<ActivationResult> {
  const verify = verifySignedCardKey(rawInput)
  if (!verify.valid || !verify.tier || !verify.meta) {
    return { ok: false, message: verify.reason ?? '卡密无效，请重新核对' }
  }

  const state = await hydrateLicenseState()
  const now = getEffectiveNow(state)
  const keyHash = sha256Hex(`key:${verify.normalizedKey}`).slice(0, 24)

  // Cloud verification mode (when VITE_LICENSE_API_BASE is configured; OWNER PBVIP keys also work offline/cloud)
  if (isCloudLicenseEnabled() && verify.tier !== 'OWNER') {
    try {
      const resp = await fetch(`${getLicenseApiBase()}/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: verify.normalizedKey,
          deviceId: state.deviceId
        })
      })
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean
        message?: string
        tier?: LicenseTier
        activatedAt?: number
        expiresAt?: number
        boundDevices?: number
        maxDevices?: number
      }
      if (!resp.ok || !data.ok || !data.expiresAt) {
        return {
          ok: false,
          message: data.message || '云端核销失败，请检查卡密状态或稍后重试'
        }
      }
      const nextLic: ActiveLicenseInfo = {
        keyMasked: maskKey(verify.normalizedKey),
        keyHash,
        tier: data.tier ?? verify.tier,
        activatedAt: data.activatedAt ?? now,
        expiresAt: data.expiresAt,
        mode: 'cloud',
        boundDevices: data.boundDevices,
        maxDevices: data.maxDevices ?? verify.meta.maxDevices
      }
      const mergedHashes = Array.from(new Set([...state.redeemedKeyHashes, keyHash]))
      saveStateSync({
        deviceId: state.deviceId,
        activeLicense: nextLic,
        redeemedKeyHashes: mergedHashes,
        lastSeenAt: Math.max(now, Date.now())
      })
      return {
        ok: true,
        message: data.message || `激活成功！已解锁 ${verify.meta.label}`,
        license: nextLic,
        stackedDays: verify.meta.days
      }
    } catch {
      return {
        ok: false,
        message: '连接云端核销服务超时，请检查网络或稍后再试'
      }
    }
  }

  const isOwnerKey = verify.tier === 'OWNER'
  if (!isOwnerKey && state.redeemedKeyHashes.includes(keyHash)) {
    return {
      ok: false,
      message: '这张卡密已在本机激活过啦，如需延长有效期请输入一张新的卡密'
    }
  }

  const PERMANENT_TS = 4102444800000 // 2100-01-01
  const baseStart =
    state.activeLicense && state.activeLicense.expiresAt > now
      ? state.activeLicense.expiresAt
      : now
  const addedMs = verify.meta.days * DAY_MS
  const nextExpiresAt = isOwnerKey ? PERMANENT_TS : baseStart + addedMs

  const nextLic: ActiveLicenseInfo = {
    keyMasked: isOwnerKey ? 'OWNER-PERMANENT' : maskKey(verify.normalizedKey),
    keyHash,
    tier: verify.tier,
    activatedAt:
      !isOwnerKey && state.activeLicense && state.activeLicense.expiresAt > now
        ? state.activeLicense.activatedAt
        : now,
    expiresAt: nextExpiresAt,
    mode: 'offline',
    isPermanent: isOwnerKey,
    isOwner: isOwnerKey,
    maxDevices: verify.meta.maxDevices
  }

  const isRenewal = !isOwnerKey && Boolean(state.activeLicense && state.activeLicense.expiresAt > now)
  saveStateSync({
    deviceId: state.deviceId,
    activeLicense: nextLic,
    redeemedKeyHashes: isOwnerKey ? state.redeemedKeyHashes : [...state.redeemedKeyHashes, keyHash],
    lastSeenAt: Math.max(now, Date.now())
  })

  return {
    ok: true,
    message: isOwnerKey
      ? '👑 已激活店主永久权限！全功能永久免过期，并已解锁小红书/运营专属工具'
      : isRenewal
      ? `续费成功！已在原有效期基础上顺延 ${verify.meta.days} 天（${verify.meta.label}）`
      : `激活成功！已解锁全部 PRO 功能，有效期 ${verify.meta.days} 天（${verify.meta.label}）`,
    license: nextLic,
    stackedDays: verify.meta.days
  }
}

export async function activateOwnerSelfPass(): Promise<ActiveLicenseInfo> {
  const state = await hydrateLicenseState()
  const now = Math.max(Date.now(), state.lastSeenAt)
  const lic: ActiveLicenseInfo = {
    keyMasked: 'OWNER-PERMANENT',
    keyHash: `owner_perm_${now}`,
    tier: 'OWNER',
    activatedAt: now,
    expiresAt: 4102444800000,
    mode: 'offline',
    isPermanent: true,
    isOwner: true,
    maxDevices: TIER_MAP.OWNER.maxDevices
  }
  saveStateSync({
    deviceId: state.deviceId,
    activeLicense: lic,
    redeemedKeyHashes: state.redeemedKeyHashes,
    lastSeenAt: now
  })
  return lic
}

export async function clearLocalLicenseForTest(): Promise<void> {
  const state = await hydrateLicenseState()
  saveStateSync({
    deviceId: state.deviceId,
    activeLicense: null,
    redeemedKeyHashes: [],
    lastSeenAt: Date.now()
  })
}

export function loadAdminBatchLogs(): AdminBatchRecord[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(ADMIN_BATCH_LOG_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as AdminBatchRecord[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function appendAdminBatchLog(record: AdminBatchRecord): AdminBatchRecord[] {
  const list = [record, ...loadAdminBatchLogs()].slice(0, 30)
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(ADMIN_BATCH_LOG_KEY, JSON.stringify(list))
    } catch {
      // ignore
    }
  }
  return list
}

export async function syncBatchToCloud(
  keys: string[],
  tier: LicenseTier,
  adminPasscode: string,
  note: string
): Promise<{ ok: boolean; message: string }> {
  if (!isCloudLicenseEnabled()) {
    return { ok: false, message: '当前为 0 元离线防伪签名模式，无需云端入库，直接发给买家即可使用' }
  }
  try {
    const resp = await fetch(`${getLicenseApiBase()}/admin/batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Passcode': adminPasscode
      },
      body: JSON.stringify({ keys, tier, note })
    })
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; message?: string }
    if (!resp.ok || !data.ok) {
      return { ok: false, message: data.message || '云端入库失败，请核对管理员口令' }
    }
    return { ok: true, message: data.message || `已同步 ${keys.length} 个卡密至云端 KV` }
  } catch {
    return { ok: false, message: '连接云端接口失败，请检查网络与 API 配置' }
  }
}
