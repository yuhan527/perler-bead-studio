<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CellDelta } from '../types/bead'
import { getBeadByCode } from '../data/beadPalette'
import { formatBrandCode } from '../data/brandMapping'
import { useStudioStore } from '../composables/useStudioStore'
import { useLicense } from '../composables/useLicense'
import { bresenhamLine, getBrushStampPoints, getSymmetricPoints } from '../utils/drawingAlgorithms'
import { drawMeltedBeadCell, drawWatermarkOnRect } from '../utils/blueprintExporter'
import AppIcon from './AppIcon.vue'

const store = useStudioStore()
const license = useLicense()

function handleToggleFocusRowHud() {
  if (store.focusRow.value !== null) {
    store.setFocusRow(null)
    return
  }
  if (!license.requirePro('逐行摆豆高亮尺')) return
  store.setFocusRow(0)
}

const viewportRef = ref<HTMLDivElement | null>(null)
const mainCanvasRef = ref<HTMLCanvasElement | null>(null)
const overlayCanvasRef = ref<HTMLCanvasElement | null>(null)
const textCanvasRef = ref<HTMLCanvasElement | null>(null)

// Viewport logical dimensions (CSS px)
const viewW = ref(800)
const viewH = ref(600)

// Camera transform: cellSize (CSS px per grid cell) + top-left board offset in viewport CSS px
const cellSize = ref(16)
const panX = ref(60)
const panY = ref(50)

const MIN_CELL = 2
const MAX_CELL = 64
const RULER_TOP = 24
const RULER_LEFT = 30
const BOARD_RULER_TOP = 22
const BOARD_RULER_SIDE = 26

// Hysteresis thresholds around 14px to prevent flicker while zooming
const TEXT_HIDE_THRESHOLD = 13
const TEXT_SHOW_THRESHOLD = 16
const TEXT_DEBOUNCE_MS = 150
let textVisibleByHysteresis = cellSize.value >= 14
let textDebounceTimer: ReturnType<typeof setTimeout> | null = null
let isZoomingOrPanning = false

// Interaction state
const isSpaceDown = ref(false)
const isPanning = ref(false)
const isPinching = ref(false)
const hoverCell = ref<{ x: number; y: number } | null>(null)

let panStartClientX = 0
let panStartClientY = 0
let panStartX = 0
let panStartY = 0

// Multi-touch pointer tracking for pinch-to-zoom + two-finger pan
const activePointers = new Map<number, { x: number; y: number }>()
let pinchStartDist = 0
let pinchStartMidX = 0
let pinchStartMidY = 0
let pinchStartCellSize = 16
let pinchStartPanX = 0
let pinchStartPanY = 0
let suppressStrokeUntilAllUp = false

let isDrawing = false
let activeStrokeMode: 'brush' | 'eraser' = 'brush'
let lastDrawX = -1
let lastDrawY = -1
// Map<cellIndex, originalPrevCode> for deduplicated incremental delta recording per stroke
const strokeOriginalMap = new Map<number, string | null>()

// ==================== Offscreen Caches (Zero full redraw on pan/zoom/highlight, up to 208x208) ====================
const BEAD_CACHE_CELL_STD = 24
const BEAD_CACHE_CELL_LARGE = 16
let offscreenBaseCanvas: HTMLCanvasElement | null = null
let offscreenBaseStyle: 'flat' | 'bead' | null = null
let offscreenBaseW = 0
let offscreenBaseH = 0
let offscreenBaseUnit = 1
let offscreenTheme: string | null = null
const beadSpriteCache = new Map<string, HTMLCanvasElement>()

// Cached static overlay (dim mask + gridlines + rulers) so 2Hz highlight animation ONLY strokes outlines
let staticHighlightCanvas: HTMLCanvasElement | null = null
let staticHighlightDirty = true
let loadedRefImg: HTMLImageElement | null = null

// rAF scheduling flags
let rafMainPending = false
let rafOverlayPending = false
let highlightAnimRafId: number | null = null

const hoveredBead = computed(() => {
  const hc = hoverCell.value
  if (!hc) return null
  const code = store.grid.value[hc.y * store.width.value + hc.x]
  return code ? getBeadByCode(code) ?? null : null
})

const highlightedBead = computed(() =>
  store.highlightCode.value ? getBeadByCode(store.highlightCode.value) ?? null : null
)

const zoomPercent = computed(() => Math.round((cellSize.value / 16) * 100))

function displayCode(code: string): string {
  return formatBrandCode(code, store.brandSystem.value)
}

function getCssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return val || fallback
}

function getBeadSprite(code: string, unit: number): HTMLCanvasElement | null {
  const cacheKey = `${code}@${unit}`
  let sprite = beadSpriteCache.get(cacheKey)
  if (sprite) return sprite
  const bead = getBeadByCode(code)
  if (!bead) return null
  sprite = document.createElement('canvas')
  sprite.width = unit
  sprite.height = unit
  const sctx = sprite.getContext('2d')
  if (!sctx) return null
  drawMeltedBeadCell(sctx, 0, 0, unit, bead)
  beadSpriteCache.set(cacheKey, sprite)
  return sprite
}

/**
 * Rebuilds or incrementally patches the offscreen base board cache.
 */
function ensureOffscreenBase(dirtyIndices: number[] | null) {
  const w = store.width.value
  const h = store.height.value
  const style = store.viewOptions.renderStyle
  const theme = store.theme.value
  const beadUnit = Math.max(w, h) > 120 ? BEAD_CACHE_CELL_LARGE : BEAD_CACHE_CELL_STD
  const unit = style === 'bead' ? beadUnit : 1
  const targetW = w * unit
  const targetH = h * unit

  const needsFullRebuild =
    !offscreenBaseCanvas ||
    offscreenBaseStyle !== style ||
    offscreenBaseW !== w ||
    offscreenBaseH !== h ||
    offscreenBaseUnit !== unit ||
    offscreenTheme !== theme ||
    dirtyIndices === null

  if (!offscreenBaseCanvas) {
    offscreenBaseCanvas = document.createElement('canvas')
  }

  if (needsFullRebuild) {
    offscreenBaseCanvas.width = targetW
    offscreenBaseCanvas.height = targetH
    offscreenBaseStyle = style
    offscreenBaseW = w
    offscreenBaseH = h
    offscreenBaseUnit = unit
    offscreenTheme = theme
  }

  const ctx = offscreenBaseCanvas.getContext('2d')
  if (!ctx) return

  const canvasBg = getCssVar('--canvas-bg', '#ffffff')
  const emptyDot = getCssVar('--canvas-empty-dot', 'rgba(155,138,122,0.26)')
  const grid = store.grid.value

  const drawSingleBaseCell = (idx: number) => {
    const x = idx % w
    const y = (idx - x) / w
    const code = grid[idx]

    if (style === 'flat') {
      if (!code) {
        ctx.fillStyle = canvasBg
        ctx.fillRect(x, y, 1, 1)
      } else {
        const bead = getBeadByCode(code)
        // Distinguish transparent beads (H01 / T01) with a crisp ice-tint from pure white H02 on flat canvas
        ctx.fillStyle = bead ? (bead.effectType === '透明' ? '#E4F0F7' : bead.hex) : canvasBg
        ctx.fillRect(x, y, 1, 1)
      }
    } else {
      const px = x * unit
      const py = y * unit
      ctx.fillStyle = canvasBg
      ctx.fillRect(px, py, unit, unit)
      if (!code) {
        ctx.fillStyle = emptyDot
        ctx.beginPath()
        ctx.arc(px + unit / 2, py + unit / 2, Math.max(1.2, unit * 0.075), 0, Math.PI * 2)
        ctx.fill()
      } else {
        const sprite = getBeadSprite(code, unit)
        if (sprite) {
          ctx.drawImage(sprite, px, py)
        }
      }
    }
  }

  if (needsFullRebuild) {
    ctx.fillStyle = canvasBg
    ctx.fillRect(0, 0, targetW, targetH)
    for (let i = 0; i < grid.length; i++) {
      if (style === 'flat' && grid[i] === null) continue
      drawSingleBaseCell(i)
    }
  } else if (dirtyIndices) {
    for (let i = 0; i < dirtyIndices.length; i++) {
      drawSingleBaseCell(dirtyIndices[i])
    }
  }
}

function syncCanvasResolution(canvas: HTMLCanvasElement | null): CanvasRenderingContext2D | null {
  if (!canvas) return null
  const cssW = Math.max(1, Math.round(canvas.clientWidth || viewportRef.value?.clientWidth || viewW.value))
  const cssH = Math.max(1, Math.round(canvas.clientHeight || viewportRef.value?.clientHeight || viewH.value))
  if (viewW.value !== cssW) viewW.value = cssW
  if (viewH.value !== cssH) viewH.value = cssH
  const dpr = window.devicePixelRatio || 1
  const targetW = Math.max(1, Math.round(cssW * dpr))
  const targetH = Math.max(1, Math.round(cssH * dpr))
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return ctx
}

// ==================== Layer 1: Main Base Board Render ====================
function renderMainLayer() {
  rafMainPending = false
  const ctx = syncCanvasResolution(mainCanvasRef.value)
  if (!ctx) return

  ctx.clearRect(0, 0, viewW.value, viewH.value)
  if (!offscreenBaseCanvas) {
    ensureOffscreenBase(null)
  }
  if (!offscreenBaseCanvas) return

  const bw = store.width.value * cellSize.value
  const bh = store.height.value * cellSize.value

  // Soft board elevation shadow
  ctx.save()
  ctx.shadowColor = store.theme.value === 'dark' ? 'rgba(0, 0, 0, 0.45)' : 'rgba(65, 45, 25, 0.14)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetY = 6
  ctx.fillStyle = getCssVar('--canvas-bg', '#ffffff')
  ctx.fillRect(panX.value, panY.value, bw, bh)
  ctx.restore()

  // Blit cached offscreen board in a single GPU-accelerated drawImage call
  ctx.save()
  ctx.imageSmoothingEnabled = store.viewOptions.renderStyle === 'bead'
  ctx.drawImage(offscreenBaseCanvas, panX.value, panY.value, bw, bh)
  ctx.restore()

  // Optional pixel-aligned semi-transparent original reference image underlay/overlay for fine hand-editing
  if (store.showReferenceImage.value && loadedRefImg && loadedRefImg.complete) {
    ctx.save()
    ctx.globalAlpha = Math.max(0.05, Math.min(0.75, store.referenceOpacity.value))
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(loadedRefImg, panX.value, panY.value, bw, bh)
    ctx.restore()
  }
}

function scheduleMainRender() {
  if (rafMainPending) return
  rafMainPending = true
  requestAnimationFrame(renderMainLayer)
}

// ==================== Layer 2: Overlay (Gridlines, Pegboard Red Lines, Rulers, Hover, BOM Highlight) ====================
function drawGridAndRulers(ctx: CanvasRenderingContext2D) {
  const w = store.width.value
  const h = store.height.value
  const cs = cellSize.value
  const ox = panX.value
  const oy = panY.value
  const bw = w * cs
  const bh = h * cs
  const opts = store.viewOptions
  const isDark = store.theme.value === 'dark'

  // Clip grid lines to board rect
  ctx.save()
  const visLeft = Math.max(0, Math.floor((0 - ox) / cs))
  const visRight = Math.min(w, Math.ceil((viewW.value - ox) / cs))
  const visTop = Math.max(0, Math.floor((0 - oy) / cs))
  const visBottom = Math.min(h, Math.ceil((viewH.value - oy) / cs))

  // 1-cell fine grid (hide when too dense < 5px)
  if (opts.showGrid && cs >= 5) {
    ctx.strokeStyle = isDark ? 'rgba(255, 245, 232, 0.11)' : 'rgba(60, 48, 38, 0.15)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let c = visLeft; c <= visRight; c++) {
      const x = Math.round(ox + c * cs) + 0.5
      ctx.moveTo(x, Math.max(0, oy))
      ctx.lineTo(x, Math.min(viewH.value, oy + bh))
    }
    for (let r = visTop; r <= visBottom; r++) {
      const y = Math.round(oy + r * cs) + 0.5
      ctx.moveTo(Math.max(0, ox), y)
      ctx.lineTo(Math.min(viewW.value, ox + bw), y)
    }
    ctx.stroke()
  }

  // 5-cell minor reference lines
  if (opts.showSubGrid5) {
    ctx.strokeStyle = isDark ? 'rgba(255, 236, 214, 0.25)' : 'rgba(62, 46, 34, 0.34)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    for (let c = Math.ceil(visLeft / 5) * 5; c <= visRight; c += 5) {
      if (c <= 0 || c >= w || c % 10 === 0) continue
      const x = Math.round(ox + c * cs) + 0.5
      ctx.moveTo(x, Math.max(0, oy))
      ctx.lineTo(x, Math.min(viewH.value, oy + bh))
    }
    for (let r = Math.ceil(visTop / 5) * 5; r <= visBottom; r += 5) {
      if (r <= 0 || r >= h || r % 10 === 0) continue
      const y = Math.round(oy + r * cs) + 0.5
      ctx.moveTo(Math.max(0, ox), y)
      ctx.lineTo(Math.min(viewW.value, ox + bw), y)
    }
    ctx.stroke()
  }

  // 10-cell major reference lines
  if (opts.showMajorGrid10) {
    ctx.strokeStyle = isDark ? 'rgba(248, 224, 198, 0.52)' : 'rgba(42, 30, 22, 0.62)'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    for (let c = Math.ceil(visLeft / 10) * 10; c <= visRight; c += 10) {
      if (c <= 0 || c >= w) continue
      const x = Math.round(ox + c * cs) + 0.5
      ctx.moveTo(x, Math.max(0, oy))
      ctx.lineTo(x, Math.min(viewH.value, oy + bh))
    }
    for (let r = Math.ceil(visTop / 10) * 10; r <= visBottom; r += 10) {
      if (r <= 0 || r >= h) continue
      const y = Math.round(oy + r * cs) + 0.5
      ctx.moveTo(Math.max(0, ox), y)
      ctx.lineTo(Math.min(viewW.value, ox + bw), y)
    }
    ctx.stroke()
  }

  // Physical Pegboard Split Red Dashed Lines (e.g. every 52 cells for 104x104 -> 4 boards)
  if (opts.showPegboardLines) {
    const pSize = opts.pegboardSize
    ctx.save()
    ctx.strokeStyle = '#E11D48'
    ctx.lineWidth = 2.2
    ctx.setLineDash([7, 5])
    ctx.beginPath()
    for (let c = pSize; c < w; c += pSize) {
      const x = Math.round(ox + c * cs) + 0.5
      ctx.moveTo(x, oy)
      ctx.lineTo(x, oy + bh)
    }
    for (let r = pSize; r < h; r += pSize) {
      const y = Math.round(oy + r * cs) + 0.5
      ctx.moveTo(ox, y)
      ctx.lineTo(ox + bw, y)
    }
    ctx.stroke()
    ctx.restore()
  }

  // Symmetry guide lines when symmetry is active
  if (store.symmetryMode.value !== 'none') {
    ctx.save()
    ctx.strokeStyle = 'rgba(217, 111, 73, 0.72)'
    ctx.lineWidth = 1.5
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    if (store.symmetryMode.value === 'horizontal' || store.symmetryMode.value === 'quad') {
      const mx = ox + bw / 2
      ctx.moveTo(mx, oy)
      ctx.lineTo(mx, oy + bh)
    }
    if (store.symmetryMode.value === 'vertical' || store.symmetryMode.value === 'quad') {
      const my = oy + bh / 2
      ctx.moveTo(ox, my)
      ctx.lineTo(ox + bw, my)
    }
    ctx.stroke()
    ctx.restore()
  }

  // Outer board border
  ctx.strokeStyle = isDark ? 'rgba(240, 224, 206, 0.55)' : 'rgba(54, 40, 28, 0.55)'
  ctx.lineWidth = 1.5
  ctx.strokeRect(ox, oy, bw, bh)
  ctx.restore()

  // 4-Sided Board-Edge Coordinate Borders (1, 2, 3... hugging top/bottom/left/right of the bead board)
  if (opts.showRulers) {
    const rulerBg = getCssVar('--ruler-bg', '#f6efe4')
    const rulerBorder = getCssVar('--ruler-border', '#dfd2c0')
    const rulerText = getCssVar('--ruler-text', '#5c4e43')
    const rulerMajor = getCssVar('--ruler-text-major', '#241b15')
    const step = cs >= 13 ? 1 : cs >= 8 ? 2 : cs >= 4.5 ? 5 : 10
    const fRow = store.focusRow.value

    ctx.save()
    // Top & Bottom board border strips
    ctx.fillStyle = rulerBg
    ctx.fillRect(ox, oy - BOARD_RULER_TOP, bw, BOARD_RULER_TOP)
    ctx.fillRect(ox, oy + bh, bw, BOARD_RULER_TOP)
    // Left & Right board border strips
    ctx.fillRect(ox - BOARD_RULER_SIDE, oy, BOARD_RULER_SIDE, bh)
    ctx.fillRect(ox + bw, oy, BOARD_RULER_SIDE, bh)

    // 4 Corner boxes
    ctx.fillStyle = isDark ? 'rgba(255, 240, 224, 0.08)' : '#ece2d4'
    ctx.fillRect(ox - BOARD_RULER_SIDE, oy - BOARD_RULER_TOP, BOARD_RULER_SIDE, BOARD_RULER_TOP)
    ctx.fillRect(ox + bw, oy - BOARD_RULER_TOP, BOARD_RULER_SIDE, BOARD_RULER_TOP)
    ctx.fillRect(ox - BOARD_RULER_SIDE, oy + bh, BOARD_RULER_SIDE, BOARD_RULER_TOP)
    ctx.fillRect(ox + bw, oy + bh, BOARD_RULER_SIDE, BOARD_RULER_TOP)

    // Outer frame & inner divider lines
    ctx.strokeStyle = rulerBorder
    ctx.lineWidth = 1
    ctx.strokeRect(
      ox - BOARD_RULER_SIDE + 0.5,
      oy - BOARD_RULER_TOP + 0.5,
      bw + BOARD_RULER_SIDE * 2 - 1,
      bh + BOARD_RULER_TOP * 2 - 1
    )

    // Fine tick dividers on borders when zoomed enough
    if (cs >= 8) {
      ctx.beginPath()
      for (let c = visLeft; c <= visRight; c++) {
        const x = Math.round(ox + c * cs) + 0.5
        ctx.moveTo(x, oy - BOARD_RULER_TOP)
        ctx.lineTo(x, oy)
        ctx.moveTo(x, oy + bh)
        ctx.lineTo(x, oy + bh + BOARD_RULER_TOP)
      }
      for (let r = visTop; r <= visBottom; r++) {
        const y = Math.round(oy + r * cs) + 0.5
        ctx.moveTo(ox - BOARD_RULER_SIDE, y)
        ctx.lineTo(ox, y)
        ctx.moveTo(ox + bw, y)
        ctx.lineTo(ox + bw + BOARD_RULER_SIDE, y)
      }
      ctx.stroke()
    }

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    // Column numbers (1, 2, 3...) along Top & Bottom borders
    for (let c = Math.max(0, visLeft); c < Math.min(w, visRight); c++) {
      const num = c + 1
      const isHover = hoverCell.value?.x === c
      const isEnd = num === w
      const tooCloseToEnd = !isHover && !isEnd && step > 1 && w - num < Math.max(2, step * 0.65)
      if (tooCloseToEnd) continue
      if (!isHover && num !== 1 && num % step !== 0 && !isEnd) continue
      const cx = ox + c * cs + cs / 2
      const isMajor = num % 10 === 0
      const isFive = num % 5 === 0

      if (isHover) {
        ctx.fillStyle = 'rgba(217, 111, 73, 0.24)'
        ctx.fillRect(ox + c * cs, oy - BOARD_RULER_TOP, cs, BOARD_RULER_TOP)
        ctx.fillRect(ox + c * cs, oy + bh, cs, BOARD_RULER_TOP)
      } else if (isMajor) {
        ctx.fillStyle = isDark ? 'rgba(255, 240, 224, 0.08)' : 'rgba(130, 102, 74, 0.12)'
        ctx.fillRect(ox + c * cs, oy - BOARD_RULER_TOP, cs, BOARD_RULER_TOP)
        ctx.fillRect(ox + c * cs, oy + bh, cs, BOARD_RULER_TOP)
      }

      const fontPx = num >= 100 && cs < 19 ? 8.5 : cs >= 22 ? 11 : 9.5
      ctx.fillStyle = isHover ? '#D96F49' : isMajor || isFive ? rulerMajor : rulerText
      ctx.font = `${isMajor || isHover ? '700' : '600'} ${fontPx}px "JetBrains Mono", Consolas, monospace`
      ctx.fillText(String(num), cx, oy - BOARD_RULER_TOP / 2 + 0.5)
      ctx.fillText(String(num), cx, oy + bh + BOARD_RULER_TOP / 2 + 0.5)
    }

    // Row numbers (1, 2, 3...) along Left & Right borders
    for (let r = Math.max(0, visTop); r < Math.min(h, visBottom); r++) {
      const num = r + 1
      const isHover = hoverCell.value?.y === r
      const isFocus = fRow === r
      const isEnd = num === h
      const tooCloseToEnd = !isHover && !isFocus && !isEnd && step > 1 && h - num < Math.max(2, step * 0.65)
      if (tooCloseToEnd) continue
      if (!isHover && !isFocus && num !== 1 && num % step !== 0 && !isEnd) continue
      const cy = oy + r * cs + cs / 2
      const isMajor = num % 10 === 0
      const isFive = num % 5 === 0

      if (isHover || isFocus) {
        ctx.fillStyle = isFocus ? 'rgba(217, 111, 73, 0.32)' : 'rgba(217, 111, 73, 0.24)'
        ctx.fillRect(ox - BOARD_RULER_SIDE, oy + r * cs, BOARD_RULER_SIDE, cs)
        ctx.fillRect(ox + bw, oy + r * cs, BOARD_RULER_SIDE, cs)
      } else if (isMajor) {
        ctx.fillStyle = isDark ? 'rgba(255, 240, 224, 0.08)' : 'rgba(130, 102, 74, 0.12)'
        ctx.fillRect(ox - BOARD_RULER_SIDE, oy + r * cs, BOARD_RULER_SIDE, cs)
        ctx.fillRect(ox + bw, oy + r * cs, BOARD_RULER_SIDE, cs)
      }

      const fontPx = num >= 100 ? 9 : cs >= 22 ? 11 : 9.5
      ctx.fillStyle = isHover || isFocus ? '#D96F49' : isMajor || isFive ? rulerMajor : rulerText
      ctx.font = `${isMajor || isHover || isFocus ? '700' : '600'} ${fontPx}px "JetBrains Mono", Consolas, monospace`
      ctx.fillText(String(num), ox - BOARD_RULER_SIDE / 2, cy + 0.5)
      ctx.fillText(String(num), ox + bw + BOARD_RULER_SIDE / 2, cy + 0.5)
    }
    ctx.restore()

    // Sticky Viewport Rulers: automatically appear ONLY when zoomed/panned so the board's own top/left border scrolls off-screen
    const needStickyTop = oy - BOARD_RULER_TOP < 0
    const needStickyLeft = ox - BOARD_RULER_SIDE < 0

    if (needStickyTop) {
      ctx.fillStyle = rulerBg
      ctx.fillRect(0, 0, viewW.value, RULER_TOP)
      ctx.strokeStyle = rulerBorder
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(0, RULER_TOP + 0.5)
      ctx.lineTo(viewW.value, RULER_TOP + 0.5)
      ctx.stroke()

      ctx.save()
      const startX = needStickyLeft ? RULER_LEFT : 0
      ctx.beginPath()
      ctx.rect(startX, 0, viewW.value - startX, RULER_TOP)
      ctx.clip()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (let c = Math.max(0, visLeft); c < Math.min(w, visRight); c++) {
        const num = c + 1
        const isHover = hoverCell.value?.x === c
        if (!isHover && num !== 1 && num % step !== 0 && num !== w) continue
        const cx = ox + c * cs + cs / 2
        const isMajor = num % 10 === 0
        if (isHover) {
          ctx.fillStyle = 'rgba(217, 111, 73, 0.22)'
          ctx.fillRect(ox + c * cs, 0, cs, RULER_TOP)
        }
        ctx.fillStyle = isHover ? '#D96F49' : isMajor ? rulerMajor : rulerText
        ctx.font = `${isMajor || isHover ? '700' : '600'} ${num >= 100 && cs < 19 ? 8.5 : 10}px "JetBrains Mono", Consolas, monospace`
        ctx.fillText(String(num), cx, RULER_TOP / 2 + 0.5)
      }
      ctx.restore()
    }

    if (needStickyLeft) {
      ctx.fillStyle = rulerBg
      ctx.fillRect(0, 0, RULER_LEFT, viewH.value)
      ctx.strokeStyle = rulerBorder
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(RULER_LEFT + 0.5, 0)
      ctx.lineTo(RULER_LEFT + 0.5, viewH.value)
      ctx.stroke()

      ctx.save()
      const startY = needStickyTop ? RULER_TOP : 0
      ctx.beginPath()
      ctx.rect(0, startY, RULER_LEFT, viewH.value - startY)
      ctx.clip()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (let r = Math.max(0, visTop); r < Math.min(h, visBottom); r++) {
        const num = r + 1
        const isHover = hoverCell.value?.y === r
        const isFocus = fRow === r
        if (!isHover && !isFocus && num !== 1 && num % step !== 0 && num !== h) continue
        const cy = oy + r * cs + cs / 2
        const isMajor = num % 10 === 0
        if (isHover || isFocus) {
          ctx.fillStyle = 'rgba(217, 111, 73, 0.22)'
          ctx.fillRect(0, oy + r * cs, RULER_LEFT, cs)
        }
        ctx.fillStyle = isHover || isFocus ? '#D96F49' : isMajor ? rulerMajor : rulerText
        ctx.font = `${isMajor || isHover || isFocus ? '700' : '600'} 10px "JetBrains Mono", Consolas, monospace`
        ctx.fillText(String(num), RULER_LEFT / 2, cy + 0.5)
      }
      ctx.restore()
    }

    if (needStickyTop && needStickyLeft) {
      ctx.fillStyle = rulerBg
      ctx.fillRect(0, 0, RULER_LEFT, RULER_TOP)
      ctx.strokeStyle = rulerBorder
      ctx.strokeRect(0.5, 0.5, RULER_LEFT, RULER_TOP)
      ctx.fillStyle = rulerText
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = '700 9px "JetBrains Mono", Consolas, monospace'
      ctx.fillText('X/Y', RULER_LEFT / 2, RULER_TOP / 2 + 0.5)
    }
  }
}

/**
 * Rebuilds the cached semi-transparent dim mask for the active BOM highlight color
 * ONLY when highlightCode, pan/zoom, or grid changes (NOT on every animation frame!).
 */
function rebuildStaticHighlightMask() {
  staticHighlightDirty = false
  const code = store.highlightCode.value
  if (!code) {
    staticHighlightCanvas = null
    return
  }

  const dpr = window.devicePixelRatio || 1
  const tw = Math.max(1, Math.round(viewW.value * dpr))
  const th = Math.max(1, Math.round(viewH.value * dpr))
  if (!staticHighlightCanvas) {
    staticHighlightCanvas = document.createElement('canvas')
  }
  if (staticHighlightCanvas.width !== tw || staticHighlightCanvas.height !== th) {
    staticHighlightCanvas.width = tw
    staticHighlightCanvas.height = th
  }
  const mctx = staticHighlightCanvas.getContext('2d')
  if (!mctx) return

  mctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  mctx.clearRect(0, 0, viewW.value, viewH.value)

  const w = store.width.value
  const h = store.height.value
  const cs = cellSize.value
  const ox = panX.value
  const oy = panY.value

  // Dim non-matching cells across the board rect
  mctx.fillStyle = store.theme.value === 'dark' ? 'rgba(10, 8, 6, 0.68)' : 'rgba(26, 20, 15, 0.58)'
  mctx.fillRect(ox, oy, w * cs, h * cs)

  // Punch out ONLY the highlighted color's cell coordinates (O(K), never O(10,816))
  const indices = store.boardStats.value.colorIndexMap.get(code)
  if (indices && indices.length > 0) {
    mctx.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < indices.length; i++) {
      const idx = indices[i]
      const x = idx % w
      const y = (idx - x) / w
      const px = ox + x * cs
      const py = oy + y * cs
      if (px + cs < 0 || py + cs < 0 || px > viewW.value || py > viewH.value) continue
      mctx.fillRect(px, py, cs, cs)
    }
    mctx.globalCompositeOperation = 'source-over'
  }
}

function drawHoverCursor(ctx: CanvasRenderingContext2D) {
  const hc = hoverCell.value
  if (
    !hc ||
    isPanning.value ||
    isPinching.value ||
    isSpaceDown.value ||
    store.activeTool.value === 'hand'
  ) {
    return
  }

  const w = store.width.value
  const h = store.height.value
  const cs = cellSize.value
  const ox = panX.value
  const oy = panY.value

  const basePts =
    store.activeTool.value === 'brush' || store.activeTool.value === 'eraser'
      ? getBrushStampPoints(hc.x, hc.y, store.brushSize.value, w, h)
      : [hc]

  const allPts: Array<{ x: number; y: number; primary: boolean }> = []
  const seen = new Set<number>()
  for (const bp of basePts) {
    const symPts =
      store.activeTool.value === 'eyedropper'
        ? [bp]
        : getSymmetricPoints(bp.x, bp.y, w, h, store.symmetryMode.value)
    for (let i = 0; i < symPts.length; i++) {
      const p = symPts[i]
      const key = p.y * w + p.x
      if (seen.has(key)) continue
      seen.add(key)
      allPts.push({ x: p.x, y: p.y, primary: i === 0 })
    }
  }

  ctx.save()
  for (let i = 0; i < allPts.length; i++) {
    const p = allPts[i]
    const px = ox + p.x * cs
    const py = oy + p.y * cs
    ctx.strokeStyle = p.primary ? '#D96F49' : 'rgba(217, 111, 73, 0.65)'
    ctx.lineWidth = 2
    ctx.strokeRect(px + 1, py + 1, Math.max(1, cs - 2), Math.max(1, cs - 2))
  }
  ctx.restore()
}

function renderOverlayLayer(timestamp = performance.now()) {
  rafOverlayPending = false
  const ctx = syncCanvasResolution(overlayCanvasRef.value)
  if (!ctx) return

  ctx.clearRect(0, 0, viewW.value, viewH.value)

  const hCode = store.highlightCode.value
  if (hCode) {
    if (staticHighlightDirty || !staticHighlightCanvas) {
      rebuildStaticHighlightMask()
    }
    // 1. Blit pre-built dim mask
    if (staticHighlightCanvas) {
      ctx.drawImage(staticHighlightCanvas, 0, 0, viewW.value, viewH.value)
    }

    // 2. Draw ONLY 2Hz pulsing border strokes on highlighted cells (no 10,816-cell redraw!)
    const indices = store.boardStats.value.colorIndexMap.get(hCode)
    if (indices && indices.length > 0) {
      const w = store.width.value
      const cs = cellSize.value
      const ox = panX.value
      const oy = panY.value
      // Smooth 2Hz pulse wave (2 full cycles per second)
      const pulse = 0.5 + 0.5 * Math.sin((timestamp / 1000) * Math.PI * 2 * 2)
      const alpha = 0.35 + pulse * 0.65

      ctx.save()
      ctx.strokeStyle = `rgba(255, 232, 102, ${alpha.toFixed(3)})`
      ctx.lineWidth = Math.max(1.8, Math.min(3.2, cs * 0.14))
      ctx.beginPath()
      for (let i = 0; i < indices.length; i++) {
        const idx = indices[i]
        const x = idx % w
        const y = (idx - x) / w
        const px = ox + x * cs
        const py = oy + y * cs
        if (px + cs < 0 || py + cs < 0 || px > viewW.value || py > viewH.value) continue
        ctx.rect(px + 1, py + 1, Math.max(1, cs - 2), Math.max(1, cs - 2))
      }
      ctx.stroke()
      ctx.restore()
    }
  }

  // Optional Focus Row crafting guide (dims other rows so handcrafting never loses line alignment)
  const fRow = store.focusRow.value
  if (fRow !== null && fRow >= 0 && fRow < store.height.value) {
    const cs = cellSize.value
    const ox = panX.value
    const oy = panY.value
    const bw = store.width.value * cs
    const bh = store.height.value * cs
    const rowTop = oy + fRow * cs
    const rowBot = rowTop + cs

    ctx.save()
    ctx.fillStyle = store.theme.value === 'dark' ? 'rgba(8, 6, 5, 0.56)' : 'rgba(28, 22, 16, 0.44)'
    if (fRow > 0) {
      ctx.fillRect(ox, oy, bw, fRow * cs)
    }
    if (fRow + 1 < store.height.value) {
      ctx.fillRect(ox, rowBot, bw, bh - (fRow + 1) * cs)
    }
    ctx.strokeStyle = '#D96F49'
    ctx.lineWidth = 2.2
    ctx.strokeRect(ox, rowTop, bw, cs)
    ctx.restore()
  }

  // Optional subtle Crosshair row/column highlight
  if (store.viewOptions.showCrosshair && hoverCell.value && !isPanning.value && !isPinching.value) {
    const cs = cellSize.value
    const ox = panX.value
    const oy = panY.value
    const bw = store.width.value * cs
    const bh = store.height.value * cs
    ctx.save()
    ctx.fillStyle = 'rgba(217, 111, 73, 0.12)'
    ctx.fillRect(ox + hoverCell.value.x * cs, oy, cs, bh)
    ctx.fillRect(ox, oy + hoverCell.value.y * cs, bw, cs)
    ctx.restore()
  }

  drawGridAndRulers(ctx)
  if (store.watermark.enabled && store.watermark.text.trim()) {
    drawWatermarkOnRect(
      ctx,
      panX.value,
      panY.value,
      store.width.value * cellSize.value,
      store.height.value * cellSize.value,
      store.watermark
    )
  }
  drawHoverCursor(ctx)
}

function scheduleOverlayRender() {
  if (store.highlightCode.value) return // highlight loop already drives overlay
  if (rafOverlayPending) return
  rafOverlayPending = true
  requestAnimationFrame((ts) => renderOverlayLayer(ts))
}

function startHighlightLoop() {
  if (highlightAnimRafId !== null) return
  const tick = (ts: number) => {
    if (!store.highlightCode.value) {
      highlightAnimRafId = null
      renderOverlayLayer(ts)
      return
    }
    renderOverlayLayer(ts)
    highlightAnimRafId = requestAnimationFrame(tick)
  }
  highlightAnimRafId = requestAnimationFrame(tick)
}

function stopHighlightLoop() {
  if (highlightAnimRafId !== null) {
    cancelAnimationFrame(highlightAnimRafId)
    highlightAnimRafId = null
  }
}

// ==================== Layer 3: Debounced Hysteresis Bead Code Text Layer ====================
function updateHysteresisState(cs: number) {
  if (textVisibleByHysteresis && cs < TEXT_HIDE_THRESHOLD) {
    textVisibleByHysteresis = false
  } else if (!textVisibleByHysteresis && cs >= TEXT_SHOW_THRESHOLD) {
    textVisibleByHysteresis = true
  }
}

function clearTextLayer() {
  const ctx = syncCanvasResolution(textCanvasRef.value)
  if (!ctx) return
  ctx.clearRect(0, 0, viewW.value, viewH.value)
}

function renderTextLayerNow() {
  isZoomingOrPanning = false
  const ctx = syncCanvasResolution(textCanvasRef.value)
  if (!ctx) return
  ctx.clearRect(0, 0, viewW.value, viewH.value)

  if (!store.viewOptions.showCodes) return
  updateHysteresisState(cellSize.value)
  if (!textVisibleByHysteresis || cellSize.value < TEXT_HIDE_THRESHOLD) return

  const w = store.width.value
  const h = store.height.value
  const cs = cellSize.value
  const ox = panX.value
  const oy = panY.value
  const grid = store.grid.value

  const topClip = store.viewOptions.showRulers && oy - BOARD_RULER_TOP < 0 ? RULER_TOP : 0
  const leftClip = store.viewOptions.showRulers && ox - BOARD_RULER_SIDE < 0 ? RULER_LEFT : 0

  // Viewport frustum culling
  const colStart = Math.max(0, Math.floor((leftClip - ox) / cs))
  const colEnd = Math.min(w - 1, Math.ceil((viewW.value - ox) / cs))
  const rowStart = Math.max(0, Math.floor((topClip - oy) / cs))
  const rowEnd = Math.min(h - 1, Math.ceil((viewH.value - oy) / cs))

  ctx.save()
  ctx.beginPath()
  ctx.rect(leftClip, topClip, viewW.value - leftClip, viewH.value - topClip)
  ctx.clip()

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const baseFont = Math.max(7, Math.min(13, Math.floor(cs * 0.3)))
  const font3 = `700 ${baseFont}px "JetBrains Mono", Consolas, monospace`
  const font4 = `700 ${Math.max(6, baseFont - 1.5)}px "JetBrains Mono", Consolas, monospace`

  const brand = store.brandSystem.value
  for (let y = rowStart; y <= rowEnd; y++) {
    const cy = oy + y * cs + cs * 0.52
    for (let x = colStart; x <= colEnd; x++) {
      const code = grid[y * w + x]
      if (!code) continue
      const bead = getBeadByCode(code)
      if (!bead) continue
      const label = formatBrandCode(code, brand)
      ctx.font = label.length >= 4 ? font4 : font3
      ctx.fillStyle = bead.textColor
      ctx.fillText(label, ox + x * cs + cs * 0.5, cy)
    }
  }
  ctx.restore()
}

/**
 * Debounced 150ms text layer scheduler.
 * During active zoom/pan, text layout is NOT recalculated to preserve 60fps fluidity.
 */
function scheduleTextRenderDebounced(clearImmediately = false) {
  if (clearImmediately) {
    isZoomingOrPanning = true
    clearTextLayer()
  }
  if (textDebounceTimer !== null) {
    clearTimeout(textDebounceTimer)
  }
  textDebounceTimer = setTimeout(() => {
    textDebounceTimer = null
    renderTextLayerNow()
  }, TEXT_DEBOUNCE_MS)
}

// ==================== Viewport Fit & Zoom Helpers ====================
function fitToScreen() {
  const el = viewportRef.value
  if (el && el.clientWidth > 0 && el.clientHeight > 0) {
    viewW.value = Math.round(el.clientWidth)
    viewH.value = Math.round(el.clientHeight)
  }
  const padLeft = store.viewOptions.showRulers ? BOARD_RULER_SIDE + 20 : 24
  const padTop = store.viewOptions.showRulers ? BOARD_RULER_TOP + 20 : 24
  const padRight = store.viewOptions.showRulers ? BOARD_RULER_SIDE + 20 : 24
  const padBottom = store.viewOptions.showRulers ? BOARD_RULER_TOP + 54 : 54
  const availW = Math.max(120, viewW.value - padLeft - padRight)
  const availH = Math.max(120, viewH.value - padTop - padBottom)

  const fitted = Math.min(availW / store.width.value, availH / store.height.value)
  const nextCell = Math.max(MIN_CELL, Math.min(36, Math.floor(fitted * 10) / 10))
  cellSize.value = nextCell
  textVisibleByHysteresis = nextCell >= 14

  const bw = store.width.value * nextCell
  const bh = store.height.value * nextCell
  panX.value = Math.round(padLeft + (availW - bw) / 2)
  panY.value = Math.round(padTop + (availH - bh) / 2)

  staticHighlightDirty = true
  scheduleMainRender()
  scheduleOverlayRender()
  scheduleTextRenderDebounced(true)
}

let hasUserAdjustedCamera = false

function zoomAtPoint(factor: number, anchorX: number, anchorY: number) {
  hasUserAdjustedCamera = true
  const oldCs = cellSize.value
  const nextCs = Math.max(MIN_CELL, Math.min(MAX_CELL, oldCs * factor))
  if (Math.abs(nextCs - oldCs) < 0.001) return

  const worldX = (anchorX - panX.value) / oldCs
  const worldY = (anchorY - panY.value) / oldCs
  cellSize.value = nextCs
  panX.value = anchorX - worldX * nextCs
  panY.value = anchorY - worldY * nextCs

  staticHighlightDirty = true
  scheduleMainRender()
  scheduleOverlayRender()
  scheduleTextRenderDebounced(true)
}

function zoomIn() {
  zoomAtPoint(1.22, viewW.value / 2, viewH.value / 2)
}

function zoomOut() {
  zoomAtPoint(1 / 1.22, viewW.value / 2, viewH.value / 2)
}

defineExpose({ fitToScreen, zoomIn, zoomOut, cellSize })

// ==================== Pointer & Keyboard Interaction ====================
function clientToGrid(clientX: number, clientY: number): { x: number; y: number } | null {
  const el = viewportRef.value
  if (!el) return null
  const rect = el.getBoundingClientRect()
  const vx = clientX - rect.left
  const vy = clientY - rect.top
  const stickyTopActive = store.viewOptions.showRulers && panY.value - BOARD_RULER_TOP < 0
  const stickyLeftActive = store.viewOptions.showRulers && panX.value - BOARD_RULER_SIDE < 0
  if ((stickyLeftActive && vx < RULER_LEFT) || (stickyTopActive && vy < RULER_TOP)) {
    return null
  }
  const gx = Math.floor((vx - panX.value) / cellSize.value)
  const gy = Math.floor((vy - panY.value) / cellSize.value)
  if (gx < 0 || gx >= store.width.value || gy < 0 || gy >= store.height.value) {
    return null
  }
  return { x: gx, y: gy }
}

function applyStrokeSegment(x0: number, y0: number, x1: number, y1: number) {
  const w = store.width.value
  const h = store.height.value
  const targetVal = activeStrokeMode === 'eraser' ? null : store.activeColorCode.value
  const linePts = bresenhamLine(x0, y0, x1, y1)
  const updates: Array<{ index: number; next: string | null }> = []
  const grid = store.grid.value

  const bSize = store.brushSize.value
  for (let i = 0; i < linePts.length; i++) {
    const pt = linePts[i]
    const stampPts = getBrushStampPoints(pt.x, pt.y, bSize, w, h)
    for (let s = 0; s < stampPts.length; s++) {
      const spBase = stampPts[s]
      const symPts = getSymmetricPoints(spBase.x, spBase.y, w, h, store.symmetryMode.value)
      for (let j = 0; j < symPts.length; j++) {
        const sp = symPts[j]
        const idx = sp.y * w + sp.x
        const curVal = grid[idx]
        if (curVal !== targetVal) {
          if (!strokeOriginalMap.has(idx)) {
            strokeOriginalMap.set(idx, curVal)
          }
          updates.push({ index: idx, next: targetVal })
        }
      }
    }
  }

  if (updates.length > 0) {
    store.paintCellsLive(updates)
  }
}

function finishStroke() {
  if (!isDrawing) return
  isDrawing = false
  lastDrawX = -1
  lastDrawY = -1

  if (strokeOriginalMap.size > 0) {
    const grid = store.grid.value
    const deltas: CellDelta[] = []
    for (const [index, prev] of strokeOriginalMap.entries()) {
      const next = grid[index]
      if (prev !== next) {
        deltas.push({ index, prev, next })
      }
    }
    const label =
      activeStrokeMode === 'eraser'
        ? '橡皮擦除'
        : `画笔绘制 (${store.activeColorCode.value})`
    store.commitStrokeDeltas(deltas, label)
    strokeOriginalMap.clear()
  }
}

function abortActiveStrokeAndRevert() {
  if (!isDrawing) return
  isDrawing = false
  lastDrawX = -1
  lastDrawY = -1
  if (strokeOriginalMap.size > 0) {
    const revertUpdates: Array<{ index: number; next: string | null }> = []
    for (const [index, prev] of strokeOriginalMap.entries()) {
      revertUpdates.push({ index, next: prev })
    }
    store.paintCellsLive(revertUpdates)
    strokeOriginalMap.clear()
  }
}

function getViewportPoint(e: PointerEvent): { x: number; y: number } {
  const el = viewportRef.value
  if (!el) return { x: e.clientX, y: e.clientY }
  const rect = el.getBoundingClientRect()
  return { x: e.clientX - rect.left, y: e.clientY - rect.top }
}

function beginPinchGesture() {
  const pts = Array.from(activePointers.values())
  if (pts.length < 2) return
  const p1 = pts[0]
  const p2 = pts[1]
  pinchStartDist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y))
  pinchStartMidX = (p1.x + p2.x) * 0.5
  pinchStartMidY = (p1.y + p2.y) * 0.5
  pinchStartCellSize = cellSize.value
  pinchStartPanX = panX.value
  pinchStartPanY = panY.value
  isPinching.value = true
  isPanning.value = false
  suppressStrokeUntilAllUp = true
  scheduleTextRenderDebounced(true)
}

function onPointerDown(e: PointerEvent) {
  const el = viewportRef.value
  if (!el) return
  try {
    el.setPointerCapture(e.pointerId)
  } catch {
    // ignore synthetic pointer capture errors
  }

  const vp = getViewportPoint(e)
  activePointers.set(e.pointerId, vp)

  // Two-finger touch => cancel any accidental 1-pixel start dot and enter pinch-zoom + pan!
  if (activePointers.size === 2) {
    abortActiveStrokeAndRevert()
    beginPinchGesture()
    return
  }

  if (activePointers.size > 2 || suppressStrokeUntilAllUp) return

  // Middle mouse button, Spacebar + drag, OR Hand/Browse tool => Pan
  if (
    e.button === 1 ||
    (e.button === 0 && (isSpaceDown.value || store.activeTool.value === 'hand'))
  ) {
    e.preventDefault()
    isPanning.value = true
    panStartClientX = e.clientX
    panStartClientY = e.clientY
    panStartX = panX.value
    panStartY = panY.value
    scheduleTextRenderDebounced(true)
    return
  }

  const cell = clientToGrid(e.clientX, e.clientY)
  if (!cell) return

  // Right-click => quick erase stroke
  if (e.button === 2) {
    e.preventDefault()
    isDrawing = true
    activeStrokeMode = 'eraser'
    strokeOriginalMap.clear()
    lastDrawX = cell.x
    lastDrawY = cell.y
    applyStrokeSegment(cell.x, cell.y, cell.x, cell.y)
    return
  }

  if (e.button !== 0) return

  const tool = store.activeTool.value
  if (tool === 'eyedropper') {
    const code = store.grid.value[cell.y * store.width.value + cell.x]
    if (code) {
      store.selectColor(code, { fromEyedropper: true })
    } else {
      store.showToast('当前格子为空位，无色号可吸取', 'info')
    }
    return
  }

  if (tool === 'bucket') {
    store.bucketFillAt(cell.x, cell.y)
    return
  }

  if (tool === 'magic-eraser') {
    store.magicEraseAt(cell.x, cell.y)
    return
  }

  // Brush or Eraser
  isDrawing = true
  activeStrokeMode = tool === 'eraser' ? 'eraser' : 'brush'
  strokeOriginalMap.clear()
  lastDrawX = cell.x
  lastDrawY = cell.y
  applyStrokeSegment(cell.x, cell.y, cell.x, cell.y)
}

function onPointerMove(e: PointerEvent) {
  if (activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId, getViewportPoint(e))
  }

  if (isPinching.value && activePointers.size >= 2) {
    const pts = Array.from(activePointers.values())
    const p1 = pts[0]
    const p2 = pts[1]
    const curDist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y))
    const curMidX = (p1.x + p2.x) * 0.5
    const curMidY = (p1.y + p2.y) * 0.5

    const scale = curDist / pinchStartDist
    const nextCs = Math.max(MIN_CELL, Math.min(MAX_CELL, pinchStartCellSize * scale))
    const worldX = (pinchStartMidX - pinchStartPanX) / pinchStartCellSize
    const worldY = (pinchStartMidY - pinchStartPanY) / pinchStartCellSize

    cellSize.value = nextCs
    panX.value = curMidX - worldX * nextCs
    panY.value = curMidY - worldY * nextCs

    staticHighlightDirty = true
    scheduleMainRender()
    scheduleOverlayRender()
    scheduleTextRenderDebounced(true)
    return
  }

  if (isPanning.value) {
    panX.value = panStartX + (e.clientX - panStartClientX)
    panY.value = panStartY + (e.clientY - panStartClientY)
    staticHighlightDirty = true
    scheduleMainRender()
    scheduleOverlayRender()
    scheduleTextRenderDebounced(true)
    return
  }

  // Only show hover cursor for mouse/pen (avoid sticky hover box on touch)
  if (e.pointerType !== 'touch') {
    const cell = clientToGrid(e.clientX, e.clientY)
    const prevHover = hoverCell.value
    if (
      (cell?.x ?? -1) !== (prevHover?.x ?? -1) ||
      (cell?.y ?? -1) !== (prevHover?.y ?? -1)
    ) {
      hoverCell.value = cell
      scheduleOverlayRender()
    }
  }

  if (isDrawing) {
    const cell = clientToGrid(e.clientX, e.clientY)
    if (cell) {
      if (lastDrawX !== -1 && lastDrawY !== -1) {
        applyStrokeSegment(lastDrawX, lastDrawY, cell.x, cell.y)
      } else {
        applyStrokeSegment(cell.x, cell.y, cell.x, cell.y)
      }
      lastDrawX = cell.x
      lastDrawY = cell.y
    }
  }
}

function onPointerUp(e: PointerEvent) {
  const el = viewportRef.value
  if (el && el.hasPointerCapture(e.pointerId)) {
    el.releasePointerCapture(e.pointerId)
  }
  activePointers.delete(e.pointerId)

  if (isPinching.value) {
    if (activePointers.size < 2) {
      isPinching.value = false
      scheduleTextRenderDebounced(false)
    }
    if (activePointers.size === 0) {
      suppressStrokeUntilAllUp = false
    }
    return
  }

  if (activePointers.size === 0) {
    suppressStrokeUntilAllUp = false
  }

  if (isPanning.value) {
    isPanning.value = false
    scheduleTextRenderDebounced(false)
    return
  }
  finishStroke()
}

function onPointerLeave() {
  hoverCell.value = null
  scheduleOverlayRender()
}

function onWheel(e: WheelEvent) {
  e.preventDefault()
  const el = viewportRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const mx = e.clientX - rect.left
  const my = e.clientY - rect.top
  const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14
  zoomAtPoint(factor, mx, my)
}

function onKeyDown(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

  if (e.code === 'Space' && !isSpaceDown.value) {
    e.preventDefault()
    isSpaceDown.value = true
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    if (e.shiftKey) store.redo()
    else store.undo()
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault()
    store.redo()
  } else if (e.key.toLowerCase() === 'b') {
    store.activeTool.value = 'brush'
  } else if (e.key.toLowerCase() === 'e') {
    store.activeTool.value = 'eraser'
  } else if (e.key.toLowerCase() === 'g') {
    store.activeTool.value = 'bucket'
  } else if (e.key.toLowerCase() === 'w') {
    store.activeTool.value = 'magic-eraser'
  } else if (e.key.toLowerCase() === 'i') {
    store.activeTool.value = 'eyedropper'
  } else if (e.key.toLowerCase() === 'h') {
    store.activeTool.value = 'hand'
  } else if (e.key === 'ArrowUp' && store.focusRow.value !== null) {
    e.preventDefault()
    store.stepFocusRow(-1)
  } else if (e.key === 'ArrowDown' && store.focusRow.value !== null) {
    e.preventDefault()
    store.stepFocusRow(1)
  } else if (e.key === 'Escape' && store.highlightCode.value) {
    store.clearHighlight()
  } else if (e.key === 'Escape' && store.focusRow.value !== null) {
    store.setFocusRow(null)
  }
}

function onKeyUp(e: KeyboardEvent) {
  if (e.code === 'Space') {
    isSpaceDown.value = false
  }
}

// ==================== Reactive Watchers & Lifecycle ====================
let resizeObserver: ResizeObserver | null = null

watch(
  () => store.gridVersion.value,
  () => {
    ensureOffscreenBase(store.dirtyIndices.value)
    staticHighlightDirty = true
    scheduleMainRender()
    scheduleOverlayRender()
    if (!isZoomingOrPanning) {
      renderTextLayerNow()
    }
  }
)

watch(
  [() => store.width.value, () => store.height.value],
  () => {
    ensureOffscreenBase(null)
    fitToScreen()
  }
)

watch(
  () => store.viewOptions.renderStyle,
  () => {
    ensureOffscreenBase(null)
    scheduleMainRender()
  }
)

watch(
  () => store.theme.value,
  () => {
    ensureOffscreenBase(null)
    staticHighlightDirty = true
    scheduleMainRender()
    scheduleOverlayRender()
    renderTextLayerNow()
  }
)

watch(
  () => [
    store.viewOptions.showGrid,
    store.viewOptions.showSubGrid5,
    store.viewOptions.showMajorGrid10,
    store.viewOptions.showPegboardLines,
    store.viewOptions.pegboardSize,
    store.viewOptions.showRulers,
    store.viewOptions.showCrosshair,
    store.symmetryMode.value,
    store.brushSize.value,
    store.focusRow.value,
    store.watermark.enabled,
    store.watermark.text,
    store.watermark.mode,
    store.watermark.opacity,
    store.watermark.size
  ],
  () => {
    scheduleOverlayRender()
    renderTextLayerNow()
  }
)

watch(
  () => [store.viewOptions.showCodes, store.brandSystem.value],
  () => {
    renderTextLayerNow()
  }
)

watch(
  () => store.referenceImageUrl.value,
  (url) => {
    if (!url) {
      loadedRefImg = null
      scheduleMainRender()
      return
    }
    const img = new Image()
    img.onload = () => {
      loadedRefImg = img
      scheduleMainRender()
    }
    img.src = url
  },
  { immediate: true }
)

watch(
  () => [store.showReferenceImage.value, store.referenceOpacity.value],
  () => {
    scheduleMainRender()
  }
)

watch(
  () => store.highlightCode.value,
  (code) => {
    staticHighlightDirty = true
    if (code) {
      startHighlightLoop()
    } else {
      stopHighlightLoop()
      scheduleOverlayRender()
    }
  }
)

onMounted(() => {
  const el = viewportRef.value
  if (el) {
    viewW.value = el.clientWidth || 800
    viewH.value = el.clientHeight || 600
    resizeObserver = new ResizeObserver((entries) => {
      let prevW = viewW.value
      let prevH = viewH.value
      for (const entry of entries) {
        viewW.value = Math.max(100, Math.round(entry.contentRect.width))
        viewH.value = Math.max(100, Math.round(entry.contentRect.height))
      }
      staticHighlightDirty = true
      if (!hasUserAdjustedCamera && (Math.abs(viewW.value - prevW) > 12 || Math.abs(viewH.value - prevH) > 12)) {
        fitToScreen()
        return
      }
      scheduleMainRender()
      scheduleOverlayRender()
      scheduleTextRenderDebounced(false)
    })
    resizeObserver.observe(el)
  }

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)

  ensureOffscreenBase(null)
  fitToScreen()
  // Re-fit on next animation frame after mobile viewport / toolbar layout finishes settling
  requestAnimationFrame(() => {
    if (!hasUserAdjustedCamera) fitToScreen()
  })
})

onBeforeUnmount(() => {
  stopHighlightLoop()
  if (textDebounceTimer !== null) clearTimeout(textDebounceTimer)
  if (resizeObserver) resizeObserver.disconnect()
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
})
</script>

<template>
  <div class="canvas-stage-wrapper studio-card">
    <!-- Highlight Active Banner -->
    <div v-if="highlightedBead" class="highlight-banner">
      <span
        class="highlight-dot"
        :style="{ backgroundColor: highlightedBead.hex }"
      />
      <span>
        手工作业高亮追踪：<strong>{{ displayCode(highlightedBead.code) }}</strong>
        （共 {{ store.boardStats.value.colorIndexMap.get(highlightedBead.code)?.length ?? 0 }} 颗，2Hz 闪烁提示中）
      </span>
      <button class="studio-btn" @click="store.clearHighlight()">
        <AppIcon name="close" :size="13" /> 退出高亮 (Esc)
      </button>
    </div>

    <!-- Focus Row Crafting Guide Banner -->
    <div v-else-if="store.focusRow.value !== null" class="highlight-banner row-guide-banner">
      <span>
        逐行摆豆防串行：<strong>第 {{ store.focusRow.value + 1 }} / {{ store.height.value }} 行</strong>
      </span>
      <button
        class="studio-btn small-inline"
        :disabled="store.focusRow.value <= 0"
        title="上一行 (↑)"
        @click="store.stepFocusRow(-1)"
      >
        ↑ 上一行
      </button>
      <button
        class="studio-btn small-inline"
        :disabled="store.focusRow.value >= store.height.value - 1"
        title="下一行 (↓)"
        @click="store.stepFocusRow(1)"
      >
        ↓ 下一行
      </button>
      <button class="studio-btn small-inline" @click="store.setFocusRow(null)">
        <AppIcon name="close" :size="12" /> 退出
      </button>
    </div>

    <!-- 3-Layer High-Performance Canvas Viewport -->
    <div
      ref="viewportRef"
      class="canvas-viewport"
      :class="{
        'cursor-grab': (isSpaceDown || store.activeTool.value === 'hand') && !isPanning,
        'cursor-grabbing': isPanning,
        'cursor-eyedropper': !isSpaceDown && store.activeTool.value === 'eyedropper'
      }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @pointerleave="onPointerLeave"
      @wheel="onWheel"
      @contextmenu.prevent
    >
      <canvas ref="mainCanvasRef" class="canvas-layer" />
      <canvas ref="overlayCanvasRef" class="canvas-layer" />
      <canvas ref="textCanvasRef" class="canvas-layer" />
    </div>

    <!-- Bottom Floating Telemetry & Zoom HUD -->
    <div class="canvas-hud">
      <div class="hud-group">
        <span class="hud-chip mono">
          画布 {{ store.width.value }}×{{ store.height.value }}
        </span>
        <span class="hud-chip mono" v-if="hoverCell">
          X:{{ hoverCell.x + 1 }} Y:{{ hoverCell.y + 1 }}
        </span>
        <span class="hud-chip" v-if="hoveredBead">
          <span class="mini-swatch" :style="{ backgroundColor: hoveredBead.hex }" />
          <strong class="mono">{{ displayCode(hoveredBead.code) }}</strong>
          <span>{{ hoveredBead.name }}</span>
        </span>
        <span class="hud-hint" v-else>
          滚轮缩放 · 空格/中键平移 · 右键快擦
        </span>
      </div>

      <div class="hud-group">
        <span
          v-if="store.viewOptions.showCodes && cellSize < 14"
          class="hud-chip subtle"
          title="单格小于 14px 时自动隐藏格内色号，放大画布后自动清晰显示"
        >
          缩放过小已自动隐藏色号
        </span>
        <button class="hud-btn" title="缩小" @click="zoomOut">
          <AppIcon name="zoom-out" :size="14" />
        </button>
        <span class="hud-zoom mono">{{ zoomPercent }}% ({{ Math.round(cellSize) }}px)</span>
        <button class="hud-btn" title="放大" @click="zoomIn">
          <AppIcon name="zoom-in" :size="14" />
        </button>
        <button
          class="hud-btn"
          :class="{ active: store.focusRow.value !== null }"
          title="一键开关「逐行摆豆高亮尺」防串行（键盘 ↑ ↓ 切行）"
          @click="handleToggleFocusRowHud"
        >
          逐行尺
          <span v-if="!license.isPro.value && store.focusRow.value === null" class="pro-tag">PRO</span>
        </button>
        <button class="hud-btn fit" title="居中适配屏幕" @click="fitToScreen">
          <AppIcon name="fit" :size="14" /> 适配
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.canvas-stage-wrapper {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background-color: var(--bg-canvas-stage);
  background-image: var(--dot-pattern);
  background-size: 16px 16px;
  container-type: inline-size;
}

.highlight-banner {
  position: absolute;
  top: 34px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 14px;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1.5px solid var(--accent);
  box-shadow: var(--shadow-modal);
  font-size: 12px;
  white-space: nowrap;
}

.highlight-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1px solid rgba(0, 0, 0, 0.2);
  flex-shrink: 0;
}

.row-guide-banner {
  gap: 7px;
}

.small-inline {
  height: 26px;
  padding: 0 8px;
  font-size: 11.5px;
}

.canvas-viewport {
  position: relative;
  flex: 1;
  width: 100%;
  height: 100%;
  overflow: hidden;
  touch-action: none;
  user-select: none;
  cursor: crosshair;
}

.canvas-viewport.cursor-grab {
  cursor: grab;
}

.canvas-viewport.cursor-grabbing {
  cursor: grabbing;
}

.canvas-viewport.cursor-eyedropper {
  cursor: copy;
}

.canvas-layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.canvas-hud {
  position: absolute;
  left: 38px;
  right: 10px;
  bottom: 10px;
  z-index: 15;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  pointer-events: none;
}

.hud-group {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--bg-card) 92%, transparent);
  border: 1px solid var(--border-subtle);
  box-shadow: var(--shadow-card);
  backdrop-filter: blur(8px);
  pointer-events: auto;
  white-space: nowrap;
  max-width: 100%;
}

.hud-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--text-primary);
  padding: 0 3px;
  white-space: nowrap;
}

.hud-chip.subtle {
  color: var(--text-muted);
  font-size: 11px;
  white-space: nowrap;
}

.hud-hint {
  font-size: 11px;
  color: var(--text-muted);
  padding: 0 3px;
  white-space: nowrap;
}

@container (max-width: 680px) {
  .hud-hint,
  .hud-chip.subtle {
    display: none;
  }
}

.mini-swatch {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  border: 1px solid rgba(0, 0, 0, 0.22);
}

.hud-zoom {
  font-size: 11px;
  color: var(--text-secondary);
  min-width: 74px;
  text-align: center;
}

.hud-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 6px;
  border-radius: 7px;
  color: var(--text-primary);
  font-size: 11px;
}

.hud-btn:hover {
  background: var(--bg-hover);
}

.hud-btn.active {
  background: var(--accent);
  color: var(--accent-text);
  font-weight: 700;
}

.hud-btn.fit {
  padding: 0 8px;
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

@media (max-width: 860px) {
  .highlight-banner {
    top: 30px;
    max-width: calc(100% - 16px);
    padding: 5px 10px;
    font-size: 11px;
    gap: 6px;
    white-space: normal;
  }

  .canvas-hud {
    left: 36px;
    right: 8px;
    bottom: 8px;
    gap: 6px;
  }

  .hud-hint,
  .hud-chip.subtle {
    display: none;
  }

  .hud-group {
    padding: 4px 7px;
    gap: 4px;
  }

  .hud-zoom {
    min-width: 46px;
    font-size: 10.5px;
  }
}
</style>
