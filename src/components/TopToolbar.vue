<script setup lang="ts">
import { ref } from 'vue'
import type { BrandSystem, PaletteKit } from '../types/bead'
import { PALETTE_KIT_OPTIONS } from '../data/beadPalette'
import { BRAND_SYSTEMS } from '../data/brandMapping'
import { useStudioStore } from '../composables/useStudioStore'
import { useLicense } from '../composables/useLicense'
import { buildProjectJson, parseProjectJson } from '../utils/projectStorage'
import {
  exportCleanDeliveryPng,
  exportClientPreviewPng,
  exportFullBlueprintPng,
  exportXhsSharePng,
  sanitizeFilename,
  triggerBlobDownload
} from '../utils/blueprintExporter'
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
const isDirectExporting = ref(false)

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

async function handleQuickDirectExport(
  mode: 'normal' | 'mirror' | 'preview' | 'clean' | 'xhs' = 'normal'
) {
  if (isDirectExporting.value) return
  if (mode !== 'preview') {
    const label =
      mode === 'clean'
        ? '无水印高清交付版'
        : mode === 'xhs'
        ? '小红书自定义水印版'
        : mode === 'mirror'
        ? '镜像超清图纸导出'
        : '超清完整带色号图纸导出'
    if (!license.requirePro(label)) return
  }
  isDirectExporting.value = true
  try {
    const cfg = {
      title: store.title.value,
      width: store.width.value,
      height: store.height.value,
      grid: store.grid.value,
      paletteSeries: store.paletteSeries.value,
      paletteKit: store.paletteKit.value,
      brandSystem: store.brandSystem.value,
      renderStyle: store.viewOptions.renderStyle,
      showCodes: true,
      pegboardSize: store.viewOptions.pegboardSize,
      showPegboardLines: false,
      watermark: { ...store.watermark },
      mirrorH: mode === 'mirror'
    }
    const res =
      mode === 'preview'
        ? await exportClientPreviewPng(cfg)
        : mode === 'clean'
        ? await exportCleanDeliveryPng(cfg)
        : mode === 'xhs'
        ? await exportXhsSharePng(cfg)
        : await exportFullBlueprintPng(cfg)
    store.openExportPreview({
      blob: res.blob,
      filename: res.filename,
      title: store.title.value,
      width: res.width,
      height: res.height
    })
    store.showToast(
      mode === 'preview'
        ? '已生成「闲鱼防白嫖预览图」（隐色号 + 高浓水印）'
        : mode === 'clean'
        ? '已生成「闲鱼无水印交付版」（已自动去水印）'
        : mode === 'xhs'
        ? '已生成「小红书分享版」（自动带 12% 淡水印防盗）'
        : mode === 'mirror'
        ? '已生成左右镜像版超清图纸（支持长按保存）'
        : '已生成普通版超清图纸（支持长按保存）',
      'success'
    )
    if (mode !== 'preview') {
      void store.saveCurrentToHistory('auto-export', true)
    }
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '整图导出失败', 'warning')
  } finally {
    isDirectExporting.value = false
  }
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
          <span class="brand-name">拼豆像素图纸工作台</span>
          <span class="brand-sub">BlueprintStudio Pro</span>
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
      <button class="studio-btn sage" @click="emit('open-converter')">
        <AppIcon name="image" :size="15" />
        <span>图片转图纸</span>
      </button>

      <button
        class="studio-btn primary"
        :disabled="isDirectExporting"
        title="闲鱼防白嫖：一键导出真实烫豆预览图（隐藏色号 + 高浓防盗水印）发客户确认"
        @click="handleQuickDirectExport('preview')"
      >
        <AppIcon name="sparkle" :size="14" />
        <span>客户预览</span>
      </button>

      <button
        class="studio-btn"
        :disabled="isDirectExporting"
        title="付费交付：自动关掉水印，一键导出高清无水印完整带色号图纸"
        @click="handleQuickDirectExport('clean')"
      >
        <AppIcon name="download" :size="14" />
        <span>无水印交付</span>
        <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
      </button>

      <button
        class="studio-btn"
        :disabled="isDirectExporting"
        title="小红书分享版：自动开启 12% 淡水印防盗（可在左侧自定义你的昵称）"
        @click="handleQuickDirectExport('xhs')"
      >
        <span>小红书版</span>
        <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
      </button>

      <button
        class="studio-btn"
        title="打开导出中心：支持镜像、闲鱼三联主图、水印设置、分板打包 ZIP 或纯像素 PNG"
        @click="emit('open-export')"
      >
        <AppIcon name="layers" :size="14" />
        <span>分板/更多</span>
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
        class="license-pill"
        :class="{ active: license.isPro.value }"
        :title="license.isPro.value ? `${license.tierLabel.value}，到期 ${license.expiresAtFormatted.value}` : '输入限时卡密解锁全部无水印/分板/PDF 导出'"
        @click="license.openActivationModal()"
      >
        <AppIcon name="sparkle" :size="13" />
        <span>{{ license.isPro.value ? `PRO · ${license.remainingShort.value}` : '卡密激活' }}</span>
      </button>

      <button
        class="studio-btn"
        title="新手 1 分钟指南：ΔE 相似色合并、逐行尺、分板接缝与 A4 实寸打印说明"
        @click="emit('open-help')"
      >
        <span>帮助</span>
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
