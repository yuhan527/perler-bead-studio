<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { SavedBlueprintRecord } from '../types/bead'
import { useStudioStore } from '../composables/useStudioStore'
import { useLicense } from '../composables/useLicense'
import { buildLibraryBackupJson, parseLibraryBackupJson } from '../utils/historyDb'
import { triggerBlobDownload } from '../utils/blueprintExporter'
import { exportXhsCoverCollagePng } from '../utils/collageExporter'
import AppIcon from './AppIcon.vue'

const emit = defineEmits<{
  (e: 'close'): void
}>()

const store = useStudioStore()
const license = useLicense()

const searchQuery = ref('')
const editingId = ref<string | null>(null)
const editingTitle = ref('')
const backupInputRef = ref<HTMLInputElement | null>(null)

// Xiaohongshu 3:4 Cover Collage Selection Mode
const collageMode = ref(false)
const selectedIds = ref<string[]>([])
const coverTitle = ref('新手也能拼！超可爱拼豆图纸合集')
const coverSubtitle = ref('真实烫豆预览 · 附精准色号 · 建议点赞收藏')
const isExportingCollage = ref(false)

function toggleCollageMode() {
  collageMode.value = !collageMode.value
  if (!collageMode.value) {
    selectedIds.value = []
  } else if (selectedIds.value.length === 0 && filteredRecords.value.length > 0) {
    // Pre-select up to 4 most recent blueprints for instant 1-tap generation
    selectedIds.value = filteredRecords.value.slice(0, Math.min(4, filteredRecords.value.length)).map((r) => r.id)
  }
}

function toggleSelectRecord(id: string) {
  const idx = selectedIds.value.indexOf(id)
  if (idx >= 0) {
    selectedIds.value = selectedIds.value.filter((x) => x !== id)
  } else {
    if (selectedIds.value.length >= 6) {
      store.showToast('小红书 3:4 封面最多支持勾选 6 张（六宫格）', 'warning')
      return
    }
    selectedIds.value = [...selectedIds.value, id]
  }
}

function getSelectedOrder(id: string): number {
  const idx = selectedIds.value.indexOf(id)
  return idx >= 0 ? idx + 1 : 0
}

async function handleGenerateXhsCover() {
  if (selectedIds.value.length === 0 || isExportingCollage.value) return
  if (!license.requirePro('小红书 3:4 真实烫豆合集封面')) return
  const recMap = new Map(store.historyRecords.value.map((r) => [r.id, r]))
  const chosen = selectedIds.value
    .map((id) => recMap.get(id))
    .filter((r): r is SavedBlueprintRecord => Boolean(r))
  if (chosen.length === 0) return

  isExportingCollage.value = true
  try {
    const res = await exportXhsCoverCollagePng({
      records: chosen,
      coverTitle: coverTitle.value,
      coverSubtitle: coverSubtitle.value,
      creatorTag: store.watermark.text.trim(),
      brandSystem: store.brandSystem.value
    })
    store.openExportPreview({
      blob: res.blob,
      filename: res.filename,
      title: coverTitle.value,
      width: res.width,
      height: res.height
    })
    store.showToast(`已生成小红书 3:4 真实烫豆 ${chosen.length}合1 封面！`, 'success')
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '封面生成失败', 'warning')
  } finally {
    isExportingCollage.value = false
  }
}

const filteredRecords = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return store.historyRecords.value
  return store.historyRecords.value.filter(
    (r) =>
      r.title.toLowerCase().includes(q) ||
      `${r.width}x${r.height}`.includes(q) ||
      `${r.width}×${r.height}`.includes(q)
  )
})

function formatTime(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  if (sameDay) return `今天 ${hh}:${mm}`
  const mon = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${mon}-${day} ${hh}:${mm}`
}

function sourceLabel(src: SavedBlueprintRecord['source']): string {
  if (src === 'manual') return '手动收藏'
  if (src === 'auto-convert') return '转图自动存'
  return '导出自动存'
}

async function handleSaveCurrent() {
  await store.saveCurrentToHistory('manual', false)
}

function handleOpenRecord(record: SavedBlueprintRecord) {
  store.restoreFromHistory(record)
  emit('close')
}

function startRename(record: SavedBlueprintRecord) {
  editingId.value = record.id
  editingTitle.value = record.title
}

async function confirmRename(id: string) {
  if (editingTitle.value.trim()) {
    await store.renameHistoryItem(id, editingTitle.value)
  }
  editingId.value = null
}

function cancelRename() {
  editingId.value = null
}

async function handleDelete(record: SavedBlueprintRecord) {
  await store.deleteHistoryItem(record.id)
}

function handleExportBackup() {
  if (store.historyRecords.value.length === 0) {
    store.showToast('当前历史记录为空，无需导出备份', 'info')
    return
  }
  const json = buildLibraryBackupJson(store.historyRecords.value)
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
  const dateStr = new Date().toISOString().slice(0, 10)
  triggerBlobDownload(blob, `拼豆历史图纸库备份_${dateStr}_${store.historyRecords.value.length}张.json`)
  store.showToast(`已导出 ${store.historyRecords.value.length} 张历史图纸备份文件`, 'success')
}

async function onBackupFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const records = parseLibraryBackupJson(text)
    await store.importHistoryRecords(records)
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '导入历史备份失败', 'warning')
  } finally {
    input.value = ''
  }
}

onMounted(() => {
  void store.refreshHistory()
})
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal-panel history-modal">
      <div class="modal-header">
        <h3 class="modal-title">
          <AppIcon name="clock" :size="18" /> 我的历史图纸库
          <span class="count-pill mono">{{ store.historyRecords.value.length }} 张</span>
        </h3>
        <button class="studio-btn icon-only" @click="emit('close')">
          <AppIcon name="close" :size="16" />
        </button>
      </div>

      <div class="modal-body">
        <!-- Action & Search Bar -->
        <div class="history-top-bar">
          <button class="studio-btn primary" @click="handleSaveCurrent">
            <AppIcon name="save" :size="14" /> 存当前画布
          </button>

          <button
            class="studio-btn"
            :class="{ sage: collageMode }"
            title="从历史库勾选 4 张或 6 张图纸，一键拼成小红书 3:4 竖版「真实烫豆」合集封面！"
            @click="toggleCollageMode"
          >
            <AppIcon name="sparkle" :size="14" />
            {{ collageMode ? '退出拼封面' : '拼小红书 3:4 封面' }}
          </button>

          <div class="search-box">
            <AppIcon name="search" :size="14" class="search-icon" />
            <input
              v-model="searchQuery"
              class="studio-input search-input"
              type="text"
              placeholder="搜索历史图纸名称或尺寸..."
            />
          </div>

          <div class="backup-btns">
            <button
              class="studio-btn"
              title="将本机全部历史图纸导出为一个备份文件（可用于迁移到手机/另一台电脑）"
              @click="handleExportBackup"
            >
              <AppIcon name="download" :size="14" /> 备份整库
            </button>
            <button
              class="studio-btn"
              title="从备份文件导入历史图纸"
              @click="backupInputRef?.click()"
            >
              <AppIcon name="upload" :size="14" /> 导入备份
            </button>
            <input
              ref="backupInputRef"
              type="file"
              accept=".json,application/json"
              style="display: none"
              @change="onBackupFileChange"
            />
          </div>
        </div>

        <!-- Xiaohongshu 3:4 Cover Collage Config Panel -->
        <div v-if="collageMode" class="collage-panel">
          <div class="collage-panel-top">
            <span class="collage-badge">
              已勾选 <strong class="mono">{{ selectedIds.length }} / 6</strong> 张（推荐 4 张四宫格 或 6 张六宫格）
            </span>
            <button
              class="studio-btn primary"
              :disabled="selectedIds.length === 0 || isExportingCollage"
              @click="handleGenerateXhsCover"
            >
              <AppIcon name="download" :size="14" />
              {{ isExportingCollage ? '拼图中...' : `生成 3:4 真实烫豆封面 (${selectedIds.length}合1)` }}
              <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
            </button>
          </div>
          <div class="collage-inputs">
            <input
              v-model="coverTitle"
              class="studio-input"
              type="text"
              maxlength="36"
              placeholder="封面大标题（如：新手也能拼！6张圣诞小挂件图纸）"
            />
            <input
              v-model="coverSubtitle"
              class="studio-input"
              type="text"
              maxlength="48"
              placeholder="封面副标题（如：附 MARD 精准色号 · 建议收藏）"
            />
          </div>
        </div>

        <div v-else class="storage-tip">
          存在当前浏览器本地数据库 (IndexedDB) 中，关机/刷新不丢失；每次转图导入或导出图纸都会自动留档，也可通过「备份整库」在电脑与手机间互传。
        </div>

        <!-- Gallery Grid -->
        <div v-if="filteredRecords.length === 0" class="empty-history">
          <AppIcon name="clock" :size="36" />
          <p v-if="store.historyRecords.value.length === 0">
            还没有保存的历史图纸，点击上方「存当前画布」，或在转图/导出后自动记录在这里。
          </p>
          <p v-else>没有找到匹配“{{ searchQuery }}”的历史图纸。</p>
        </div>

        <div v-else class="gallery-grid">
          <div
            v-for="rec in filteredRecords"
            :key="rec.id"
            class="gallery-card"
            :class="{ 'collage-selected': collageMode && getSelectedOrder(rec.id) > 0 }"
            @click="collageMode ? toggleSelectRecord(rec.id) : undefined"
          >
            <div
              class="thumb-wrap"
              @click.stop="collageMode ? toggleSelectRecord(rec.id) : handleOpenRecord(rec)"
              :title="collageMode ? '点击勾选/取消加入封面' : '点击打开到画布继续编辑'"
            >
              <img
                v-if="rec.thumbnailDataUrl"
                :src="rec.thumbnailDataUrl"
                :alt="rec.title"
                class="thumb-img"
              />
              <span v-if="collageMode" class="pick-order-badge mono" :class="{ picked: getSelectedOrder(rec.id) > 0 }">
                {{ getSelectedOrder(rec.id) > 0 ? getSelectedOrder(rec.id) : '+' }}
              </span>
              <span v-else class="source-badge" :class="rec.source">
                {{ sourceLabel(rec.source) }}
              </span>
              <span class="dim-badge mono">{{ rec.width }}×{{ rec.height }}</span>
            </div>

            <div class="card-info">
              <div v-if="editingId === rec.id" class="rename-row">
                <input
                  v-model="editingTitle"
                  class="studio-input rename-input"
                  type="text"
                  maxlength="40"
                  @keyup.enter="confirmRename(rec.id)"
                  @keyup.esc="cancelRename"
                />
                <button class="studio-btn small primary" @click="confirmRename(rec.id)">存</button>
                <button class="studio-btn small" @click="cancelRename">取消</button>
              </div>
              <div v-else class="card-title" :title="rec.title" @dblclick="startRename(rec)">
                {{ rec.title }}
              </div>

              <div class="card-meta mono">
                <span>{{ rec.totalBeads }} 颗 · {{ rec.uniqueColors }} 色 · Mard {{ rec.paletteSeries }}</span>
                <span class="time">{{ formatTime(rec.savedAt) }}</span>
              </div>

              <div class="card-actions">
                <button class="studio-btn small primary flex-1" @click="handleOpenRecord(rec)">
                  打开编辑
                </button>
                <button class="studio-btn small" @click="startRename(rec)">
                  改名
                </button>
                <button class="studio-btn small danger" title="删除此条记录" @click="handleDelete(rec)">
                  <AppIcon name="trash" :size="13" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <span class="footer-note">本地最多自动保留 120 张历史图纸，随时可点击任意卡片继续编辑或导出。</span>
        <button class="studio-btn" @click="emit('close')">关闭</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.history-modal {
  width: 880px;
}

.count-pill {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
}

.history-top-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.search-box {
  position: relative;
  flex: 1;
  min-width: 180px;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 10px;
  color: var(--text-muted);
  pointer-events: none;
}

.search-input {
  width: 100%;
  padding-left: 30px;
}

.backup-btns {
  display: flex;
  align-items: center;
  gap: 6px;
}

.storage-tip {
  font-size: 11.5px;
  color: var(--text-muted);
  background: var(--bg-card-soft);
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  padding: 7px 11px;
  margin-bottom: 14px;
}

.collage-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  margin-bottom: 14px;
  border-radius: 12px;
  background: var(--accent-soft);
  border: 1.5px solid var(--accent);
}

.collage-panel-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.collage-badge {
  font-size: 12px;
  color: var(--text-primary);
}

.collage-inputs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

@media (max-width: 640px) {
  .collage-inputs {
    grid-template-columns: 1fr;
  }
}

.gallery-card.collage-selected {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.pick-order-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 800;
  background: rgba(46, 37, 31, 0.55);
  color: #ffffff;
  border: 2px solid #ffffff;
}

.pick-order-badge.picked {
  background: var(--accent);
}

.empty-history {
  padding: 56px 20px;
  text-align: center;
  color: var(--text-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.empty-history p {
  margin: 0;
  font-size: 13px;
  max-width: 420px;
}

.gallery-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.gallery-card {
  border-radius: 14px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.gallery-card:hover {
  border-color: var(--accent);
  transform: translateY(-2px);
}

.thumb-wrap {
  position: relative;
  height: 168px;
  background: #ffffff;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  overflow: hidden;
}

.thumb-img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

.source-badge {
  position: absolute;
  top: 7px;
  left: 7px;
  font-size: 10px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(46, 37, 31, 0.72);
  color: #ffffff;
}

.source-badge.manual {
  background: var(--accent);
}

.source-badge.auto-convert {
  background: var(--sage);
}

.dim-badge {
  position: absolute;
  bottom: 7px;
  right: 7px;
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(255, 253, 249, 0.92);
  color: #2e251f;
  border: 1px solid rgba(0, 0, 0, 0.12);
}

.card-info {
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.card-title {
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rename-row {
  display: flex;
  gap: 4px;
}

.rename-input {
  flex: 1;
  min-width: 0;
  height: 26px;
  font-size: 12px;
}

.card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 10.5px;
  color: var(--text-muted);
}

.card-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 2px;
}

.studio-btn.small {
  height: 27px;
  padding: 0 8px;
  font-size: 11.5px;
}

.flex-1 {
  flex: 1;
}

.footer-note {
  margin-right: auto;
  font-size: 11.5px;
  color: var(--text-muted);
}

@media (max-width: 780px) {
  .gallery-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 500px) {
  .gallery-grid {
    grid-template-columns: 1fr;
  }
  .footer-note {
    display: none;
  }
}
</style>
