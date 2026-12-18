<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import type { ConvertOptions } from '../types/bead'
import { PALETTE_KIT_OPTIONS, getBeadByCode } from '../data/beadPalette'
import { BRAND_SYSTEMS } from '../data/brandMapping'
import { useStudioStore } from '../composables/useStudioStore'
import { useLicense } from '../composables/useLicense'
import { rgbToHex } from '../utils/colorScience'
import {
  classifyImageStyle,
  convertImageToBeadGrid,
  detectBorderBgColor,
  detectNativePixelGrid,
  renderAlignedReferenceDataUrl,
  type ConversionResult
} from '../utils/imageConverter'
import { floodFillBFS } from '../utils/drawingAlgorithms'
import {
  exportCleanDeliveryPng,
  exportClientPreviewPng,
  exportXhsSharePng
} from '../utils/blueprintExporter'
import { exportXianyuTriptychPng } from '../utils/collageExporter'
import AppIcon from './AppIcon.vue'

const emit = defineEmits<{
  (e: 'switch-studio'): void
  (e: 'open-history'): void
  (e: 'open-help'): void
}>()

const store = useStudioStore()
const license = useLicense()

let brandTapCount = 0
let brandTapTimer: ReturnType<typeof setTimeout> | null = null
function onExpressBrandTap() {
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

const fileInputRef = ref<HTMLInputElement | null>(null)
const previewCanvasRef = ref<HTMLCanvasElement | null>(null)
const sourceUrl = ref<string | null>(null)
const loadedImage = ref<HTMLImageElement | null>(null)
const lastResult = ref<ConversionResult | null>(null)
const showGrid = ref(false)
const hollowSeeds = ref<Array<{ nx: number; ny: number }>>([])
const activePreset = ref<'charm' | 'pet' | 'photo' | 'pixel' | null>(null)
const isExporting = ref(false)

const opts = reactive<ConvertOptions>({
  targetWidth: 52,
  targetHeight: 52,
  fitMode: 'contain',
  cropZoom: 1,
  cropOffsetX: 0,
  cropOffsetY: 0,
  mirrorH: false,
  mirrorV: false,
  cartoonMode: true,
  pixelArtMode: false,
  outlineWeight: 'normal',
  colorMergeDeltaE: 7,
  deltaEMetric: 'ciede2000',
  useColorLimit: true,
  maxColors: 18,
  dithering: false,
  ditherStrength: 32,
  sharpen: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  removeBg: true,
  bgColor: [255, 255, 255],
  bgTolerance: 42,
  bgEdgeOnly: true,
  defringeEdge: true,
  autoTrimMargin: true,
  paletteSeries: store.paletteSeries.value,
  paletteKit: store.paletteKit.value,
  excludedCodes: Array.from(store.outOfStockCodes.value),
  excludeSpecialEffects: store.excludeSpecialEffects.value
})

const bgHex = computed(() => rgbToHex(opts.bgColor[0], opts.bgColor[1], opts.bgColor[2]))
const quickSizes = [29, 40, 52, 78, 104]

function triggerUpload() {
  fileInputRef.value?.click()
}

function loadFile(file: File) {
  if (!file.type.startsWith('image/')) {
    store.showToast('请选择 PNG / JPG / WebP 图片', 'warning')
    return
  }
  if (sourceUrl.value) URL.revokeObjectURL(sourceUrl.value)
  const baseName = file.name.replace(/\.[^.]+$/, '').trim()
  if (baseName) store.title.value = baseName.slice(0, 40)

  const url = URL.createObjectURL(file)
  sourceUrl.value = url
  const img = new Image()
  img.onload = () => {
    loadedImage.value = img
    hollowSeeds.value = []
    const detected = detectBorderBgColor(img)
    opts.bgColor = detected.color
    opts.removeBg = !detected.hasTransparentBorder
    opts.bgEdgeOnly = true

    const style = classifyImageStyle(img, opts.removeBg ? detected.color : undefined)
    if (style === 'cartoon') {
      applyCharmPreset(52)
      activePreset.value = 'charm'
    } else if (style === 'illustration') {
      applyPetPreset()
    } else {
      applyPhotoPreset()
    }
    runConvertNow()
  }
  img.src = url
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) loadFile(file)
  input.value = ''
}

function applyCharmPreset(forceDim?: number) {
  const nextDim = forceDim ?? (activePreset.value === 'charm' && opts.targetWidth === 40 ? 29 : 40)
  activePreset.value = 'charm'
  opts.targetWidth = nextDim
  opts.targetHeight = nextDim
  opts.cartoonMode = true
  opts.pixelArtMode = false
  opts.outlineWeight = 'normal'
  opts.colorMergeDeltaE = 7
  opts.useColorLimit = true
  opts.maxColors = 14
  opts.sharpen = 0
  opts.contrast = 0
  opts.saturation = 0
  opts.dithering = false
  opts.removeBg = true
  opts.defringeEdge = true
  opts.autoTrimMargin = true
}

function applyPetPreset() {
  activePreset.value = 'pet'
  opts.targetWidth = 52
  opts.targetHeight = 52
  opts.cartoonMode = true
  opts.pixelArtMode = false
  opts.outlineWeight = 'thin'
  opts.colorMergeDeltaE = 4
  opts.useColorLimit = true
  opts.maxColors = 22
  opts.sharpen = 22
  opts.contrast = 4
  opts.saturation = 5
  opts.dithering = false
  opts.removeBg = true
  opts.defringeEdge = true
  opts.autoTrimMargin = true
}

function applyPhotoPreset() {
  activePreset.value = 'photo'
  opts.targetWidth = 104
  opts.targetHeight = 104
  opts.cartoonMode = false
  opts.pixelArtMode = false
  opts.colorMergeDeltaE = 2
  opts.useColorLimit = true
  opts.maxColors = 35
  opts.sharpen = 22
  opts.contrast = 6
  opts.saturation = 8
  opts.dithering = true
  opts.ditherStrength = 32
}

function applyPixel1to1() {
  activePreset.value = 'pixel'
  opts.cartoonMode = true
  opts.pixelArtMode = true
  opts.outlineWeight = 'thin'
  opts.colorMergeDeltaE = 3.5
  opts.useColorLimit = true
  opts.maxColors = 16
  opts.sharpen = 0
  opts.contrast = 0
  opts.saturation = 0
  opts.dithering = false
  opts.defringeEdge = false
  opts.autoTrimMargin = true
  if (loadedImage.value) {
    const det = detectNativePixelGrid(
      loadedImage.value,
      opts.removeBg,
      opts.bgColor,
      opts.bgTolerance
    )
    opts.targetWidth = det.width
    opts.targetHeight = det.height
  }
}

function setSquareDim(n: number) {
  opts.targetWidth = n
  opts.targetHeight = n
}

let previewFrame = { pad: 0, gridW: 1, gridH: 1 }

function renderPreview(result: ConversionResult) {
  const canvas = previewCanvasRef.value
  if (!canvas) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const pad = Math.round(16 * dpr)
  const box = Math.round(320 * dpr) - pad * 2
  const cellPx = Math.max(3, Math.floor(box / Math.max(result.width, result.height)))
  const gridW = result.width * cellPx
  const gridH = result.height * cellPx
  canvas.width = gridW + pad * 2
  canvas.height = gridH + pad * 2
  previewFrame = { pad, gridW, gridH }

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.fillStyle = '#F6EFE4'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(pad, pad, gridW, gridH)

  for (let y = 0; y < result.height; y++) {
    for (let x = 0; x < result.width; x++) {
      const code = result.grid[y * result.width + x]
      if (!code) continue
      const bead = getBeadByCode(code)
      if (!bead) continue
      ctx.fillStyle = bead.effectType === '透明' ? '#E4F0F7' : bead.hex
      ctx.fillRect(pad + x * cellPx, pad + y * cellPx, cellPx, cellPx)
    }
  }

  if (showGrid.value && cellPx >= 5) {
    ctx.strokeStyle = 'rgba(72, 60, 50, 0.18)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = 0; x <= result.width; x++) {
      const px = pad + x * cellPx + 0.5
      ctx.moveTo(px, pad)
      ctx.lineTo(px, pad + gridH)
    }
    for (let y = 0; y <= result.height; y++) {
      const py = pad + y * cellPx + 0.5
      ctx.moveTo(pad, py)
      ctx.lineTo(pad + gridW, py)
    }
    ctx.stroke()
  }

  // Minimal corner coordinate numbers
  const step = cellPx >= 12 * dpr ? 2 : cellPx >= 5 * dpr ? 5 : 10
  ctx.fillStyle = '#6A5B4E'
  ctx.font = `600 ${Math.max(8, Math.round(8.5 * dpr))}px "JetBrains Mono", monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let c = 0; c < result.width; c++) {
    const num = c + 1
    if (num !== 1 && num % step !== 0) continue
    const cx = pad + c * cellPx + cellPx / 2
    ctx.fillText(String(num), cx, pad / 2)
    ctx.fillText(String(num), cx, pad + gridH + pad / 2)
  }
  for (let r = 0; r < result.height; r++) {
    const num = r + 1
    if (num !== 1 && num % step !== 0) continue
    const cy = pad + r * cellPx + cellPx / 2
    ctx.fillText(String(num), pad / 2, cy)
    ctx.fillText(String(num), pad + gridW + pad / 2, cy)
  }
  ctx.strokeStyle = '#C8B8A6'
  ctx.strokeRect(pad, pad, gridW, gridH)
}

function runConvertNow() {
  const img = loadedImage.value
  if (!img) return
  const res = convertImageToBeadGrid(img, {
    ...opts,
    paletteSeries: store.paletteSeries.value,
    paletteKit: store.paletteKit.value,
    excludedCodes: Array.from(store.outOfStockCodes.value),
    excludeSpecialEffects: store.excludeSpecialEffects.value
  })

  if (hollowSeeds.value.length > 0) {
    for (const seed of hollowSeeds.value) {
      const gx = Math.max(0, Math.min(res.width - 1, Math.floor(seed.nx * res.width)))
      const gy = Math.max(0, Math.min(res.height - 1, Math.floor(seed.ny * res.height)))
      if (res.grid[gy * res.width + gx] === null) continue
      const deltas = floodFillBFS(res.grid, res.width, res.height, [{ x: gx, y: gy }], null)
      for (let i = 0; i < deltas.length; i++) res.grid[deltas[i].index] = null
    }
    const uniq = new Set<string>()
    let cnt = 0
    for (let i = 0; i < res.grid.length; i++) {
      const c = res.grid[i]
      if (c) {
        cnt++
        uniq.add(c)
      }
    }
    res.totalBeads = cnt
    res.uniqueColors = uniq.size
  }

  lastResult.value = res
  renderPreview(res)
}

function onPreviewTap(e: MouseEvent) {
  const canvas = previewCanvasRef.value
  const res = lastResult.value
  if (!canvas || !res) return
  const rect = canvas.getBoundingClientRect()
  const scaleX = canvas.width / Math.max(1, rect.width)
  const scaleY = canvas.height / Math.max(1, rect.height)
  const px = (e.clientX - rect.left) * scaleX - previewFrame.pad
  const py = (e.clientY - rect.top) * scaleY - previewFrame.pad
  if (px < 0 || py < 0 || px >= previewFrame.gridW || py >= previewFrame.gridH) return
  const nx = Math.max(0, Math.min(0.9999, px / previewFrame.gridW))
  const ny = Math.max(0, Math.min(0.9999, py / previewFrame.gridH))
  const gx = Math.floor(nx * res.width)
  const gy = Math.floor(ny * res.height)
  if (!res.grid[gy * res.width + gx]) return
  hollowSeeds.value = [...hollowSeeds.value, { nx, ny }]
  runConvertNow()
  store.showToast('已抠空点击处的封闭空白区', 'success')
}

let timer: ReturnType<typeof setTimeout> | null = null
function scheduleConvert() {
  if (!loadedImage.value) return
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    runConvertNow()
  }, 45)
}

watch(
  [
    () => ({ ...opts, bgColor: [...opts.bgColor] }),
    () => store.paletteKit.value,
    () => store.excludeSpecialEffects.value,
    () => store.outOfStockCodes.value.size,
    showGrid
  ],
  scheduleConvert,
  { deep: true }
)

async function handleExpressExport(mode: 'preview' | 'clean' | 'xhs' | 'triptych') {
  if (!lastResult.value || isExporting.value) return
  if (mode !== 'preview') {
    const label =
      mode === 'clean'
        ? '闲鱼无水印交付版'
        : mode === 'xhs'
        ? '小红书分享版(淡水印)'
        : '闲鱼三联对比主图'
    if (!license.requirePro(label)) return
  }
  isExporting.value = true
  try {
    const cfg = {
      title: store.title.value,
      width: lastResult.value.width,
      height: lastResult.value.height,
      grid: lastResult.value.grid,
      paletteSeries: store.paletteSeries.value,
      paletteKit: store.paletteKit.value,
      brandSystem: store.brandSystem.value,
      renderStyle: 'flat' as const,
      showCodes: true,
      pegboardSize: store.viewOptions.pegboardSize,
      showPegboardLines: false,
      watermark: { ...store.watermark }
    }

    const res =
      mode === 'preview'
        ? await exportClientPreviewPng(cfg)
        : mode === 'clean'
        ? await exportCleanDeliveryPng(cfg)
        : mode === 'xhs'
        ? await exportXhsSharePng(cfg)
        : await exportXianyuTriptychPng({
            title: store.title.value,
            width: lastResult.value.width,
            height: lastResult.value.height,
            grid: lastResult.value.grid,
            brandSystem: store.brandSystem.value,
            creatorTag: store.watermark.text.trim(),
            sourceImage: loadedImage.value
          })

    store.openExportPreview({
      blob: res.blob,
      filename: res.filename,
      title: store.title.value,
      width: res.width,
      height: res.height
    })

    if (mode !== 'preview') {
      void store.saveSnapshotToHistory({
        title: store.title.value,
        width: lastResult.value.width,
        height: lastResult.value.height,
        paletteSeries: store.paletteSeries.value,
        grid: lastResult.value.grid,
        source: 'auto-export',
        silent: true
      })
    }
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '导出失败', 'warning')
  } finally {
    isExporting.value = false
  }
}

function handleSendToWorkbench() {
  if (lastResult.value) {
    const refUrl = loadedImage.value
      ? renderAlignedReferenceDataUrl(loadedImage.value, { ...opts })
      : undefined
    store.applyConvertedGrid(
      lastResult.value.grid,
      lastResult.value.width,
      lastResult.value.height,
      refUrl
    )
  }
  emit('switch-studio')
}

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
  if (sourceUrl.value) URL.revokeObjectURL(sourceUrl.value)
})
</script>

<template>
  <div class="express-shell">
    <!-- Top Brand Header + Mode Switcher -->
    <header class="express-header studio-card">
      <div class="express-brand" @click="onExpressBrandTap">
        <span class="brand-dot" />
        <strong>极速转图</strong>
      </div>
      <div class="header-right">
        <button
          class="express-pro-btn"
          :class="{ active: license.isPro.value }"
          @click="license.openActivationModal()"
        >
          {{ license.isPro.value ? license.remainingShort.value : '卡密' }}
        </button>
        <button class="studio-btn small" @click="emit('open-help')">
          帮助
        </button>
        <button class="studio-btn small" @click="emit('open-history')">
          拼封面
        </button>
        <button class="studio-btn small primary" @click="emit('switch-studio')">
          工作台
        </button>
      </div>
    </header>

    <div class="express-scroll">
      <!-- Step 1: Flat 5-Brand & 8-Kit Pill Matrix -->
      <section class="express-card studio-card">
        <div class="step-head">
          <span class="step-num mono">1</span>
          <strong>选品牌 & 套装色数（8 档全覆盖）</strong>
        </div>

        <div class="pill-group-label">拼豆品牌色号</div>
        <div class="brand-pill-row">
          <button
            v-for="b in BRAND_SYSTEMS"
            :key="b"
            class="cap-pill"
            :class="{ active: store.brandSystem.value === b }"
            @click="store.setBrandSystem(b)"
          >
            {{ b }}
          </button>
        </div>

        <div class="pill-group-label">套装规格（自动锁定色库）</div>
        <div class="kit-pill-grid">
          <button
            v-for="k in PALETTE_KIT_OPTIONS"
            :key="k.value"
            class="cap-pill mono"
            :class="{ active: store.paletteKit.value === k.value }"
            @click="store.setPaletteKit(k.value)"
          >
            {{ k.short }}
          </button>
        </div>
      </section>

      <!-- Step 2: Upload + 3 Scene Presets + One-Click Remove BG -->
      <section class="express-card studio-card">
        <div class="step-head">
          <span class="step-num mono">2</span>
          <strong>上传图片 · 点预设一键出图</strong>
          <button v-if="sourceUrl" class="link-btn" @click="triggerUpload">更换图片</button>
        </div>

        <input
          ref="fileInputRef"
          type="file"
          accept="image/*"
          style="display: none"
          @change="onFileChange"
        />

        <div v-if="!sourceUrl" class="upload-box" @click="triggerUpload">
          <AppIcon name="upload" :size="30" />
          <strong>点击从相册选择照片 / 卡通图</strong>
          <span>30 秒搞定闲鱼防白嫖预览图 & 无水印交付图</span>
        </div>

        <template v-else>
          <!-- Scene Presets + Top One-Click Remove Background -->
          <div class="preset-grid">
            <button
              class="preset-chip"
              :class="{ active: activePreset === 'charm' }"
              @click="applyCharmPreset()"
            >
              <strong>卡通小挂件</strong>
              <span class="mono">40/29格</span>
            </button>
            <button
              class="preset-chip"
              :class="{ active: activePreset === 'pet' }"
              @click="applyPetPreset"
            >
              <strong>宠物/Q版</strong>
              <span class="mono">52格</span>
            </button>
            <button
              class="preset-chip"
              :class="{ active: activePreset === 'photo' }"
              @click="applyPhotoPreset"
            >
              <strong>真人/巨幅</strong>
              <span class="mono">104格</span>
            </button>
            <button
              class="preset-chip"
              :class="{ active: activePreset === 'pixel' }"
              @click="applyPixel1to1"
            >
              <strong>像素1:1</strong>
              <span>不粗边</span>
            </button>
          </div>

          <div class="quick-toggle-row">
            <button
              class="bg-toggle-btn"
              :class="{ active: opts.removeBg }"
              @click="opts.removeBg = !opts.removeBg"
            >
              <span class="bg-dot" :style="{ backgroundColor: bgHex }" />
              <span>{{ opts.removeBg ? '已开启一键去背景' : '一键去背景' }}</span>
            </button>
            <button class="mini-tool-btn" :class="{ active: showGrid }" @click="showGrid = !showGrid">
              {{ showGrid ? '隐网格' : '看网格' }}
            </button>
            <button
              v-if="hollowSeeds.length > 0"
              class="mini-tool-btn"
              @click="hollowSeeds = hollowSeeds.slice(0, -1); runConvertNow()"
            >
              撤销抠空
            </button>
          </div>

          <!-- Crisp Live Preview Stage -->
          <div class="express-preview-stage">
            <canvas
              ref="previewCanvasRef"
              class="express-canvas"
              @click="onPreviewTap"
            />
          </div>

          <div v-if="lastResult" class="preview-telemetry">
            <span class="mono">
              <strong>{{ lastResult.width }}×{{ lastResult.height }}</strong> ·
              {{ lastResult.totalBeads }} 颗 ·
              <strong>{{ lastResult.uniqueColors }} 色</strong>
            </span>
            <span class="mono sub-cm">
              2.6mm约 {{ ((lastResult.width * 2.6) / 10).toFixed(1) }}×{{ ((lastResult.height * 2.6) / 10).toFixed(1) }}cm
            </span>
          </div>

          <!-- Quick Size & Title Row -->
          <div class="size-pills-row">
            <button
              v-for="s in quickSizes"
              :key="s"
              class="cap-pill mono"
              :class="{ active: opts.targetWidth === s && opts.targetHeight === s }"
              @click="setSquareDim(s)"
            >
              {{ s }}
            </button>
          </div>

          <input
            v-model="store.title.value"
            class="studio-input title-box"
            type="text"
            maxlength="40"
            placeholder="输入图纸标题（显示在导出图顶部）"
          />
        </template>
      </section>

      <!-- Step 3: 1-Tap Export Cards (Long-Press Save to Photos!) -->
      <section class="express-card studio-card">
        <div class="step-head">
          <span class="step-num mono">3</span>
          <strong>一键出图（生成后长按直接存相册）</strong>
        </div>

        <div class="export-grid-2">
          <button
            class="exp-big-btn preview"
            :disabled="!lastResult || isExporting"
            @click="handleExpressExport('preview')"
          >
            <strong>闲鱼防白嫖预览图 · 免费</strong>
            <span>真实烫豆 · 隐色号 · 高浓水印</span>
          </button>

          <button
            class="exp-big-btn clean"
            :disabled="!lastResult || isExporting"
            @click="handleExpressExport('clean')"
          >
            <strong>闲鱼无水印交付版 <span v-if="!license.isPro.value" class="pro-tag">PRO</span></strong>
            <span>自动去水印 · 完整高清色号表</span>
          </button>

          <button
            class="exp-big-btn xhs"
            :disabled="!lastResult || isExporting"
            @click="handleExpressExport('xhs')"
          >
            <strong>小红书分享版 <span v-if="!license.isPro.value" class="pro-tag">PRO</span></strong>
            <span>自动带 12% 淡水印署名防盗</span>
          </button>

          <button
            class="exp-big-btn trip"
            :disabled="!lastResult || isExporting"
            @click="handleExpressExport('triptych')"
          >
            <strong>闲鱼三联对比主图 <span v-if="!license.isPro.value" class="pro-tag">PRO</span></strong>
            <span>原图 + 烫豆效果 + 色号特写</span>
          </button>
        </div>

        <button class="studio-btn full-workbench-btn" @click="handleSendToWorkbench">
          <AppIcon name="brush" :size="14" />
          {{ lastResult ? '导入专业工作台手修细节 / 逐行摆豆 →' : '进入专业工作台手绘 / 看历史 →' }}
        </button>
      </section>
    </div>
  </div>
</template>

<style scoped>
.express-shell {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  overflow-x: hidden;
}

.express-header {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 7px 9px;
  border-radius: 14px;
  flex-shrink: 0;
}

.express-brand {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  min-width: 0;
  white-space: nowrap;
}

.brand-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--accent);
  border: 3px solid var(--accent-soft);
  flex-shrink: 0;
}

.express-pro-btn {
  height: 27px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  border: 1px solid rgba(217, 111, 73, 0.45);
  background: rgba(217, 111, 73, 0.14);
  color: var(--accent-hover);
  white-space: nowrap;
  flex-shrink: 0;
}

.express-pro-btn.active {
  border-color: rgba(88, 129, 107, 0.45);
  background: rgba(88, 129, 107, 0.14);
  color: #366a50;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.studio-btn.small {
  height: 29px;
  padding: 0 8px;
  font-size: 11px;
}

.express-scroll {
  flex: 1;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 16px;
}

.express-card {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  padding: 11px;
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  overflow: hidden;
}

.step-head {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  min-width: 0;
}

.step-head strong {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.step-num {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--accent-text);
  font-size: 11px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.link-btn {
  margin-left: auto;
  font-size: 12px;
  font-weight: 700;
  color: var(--accent);
}

.pill-group-label {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
}

.brand-pill-row {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 5px;
  width: 100%;
}

.kit-pill-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 5px;
  width: 100%;
}

.cap-pill {
  width: 100%;
  min-width: 0;
  height: 32px;
  padding: 0 2px;
  border-radius: 9px;
  border: 1.5px solid var(--border-subtle);
  background: var(--bg-card-soft);
  color: var(--text-primary);
  font-size: 11.5px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: all 0.12s ease;
}

.cap-pill.active {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-text);
}

.upload-box {
  padding: 26px 16px;
  border-radius: 14px;
  border: 2px dashed var(--accent);
  background: var(--accent-soft);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  text-align: center;
  color: var(--accent);
  cursor: pointer;
}

.upload-box strong {
  font-size: 14px;
  color: var(--text-primary);
}

.upload-box span {
  font-size: 11.5px;
  color: var(--text-secondary);
}

.preset-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 5px;
}

.preset-chip {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 6px 4px;
  border-radius: 10px;
  border: 1.5px solid var(--border-subtle);
  background: var(--bg-card-soft);
  color: var(--text-primary);
  font-size: 11px;
}

.preset-chip span {
  font-size: 9.5px;
  color: var(--text-muted);
}

.preset-chip.active {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-text);
}

.preset-chip.active span {
  color: rgba(255, 255, 255, 0.88);
}

.quick-toggle-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.bg-toggle-btn {
  flex: 1;
  height: 32px;
  padding: 0 10px;
  border-radius: 9px;
  border: 1.5px solid var(--border-subtle);
  background: var(--bg-card-soft);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-primary);
}

.bg-toggle-btn.active {
  background: var(--sage);
  border-color: var(--sage);
  color: #ffffff;
}

.bg-dot {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  border: 1px solid rgba(0, 0, 0, 0.25);
}

.mini-tool-btn {
  height: 32px;
  padding: 0 10px;
  border-radius: 9px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-secondary);
}

.mini-tool-btn.active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent);
}

.express-preview-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
  border-radius: 12px;
  background: var(--bg-canvas-stage);
  min-height: 210px;
}

.express-canvas {
  max-width: 100%;
  max-height: 290px;
  image-rendering: pixelated;
  border-radius: 8px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.14);
}

.preview-telemetry {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--text-primary);
}

.sub-cm {
  color: var(--text-muted);
  font-size: 11px;
}

.size-pills-row {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 5px;
}

.title-box {
  width: 100%;
  font-weight: 600;
}

.export-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
  width: 100%;
}

.exp-big-btn {
  width: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 9px 10px;
  border-radius: 12px;
  border: 1.5px solid var(--border-subtle);
  text-align: left;
  transition: transform 0.12s ease;
  word-break: break-word;
}

.exp-big-btn:disabled {
  opacity: 0.45;
  pointer-events: none;
}

.exp-big-btn strong {
  font-size: 12px;
  line-height: 1.3;
}

.exp-big-btn span {
  font-size: 10px;
  line-height: 1.3;
  opacity: 0.85;
}

.exp-big-btn.preview {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-text);
}

.exp-big-btn.clean {
  background: var(--sage);
  border-color: var(--sage);
  color: #ffffff;
}

.exp-big-btn.xhs {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--text-primary);
}

.exp-big-btn.trip {
  background: var(--bg-card-soft);
  border-color: var(--border-strong);
  color: var(--text-primary);
}

.full-workbench-btn {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  height: auto;
  min-height: 38px;
  padding: 8px 10px;
  white-space: normal;
  text-align: center;
  line-height: 1.3;
  justify-content: center;
  font-weight: 700;
}
</style>
