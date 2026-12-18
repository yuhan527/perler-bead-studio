<script setup lang="ts">
import { ref } from 'vue'
import {
  generateBatchSignedKeys,
  LICENSE_TIERS,
  normalizeCardKey,
  OWNER_TIER_META,
  TIER_MAP,
  verifyAdminPasscode,
  verifySignedCardKey,
  type LicenseTier
} from '../utils/licenseCrypto'
import {
  appendAdminBatchLog,
  getLicenseApiBase,
  isCloudLicenseEnabled,
  loadAdminBatchLogs,
  syncBatchToCloud,
  type AdminBatchRecord
} from '../utils/licenseService'
import { triggerBlobDownload } from '../utils/blueprintExporter'
import { buildZipBlob, type ZipFileEntry } from '../utils/zipBuilder'
import { useLicense } from '../composables/useLicense'
import { useStudioStore } from '../composables/useStudioStore'
import AppIcon from './AppIcon.vue'

const emit = defineEmits<{
  (e: 'close'): void
}>()

const license = useLicense()
const store = useStudioStore()

const SESSION_AUTH_KEY = 'pbs_admin_session_ok'
const isAuthed = ref<boolean>(
  typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SESSION_AUTH_KEY) === '1'
)
const passcodeInput = ref('')
const authError = ref('')
const activePasscode = ref('')

const allAdminTiers = [...LICENSE_TIERS, OWNER_TIER_META]
const activeTab = ref<'generate' | 'verify' | 'logs'>('generate')
const selectedTier = ref<LicenseTier>('30D')
const generatedTier = ref<LicenseTier>('30D')
const batchCount = ref<number>(20)
const batchNote = ref('')
const generatedKeys = ref<string[]>([])
const batchLogs = ref<AdminBatchRecord[]>(loadAdminBatchLogs())
const isSyncingCloud = ref(false)

// Verifier tab
const verifyInput = ref('')
const verifyResultText = ref('')
const verifyResultOk = ref<boolean | null>(null)

function handleLogin() {
  if (verifyAdminPasscode(passcodeInput.value)) {
    isAuthed.value = true
    activePasscode.value = passcodeInput.value.trim()
    authError.value = ''
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(SESSION_AUTH_KEY, '1')
    }
    store.showToast('已进入店主卡密管理台', 'success')
  } else {
    authError.value = '管理员口令不正确，请重新输入'
  }
}

async function handleGenerateBatch() {
  const keys = generateBatchSignedKeys(selectedTier.value, batchCount.value)
  generatedKeys.value = keys
  generatedTier.value = selectedTier.value

  let syncedCloud = false
  if (isCloudLicenseEnabled() && activePasscode.value) {
    isSyncingCloud.value = true
    const syncRes = await syncBatchToCloud(
      keys,
      selectedTier.value,
      activePasscode.value,
      batchNote.value.trim()
    )
    isSyncingCloud.value = false
    syncedCloud = syncRes.ok
    store.showToast(syncRes.message, syncRes.ok ? 'success' : 'warning')
  } else {
    store.showToast(
      `已生成 ${keys.length} 个「${TIER_MAP[selectedTier.value].label}」防伪卡密，一行一码可直接复制或导出 .txt`,
      'success'
    )
  }

  const record: AdminBatchRecord = {
    id: `batch_${Date.now()}`,
    createdAt: Date.now(),
    tier: selectedTier.value,
    count: keys.length,
    note: batchNote.value.trim() || `${TIER_MAP[selectedTier.value].label} 批次`,
    keys,
    syncedCloud
  }
  batchLogs.value = appendAdminBatchLog(record)
}

async function copyKeysText(keys: string[]) {
  if (keys.length === 0) return
  const text = keys.join('\n')
  try {
    await navigator.clipboard.writeText(text)
    store.showToast(`已复制 ${keys.length} 条卡密（一行一个，可直接粘贴自动发货）`, 'success')
  } catch {
    store.showToast('浏览器未授予剪贴板权限，请直接点导出 .txt 或手动全选复制', 'warning')
  }
}

function downloadKeysTxt(keys: string[], tier: LicenseTier) {
  if (keys.length === 0) return
  const meta = TIER_MAP[tier]
  const cleanLabel = meta.label.replace(/\s+/g, '')
  const dateStr = new Date().toISOString().slice(0, 10)
  const blob = new Blob([keys.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' })
  triggerBlobDownload(blob, `予玥拼好豆_${cleanLabel}_${meta.prefix}_${keys.length}个_${dateStr}.txt`)
  store.showToast(`已下载「${cleanLabel}」${keys.length} 条卡密 .txt 文件`, 'success')
}

function handleDownloadAll4TiersZip() {
  const encoder = new TextEncoder()
  const dateStr = new Date().toISOString().slice(0, 10)
  const entries: ZipFileEntry[] = []
  const tiers: LicenseTier[] = ['1D', '3D', '7D', '30D']

  tiers.forEach((tier, idx) => {
    const meta = TIER_MAP[tier]
    const cleanLabel = meta.label.replace(/\s+/g, '')
    const keys = generateBatchSignedKeys(tier, batchCount.value)
    entries.push({
      name: `0${idx + 1}_${cleanLabel}_${meta.prefix}_${keys.length}个.txt`,
      data: encoder.encode(keys.join('\n') + '\n')
    })
    batchLogs.value = appendAdminBatchLog({
      id: `batch_${Date.now()}_${tier}`,
      createdAt: Date.now(),
      tier,
      count: keys.length,
      note: batchNote.value.trim() || `4档全套-${cleanLabel}`,
      keys,
      syncedCloud: false
    })
  })

  const zipBlob = buildZipBlob(entries)
  triggerBlobDownload(zipBlob, `予玥拼好豆_4档分开卡密_各${batchCount.value}个_${dateStr}.zip`)
  store.showToast(
    `已打包下载 4 档独立卡密（1天/3天/7天/30天各 ${batchCount.value} 个，解压即4个独立 .txt）`,
    'success'
  )
}

function handleCheckKey() {
  const norm = normalizeCardKey(verifyInput.value)
  verifyInput.value = norm
  const res = verifySignedCardKey(norm)
  verifyResultOk.value = res.valid
  if (res.valid && res.meta) {
    verifyResultText.value =
      res.tier === 'OWNER'
        ? `✓ 正版店主永久特权码（${res.meta.prefix}）！激活后永久免过期并解锁店主专属运营工具`
        : `✓ 正版防伪签名有效！档位：${res.meta.label}（${res.meta.days} 天，前缀 ${res.meta.prefix}）`
  } else {
    verifyResultText.value = `✕ 校验未通过：${res.reason ?? '卡密无效'}`
  }
}

async function handleOwnerPermanentActivate() {
  await license.grantOwnerPermanentPass()
  store.showToast('👑 已为本机开启「店主永久权限」（永久免过期 + 解锁小红书/运营工具）', 'success')
}

async function handleResetGuestMode() {
  await license.resetForGuestTest()
  store.showToast('已重置本机为“未激活游客状态”，方便体验买家看到的 PRO 门禁效果', 'info')
}

function formatBatchDate(ts: number): string {
  const d = new Date(ts)
  return `${d.getMonth() + 1}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal-panel admin-modal">
      <div class="modal-header">
        <h3 class="modal-title">
          <AppIcon name="layers" :size="18" /> 店主卡密管理台（#admin）
        </h3>
        <button class="studio-btn icon-only" @click="emit('close')">
          <AppIcon name="close" :size="16" />
        </button>
      </div>

      <!-- Passcode Gate -->
      <div v-if="!isAuthed" class="modal-body login-body">
        <div class="login-card">
          <h4>请输入店主管理口令</h4>
          <p>仅限店主本人使用，用于批量生成限时卡密、核验卡密真伪与切换自用/游客测试状态。</p>
          <div class="login-row">
            <input
              v-model="passcodeInput"
              class="studio-input"
              type="password"
              placeholder="输入管理员口令..."
              @keyup.enter="handleLogin"
            />
            <button class="studio-btn primary" @click="handleLogin">进入管理台</button>
          </div>
          <div v-if="authError" class="err-line">{{ authError }}</div>
        </div>
      </div>

      <!-- Authed Admin Workspace -->
      <div v-else class="modal-body">
        <div class="mode-banner">
          <span>
            当前核销模式：
            <strong>{{ isCloudLicenseEnabled() ? `云端 KV 核销 (${getLicenseApiBase()})` : '0 元离线防伪签名模式（免服务器直接卖）' }}</strong>
          </span>
          <div class="owner-quick-btns">
            <button class="studio-btn small primary" @click="handleOwnerPermanentActivate">
              👑 本机开启店主永久权限
            </button>
            <button class="studio-btn small" @click="handleResetGuestMode">
              切游客态测门禁
            </button>
          </div>
        </div>

        <div class="admin-tabs">
          <button :class="{ active: activeTab === 'generate' }" @click="activeTab = 'generate'">
            1. 批量生成卡密
          </button>
          <button :class="{ active: activeTab === 'verify' }" @click="activeTab = 'verify'">
            2. 卡密真伪核验
          </button>
          <button :class="{ active: activeTab === 'logs' }" @click="activeTab = 'logs'">
            3. 本机生码记录 ({{ batchLogs.length }})
          </button>
        </div>

        <!-- Tab 1: Batch Generator -->
        <div v-if="activeTab === 'generate'" class="tab-panel">
          <div class="form-row">
            <span class="form-label">选择卡密档位（PBYY 仅限店主自用多设备永久激活，勿对外售卖）</span>
            <div class="tier-pills">
              <button
                v-for="t in allAdminTiers"
                :key="t.tier"
                class="tier-pill"
                :class="{ active: selectedTier === t.tier, owner: t.tier === 'OWNER' }"
                @click="selectedTier = t.tier"
              >
                <strong>{{ t.label }}</strong>
                <span class="mono">{{ t.prefix }}</span>
              </button>
            </div>
          </div>

          <div class="form-row inline-row">
            <div>
              <span class="form-label">生成数量</span>
              <div class="qty-pills">
                <button
                  v-for="q in [1, 10, 20, 50, 100, 500]"
                  :key="q"
                  class="qty-btn mono"
                  :class="{ active: batchCount === q }"
                  @click="batchCount = q"
                >
                  {{ q }}
                </button>
              </div>
            </div>

            <div class="note-col">
              <span class="form-label">批次备注（可选）</span>
              <input
                v-model="batchNote"
                class="studio-input"
                type="text"
                maxlength="30"
                placeholder="如：自动发货第1批 / 手机自用永久码"
              />
            </div>
          </div>

          <div class="gen-actions">
            <button
              class="studio-btn primary"
              :disabled="isSyncingCloud"
              @click="handleGenerateBatch"
            >
              <AppIcon name="sparkle" :size="14" />
              {{ isSyncingCloud ? '生成并同步云端中...' : `生成 ${batchCount} 个 ${TIER_MAP[selectedTier].label}` }}
            </button>
            <button
              class="studio-btn sage"
              :disabled="isSyncingCloud"
              title="一次生成 1天日卡 / 3天体验卡 / 7天周卡 / 30天月卡 共 4 个独立 .txt 文件打包为 ZIP"
              @click="handleDownloadAll4TiersZip"
            >
              <AppIcon name="download" :size="14" /> 一键打包 4 档全套 (.zip)
            </button>
            <button
              v-if="generatedKeys.length > 0"
              class="studio-btn"
              @click="copyKeysText(generatedKeys)"
            >
              复制当前 {{ TIER_MAP[generatedTier].label }}
            </button>
            <button
              v-if="generatedKeys.length > 0"
              class="studio-btn"
              @click="downloadKeysTxt(generatedKeys, generatedTier)"
            >
              <AppIcon name="download" :size="14" /> 导出 {{ TIER_MAP[generatedTier].label }} .txt
            </button>
          </div>

          <div v-if="generatedKeys.length > 0" class="keys-output-wrap">
            <div class="keys-output-head mono">
              <span>已生成 {{ generatedKeys.length }} 条（一行一码，首次激活起算有效期）</span>
              <span>{{ TIER_MAP[generatedTier].label }} · {{ TIER_MAP[generatedTier].prefix }}</span>
            </div>
            <textarea
              class="studio-input keys-textarea mono"
              readonly
              :value="generatedKeys.join('\n')"
              rows="8"
            />
          </div>
        </div>

        <!-- Tab 2: Verify Key -->
        <div v-else-if="activeTab === 'verify'" class="tab-panel">
          <p class="panel-desc">
            粘贴买家发来的卡密，立即验证其防伪签名是否为本站正版签发、属于哪个时长档位。
          </p>
          <div class="verify-row">
            <input
              v-model="verifyInput"
              class="studio-input mono"
              type="text"
              maxlength="19"
              placeholder="输入卡密，如 PB30-XXXX-XXXX-XXXX"
              @keyup.enter="handleCheckKey"
            />
            <button class="studio-btn primary" @click="handleCheckKey">立即验真</button>
          </div>
          <div
            v-if="verifyResultText"
            class="verify-box"
            :class="{ ok: verifyResultOk === true, bad: verifyResultOk === false }"
          >
            {{ verifyResultText }}
          </div>
        </div>

        <!-- Tab 3: Local Batch History -->
        <div v-else class="tab-panel">
          <div v-if="batchLogs.length === 0" class="empty-logs">
            本机还没有生码记录，先去「1. 批量生成卡密」生成第一批吧。
          </div>
          <div v-else class="log-list">
            <div v-for="b in batchLogs" :key="b.id" class="log-item">
              <div>
                <strong>{{ b.note }}</strong>
                <div class="log-meta mono">
                  {{ TIER_MAP[b.tier].label }} · {{ b.count }} 个 · {{ formatBatchDate(b.createdAt) }}
                  <span v-if="b.syncedCloud"> · 已同步云端</span>
                </div>
              </div>
              <div class="log-actions">
                <button class="studio-btn small" @click="copyKeysText(b.keys)">复制</button>
                <button class="studio-btn small" @click="downloadKeysTxt(b.keys, b.tier)">下载 .txt</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <span class="footer-tip">
          快捷打开方式：网址后加 <code>#admin</code>，或连点左上角品牌小圆点 7 下。
        </span>
        <button class="studio-btn" @click="emit('close')">关闭管理台</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin-modal {
  width: 720px;
  max-width: 96vw;
}

.login-body {
  padding: 24px 18px;
}

.login-card {
  max-width: 440px;
  margin: 0 auto;
  padding: 20px;
  border-radius: 14px;
  background: var(--bg-card-soft);
  border: 1px solid var(--border-subtle);
}

.login-card h4 {
  margin: 0 0 6px;
  font-size: 15px;
}

.login-card p {
  margin: 0 0 14px;
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.5;
}

.login-row {
  display: flex;
  gap: 8px;
}

.err-line {
  margin-top: 8px;
  font-size: 12px;
  font-weight: 700;
  color: #c23b3b;
}

.mode-banner {
  padding: 10px 12px;
  border-radius: 11px;
  background: var(--bg-card-soft);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  margin-bottom: 12px;
}

.owner-quick-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.admin-tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--border-subtle);
  padding-bottom: 8px;
}

.admin-tabs button {
  padding: 6px 12px;
  border-radius: 9px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-secondary);
  background: var(--bg-card-soft);
  border: 1px solid transparent;
}

.admin-tabs button.active {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: var(--accent);
}

.tab-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.form-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.inline-row {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 14px;
  align-items: end;
}

.note-col {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-secondary);
}

.tier-pills {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}

.tier-pill.owner {
  border-style: dashed;
}

.tier-pill {
  padding: 9px 10px;
  border-radius: 10px;
  border: 1.5px solid var(--border-subtle);
  background: var(--bg-card-soft);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  font-size: 12.5px;
}

.tier-pill.active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.tier-pill span {
  font-size: 10.5px;
  color: var(--text-muted);
}

.qty-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.qty-btn {
  height: 34px;
  min-width: 42px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  font-weight: 700;
  font-size: 12px;
}

.qty-btn.active {
  background: var(--accent);
  color: #fff;
  border-color: var(--accent);
}

.gen-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.keys-output-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.keys-output-head {
  display: flex;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--text-muted);
}

.keys-textarea {
  width: 100%;
  resize: vertical;
  line-height: 1.55;
  font-size: 12.5px;
  padding: 10px;
}

.panel-desc {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-secondary);
}

.verify-row {
  display: flex;
  gap: 8px;
}

.verify-box {
  padding: 10px 12px;
  border-radius: 10px;
  font-size: 12.5px;
  font-weight: 700;
}

.verify-box.ok {
  background: rgba(88, 129, 107, 0.14);
  color: #2f664a;
}

.verify-box.bad {
  background: rgba(208, 69, 69, 0.1);
  color: #c23b3b;
}

.empty-logs {
  padding: 28px 12px;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-muted);
}

.log-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 280px;
  overflow-y: auto;
}

.log-item {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.log-meta {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 2px;
}

.log-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.footer-tip {
  font-size: 11.5px;
  color: var(--text-muted);
  margin-right: auto;
}

@media (max-width: 640px) {
  .tier-pills {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .inline-row {
    grid-template-columns: 1fr;
  }
}
</style>
