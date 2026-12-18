<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import type { ConvertOptions, PaletteKit } from '../types/bead'
import { PALETTE_KIT_OPTIONS, getBeadByCode } from '../data/beadPalette'
import { useStudioStore } from '../composables/useStudioStore'
import { useLicense } from '../composables/useLicense'
import { rgbToHex } from '../utils/colorScience'
import {
  classifyImageStyle,
  convertImageToBeadGrid,
  detectBorderBgColor,
  detectNativePixelGrid,
  renderAlignedReferenceDataUrl,
  sampleImageColorAt,
  type ConversionResult
} from '../utils/imageConverter'
import { floodFillBFS } from '../utils/drawingAlgorithms'
import {
  drawWatermarkOnRect,
  exportClientPreviewPng,
  exportFullBlueprintPng,
  exportXhsSharePng
} from '../utils/blueprintExporter'
import { exportXianyuTriptychPng } from '../utils/collageExporter'
import AppIcon from './AppIcon.vue'

const emit = defineEmits<{
  (e: 'close'): void
}>()

const store = useStudioStore()
const license = useLicense()

const fileInputRef = ref<HTMLInputElement | null>(null)
const previewCanvasRef = ref<HTMLCanvasElement | null>(null)
const sourceImgRef = ref<HTMLImageElement | null>(null)

const isDragOver = ref(false)
const sourceUrl = ref<string | null>(null)
const loadedImage = ref<HTMLImageElement | null>(null)
const isPickingBg = ref(false)
const showPreviewGrid = ref(false)
const showZoomPreview = ref(false)
const zoomPreviewCanvasRef = ref<HTMLCanvasElement | null>(null)
const hollowSeeds = ref<Array<{ nx: number; ny: number }>>([])
const lastResult = ref<ConversionResult | null>(null)
const convertMs = ref<number>(0)

const opts = reactive<ConvertOptions>({
  targetWidth: Math.min(208, Math.max(78, store.width.value)),
  targetHeight: Math.min(208, Math.max(78, store.height.value)),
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
  ditherStrength: 50,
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

const sizePresets = [29, 40, 52, 78, 104, 156, 208]

function setSquarePreset(n: number) {
  opts.targetWidth = n
  opts.targetHeight = n
}

/**
 * Matches target dimensions to the uploaded image's exact aspect ratio with long side = maxEdge
 * so landscape/portrait photos never waste beads on blank Contain margins.
 */
function fitAspectToMax(maxEdge = 156) {
  const img = loadedImage.value
  if (!img) {
    setSquarePreset(maxEdge)
    return
  }
  const srcW = img.naturalWidth || img.width
  const srcH = img.naturalHeight || img.height
  if (srcW >= srcH) {
    opts.targetWidth = maxEdge
    opts.targetHeight = Math.max(8, Math.round((maxEdge * srcH) / srcW))
  } else {
    opts.targetHeight = maxEdge
    opts.targetWidth = Math.max(8, Math.round((maxEdge * srcW) / srcH))
  }
  opts.fitMode = 'contain'
}

/**
 * One-click preset for flat-color cartoons / anime / Q-version stickers:
 * dominant-color block pooling (zero muddy anti-aliased edge colors) +
 * similar-color consolidation + automatic isolated-noise cleanup + zero dithering.
 */
type ScenePresetId = 'charm' | 'pet' | 'photo' | null
const activeScenePreset = ref<ScenePresetId>(null)

function applySceneCharmPreset() {
  // Toggle 40x40 <-> 29x29 if already on charm preset so user gets both keychain sizes in 1 tap!
  const nextSize = activeScenePreset.value === 'charm' && opts.targetWidth === 40 ? 29 : 40
  activeScenePreset.value = 'charm'
  opts.targetWidth = nextSize
  opts.targetHeight = nextSize
  opts.fitMode = 'contain'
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
  opts.bgEdgeOnly = true
  opts.defringeEdge = true
  opts.autoTrimMargin = true
  store.showToast(
    `已套用「卡通小挂件」预设（${nextSize}×${nextSize} · ≤14色 · 去白边，再点可切 ${nextSize === 40 ? '29×29' : '40×40'}）`,
    'success'
  )
}

function applyScenePetAvatarPreset() {
  activeScenePreset.value = 'pet'
  opts.targetWidth = 52
  opts.targetHeight = 52
  opts.fitMode = 'contain'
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
  opts.bgEdgeOnly = true
  opts.defringeEdge = true
  opts.autoTrimMargin = true
  store.showToast('已套用「宠物/Q版头像」预设（52×52 单大板 · 22色 · 适度锐化）', 'success')
}

function applyScenePhotoGiantPreset() {
  activeScenePreset.value = 'photo'
  opts.targetWidth = 104
  opts.targetHeight = 104
  opts.fitMode = 'contain'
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
  store.showToast('已套用「真人照片/巨幅」预设（104×104 四拼 · 35色 · 轻微柔和抖动）', 'success')
}

function applyCartoonFlatPreset() {
  activeScenePreset.value = null
  opts.cartoonMode = true
  opts.pixelArtMode = false
  opts.outlineWeight = 'normal'
  opts.colorMergeDeltaE = 7
  opts.useColorLimit = true
  opts.maxColors = 18
  opts.sharpen = 0
  opts.contrast = 0
  opts.saturation = 0
  opts.dithering = false
  opts.defringeEdge = true
  opts.autoTrimMargin = true
  store.showToast('已切换「卡通纯色模式」（保护五官/腮红高光、块面纯色干净）', 'success')
}

function applyPixelArt1to1Preset() {
  const img = loadedImage.value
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
  opts.fitMode = 'contain'
  if (img) {
    const det = detectNativePixelGrid(img, opts.removeBg, opts.bgColor, opts.bgTolerance)
    opts.targetWidth = det.width
    opts.targetHeight = det.height
    store.showToast(
      `已启用「像素画 1:1 还原」：自动对齐原图 ${det.width}×${det.height} 格，1格细线+完整保留腮红！`,
      'success'
    )
  } else {
    store.showToast('已启用「像素画 1:1 中心核还原模式」', 'success')
  }
}

function applyIllustrationPreset() {
  opts.cartoonMode = true
  opts.pixelArtMode = false
  opts.outlineWeight = 'thin'
  opts.colorMergeDeltaE = 3.5
  opts.useColorLimit = true
  opts.maxColors = 28
  opts.sharpen = 0
  opts.contrast = 0
  opts.saturation = 4
  opts.dithering = false
  opts.defringeEdge = true
  opts.autoTrimMargin = true
  store.showToast('已切换「插画渐变模式」（完整保留柔粉腮红光影、无抖动杂点）', 'success')
}

function applyPortraitHdPreset() {
  fitAspectToMax(156)
  opts.cartoonMode = false
  opts.pixelArtMode = false
  opts.colorMergeDeltaE = 3
  opts.excludeSpecialEffects = true
  opts.deltaEMetric = 'ciede2000'
  opts.useColorLimit = true
  opts.maxColors = 40
  opts.contrast = 6
  opts.saturation = 8
  opts.sharpen = 18
  opts.dithering = false
  opts.ditherStrength = 35
  store.showToast('已应用人像超清方案（156格 + 细腻过渡，默认关闭麻点抖动）', 'success')
}

function resetCropZoom() {
  opts.cropZoom = 1
  opts.cropOffsetX = 0
  opts.cropOffsetY = 0
}

function clampTargetSize() {
  opts.targetWidth = Math.max(4, Math.min(208, Math.round(opts.targetWidth || 40)))
  opts.targetHeight = Math.max(4, Math.min(208, Math.round(opts.targetHeight || 40)))
}

function loadFile(file: File) {
  if (!file.type.startsWith('image/')) {
    store.showToast('请上传 PNG / JPG / WebP / GIF 图片文件', 'warning')
    return
  }
  if (sourceUrl.value) {
    URL.revokeObjectURL(sourceUrl.value)
  }
  // Auto-suggest uploaded filename (without extension) as blueprint title
  const baseName = file.name.replace(/\.[^.]+$/, '').trim()
  if (baseName) {
    store.title.value = baseName.slice(0, 40)
  }
  const url = URL.createObjectURL(file)
  sourceUrl.value = url

  const img = new Image()
  img.onload = () => {
    loadedImage.value = img
    hollowSeeds.value = []
    resetCropZoom()
    // Auto-detect dominant outer edge color so remaining borders show clean empty grid only
    const detected = detectBorderBgColor(img)
    opts.bgColor = detected.color
    // If PNG already has transparent borders, Alpha=0 already leaves borders empty without over-erasing
    opts.removeBg = !detected.hasTransparentBorder
    opts.bgEdgeOnly = true

    // Auto-detect 3-tier style: flat cartoon vs soft illustration vs realistic photo (NEVER force noisy dithering!)
    opts.pixelArtMode = false
    const style = classifyImageStyle(img, opts.removeBg ? detected.color : undefined)
    const curMax = Math.max(opts.targetWidth, opts.targetHeight)
    if (style === 'cartoon') {
      if (curMax < 78) fitAspectToMax(78)
      opts.cartoonMode = true
      opts.outlineWeight = 'normal'
      opts.colorMergeDeltaE = 7.5
      opts.useColorLimit = true
      opts.maxColors = 18
      opts.sharpen = 0
      opts.contrast = 0
      opts.saturation = 0
      opts.dithering = false
      store.showToast('已识别为卡通纯色图，启用「纯色干净模式」', 'info')
    } else if (style === 'illustration') {
      if (curMax < 104) fitAspectToMax(104)
      opts.cartoonMode = true
      opts.outlineWeight = 'thin'
      opts.colorMergeDeltaE = 4.5
      opts.useColorLimit = true
      opts.maxColors = 28
      opts.sharpen = 0
      opts.contrast = 0
      opts.saturation = 4
      opts.dithering = false
      store.showToast('已识别为插画/立体图，启用「插画无杂点模式」', 'info')
    } else {
      if (curMax < 104) fitAspectToMax(104)
      opts.cartoonMode = false
      opts.colorMergeDeltaE = 3
      opts.useColorLimit = true
      opts.maxColors = 40
      opts.contrast = 6
      opts.saturation = 8
      opts.sharpen = 18
      opts.dithering = false
      opts.ditherStrength = 35
      store.showToast('已识别为写实照片，启用 104 格清晰无麻点参数', 'info')
    }

    showPreviewGrid.value = Math.max(opts.targetWidth, opts.targetHeight) <= 52
    runConversionNow()
  }
  img.src = url
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) loadFile(file)
  input.value = ''
}

function onDrop(e: DragEvent) {
  isDragOver.value = false
  const file = e.dataTransfer?.files?.[0]
  if (file) loadFile(file)
}

function onSourceImageClick(e: MouseEvent) {
  const imgEl = sourceImgRef.value
  const img = loadedImage.value
  if (!imgEl || !img) return

  const rect = imgEl.getBoundingClientRect()
  const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
  const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
  opts.bgColor = sampleImageColorAt(img, normX, normY)
  opts.removeBg = true
  isPickingBg.value = false
  store.showToast(`已吸取背景色 ${bgHex.value} 并启用纯色去背`, 'info')
}

let lastPreviewFrame = { pad: 0, gridW: 1, gridH: 1 }

function drawResultToCanvas(
  canvas: HTMLCanvasElement,
  result: ConversionResult,
  targetBoxCss: number,
  drawGrid: boolean,
  trackBounds = false,
  showWatermark = false
) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const rulerPad = Math.round(20 * dpr)
  const targetBox = Math.round(targetBoxCss * dpr) - rulerPad * 2
  const cellPx = Math.max(4, Math.floor(targetBox / Math.max(result.width, result.height)))
  const gridW = result.width * cellPx
  const gridH = result.height * cellPx

  canvas.width = gridW + rulerPad * 2
  canvas.height = gridH + rulerPad * 2
  if (trackBounds) {
    lastPreviewFrame = { pad: rulerPad, gridW, gridH }
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // 4-sided warm coordinate border frame
  ctx.fillStyle = '#F6EFE4'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  // Pure white background for empty outer cells
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(rulerPad, rulerPad, gridW, gridH)

  for (let y = 0; y < result.height; y++) {
    for (let x = 0; x < result.width; x++) {
      const code = result.grid[y * result.width + x]
      if (!code) continue
      const bead = getBeadByCode(code)
      if (!bead) continue
      ctx.fillStyle = bead.effectType === '透明' ? '#E4F0F7' : bead.hex
      ctx.fillRect(rulerPad + x * cellPx, rulerPad + y * cellPx, cellPx, cellPx)
    }
  }

  // Only draw gridlines when explicitly toggled ON (prevents dark screen-door mesh muddying dense previews!)
  if (drawGrid && cellPx >= 5) {
    ctx.strokeStyle = 'rgba(72, 60, 50, 0.16)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = 0; x <= result.width; x++) {
      const px = rulerPad + x * cellPx + 0.5
      ctx.moveTo(px, rulerPad)
      ctx.lineTo(px, rulerPad + gridH)
    }
    for (let y = 0; y <= result.height; y++) {
      const py = rulerPad + y * cellPx + 0.5
      ctx.moveTo(rulerPad, py)
      ctx.lineTo(rulerPad + gridW, py)
    }
    ctx.stroke()

    ctx.strokeStyle = 'rgba(42, 32, 24, 0.36)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    for (let x = 10; x < result.width; x += 10) {
      const px = rulerPad + x * cellPx + 0.5
      ctx.moveTo(px, rulerPad)
      ctx.lineTo(px, rulerPad + gridH)
    }
    for (let y = 10; y < result.height; y += 10) {
      const py = rulerPad + y * cellPx + 0.5
      ctx.moveTo(rulerPad, py)
      ctx.lineTo(rulerPad + gridW, py)
    }
    ctx.stroke()
  }

  // Crisp 4-sided 1, 2, 3... coordinate ruler labels (prevent end-label overlap like "100104")
  const step = cellPx >= 14 * dpr ? 1 : cellPx >= 8 * dpr ? 2 : cellPx >= 5 * dpr ? 5 : 10
  const fontPx = Math.max(9, Math.round(9.5 * dpr))
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (let c = 0; c < result.width; c++) {
    const num = c + 1
    const isEnd = num === result.width
    const tooCloseToEnd = !isEnd && result.width - num < Math.max(2, step * 0.65)
    if (tooCloseToEnd) continue
    if (num !== 1 && num % step !== 0 && !isEnd) continue
    const cx = rulerPad + c * cellPx + cellPx / 2
    const isMajor = num % 10 === 0 || isEnd
    ctx.fillStyle = isMajor ? '#241B15' : '#6A5B4E'
    ctx.font = `${isMajor ? '700' : '600'} ${fontPx}px "JetBrains Mono", Consolas, monospace`
    ctx.fillText(String(num), cx, rulerPad / 2)
    ctx.fillText(String(num), cx, rulerPad + gridH + rulerPad / 2)
  }

  for (let r = 0; r < result.height; r++) {
    const num = r + 1
    const isEnd = num === result.height
    const tooCloseToEnd = !isEnd && result.height - num < Math.max(2, step * 0.65)
    if (tooCloseToEnd) continue
    if (num !== 1 && num % step !== 0 && !isEnd) continue
    const cy = rulerPad + r * cellPx + cellPx / 2
    const isMajor = num % 10 === 0 || isEnd
    ctx.fillStyle = isMajor ? '#241B15' : '#6A5B4E'
    ctx.font = `${isMajor ? '700' : '600'} ${fontPx}px "JetBrains Mono", Consolas, monospace`
    ctx.fillText(String(num), rulerPad / 2, cy)
    ctx.fillText(String(num), rulerPad + gridW + rulerPad / 2, cy)
  }

  // Crisp grid inner border & outer frame
  ctx.strokeStyle = '#C8B8A6'
  ctx.lineWidth = Math.max(1, dpr)
  ctx.strokeRect(rulerPad, rulerPad, gridW, gridH)

  // Show Watermark only on full zoom preview (keep compact thumbnail crystal-clear for judging pixel detail!)
  if (showWatermark && store.watermark.enabled && store.watermark.text.trim()) {
    drawWatermarkOnRect(ctx, rulerPad, rulerPad, gridW, gridH, store.watermark)
  }
}

function renderPreviewCanvas(result: ConversionResult) {
  if (previewCanvasRef.value) {
    drawResultToCanvas(previewCanvasRef.value, result, 460, showPreviewGrid.value, true, false)
  }
  if (showZoomPreview.value && zoomPreviewCanvasRef.value) {
    drawResultToCanvas(zoomPreviewCanvasRef.value, result, 760, showPreviewGrid.value, false, true)
  }
}

function onPreviewCanvasClick(e: MouseEvent) {
  const canvas = previewCanvasRef.value
  const res = lastResult.value
  if (!canvas || !res) return

  const rect = canvas.getBoundingClientRect()
  const scaleX = canvas.width / Math.max(1, rect.width)
  const scaleY = canvas.height / Math.max(1, rect.height)
  const px = (e.clientX - rect.left) * scaleX - lastPreviewFrame.pad
  const py = (e.clientY - rect.top) * scaleY - lastPreviewFrame.pad
  if (px < 0 || py < 0 || px >= lastPreviewFrame.gridW || py >= lastPreviewFrame.gridH) return

  const nx = Math.max(0, Math.min(0.9999, px / lastPreviewFrame.gridW))
  const ny = Math.max(0, Math.min(0.9999, py / lastPreviewFrame.gridH))
  const gx = Math.floor(nx * res.width)
  const gy = Math.floor(ny * res.height)
  const code = res.grid[gy * res.width + gx]
  if (!code) return

  hollowSeeds.value = [...hollowSeeds.value, { nx, ny }]
  runConversionNow()
  store.showToast(`已抠空点击处的 ${code} 镂空区域（可随时点“撤销抠空”）`, 'success')
}

function undoLastHollow() {
  if (hollowSeeds.value.length === 0) return
  hollowSeeds.value = hollowSeeds.value.slice(0, -1)
  runConversionNow()
}

function clearAllHollows() {
  if (hollowSeeds.value.length === 0) return
  hollowSeeds.value = []
  runConversionNow()
}

function selectConverterKit(kit: PaletteKit) {
  opts.paletteKit = kit
  opts.paletteSeries = kit === '291' ? '291' : '221'
}

function runConversionNow() {
  const img = loadedImage.value
  if (!img) return
  clampTargetSize()
  const t0 = performance.now()
  const res = convertImageToBeadGrid(img, {
    ...opts,
    paletteKit: opts.paletteKit ?? opts.paletteSeries,
    excludedCodes: Array.from(store.outOfStockCodes.value)
  })

  // Apply user-clicked interior hollow cutouts (e.g. enclosed gaps inside wreaths/rings)
  if (hollowSeeds.value.length > 0) {
    for (const seed of hollowSeeds.value) {
      const gx = Math.max(0, Math.min(res.width - 1, Math.floor(seed.nx * res.width)))
      const gy = Math.max(0, Math.min(res.height - 1, Math.floor(seed.ny * res.height)))
      if (res.grid[gy * res.width + gx] === null) continue
      const deltas = floodFillBFS(res.grid, res.width, res.height, [{ x: gx, y: gy }], null)
      for (let i = 0; i < deltas.length; i++) {
        res.grid[deltas[i].index] = null
      }
    }
    const uniqueSet = new Set<string>()
    let count = 0
    for (let i = 0; i < res.grid.length; i++) {
      const c = res.grid[i]
      if (c !== null) {
        count++
        uniqueSet.add(c)
      }
    }
    res.totalBeads = count
    res.uniqueColors = uniqueSet.size
  }

  convertMs.value = Math.round(performance.now() - t0)
  lastResult.value = res
  renderPreviewCanvas(res)
}

let debounceTimer: ReturnType<typeof setTimeout> | null = null
function scheduleConversion() {
  if (!loadedImage.value) return
  if (debounceTimer !== null) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    runConversionNow()
  }, 45)
}

watch(
  () => ({ ...opts, bgColor: [...opts.bgColor] }),
  scheduleConversion,
  { deep: true }
)

watch(
  [() => ({ ...store.watermark }), showPreviewGrid, showZoomPreview],
  () => {
    if (lastResult.value) {
      setTimeout(() => {
        if (lastResult.value) renderPreviewCanvas(lastResult.value)
      }, 0)
    }
  },
  { deep: true }
)

function resetColorAdjust() {
  opts.brightness = 0
  opts.contrast = 0
  opts.saturation = 0
  opts.sharpen = 25
}

const isExportingDirect = ref(false)

async function handleDirectExportPng(
  mode: 'normal' | 'mirror' | 'bead' | 'preview' | 'xhs' | 'triptych' = 'normal'
) {
  if (!lastResult.value) return
  const label =
    mode === 'mirror'
      ? '左右镜像高清图纸导出'
      : mode === 'bead'
      ? '真实烫豆效果图导出'
      : mode === 'xhs'
      ? '小红书淡水印分享版'
      : mode === 'triptych'
      ? '三联对比展示图'
      : mode === 'preview'
      ? '防盗水印预览图'
      : '超清带色号图纸导出'
  if (!license.requirePro(label)) return
  isExportingDirect.value = true
  try {
    const kit = opts.paletteKit ?? opts.paletteSeries
    const baseCfg = {
      title: store.title.value,
      width: lastResult.value.width,
      height: lastResult.value.height,
      grid: lastResult.value.grid,
      paletteSeries: opts.paletteSeries,
      paletteKit: kit,
      brandSystem: store.brandSystem.value,
      renderStyle: mode === 'bead' ? ('bead' as const) : store.viewOptions.renderStyle,
      showCodes: mode !== 'bead',
      pegboardSize: store.viewOptions.pegboardSize,
      showPegboardLines: false,
      watermark: { ...store.watermark },
      mirrorH: mode === 'mirror'
    }

    let res
    let toastMsg = ''
    if (mode === 'preview') {
      res = await exportClientPreviewPng(baseCfg)
      toastMsg = '已生成防盗水印效果预览图（隐色号 + 烫豆质感）'
    } else if (mode === 'xhs') {
      res = await exportXhsSharePng(baseCfg)
      toastMsg = '已生成小红书分享版（自动带 12% 淡水印署名）'
    } else if (mode === 'triptych') {
      res = await exportXianyuTriptychPng({
        title: store.title.value,
        width: lastResult.value.width,
        height: lastResult.value.height,
        grid: lastResult.value.grid,
        brandSystem: store.brandSystem.value,
        creatorTag: store.watermark.text.trim(),
        sourceImage: loadedImage.value
      })
      toastMsg = '已生成三联对比展示图（原图 + 真实烫豆 + 色号特写）'
    } else if (mode === 'bead') {
      res = await exportFullBlueprintPng(baseCfg)
      toastMsg = '已生成真实烫豆效果图（长按即可保存）'
    } else {
      res = await exportFullBlueprintPng(baseCfg)
      toastMsg =
        mode === 'mirror'
          ? '已生成左右镜像版超清图纸（支持长按保存）'
          : '已生成超清带色号完整图纸（支持长按保存）'
    }

    store.openExportPreview({
      blob: res.blob,
      filename: res.filename,
      title: store.title.value,
      width: res.width,
      height: res.height
    })
    store.showToast(toastMsg, 'success')
    void store.saveSnapshotToHistory({
      title: store.title.value,
      width: lastResult.value.width,
      height: lastResult.value.height,
      paletteSeries: opts.paletteSeries,
      grid: lastResult.value.grid,
      source: 'auto-export',
      silent: true
    })
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '直接导出图纸失败', 'warning')
  } finally {
    isExportingDirect.value = false
  }
}

function handleApplyToCanvas() {
  if (!lastResult.value) return
  const chosenKit = opts.paletteKit ?? opts.paletteSeries
  if (store.paletteKit.value !== chosenKit) {
    store.setPaletteKit(chosenKit)
  }
  store.excludeSpecialEffects.value = opts.excludeSpecialEffects
  const refDataUrl = loadedImage.value
    ? renderAlignedReferenceDataUrl(loadedImage.value, { ...opts })
    : undefined
  store.applyConvertedGrid(
    lastResult.value.grid,
    lastResult.value.width,
    lastResult.value.height,
    refDataUrl
  )
  emit('close')
}

onBeforeUnmount(() => {
  if (debounceTimer !== null) clearTimeout(debounceTimer)
  if (sourceUrl.value) URL.revokeObjectURL(sourceUrl.value)
})
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal-panel converter-modal">
      <div class="modal-header">
        <h3 class="modal-title">
          <AppIcon name="image" :size="18" /> 予玥拼好豆 · 照片一键转拼豆图纸
        </h3>
        <button class="studio-btn icon-only" @click="emit('close')">
          <AppIcon name="close" :size="16" />
        </button>
      </div>

      <div class="modal-body">
        <!-- 3 One-Click Commercial Scene Presets + Top-Row One-Click Remove Background -->
        <div v-if="sourceUrl" class="scene-preset-bar">
          <span class="scene-label">⚡ 一键预设</span>
          <div class="scene-pills">
            <button
              class="scene-pill"
              :class="{ active: activeScenePreset === 'charm' }"
              title="40×40 / 29×29 小挂件 + 卡通纯色 + 关抖动 + ≤14色 + 自动去白边"
              @click="applySceneCharmPreset"
            >
              <strong>卡通小挂件</strong>
              <span class="mono">40/29格 · ≤14色</span>
            </button>
            <button
              class="scene-pill"
              :class="{ active: activeScenePreset === 'pet' }"
              title="52×52 单大板 + 适度锐化 + 控 22 色，宠物/Q版头像最稳"
              @click="applyScenePetAvatarPreset"
            >
              <strong>宠物/Q版头像</strong>
              <span class="mono">52格 · 22色</span>
            </button>
            <button
              class="scene-pill"
              :class="{ active: activeScenePreset === 'photo' }"
              title="104×104 四拼 + 轻微柔和抖动 + 控 35 色，适合真人照片与巨幅定制"
              @click="applyScenePhotoGiantPreset"
            >
              <strong>真人照片/巨幅</strong>
              <span class="mono">104格 · 35色</span>
            </button>
            <button
              class="scene-pill bg-cut-pill"
              :class="{ active: opts.removeBg }"
              title="一键抠除四周纯色背景，保留干净白网格不占豆"
              @click="opts.removeBg = !opts.removeBg"
            >
              <span class="pill-swatch" :style="{ backgroundColor: bgHex }" />
              <strong>{{ opts.removeBg ? '已去背景' : '一键去背景' }}</strong>
            </button>
          </div>
        </div>

        <!-- Quick Clarity Bar (Always visible above preview, even on compact windows) -->
        <div v-if="sourceUrl" class="quick-hd-bar">
          <div class="quick-title-row">
            <span class="quick-name-label">图纸命名</span>
            <input
              v-model="store.title.value"
              class="studio-input quick-name-input"
              type="text"
              maxlength="40"
              placeholder="输入图纸名称..."
            />
          </div>
          <span class="quick-label">
            当前格数 <strong class="mono">{{ opts.targetWidth }}×{{ opts.targetHeight }}</strong>
            <span class="quick-tip">（格数越多越高清，人像建议 ≥78 格）</span>
          </span>
          <div class="quick-actions">
            <button
              class="mini-chip"
              :class="{ active: opts.pixelArtMode }"
              title="专为 AI 像素风图/像素贴纸设计：自动识别原图真实格子数并取中心核还原，1格细黑线绝不加粗、100%保留腮红小点！"
              @click="applyPixelArt1to1Preset"
            >
              像素1:1还原
            </button>
            <button
              class="mini-chip"
              :class="{ active: !opts.pixelArtMode && opts.cartoonMode && opts.colorMergeDeltaE >= 6 }"
              title="专为卡通/动漫/贴纸优化：抗光晕保边采样 + 连通纯色拉平 + 去杂点，块面纯色不花"
              @click="applyCartoonFlatPreset"
            >
              <AppIcon name="sparkle" :size="11" /> 卡通纯色
            </button>
            <button
              class="mini-chip"
              :class="{ active: !opts.pixelArtMode && opts.cartoonMode && opts.colorMergeDeltaE < 6 }"
              title="专为柔和插画/3D公仔/带柔粉腮红图优化：保留细腻光影与腮红层次，关闭麻点抖动"
              @click="applyIllustrationPreset"
            >
              插画渐变
            </button>
            <button
              class="mini-chip"
              :class="{ active: !opts.pixelArtMode && !opts.cartoonMode }"
              title="156格按比例 + 细腻过渡，适合真人照片"
              @click="applyPortraitHdPreset"
            >
              人像照片
            </button>
            <button
              class="mini-chip"
              title="按原图长宽比铺满 156 格（3×3 大板超清）"
              @click="fitAspectToMax(156)"
            >
              156 格
            </button>
            <button
              class="mini-chip"
              title="按原图长宽比铺满最大 208 格（4×4 大板巨幅）"
              @click="fitAspectToMax(208)"
            >
              208 格
            </button>
          </div>
        </div>

        <div class="converter-layout">
          <!-- Left & Center: Upload / Visual Previews -->
          <div class="preview-column">
            <div
              v-if="!sourceUrl"
              class="drop-zone"
              :class="{ over: isDragOver }"
              @dragover.prevent="isDragOver = true"
              @dragleave="isDragOver = false"
              @drop.prevent="onDrop"
              @click="fileInputRef?.click()"
            >
              <div class="drop-icon">
                <AppIcon name="upload" :size="32" />
              </div>
              <h4>拖拽图片到此处，或点击选择本地图片</h4>
              <p>支持 PNG（自动识别 Alpha 透明通道）、JPG、WebP、GIF · 最大支持 208×208 巨幅拼豆图纸</p>
              <button class="studio-btn primary" type="button">选择本地图片</button>
            </div>

            <div v-else class="dual-preview">
              <div class="preview-card">
                <div class="preview-card-head">
                  <span>原图（点击任意像素吸取去背色）</span>
                  <button class="link-btn" @click="fileInputRef?.click()">更换图片</button>
                </div>
                <div
                  class="source-stage"
                  :class="{ picking: isPickingBg }"
                  @click="onSourceImageClick"
                >
                  <img ref="sourceImgRef" :src="sourceUrl" alt="Source Preview" />
                </div>
                <div class="preview-foot">
                  <span>透明像素 (Alpha=0) 自动设为空位，不消耗拼豆</span>
                </div>
              </div>

              <div class="preview-card">
                <div class="preview-card-head">
                  <span>拼豆预览（点封闭区可抠空）</span>
                  <div class="preview-head-right">
                    <button
                      class="link-btn"
                      @click="showPreviewGrid = !showPreviewGrid"
                    >
                      {{ showPreviewGrid ? '藏网格' : '看网格' }}
                    </button>
                    <button
                      class="link-btn"
                      @click="showZoomPreview = true"
                    >
                      大图看
                    </button>
                    <button
                      v-if="hollowSeeds.length > 0"
                      class="link-btn"
                      @click="undoLastHollow"
                    >
                      撤销({{ hollowSeeds.length }})
                    </button>
                    <button
                      v-if="hollowSeeds.length > 1"
                      class="link-btn"
                      @click="clearAllHollows"
                    >
                      还原
                    </button>
                    <span v-if="lastResult" class="mono speed-tag">{{ convertMs }}ms</span>
                  </div>
                </div>
                <div class="result-stage">
                  <canvas
                    ref="previewCanvasRef"
                    class="result-canvas clickable"
                    title="点击任意内部封闭色块（如花环中间白底），一键抠成空白网格"
                    @click="onPreviewCanvasClick"
                  />
                </div>
                <div class="preview-foot" v-if="lastResult">
                  <span class="mono">
                    {{ lastResult.width }}×{{ lastResult.height }} ·
                    <strong>{{ lastResult.totalBeads }}</strong> 颗 ·
                    <strong>{{ lastResult.uniqueColors }}</strong> 色
                  </span>
                  <span class="mono">
                    2.6mm约 {{ ((lastResult.width * 2.6) / 10).toFixed(1) }}×{{ ((lastResult.height * 2.6) / 10).toFixed(1) }}cm
                  </span>
                </div>
              </div>
            </div>

            <input
              ref="fileInputRef"
              type="file"
              accept="image/*"
              style="display: none"
              @change="onFileChange"
            />
          </div>

          <!-- Right: Conversion Controls -->
          <div class="controls-column">
            <!-- Output Size & Framing -->
            <div class="ctrl-box">
              <div class="ctrl-title">
                <span>输出尺寸与构图（上限 208×208）</span>
                <button
                  v-if="loadedImage"
                  class="link-btn"
                  @click="fitAspectToMax(156)"
                >
                  按原图比例铺满
                </button>
              </div>
              <div class="size-preset-row">
                <button
                  v-for="n in sizePresets"
                  :key="n"
                  class="mini-chip mono"
                  :class="{ active: opts.targetWidth === n && opts.targetHeight === n }"
                  @click="setSquarePreset(n)"
                >
                  {{ n }}×{{ n }}
                </button>
              </div>
              <div class="dim-row">
                <input
                  v-model.number="opts.targetWidth"
                  type="number"
                  min="4"
                  max="208"
                  class="studio-input mono dim-input"
                />
                <span>×</span>
                <input
                  v-model.number="opts.targetHeight"
                  type="number"
                  min="4"
                  max="208"
                  class="studio-input mono dim-input"
                />
                <div class="pill-toggle" style="margin-left: auto">
                  <button
                    :class="{ active: opts.fitMode === 'cover' }"
                    @click="opts.fitMode = 'cover'"
                  >
                    居中裁剪
                  </button>
                  <button
                    :class="{ active: opts.fitMode === 'contain' }"
                    @click="opts.fitMode = 'contain'"
                  >
                    完整留白
                  </button>
                </div>
              </div>

              <div class="mirror-row">
                <span class="mirror-label">镜像翻转</span>
                <button
                  class="mini-chip"
                  :class="{ active: opts.mirrorH }"
                  title="左右镜像翻转（适合带文字或烫豆翻面摆豆参考）"
                  @click="opts.mirrorH = !opts.mirrorH"
                >
                  <AppIcon name="flip-h" :size="12" /> 左右镜像
                </button>
                <button
                  class="mini-chip"
                  :class="{ active: opts.mirrorV }"
                  title="上下镜像翻转"
                  @click="opts.mirrorV = !opts.mirrorV"
                >
                  <AppIcon name="flip-v" :size="12" /> 上下镜像
                </button>
              </div>

              <!-- Subject Zoom & Framing Crop -->
              <div class="crop-zoom-box">
                <div class="slider-row">
                  <span>局部放大</span>
                  <input
                    type="range"
                    min="1"
                    max="2.8"
                    step="0.05"
                    v-model.number="opts.cropZoom"
                  />
                  <span class="mono val">{{ Math.round(opts.cropZoom * 100) }}%</span>
                </div>
                <template v-if="opts.cropZoom > 1.02">
                  <div class="slider-row">
                    <span>左右移框</span>
                    <input type="range" min="-50" max="50" v-model.number="opts.cropOffsetX" />
                    <span class="mono val">{{ opts.cropOffsetX }}</span>
                  </div>
                  <div class="slider-row">
                    <span>上下移框</span>
                    <input type="range" min="-50" max="50" v-model.number="opts.cropOffsetY" />
                    <button class="link-btn" style="text-align: right" @click="resetCropZoom">还原</button>
                  </div>
                </template>
              </div>
            </div>

            <!-- Palette Lock (All 8 Starter Kits) & CIELAB Algorithm -->
            <div class="ctrl-box">
              <div class="ctrl-title">
                <span>CIELAB 色彩匹配与 8 档色库锁定</span>
                <div class="pill-toggle">
                  <button
                    :class="{ active: opts.deltaEMetric === 'ciede2000' }"
                    @click="opts.deltaEMetric = 'ciede2000'"
                  >
                    ΔE 2000
                  </button>
                  <button
                    :class="{ active: opts.deltaEMetric === 'cie76' }"
                    @click="opts.deltaEMetric = 'cie76'"
                  >
                    CIE76
                  </button>
                </div>
              </div>
              <div class="kit-8-grid">
                <button
                  v-for="k in PALETTE_KIT_OPTIONS"
                  :key="k.value"
                  class="mini-chip mono"
                  :class="{ active: (opts.paletteKit ?? opts.paletteSeries) === k.value }"
                  @click="selectConverterKit(k.value)"
                >
                  {{ k.short }}
                </button>
              </div>

              <label class="ctrl-check">
                <input type="checkbox" v-model="opts.excludeSpecialEffects" />
                <span>排除特殊效果色（仅从纯色豆中匹配，避免误选珠光/夜光/果冻豆）</span>
              </label>
            </div>

            <!-- Color Limit, Purity Consolidation & Dithering -->
            <div class="ctrl-box">
              <div class="ctrl-title">纯色块面合并 (去杂色) 与抖动</div>
              <label class="ctrl-check">
                <input type="checkbox" v-model="opts.cartoonMode" />
                <span>卡通纯色采样（保留黑轮廓、消除边缘混合杂色与孤立杂点）</span>
              </label>
              <div v-if="opts.cartoonMode" class="row-between">
                <span style="font-size: 11.5px; color: var(--text-secondary)">黑线轮廓粗细</span>
                <div class="pill-toggle">
                  <button
                    :class="{ active: opts.outlineWeight === 'thin' }"
                    title="最清爽：适合小脸角色，尽量避免黑线糊成一团"
                    @click="opts.outlineWeight = 'thin'"
                  >
                    极细清爽
                  </button>
                  <button
                    :class="{ active: opts.outlineWeight === 'normal' }"
                    title="单格锐利描边（默认推荐）"
                    @click="opts.outlineWeight = 'normal'"
                  >
                    标准1格
                  </button>
                  <button
                    :class="{ active: opts.outlineWeight === 'bold' }"
                    title="加粗黑线，适合简单大块卡通"
                    @click="opts.outlineWeight = 'bold'"
                  >
                    加粗描边
                  </button>
                </div>
              </div>
              <div class="slider-row">
                <span>相似色合并</span>
                <input type="range" min="0" max="16" step="1" v-model.number="opts.colorMergeDeltaE" />
                <span class="mono val">ΔE {{ opts.colorMergeDeltaE }}</span>
              </div>
              <label class="ctrl-check">
                <input type="checkbox" v-model="opts.useColorLimit" />
                <span>启用最大用色数上限</span>
                <strong v-if="opts.useColorLimit" class="mono accent-val">{{ opts.maxColors }} 色</strong>
              </label>
              <input
                v-if="opts.useColorLimit"
                type="range"
                min="4"
                max="64"
                step="1"
                v-model.number="opts.maxColors"
                class="full-range"
              />
              <label class="ctrl-check" style="margin-top: 4px">
                <input type="checkbox" v-model="opts.dithering" />
                <span>Floyd-Steinberg 误差扩散抖动（仅推荐照片，卡通请保持关闭）</span>
              </label>
              <div v-if="opts.dithering" class="slider-row">
                <span>抖动强度</span>
                <input type="range" min="10" max="100" v-model.number="opts.ditherStrength" />
                <span class="mono val">{{ opts.ditherStrength }}%</span>
              </div>
            </div>

            <!-- Background Removal -->
            <div class="ctrl-box">
              <div class="ctrl-title">边缘留白（剩余外围只显示网格，不填色不占豆）</div>
              <label class="ctrl-check">
                <input type="checkbox" v-model="opts.removeBg" />
                <span>自动去除边缘背景色（留空白网格）</span>
                <span class="bg-swatch" :style="{ backgroundColor: bgHex }" />
                <span class="mono" style="font-size: 11px">{{ bgHex }}</span>
                <button
                  class="mini-chip"
                  :class="{ active: isPickingBg }"
                  style="margin-left: auto"
                  :disabled="!sourceUrl"
                  @click.prevent="isPickingBg = !isPickingBg"
                >
                  <AppIcon name="eyedropper" :size="11" /> 点原图吸色
                </button>
              </label>

              <template v-if="opts.removeBg">
                <div class="slider-row">
                  <span>去背容差</span>
                  <input type="range" min="0" max="160" v-model.number="opts.bgTolerance" />
                  <span class="mono val">{{ opts.bgTolerance }}</span>
                </div>
                <label class="ctrl-check">
                  <input type="checkbox" v-model="opts.bgEdgeOnly" />
                  <span>仅从外围边缘去除（保护主体内部同色区域）</span>
                </label>
                <label class="ctrl-check">
                  <input type="checkbox" v-model="opts.defringeEdge" />
                  <span>自动清理边缘灰边/白边（去除抗锯齿杂色外圈）</span>
                </label>
              </template>
              <label class="ctrl-check">
                <input type="checkbox" v-model="opts.autoTrimMargin" />
                <span>自动紧贴主体裁掉原图多余白边（画面更饱满清晰）</span>
              </label>
            </div>

            <!-- Watermark Quick Settings -->
            <div class="ctrl-box">
              <div class="ctrl-title">图纸水印（实时预览 + 导出自动叠加）</div>
              <label class="ctrl-check">
                <input type="checkbox" v-model="store.watermark.enabled" />
                <span>开启自定义水印</span>
                <div v-if="store.watermark.enabled" class="pill-toggle" style="margin-left: auto">
                  <button
                    :class="{ active: store.watermark.mode === 'tile' }"
                    @click.prevent="store.watermark.mode = 'tile'"
                  >
                    斜铺
                  </button>
                  <button
                    :class="{ active: store.watermark.mode === 'corner' }"
                    @click.prevent="store.watermark.mode = 'corner'"
                  >
                    右下角
                  </button>
                  <button
                    :class="{ active: store.watermark.mode === 'center' }"
                    @click.prevent="store.watermark.mode = 'center'"
                  >
                    居中
                  </button>
                </div>
              </label>
              <template v-if="store.watermark.enabled">
                <input
                  v-model="store.watermark.text"
                  class="studio-input"
                  type="text"
                  maxlength="40"
                  placeholder="输入你的昵称/水印（留空不加个人署名）"
                />
                <div class="slider-row">
                  <span>水印透明度</span>
                  <input
                    type="range"
                    min="0.04"
                    max="0.40"
                    step="0.01"
                    v-model.number="store.watermark.opacity"
                  />
                  <span class="mono val">{{ Math.round(store.watermark.opacity * 100) }}%</span>
                </div>
              </template>
            </div>

            <!-- Image Preprocessing & Sharpen -->
            <div class="ctrl-box">
              <div class="ctrl-title">
                <span>清晰度锐化与图像预处理</span>
                <button class="link-btn" @click="resetColorAdjust">重置</button>
              </div>
              <div class="slider-row">
                <span>细节锐化</span>
                <input type="range" min="0" max="100" v-model.number="opts.sharpen" />
                <span class="mono val">{{ opts.sharpen }}</span>
              </div>
              <div class="slider-row">
                <span>亮度</span>
                <input type="range" min="-80" max="80" v-model.number="opts.brightness" />
                <span class="mono val">{{ opts.brightness }}</span>
              </div>
              <div class="slider-row">
                <span>对比度</span>
                <input type="range" min="-80" max="80" v-model.number="opts.contrast" />
                <span class="mono val">{{ opts.contrast }}</span>
              </div>
              <div class="slider-row">
                <span>饱和度</span>
                <input type="range" min="-100" max="100" v-model.number="opts.saturation" />
                <span class="mono val">{{ opts.saturation }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-footer converter-footer">
        <button class="studio-btn" @click="emit('close')">取消</button>
        <button
          class="studio-btn sage"
          :disabled="!lastResult || isExportingDirect"
          title="下载带清晰色号与底部耗材表的完整超清图纸"
          @click="handleDirectExportPng('normal')"
        >
          <AppIcon name="download" :size="14" /> 导出高清图纸
          <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
        </button>
        <button
          class="studio-btn"
          :disabled="!lastResult || isExportingDirect"
          title="导出左右镜像版超清图纸，适合带文字图案或烫豆翻面摆豆"
          @click="handleDirectExportPng('mirror')"
        >
          <AppIcon name="flip-h" :size="14" /> 镜像图纸
          <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
        </button>
        <button
          class="studio-btn"
          :disabled="!lastResult || isExportingDirect"
          title="导出真实烫豆模拟质感效果图"
          @click="handleDirectExportPng('bead')"
        >
          真实烫豆图
          <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
        </button>
        <template v-if="license.isSellerMode.value">
          <button
            class="studio-btn"
            :disabled="!lastResult || isExportingDirect"
            title="店主专属：导出隐色号高浓水印效果预览图"
            @click="handleDirectExportPng('preview')"
          >
            水印预览
          </button>
          <button
            class="studio-btn"
            :disabled="!lastResult || isExportingDirect"
            title="店主专属：一键拼原图 + 真实烫豆 + 色号特写三联对比图"
            @click="handleDirectExportPng('triptych')"
          >
            三联图
          </button>
          <button
            class="studio-btn"
            :disabled="!lastResult || isExportingDirect"
            title="店主专属：自动开启 12% 淡水印小红书分享版"
            @click="handleDirectExportPng('xhs')"
          >
            小红书版
          </button>
        </template>
        <button
          class="studio-btn primary"
          :disabled="!lastResult"
          @click="handleApplyToCanvas"
        >
          导入画布精修（免费预览）
        </button>
      </div>
    </div>

    <!-- Fullscreen Crisp Zoom Preview Lightbox -->
    <div
      v-if="showZoomPreview && lastResult"
      class="zoom-lightbox"
      @click.self="showZoomPreview = false"
    >
      <div class="zoom-lightbox-card studio-card">
        <div class="zoom-lightbox-head">
          <strong class="mono">
            高清大图预览 · {{ lastResult.width }}×{{ lastResult.height }} · {{ lastResult.totalBeads }} 颗 / {{ lastResult.uniqueColors }} 色
          </strong>
          <div class="preview-head-right">
            <button class="studio-btn small" @click="showPreviewGrid = !showPreviewGrid">
              {{ showPreviewGrid ? '隐藏网格线' : '显示网格线' }}
            </button>
            <button class="studio-btn small primary" @click="showZoomPreview = false">
              关闭大图
            </button>
          </div>
        </div>
        <div class="zoom-lightbox-body">
          <canvas ref="zoomPreviewCanvasRef" class="zoom-canvas" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.converter-modal {
  width: 1040px;
}

.scene-preset-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 12px;
  margin-bottom: 8px;
  border-radius: 12px;
  background: var(--bg-card-soft);
  border: 1.5px solid var(--border-subtle);
}

.scene-label {
  font-size: 12px;
  font-weight: 800;
  color: var(--accent);
  white-space: nowrap;
}

.scene-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  flex: 1;
}

.scene-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 10px;
  border: 1.5px solid var(--border-subtle);
  background: var(--bg-card);
  color: var(--text-primary);
  font-size: 12px;
  transition: all 0.14s ease;
}

.scene-pill span {
  font-size: 10.5px;
  color: var(--text-muted);
}

.scene-pill:hover {
  border-color: var(--accent);
  transform: translateY(-1px);
}

.scene-pill.active {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-text);
}

.scene-pill.active span {
  color: rgba(255, 255, 255, 0.88);
}

.bg-cut-pill.active {
  background: var(--sage);
  border-color: var(--sage);
  color: #ffffff;
}

.pill-swatch {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  border: 1px solid rgba(0, 0, 0, 0.25);
  flex-shrink: 0;
}

.preview-shield-btn {
  background: rgba(217, 111, 73, 0.12);
  border-color: rgba(217, 111, 73, 0.48);
  color: var(--accent);
  font-weight: 700;
}

.preview-shield-btn:hover {
  background: rgba(217, 111, 73, 0.2);
}

.converter-footer {
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 7px;
}

@media (max-width: 680px) {
  .scene-pills {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px;
    width: 100%;
  }

  .scene-pill {
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: 6px 4px;
    font-size: 11px;
  }

  .scene-pill span {
    font-size: 9.5px;
  }

  .converter-footer {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .converter-footer .studio-btn {
    width: 100%;
    padding: 0 6px;
    font-size: 11.5px;
    justify-content: center;
  }
}

.quick-hd-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 12px;
  margin-bottom: 12px;
  border-radius: 12px;
  background: var(--accent-soft);
  border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border-subtle));
}

.quick-label {
  font-size: 12px;
  color: var(--text-primary);
}

.quick-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.quick-name-label {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--accent);
  white-space: nowrap;
}

.quick-name-input {
  width: 150px;
  height: 26px;
  font-weight: 600;
}

.quick-tip {
  font-size: 11px;
  color: var(--text-secondary);
}

.quick-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.converter-layout {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 14px;
  align-items: start;
}

.drop-zone {
  min-height: 410px;
  border-radius: 16px;
  border: 2px dashed var(--border-strong);
  background: var(--bg-card-soft);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 28px;
  text-align: center;
  cursor: pointer;
  transition: all 0.16s ease;
}

.drop-zone:hover,
.drop-zone.over {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.drop-icon {
  width: 60px;
  height: 60px;
  border-radius: 18px;
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
}

.drop-zone h4 {
  margin: 0;
  font-size: 15px;
}

.drop-zone p {
  margin: 0 0 6px;
  font-size: 12px;
  color: var(--text-secondary);
}

.dual-preview {
  display: grid;
  grid-template-columns: 0.78fr 1.22fr;
  gap: 10px;
}

.preview-card {
  border-radius: 14px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.preview-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 10px;
  font-size: 11.5px;
  font-weight: 700;
  border-bottom: 1px solid var(--border-subtle);
}

.source-stage,
.result-stage {
  height: 310px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
  background: var(--bg-canvas-stage);
  overflow: hidden;
}

.source-stage {
  cursor: crosshair;
}

.source-stage.picking {
  box-shadow: inset 0 0 0 2.5px var(--accent);
}

.source-stage img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: 6px;
}

.result-canvas {
  max-width: 100%;
  max-height: 100%;
  image-rendering: pixelated;
  border-radius: 6px;
  box-shadow: 0 3px 12px rgba(0, 0, 0, 0.12);
}

.result-canvas.clickable {
  cursor: crosshair;
}

.preview-head-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.preview-foot {
  padding: 6px 10px;
  font-size: 11px;
  color: var(--text-secondary);
  border-top: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.speed-tag {
  font-size: 10px;
  color: var(--sage);
}

.controls-column {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.ctrl-box {
  padding: 9px 11px;
  border-radius: 12px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.ctrl-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-secondary);
}

.size-preset-row {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
}

.mini-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border-radius: 7px;
  font-size: 11px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card);
  color: var(--text-secondary);
}

.mini-chip:hover {
  border-color: var(--border-strong);
}

.mini-chip.active {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-text);
  font-weight: 700;
}

.dim-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.dim-input {
  width: 62px;
  height: 28px;
  font-weight: 700;
}

.mirror-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.mirror-label {
  font-size: 11px;
  color: var(--text-muted);
  font-weight: 600;
}

.crop-zoom-box {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-top: 4px;
  border-top: 1px dashed var(--border-subtle);
}

.zoom-lightbox {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(20, 15, 10, 0.72);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.zoom-lightbox-card {
  max-width: 92vw;
  max-height: 92vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.zoom-lightbox-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  font-size: 12.5px;
}

.zoom-lightbox-body {
  padding: 16px;
  background: var(--bg-canvas-stage);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: auto;
}

.zoom-canvas {
  max-width: 82vw;
  max-height: 76vh;
  image-rendering: pixelated;
  border-radius: 8px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.2);
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}

.kit-8-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 5px;
}

.kit-8-grid .mini-chip {
  justify-content: center;
  width: 100%;
}

.ctrl-check {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--text-primary);
  cursor: pointer;
}

.ctrl-check input {
  accent-color: var(--accent);
  margin: 0;
}

.accent-val {
  margin-left: auto;
  color: var(--accent);
}

.full-range {
  width: 100%;
}

.bg-swatch {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  border: 1px solid rgba(0, 0, 0, 0.25);
}

.slider-row {
  display: grid;
  grid-template-columns: 74px 1fr 38px;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  color: var(--text-secondary);
}

.slider-row .val {
  text-align: right;
  font-size: 11px;
}

.link-btn {
  color: var(--accent);
  font-size: 11px;
  font-weight: 600;
}

.footer-tip {
  margin-right: auto;
  font-size: 11.5px;
  color: var(--text-muted);
}

@media (max-width: 920px) {
  .converter-layout {
    grid-template-columns: 1fr;
  }
  .source-stage,
  .result-stage {
    height: 200px;
  }
}

@media (max-width: 600px) {
  .dual-preview {
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .source-stage,
  .result-stage {
    height: 155px;
    padding: 5px;
  }

  .preview-card-head {
    padding: 6px 7px;
    font-size: 10.5px;
  }

  .preview-foot {
    flex-direction: column;
    align-items: flex-start;
    padding: 5px 7px;
    font-size: 10px;
  }

  .drop-zone {
    min-height: 240px;
    padding: 18px;
  }

  .footer-tip {
    display: none;
  }
}
</style>
