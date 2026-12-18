<script setup lang="ts">
import { ref } from 'vue'
import type { BrandSystem, PaletteKit } from '../types/bead'
import { PALETTE_KIT_OPTIONS } from '../data/beadPalette'
import { BRAND_SYSTEMS } from '../data/brandMapping'
import { useStudioStore } from '../composables/useStudioStore'
import { useLicense } from '../composables/useLicense'
import { buildProjectJson, parseProjectJson } from '../utils/projectStorage'
import { sanitizeFilename, triggerBlobDownload } from '../utils/blueprintExporter'
import AppIcon from './AppIcon.vue'

const emit = defineEmits<{
  (e: 'open-resize'): void
  (e: 'open-converter'): void
  (e: 'open-export'): void
  (e: 'open-history'): void
  (e: 'open-help'): void
}>()

const store = useStudioStore()
const license = useLicense()
const jsonInputRef = ref<HTMLInputElement | null>(null)

// Hidden 7-tap owner shortcut on brand badge to open #admin key generator on mobile/desktop
let brandTapCount = 0
let brandTapTimer: ReturnType<typeof setTimeout> | null = null
function onBrandBadgeTap() {
  brandTapCount++
  if (brandTapTimer) clearTimeout(brandTapTimer)
  if (brandTapCount >= 7) {
    brandTapCount = 0
    license.openAdminModal()
    return
  }
  brandTapTimer = setTimeout(() => {
    brandTapCount = 0
  }, 1500)
}

function handleExportJson() {
  const json = buildProjectJson({
    title: store.title.value,
    width: store.width.value,
    height: store.height.value,
    paletteSeries: store.paletteSeries.value,
    grid: store.grid.value,
    completedCodes: Array.from(store.completedCodes.value)
  })
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
  const safeName = sanitizeFilename(store.title.value)
  triggerBlobDownload(blob, `${safeName}_${store.width.value}x${store.height.value}.json`)
  store.showToast('已导出图纸工程文件 (.json)', 'success')
}

function triggerImportJson() {
  jsonInputRef.value?.click()
}

async function onJsonFileSelected(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const parsed = parseProjectJson(text)
    store.loadProjectData(parsed)
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '导入工程文件失败', 'warning')
  } finally {
    input.value = ''
  }
}
</script>

<template>
  <header class="top-toolbar studio-card">
    <div class="toolbar-left">
      <div class="brand" @click="onBrandBadgeTap">
        <span class="brand-badge">
          <span class="bead-dot" />
        </span>
        <div class="brand-text">
          <span class="brand-name">予玥拼好豆</span>
          <span class="brand-sub">拼豆图纸工作台</span>
        </div>
      </div>

      <div class="divider" />

      <div class="title-field" title="点击修改图纸名称（用于导出标题栏与文件名）">
        <span class="title-prefix">命名</span>
        <input
          v-model="store.title.value"
          class="studio-input title-input"
          type="text"
          maxlength="40"
          placeholder="输入图纸名称..."
        />
      </div>

      <button class="studio-btn" title="切换画布尺寸预设或自定义宽高" @click="emit('open-resize')">
        <AppIcon name="resize" :size="14" />
        <span class="mono">{{ store.width.value }}×{{ store.height.value }}</span>
      </button>
    </div>

    <div class="toolbar-center">
      <!-- Brand System & Starter Kit Switchers -->
      <div class="palette-lock-box" title="一键换算国内五大主流拼豆品牌色号（MARD/COCO/漫漫/盼盼/咪小窝）">
        <select
          class="studio-input top-select"
          :value="store.brandSystem.value"
          aria-label="拼豆品牌色号体系"
          @change="store.setBrandSystem(($event.target as HTMLSelectElement).value as BrandSystem)"
        >
          <option v-for="b in BRAND_SYSTEMS" :key="b" :value="b">{{ b }}色号</option>
        </select>

        <select
          class="studio-input top-select mono"
          :value="store.paletteKit.value"
          title="套装色库锁定：图片转图与色板自动限制在当前套装色号内"
          aria-label="拼豆套装色数"
          @change="store.setPaletteKit(($event.target as HTMLSelectElement).value as PaletteKit)"
        >
          <option v-for="k in PALETTE_KIT_OPTIONS" :key="k.value" :value="k.value">
            {{ k.label }}
          </option>
        </select>
      </div>

      <label
        class="effect-filter-toggle"
        title="默认开启：Delta E 色彩匹配时自动排除珠光/温变/果冻/透明/夜光/光变等特殊效果色"
      >
        <input type="checkbox" v-model="store.excludeSpecialEffects.value" />
        <span>匹配排除特效色</span>
      </label>
    </div>

    <div class="toolbar-right">
      <button class="studio-btn primary" @click="emit('open-converter')">
        <AppIcon name="image" :size="15" />
        <span>照片转图纸</span>
      </button>

      <button
        class="studio-btn sage"
        title="打开导出图纸中心：高清整图 / 镜像图 / 真实烫豆图 / 大板分块导出 / A4 打印 PDF"
        @click="emit('open-export')"
      >
        <AppIcon name="download" :size="14" />
        <span>导出图纸</span>
        <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
      </button>

      <div class="divider" />

      <button
        class="studio-btn"
        title="查看或恢复本地历史图纸库（支持缩略图预览与备份）"
        @click="emit('open-history')"
      >
        <AppIcon name="clock" :size="14" />
        <span>历史记录</span>
        <span v-if="store.historyRecords.value.length > 0" class="hist-badge mono">
          {{ store.historyRecords.value.length }}
        </span>
      </button>

      <button class="studio-btn" title="导入 .json 工程文件" @click="triggerImportJson">
        <AppIcon name="upload" :size="14" />
        <span>导入</span>
      </button>
      <button class="studio-btn" title="保存 .json 工程文件" @click="handleExportJson">
        <AppIcon name="save" :size="14" />
        <span>工程</span>
      </button>
      <input
        ref="jsonInputRef"
        type="file"
        accept=".json,application/json"
        style="display: none"
        @change="onJsonFileSelected"
      />

      <button
        class="studio-btn"
        title="新手 1 分钟指南：ΔE 相似色合并、逐行尺、分板接缝与 A4 实寸打印说明"
        @click="emit('open-help')"
      >
        <span>帮助</span>
      </button>

      <button
        class="license-pill"
        :class="{ active: license.isPro.value }"
        :title="license.isPro.value ? `${license.tierLabel.value}，到期 ${license.expiresAtFormatted.value}` : '点击输入卡密激活，解锁高清图纸导出与高级拼豆辅助'"
        @click="license.openActivationModal()"
      >
        <AppIcon name="sparkle" :size="13" />
        <span>
          {{
            license.isOwner.value
              ? '👑 店主永久版'
              : license.isPro.value
              ? `已激活 · ${license.remainingShort.value}`
              : '未激活'
          }}
        </span>
      </button>

      <button
        class="studio-btn icon-only"
        :title="store.theme.value === 'light' ? '切换暖调暗黑护眼模式' : '切换日间治愈手账模式'"
        @click="store.toggleTheme()"
      >
        <AppIcon :name="store.theme.value === 'light' ? 'moon' : 'sun'" :size="15" />
      </button>
      <span class="mobile-scroll-cue" aria-hidden="true">›</span>
    </div>
  </header>
</template>

<style scoped>
.top-toolbar {
  min-height: 54px;
  padding: 8px 14px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  flex-shrink: 0;
  border-radius: 16px;
}

.toolbar-left,
.toolbar-center,
.toolbar-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 9px;
}

.brand-badge {
  width: 32px;
  height: 32px;
  border-radius: 11px;
  background: linear-gradient(135deg, var(--accent) 0%, #eca26b 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 3px 10px rgba(217, 111, 73, 0.32);
}

.bead-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 3.5px solid #fffdf9;
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.2);
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.brand-name {
  font-size: 13.5px;
  font-weight: 800;
  letter-spacing: 0.2px;
}

.brand-sub {
  font-size: 10px;
  color: var(--text-muted);
  font-weight: 600;
}

.divider {
  width: 1px;
  height: 22px;
  background: var(--border-subtle);
  margin: 0 2px;
}

.title-field {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.title-prefix {
  font-size: 11px;
  font-weight: 700;
  color: var(--accent);
  white-space: nowrap;
}

.title-input {
  width: 162px;
  font-weight: 600;
}

.palette-lock-box {
  display: flex;
  align-items: center;
  gap: 6px;
}

.top-select {
  height: 30px;
  padding: 0 8px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.lock-label {
  font-size: 11px;
  color: var(--text-muted);
  font-weight: 600;
}

.effect-filter-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--text-secondary);
  padding: 4px 8px;
  border-radius: 9px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  cursor: pointer;
  user-select: none;
}

.effect-filter-toggle input {
  accent-color: var(--accent);
  margin: 0;
}

.hist-badge {
  font-size: 10px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
}

.mobile-scroll-cue {
  display: none;
}

@media (max-width: 1240px) {
  .brand-sub,
  .lock-label {
    display: none;
  }
  .title-input {
    width: 130px;
  }
}

@media (max-width: 860px) {
  .top-toolbar {
    position: relative;
    width: 100%;
    max-width: 100%;
    min-height: 44px;
    padding: 5px 22px 5px 8px;
    gap: 5px;
    border-radius: 14px;
    flex-wrap: nowrap;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }

  .mobile-scroll-cue {
    display: flex;
    align-items: center;
    justify-content: center;
    position: sticky;
    right: -22px;
    top: 0;
    width: 22px;
    height: 30px;
    margin-left: -4px;
    flex-shrink: 0;
    font-size: 16px;
    font-weight: 800;
    color: var(--accent);
    background: linear-gradient(90deg, transparent 0%, var(--bg-card) 45%);
    pointer-events: none;
  }

  .top-toolbar::-webkit-scrollbar {
    display: none;
  }

  .toolbar-left,
  .toolbar-right {
    flex-wrap: nowrap;
    flex-shrink: 0;
    gap: 5px;
  }

  .toolbar-center,
  .brand-text,
  .title-field,
  .divider {
    display: none;
  }

  .brand-badge {
    width: 28px;
    height: 28px;
    border-radius: 9px;
  }

  .studio-btn {
    height: 30px;
    padding: 0 8px;
    font-size: 11.5px;
  }

  .studio-btn.icon-only {
    width: 30px;
    padding: 0;
  }
}
</style>
