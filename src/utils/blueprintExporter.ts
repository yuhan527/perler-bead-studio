import type {
  BeadColor,
  BrandSystem,
  PaletteKit,
  PaletteSeries,
  RenderStyle,
  TileSpec,
  WatermarkOptions
} from '../types/bead'
import { compareBeadCodes, getBeadByCode } from '../data/beadPalette'
import { formatBrandCode } from '../data/brandMapping'
import { buildZipBlob, type ZipFileEntry } from './zipBuilder'

export interface BlueprintExportConfig {
  title: string
  width: number
  height: number
  grid: ReadonlyArray<string | null>
  paletteSeries: PaletteSeries
  paletteKit?: PaletteKit
  brandSystem?: BrandSystem
  renderStyle: RenderStyle
  showCodes: boolean
  pegboardSize: 29 | 52
  showPegboardLines?: boolean
  watermark?: WatermarkOptions
  mirrorH?: boolean
  mirrorV?: boolean
}

export interface ExportedPngResult {
  blob: Blob
  filename: string
  width: number
  height: number
}

function resolveExportGrid(
  grid: ReadonlyArray<string | null>,
  width: number,
  height: number,
  mirrorH?: boolean,
  mirrorV?: boolean
): ReadonlyArray<string | null> {
  if (!mirrorH && !mirrorV) return grid
  const out = new Array<string | null>(width * height).fill(null)
  for (let y = 0; y < height; y++) {
    const sy = mirrorV ? height - 1 - y : y
    for (let x = 0; x < width; x++) {
      const sx = mirrorH ? width - 1 - x : x
      out[y * width + x] = grid[sy * width + sx]
    }
  }
  return out
}

function getMirrorLabel(mirrorH?: boolean, mirrorV?: boolean): string {
  if (mirrorH && mirrorV) return ' · 左右+上下镜像版'
  if (mirrorH) return ' · 左右镜像版（烫豆翻面参考）'
  if (mirrorV) return ' · 上下镜像版'
  return ''
}

function getMirrorSuffix(mirrorH?: boolean, mirrorV?: boolean): string {
  if (mirrorH && mirrorV) return '_mirrorHV'
  if (mirrorH) return '_mirrorH'
  if (mirrorV) return '_mirrorV'
  return ''
}

/**
 * Shared crisp watermark renderer used by both the live Canvas preview and Ultra-HD PNG exports.
 * Supports tiled anti-theft diagonal pattern, centered diagonal stamp, and bottom-right signature.
 */
export function drawWatermarkOnRect(
  ctx: CanvasRenderingContext2D,
  rectX: number,
  rectY: number,
  rectW: number,
  rectH: number,
  watermark?: WatermarkOptions,
  denseMode = false
): void {
  if (!watermark || !watermark.enabled) return
  const text = watermark.text.trim()
  if (!text) return

  const opacity = Math.max(0.04, Math.min(0.6, watermark.opacity ?? 0.14))
  const baseUnit = Math.max(180, Math.min(rectW, rectH))
  const sizeRatio =
    watermark.size === 'sm' ? 0.026 : watermark.size === 'lg' ? 0.05 : 0.036
  const fontSize = Math.max(12, Math.min(64, Math.round(baseUnit * sizeRatio)))

  ctx.save()
  ctx.beginPath()
  ctx.rect(rectX, rectY, rectW, rectH)
  ctx.clip()

  ctx.font = `600 ${fontSize}px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // Subtle light halo + soft dark ink so tiled watermark stays legible over dark & light beads without obscuring colors
  const fillStyle = `rgba(36, 28, 22, ${opacity.toFixed(3)})`
  const strokeStyle = `rgba(255, 255, 255, ${(opacity * 0.72).toFixed(3)})`

  if (watermark.mode === 'corner') {
    const cornerSize = Math.max(13, Math.round(fontSize * 0.85))
    ctx.font = `700 ${cornerSize}px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif`
    ctx.textAlign = 'right'
    ctx.textBaseline = 'bottom'
    const padX = Math.max(12, Math.round(cornerSize * 0.75))
    const padY = Math.max(10, Math.round(cornerSize * 0.6))
    const tx = rectX + rectW - padX
    const ty = rectY + rectH - padY
    ctx.lineWidth = Math.max(2, cornerSize * 0.14)
    ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(0.85, opacity * 2.2).toFixed(3)})`
    ctx.fillStyle = `rgba(42, 32, 24, ${Math.min(0.9, opacity * 2.2).toFixed(3)})`
    ctx.strokeText(text, tx, ty)
    ctx.fillText(text, tx, ty)
  } else if (watermark.mode === 'center') {
    const bigSize = Math.max(22, Math.round(fontSize * 1.75))
    ctx.font = `800 ${bigSize}px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif`
    ctx.translate(rectX + rectW / 2, rectY + rectH / 2)
    ctx.rotate(-24 * (Math.PI / 180))
    ctx.lineWidth = Math.max(2, bigSize * 0.07)
    ctx.strokeStyle = strokeStyle
    ctx.fillStyle = fillStyle
    ctx.strokeText(text, 0, 0)
    ctx.fillText(text, 0, 0)
  } else {
    // Balanced airy staggered diagonal anti-theft pattern (or denser protective shield for client previews)
    const measured = Math.max(fontSize * 2.4, ctx.measureText(text).width)
    const stepX = Math.round(measured + fontSize * (denseMode ? 1.5 : 3.8))
    const stepY = Math.round(fontSize * (denseMode ? 2.4 : 4.8))
    const diag = Math.hypot(rectW, rectH)

    ctx.translate(rectX + rectW / 2, rectY + rectH / 2)
    ctx.rotate(-28 * (Math.PI / 180))
    ctx.lineWidth = Math.max(1.1, fontSize * 0.06)
    ctx.strokeStyle = strokeStyle
    ctx.fillStyle = fillStyle

    let row = 0
    for (let y = -diag * 0.7; y <= diag * 0.7; y += stepY) {
      const offsetX = row % 2 === 1 ? stepX * 0.5 : 0
      for (let x = -diag * 0.7; x <= diag * 0.7; x += stepX) {
        ctx.strokeText(text, x + offsetX, y)
        ctx.fillText(text, x + offsetX, y)
      }
      row++
    }
  }

  ctx.restore()
}

/**
 * Draws a delicate crystal diagonal sheen on transparent beads (H01 / T01)
 * so crafters can distinguish transparent beads from solid white H02 at a glance.
 */
export function drawTransparentBeadSheen(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
): void {
  ctx.save()
  ctx.fillStyle = '#EEF5F9'
  ctx.fillRect(x, y, size, size)
  ctx.beginPath()
  ctx.rect(x, y, size, size)
  ctx.clip()
  ctx.strokeStyle = 'rgba(130, 175, 205, 0.35)'
  ctx.lineWidth = Math.max(1, size * 0.05)
  ctx.beginPath()
  ctx.moveTo(x - size * 0.2, y + size * 0.8)
  ctx.lineTo(x + size * 0.8, y - size * 0.2)
  ctx.moveTo(x + size * 0.2, y + size * 1.2)
  ctx.lineTo(x + size * 1.2, y + size * 0.2)
  ctx.stroke()
  ctx.restore()
}

/**
 * Renders a single realistic melted Perler bead cell (rounded body + specular highlight + melted center hole).
 */
export function drawMeltedBeadCell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  bead: BeadColor
): void {
  const pad = Math.max(0.5, size * 0.04)
  const bx = x + pad
  const by = y + pad
  const bs = size - pad * 2
  const radius = Math.min(bs * 0.34, bs * 0.5)

  // Soft bead base shape
  ctx.beginPath()
  ctx.moveTo(bx + radius, by)
  ctx.lineTo(bx + bs - radius, by)
  ctx.quadraticCurveTo(bx + bs, by, bx + bs, by + radius)
  ctx.lineTo(bx + bs, by + bs - radius)
  ctx.quadraticCurveTo(bx + bs, by + bs, bx + bs - radius, by + bs)
  ctx.lineTo(bx + radius, by + bs)
  ctx.quadraticCurveTo(bx, by + bs, bx, by + bs - radius)
  ctx.lineTo(bx, by + radius)
  ctx.quadraticCurveTo(bx, by, bx + radius, by)
  ctx.closePath()
  ctx.fillStyle = bead.hex
  ctx.fill()

  // Subtle bottom-right depth shading
  const shadeGrad = ctx.createLinearGradient(bx, by, bx + bs, by + bs)
  shadeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)')
  shadeGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0)')
  shadeGrad.addColorStop(1, 'rgba(0, 0, 0, 0.22)')
  ctx.fillStyle = shadeGrad
  ctx.fill()

  // Melted center hole (only prominent enough when cell >= 9px)
  if (size >= 9) {
    const cx = x + size * 0.5
    const cy = y + size * 0.5
    const holeR = Math.max(1.2, bs * 0.17)

    ctx.beginPath()
    ctx.arc(cx, cy, holeR, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(28, 22, 18, 0.24)'
    ctx.fill()

    // Inner bright rim on bottom-right of hole
    ctx.beginPath()
    ctx.arc(cx, cy, holeR, 0.15 * Math.PI, 0.9 * Math.PI)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)'
    ctx.lineWidth = Math.max(0.7, size * 0.03)
    ctx.stroke()
  }

  // Top-left glossy specular highlight
  if (size >= 12) {
    ctx.beginPath()
    ctx.ellipse(
      bx + bs * 0.28,
      by + bs * 0.24,
      bs * 0.15,
      bs * 0.08,
      -Math.PI / 4,
      0,
      Math.PI * 2
    )
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)'
    ctx.fill()
  }
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
  return cleaned || 'perler_blueprint'
}

/**
 * Computes physical pegboard tile definitions with mandatory 1-row / 1-column
 * shared boundary overlap (e.g. 104x104 @ 52 => col 1-52 & col 52-104, row 1-52 & row 52-104).
 */
export function computeTileSpecs(
  width: number,
  height: number,
  pegboardSize: 29 | 52,
  title: string
): TileSpec[] {
  const colRanges: Array<{ start: number; end: number; overlapCol?: number }> = []
  let c = 0
  while (c < width) {
    const isFirst = colRanges.length === 0
    const start = isFirst ? 0 : c - 1 // Share previous tile's last column as reference seam!
    const end = Math.min(width - 1, c + pegboardSize - 1)
    colRanges.push({
      start,
      end,
      overlapCol: isFirst ? undefined : start
    })
    c += pegboardSize
  }

  const rowRanges: Array<{ start: number; end: number; overlapRow?: number }> = []
  let r = 0
  while (r < height) {
    const isFirst = rowRanges.length === 0
    const start = isFirst ? 0 : r - 1 // Share previous tile's last row as reference seam!
    const end = Math.min(height - 1, r + pegboardSize - 1)
    rowRanges.push({
      start,
      end,
      overlapRow: isFirst ? undefined : start
    })
    r += pegboardSize
  }

  const posNames2x2: Record<string, string> = {
    A1: '左上',
    A2: '右上',
    B1: '左下',
    B2: '右下'
  }

  const safeTitle = sanitizeFilename(title)
  const specs: TileSpec[] = []

  for (let ri = 0; ri < rowRanges.length; ri++) {
    const rowLetter = String.fromCharCode(65 + ri)
    for (let ci = 0; ci < colRanges.length; ci++) {
      const id = `${rowLetter}${ci + 1}`
      const colRange = colRanges[ci]
      const rowRange = rowRanges[ri]
      const posPrefix =
        rowRanges.length === 2 && colRanges.length === 2 && posNames2x2[id]
          ? `${posNames2x2[id]} `
          : ''
      const col1 = colRange.start + 1
      const col2 = colRange.end + 1
      const row1 = rowRange.start + 1
      const row2 = rowRange.end + 1

      specs.push({
        id,
        label: `${posPrefix}${id} (列 ${col1}-${col2}, 行 ${row1}-${row2})`,
        colStart: colRange.start,
        colEnd: colRange.end,
        rowStart: rowRange.start,
        rowEnd: rowRange.end,
        overlapCol: colRange.overlapCol,
        overlapRow: rowRange.overlapRow,
        filename: `${safeTitle}_${id}_col${col1}-${col2}_row${row1}-${row2}.png`
      })
    }
  }

  return specs
}

interface SubRegionRenderParams {
  title: string
  subtitle: string
  fullWidth: number
  fullHeight: number
  grid: ReadonlyArray<string | null>
  paletteSeries: PaletteSeries
  paletteKit?: PaletteKit
  brandSystem?: BrandSystem
  renderStyle: RenderStyle
  showCodes: boolean
  pegboardSize: 29 | 52
  showPegboardLines: boolean
  watermark?: WatermarkOptions
  colStart: number
  colEnd: number
  rowStart: number
  rowEnd: number
  overlapCol?: number
  overlapRow?: number
  isTile: boolean
  hideBomLegend?: boolean
  cleanDeliveryFooter?: boolean
  denseWatermark?: boolean
}

function collectRegionBom(
  grid: ReadonlyArray<string | null>,
  fullWidth: number,
  colStart: number,
  colEnd: number,
  rowStart: number,
  rowEnd: number
): { items: Array<{ color: BeadColor; count: number }>; totalBeads: number } {
  const counts = new Map<string, number>()
  let totalBeads = 0

  for (let y = rowStart; y <= rowEnd; y++) {
    for (let x = colStart; x <= colEnd; x++) {
      const code = grid[y * fullWidth + x]
      if (!code) continue
      counts.set(code, (counts.get(code) ?? 0) + 1)
      totalBeads++
    }
  }

  const items: Array<{ color: BeadColor; count: number }> = []
  for (const [code, count] of counts.entries()) {
    const color = getBeadByCode(code)
    if (color) {
      items.push({ color, count })
    }
  }
  items.sort((a, b) => b.count - a.count || compareBeadCodes(a.color.code, b.color.code))
  return { items, totalBeads }
}

function isMobileMemoryConstrained(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent)
}

/**
 * Core high-DPI offscreen blueprint renderer shared by Full Export and Tiled Export.
 */
function renderBlueprintCanvas(params: SubRegionRenderParams): HTMLCanvasElement {
  const cols = params.colEnd - params.colStart + 1
  const rows = params.rowEnd - params.rowStart + 1
  const maxDim = Math.max(cols, rows)

  // Adaptive ultra-sharp cell size; supports up to 208x208 while respecting desktop & mobile Safari canvas memory limits
  const isMobile = isMobileMemoryConstrained()
  const cellSize = isMobile
    ? maxDim <= 40
      ? 36
      : maxDim <= 60
      ? 30
      : maxDim <= 104
      ? 24
      : maxDim <= 156
      ? 19
      : 16
    : maxDim <= 40
    ? 48
    : maxDim <= 60
    ? 42
    : maxDim <= 104
    ? 36
    : maxDim <= 156
    ? 30
    : 26
  const marginX = 56
  const headerHeight = 134
  const rulerSize = Math.max(44, Math.round(cellSize * 1.18))
  const gridPixelW = cols * cellSize
  const gridPixelH = rows * cellSize

  const { items: bomItems, totalBeads } = collectRegionBom(
    params.grid,
    params.fullWidth,
    params.colStart,
    params.colEnd,
    params.rowStart,
    params.rowEnd
  )

  // Compute compact code-only BOM legend layout at bottom
  const canvasW = Math.max(1080, marginX * 2 + rulerSize * 2 + gridPixelW)
  const contentW = canvasW - marginX * 2
  const innerLegendW = contentW - 32
  const legendCardMinW = 128
  const legendCols = Math.max(4, Math.floor(innerLegendW / legendCardMinW))
  const legendGap = 10
  const legendCardW = (innerLegendW - legendGap * (legendCols - 1)) / legendCols
  const legendRowH = 40
  const legendRows = Math.max(1, Math.ceil(bomItems.length / legendCols))
  const legendHeaderH = 46
  const legendSectionH = params.hideBomLegend
    ? 86
    : bomItems.length > 0
    ? legendHeaderH + legendRows * (legendRowH + legendGap) + 22
    : 80
  const footerH = 44

  const gridTop = headerHeight + 24 + rulerSize
  const gridLeft = Math.round((canvasW - gridPixelW) / 2)
  const canvasH = gridTop + gridPixelH + rulerSize + 36 + legendSectionH + footerH

  const canvas = document.createElement('canvas')
  canvas.width = canvasW
  canvas.height = canvasH
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Failed to create offscreen canvas context for blueprint export.')
  }

  // 1. Warm paper studio backdrop
  ctx.fillStyle = '#FAF6F0'
  ctx.fillRect(0, 0, canvasW, canvasH)

  // Subtle decorative outer studio border
  ctx.strokeStyle = '#E3D7C8'
  ctx.lineWidth = 2
  ctx.strokeRect(18, 18, canvasW - 36, canvasH - 36)

  // 2. Title Header Card
  ctx.fillStyle = '#FFFDF9'
  ctx.fillRect(marginX, 34, contentW, headerHeight - 16)
  ctx.strokeStyle = '#E5DACB'
  ctx.lineWidth = 1.5
  ctx.strokeRect(marginX, 34, contentW, headerHeight - 16)

  // Warm accent left ribbon
  ctx.fillStyle = '#D97757'
  ctx.fillRect(marginX, 34, 8, headerHeight - 16)

  // Title & Metadata
  ctx.fillStyle = '#2E251F'
  ctx.font = '700 30px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  ctx.fillText(params.title, marginX + 28, 52)

  ctx.fillStyle = '#6D5E53'
  ctx.font = '500 16px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.fillText(params.subtitle, marginX + 28, 94)

  // Right-side pill badges (Palette + Size + Bead stats)
  const brand: BrandSystem = params.brandSystem ?? 'MARD'
  const kitLabel = params.paletteKit ?? params.paletteSeries
  const miniW = ((cols * 2.6) / 10).toFixed(1)
  const miniH = ((rows * 2.6) / 10).toFixed(1)
  const stdW = ((cols * 5.0) / 10).toFixed(1)
  const stdH = ((rows * 5.0) / 10).toFixed(1)
  const statLine1 = `${brand} ${kitLabel}色库  ·  画布 ${params.fullWidth}×${params.fullHeight}  ·  本图 ${totalBeads} 颗 / ${bomItems.length} 色`
  const statLine2 = `成品参考尺寸：2.6mm迷你豆 ${miniW}×${miniH}cm  |  5mm标准豆 ${stdW}×${stdH}cm`

  ctx.textAlign = 'right'
  ctx.fillStyle = '#4A3F37'
  ctx.font = '600 16px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.fillText(statLine1, marginX + contentW - 24, 58)

  ctx.fillStyle = '#7E7065'
  ctx.font = '400 14px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.fillText(statLine2, marginX + contentW - 24, 92)

  // 3. Grid Container Background
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(gridLeft, gridTop, gridPixelW, gridPixelH)

  // 4. Rulers (Top, Bottom, Left, Right) with bold, high-contrast 1, 2, 3... coordinates
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const rulerFontBase = Math.min(20, Math.max(13, Math.floor(cellSize * 0.42)))

  for (let lc = 0; lc < cols; lc++) {
    const globalCol = params.colStart + lc
    const colNum = globalCol + 1
    const colLabel = String(colNum)
    const cx = gridLeft + lc * cellSize
    const isOverlap = params.overlapCol !== undefined && globalCol === params.overlapCol
    const isMajor = colNum % 10 === 0
    const isFive = colNum % 5 === 0
    const rFont = colNum >= 100 ? Math.max(11, rulerFontBase - 2) : rulerFontBase

    // Top & Bottom ruler cells
    ctx.fillStyle = isOverlap ? '#FDE7DC' : isMajor ? '#EAE0D2' : isFive ? '#F3ECE2' : '#FAF5EE'
    ctx.fillRect(cx, gridTop - rulerSize, cellSize, rulerSize)
    ctx.fillRect(cx, gridTop + gridPixelH, cellSize, rulerSize)

    ctx.strokeStyle = '#D5C7B6'
    ctx.lineWidth = 1
    ctx.strokeRect(cx, gridTop - rulerSize, cellSize, rulerSize)
    ctx.strokeRect(cx, gridTop + gridPixelH, cellSize, rulerSize)

    ctx.fillStyle = isOverlap ? '#C84B28' : isMajor ? '#1D1510' : isFive ? '#332820' : '#4A3E34'
    ctx.font = `${isMajor || isOverlap ? '800' : isFive ? '700' : '600'} ${rFont}px "JetBrains Mono", "Consolas", monospace`
    ctx.fillText(colLabel, cx + cellSize / 2, gridTop - rulerSize / 2 + 0.5)
    ctx.fillText(colLabel, cx + cellSize / 2, gridTop + gridPixelH + rulerSize / 2 + 0.5)
  }

  for (let lr = 0; lr < rows; lr++) {
    const globalRow = params.rowStart + lr
    const rowNum = globalRow + 1
    const rowLabel = String(rowNum)
    const cy = gridTop + lr * cellSize
    const isOverlap = params.overlapRow !== undefined && globalRow === params.overlapRow
    const isMajor = rowNum % 10 === 0
    const isFive = rowNum % 5 === 0
    const rFont = rowNum >= 100 ? Math.max(11, rulerFontBase - 2) : rulerFontBase

    ctx.fillStyle = isOverlap ? '#FDE7DC' : isMajor ? '#EAE0D2' : isFive ? '#F3ECE2' : '#FAF5EE'
    ctx.fillRect(gridLeft - rulerSize, cy, rulerSize, cellSize)
    ctx.fillRect(gridLeft + gridPixelW, cy, rulerSize, cellSize)

    ctx.strokeStyle = '#D5C7B6'
    ctx.lineWidth = 1
    ctx.strokeRect(gridLeft - rulerSize, cy, rulerSize, cellSize)
    ctx.strokeRect(gridLeft + gridPixelW, cy, rulerSize, cellSize)

    ctx.fillStyle = isOverlap ? '#C84B28' : isMajor ? '#1D1510' : isFive ? '#332820' : '#4A3E34'
    ctx.font = `${isMajor || isOverlap ? '800' : isFive ? '700' : '600'} ${rFont}px "JetBrains Mono", "Consolas", monospace`
    ctx.fillText(rowLabel, gridLeft - rulerSize / 2, cy + cellSize / 2 + 0.5)
    ctx.fillText(rowLabel, gridLeft + gridPixelW + rulerSize / 2, cy + cellSize / 2 + 0.5)
  }

  // Ruler corner boxes + crisp outer ruler border
  ctx.fillStyle = '#E6DACB'
  ctx.fillRect(gridLeft - rulerSize, gridTop - rulerSize, rulerSize, rulerSize)
  ctx.fillRect(gridLeft + gridPixelW, gridTop - rulerSize, rulerSize, rulerSize)
  ctx.fillRect(gridLeft - rulerSize, gridTop + gridPixelH, rulerSize, rulerSize)
  ctx.fillRect(gridLeft + gridPixelW, gridTop + gridPixelH, rulerSize, rulerSize)
  ctx.strokeStyle = '#B9A996'
  ctx.lineWidth = 1.6
  ctx.strokeRect(
    gridLeft - rulerSize,
    gridTop - rulerSize,
    gridPixelW + rulerSize * 2,
    gridPixelH + rulerSize * 2
  )

  // 5. Render Bead Cells & Crisp Color Codes
  const codeFontSize = Math.max(9, Math.floor(cellSize * 0.28))
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (let lr = 0; lr < rows; lr++) {
    const globalRow = params.rowStart + lr
    const y = gridTop + lr * cellSize
    for (let lc = 0; lc < cols; lc++) {
      const globalCol = params.colStart + lc
      const x = gridLeft + lc * cellSize
      const code = params.grid[globalRow * params.fullWidth + globalCol]

      if (!code) {
        // Leave empty outer/background cells pure clean white grid without dots or color
        continue
      }

      const bead = getBeadByCode(code)
      if (!bead) continue

      if (params.renderStyle === 'bead') {
        drawMeltedBeadCell(ctx, x, y, cellSize, bead)
      } else if (bead.effectType === '透明') {
        drawTransparentBeadSheen(ctx, x, y, cellSize)
      } else {
        ctx.fillStyle = bead.hex
        ctx.fillRect(x, y, cellSize, cellSize)
      }

      if (params.showCodes) {
        const displayCode = formatBrandCode(code, brand)
        const fontSize = displayCode.length >= 4 ? Math.max(8, codeFontSize - 2) : codeFontSize
        ctx.font = `700 ${fontSize}px "JetBrains Mono", "Consolas", "Segoe UI", sans-serif`
        ctx.fillStyle = bead.textColor
        ctx.fillText(displayCode, x + cellSize / 2, y + cellSize / 2 + 0.5)
      }
    }
  }

  // 6. Grid Lines: 1-cell, 5-cell minor, 10-cell major, and pegboard red dashed split lines
  // 1-cell fine lines
  ctx.strokeStyle = 'rgba(72, 60, 50, 0.22)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let lc = 0; lc <= cols; lc++) {
    const x = gridLeft + lc * cellSize + 0.5
    ctx.moveTo(x, gridTop)
    ctx.lineTo(x, gridTop + gridPixelH)
  }
  for (let lr = 0; lr <= rows; lr++) {
    const y = gridTop + lr * cellSize + 0.5
    ctx.moveTo(gridLeft, y)
    ctx.lineTo(gridLeft + gridPixelW, y)
  }
  ctx.stroke()

  // 5-cell sub-major lines
  ctx.strokeStyle = 'rgba(56, 45, 36, 0.45)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  for (let lc = 0; lc <= cols; lc++) {
    const globalBoundary = params.colStart + lc
    if (globalBoundary > 0 && globalBoundary % 5 === 0 && globalBoundary % 10 !== 0) {
      const x = gridLeft + lc * cellSize
      ctx.moveTo(x, gridTop)
      ctx.lineTo(x, gridTop + gridPixelH)
    }
  }
  for (let lr = 0; lr <= rows; lr++) {
    const globalBoundary = params.rowStart + lr
    if (globalBoundary > 0 && globalBoundary % 5 === 0 && globalBoundary % 10 !== 0) {
      const y = gridTop + lr * cellSize
      ctx.moveTo(gridLeft, y)
      ctx.lineTo(gridLeft + gridPixelW, y)
    }
  }
  ctx.stroke()

  // 10-cell major lines
  ctx.strokeStyle = 'rgba(30, 22, 18, 0.82)'
  ctx.lineWidth = 2.2
  ctx.beginPath()
  for (let lc = 0; lc <= cols; lc++) {
    const globalBoundary = params.colStart + lc
    if (globalBoundary > 0 && globalBoundary % 10 === 0) {
      const x = gridLeft + lc * cellSize
      ctx.moveTo(x, gridTop)
      ctx.lineTo(x, gridTop + gridPixelH)
    }
  }
  for (let lr = 0; lr <= rows; lr++) {
    const globalBoundary = params.rowStart + lr
    if (globalBoundary > 0 && globalBoundary % 10 === 0) {
      const y = gridTop + lr * cellSize
      ctx.moveTo(gridLeft, y)
      ctx.lineTo(gridLeft + gridPixelW, y)
    }
  }
  ctx.stroke()

  // Pegboard split red dashed lines (optional; disabled for clean unsplit single-sheet export)
  if (params.showPegboardLines) {
    ctx.save()
    ctx.strokeStyle = '#DC2626'
    ctx.lineWidth = 3
    ctx.setLineDash([10, 6])
    ctx.beginPath()
    for (let lc = 1; lc < cols; lc++) {
      const globalBoundary = params.colStart + lc
      if (globalBoundary % params.pegboardSize === 0) {
        const x = gridLeft + lc * cellSize
        ctx.moveTo(x, gridTop - rulerSize)
        ctx.lineTo(x, gridTop + gridPixelH + rulerSize)
      }
    }
    for (let lr = 1; lr < rows; lr++) {
      const globalBoundary = params.rowStart + lr
      if (globalBoundary % params.pegboardSize === 0) {
        const y = gridTop + lr * cellSize
        ctx.moveTo(gridLeft - rulerSize, y)
        ctx.lineTo(gridLeft + gridPixelW + rulerSize, y)
      }
    }
    ctx.stroke()
    ctx.restore()
  }

  // Outer bold frame around grid
  ctx.strokeStyle = '#2B221C'
  ctx.lineWidth = 2.5
  ctx.strokeRect(gridLeft, gridTop, gridPixelW, gridPixelH)

  // 6.5 Optional Watermark Overlay over the blueprint grid
  drawWatermarkOnRect(
    ctx,
    gridLeft,
    gridTop,
    gridPixelW,
    gridPixelH,
    params.watermark,
    Boolean(params.denseWatermark)
  )

  // 7. Bottom Compact Code-Only BOM Legend Table (or Protected Preview Notice when hideBomLegend is true)
  const legendTop = gridTop + gridPixelH + rulerSize + 32
  ctx.fillStyle = '#FFFDF9'
  ctx.fillRect(marginX, legendTop, contentW, legendSectionH)
  ctx.strokeStyle = '#E5DACB'
  ctx.lineWidth = 1.5
  ctx.strokeRect(marginX, legendTop, contentW, legendSectionH)

  if (params.hideBomLegend) {
    ctx.fillStyle = '#C85A34'
    ctx.font = '700 18px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      `客户效果确认预览图 · 共 ${bomItems.length} 种色号 / 总计 ${totalBeads} 颗豆`,
      marginX + contentW / 2,
      legendTop + 30
    )
    ctx.fillStyle = '#7E7065'
    ctx.font = '500 14px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
    ctx.fillText(
      '本图仅作构图与配色效果确认（已隐藏格内色号与色号表），确认满意后发送高清无水印完整图纸',
      marginX + contentW / 2,
      legendTop + 60
    )
  } else {
    ctx.fillStyle = '#2E251F'
    ctx.font = '700 18px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      params.isTile
        ? `本分块色号统计（共 ${bomItems.length} 色 · ${totalBeads} 颗，含接缝参考行/列）`
        : `色号用量统计（共 ${bomItems.length} 色 · 总计 ${totalBeads} 颗）`,
      marginX + 20,
      legendTop + 26
    )

    if (bomItems.length === 0) {
      ctx.fillStyle = '#8A7E74'
      ctx.font = '400 15px "PingFang SC", "Microsoft YaHei", sans-serif'
      ctx.fillText('当前图纸区域暂无拼豆像素。', marginX + 20, legendTop + 56)
    } else {
      const startY = legendTop + legendHeaderH + 4
      for (let i = 0; i < bomItems.length; i++) {
        const item = bomItems[i]
        const colIdx = i % legendCols
        const rowIdx = Math.floor(i / legendCols)
        const cardX = marginX + 16 + colIdx * (legendCardW + legendGap)
        const cardY = startY + rowIdx * (legendRowH + legendGap)

        // Compact Card background
        ctx.fillStyle = '#FAF6F0'
        ctx.fillRect(cardX, cardY, legendCardW, legendRowH)
        ctx.strokeStyle = '#E4D9CA'
        ctx.lineWidth = 1
        ctx.strokeRect(cardX, cardY, legendCardW, legendRowH)

        // Color swatch box
        const sw = 26
        const sh = 26
        const sx = cardX + 7
        const sy = cardY + (legendRowH - sh) / 2
        if (item.color.effectType === '透明') {
          drawTransparentBeadSheen(ctx, sx, sy, sw)
        } else {
          ctx.fillStyle = item.color.hex
          ctx.fillRect(sx, sy, sw, sh)
        }
        ctx.strokeStyle = 'rgba(0,0,0,0.22)'
        ctx.strokeRect(sx, sy, sw, sh)

        // Bold Bead Code only (no Chinese color name or hex clutter)
        const displayCode = formatBrandCode(item.color.code, brand)
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#2B221C'
        ctx.font = '800 15px "JetBrains Mono", "Consolas", "Segoe UI", sans-serif'
        ctx.fillText(displayCode, sx + sw + 9, cardY + legendRowH / 2 + 0.5)

        // Exact Count on right
        ctx.textAlign = 'right'
        ctx.fillStyle = '#C85A34'
        ctx.font = '700 14px "JetBrains Mono", "Consolas", sans-serif'
        ctx.fillText(`×${item.count}`, cardX + legendCardW - 9, cardY + legendRowH / 2 + 0.5)
      }
    }
  }

  // Footer (Clean Delivery vs Branded Creator Signature)
  ctx.fillStyle = '#85776A'
  ctx.font = '600 13px "PingFang SC", "Microsoft YaHei", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (params.cleanDeliveryFooter) {
    ctx.fillText(
      `高清无水印完整交付图纸  ·  ${brand} ${kitLabel}色标准  ·  共 ${totalBeads} 颗 / ${bomItems.length} 色`,
      canvasW / 2,
      canvasH - 28
    )
  } else {
    const creatorSig = params.watermark?.text?.trim()
    ctx.fillText(
      creatorSig
        ? `${creatorSig}  ·  原创拼豆图纸（仅限手工参考，禁止搬运商用）  ·  ${new Date().toLocaleDateString('zh-CN')}`
        : `拼豆像素图纸工作台  ·  高清制作图纸（仅限手工参考）  ·  ${new Date().toLocaleDateString('zh-CN')}`,
      canvasW / 2,
      canvasH - 28
    )
  }

  return canvas
}

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('PNG 导出失败：浏览器无法编码当前离屏画布。'))
    }, 'image/png')
  })
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

/**
 * Exports full ultra-HD single-sheet blueprint PNG (unsplit).
 */
export async function exportFullBlueprintPng(
  config: BlueprintExportConfig
): Promise<ExportedPngResult> {
  const showSplitLines = config.showPegboardLines ?? false
  const effectiveGrid = resolveExportGrid(
    config.grid,
    config.width,
    config.height,
    config.mirrorH,
    config.mirrorV
  )
  const mirrorTag = getMirrorLabel(config.mirrorH, config.mirrorV)
  const mirrorSuffix = getMirrorSuffix(config.mirrorH, config.mirrorV)
  const brand = config.brandSystem ?? 'MARD'
  const kitLabel = config.paletteKit ?? config.paletteSeries

  const canvas = renderBlueprintCanvas({
    title: `${config.title}${config.mirrorH || config.mirrorV ? ' (镜像版)' : ''}`,
    subtitle:
      (showSplitLines
        ? '完整高清拼豆制作图纸 · 含双向坐标尺、10格基准线、拼板分界红线与色号统计'
        : '完整高清拼豆制作图纸（不分板整图）· 含双向坐标尺、10格基准线与色号统计') + mirrorTag,
    fullWidth: config.width,
    fullHeight: config.height,
    grid: effectiveGrid,
    paletteSeries: config.paletteSeries,
    paletteKit: config.paletteKit,
    brandSystem: brand,
    renderStyle: config.renderStyle,
    showCodes: config.showCodes,
    pegboardSize: config.pegboardSize,
    showPegboardLines: showSplitLines,
    watermark: config.watermark,
    colStart: 0,
    colEnd: config.width - 1,
    rowStart: 0,
    rowEnd: config.height - 1,
    isTile: false
  })
  const blob = await canvasToPngBlob(canvas)
  const safeName = sanitizeFilename(config.title)
  const filename = `${safeName}_${config.width}x${config.height}_${brand}${kitLabel}${mirrorSuffix}.png`
  triggerBlobDownload(blob, filename)
  return { blob, filename, width: canvas.width, height: canvas.height }
}

/**
 * Exports an anti-free-rider Client Preview PNG (闲鱼防白嫖客户预览图):
 * - Melted bead simulation (真实烫豆)
 * - ZERO bead codes inside cells & ZERO bottom BOM color table (prevents free-riding!)
 * - High-opacity dense diagonal protective watermark
 */
export async function exportClientPreviewPng(
  config: BlueprintExportConfig
): Promise<ExportedPngResult> {
  const effectiveGrid = resolveExportGrid(
    config.grid,
    config.width,
    config.height,
    config.mirrorH,
    config.mirrorV
  )
  const brand = config.brandSystem ?? 'MARD'
  const baseTag = config.watermark?.text?.trim()
  const previewWatermark: WatermarkOptions = {
    enabled: true,
    text: baseTag ? `${baseTag} · 效果预览 禁搬运` : '效果预览 · 仅供确认 禁搬运',
    mode: 'tile',
    opacity: 0.28,
    size: 'md'
  }

  const canvas = renderBlueprintCanvas({
    title: `${config.title}（客户效果预览图）`,
    subtitle: '真实烫豆成品模拟预览 · 已隐藏色号，确认效果满意后发送高清无水印完整图纸',
    fullWidth: config.width,
    fullHeight: config.height,
    grid: effectiveGrid,
    paletteSeries: config.paletteSeries,
    paletteKit: config.paletteKit,
    brandSystem: brand,
    renderStyle: 'bead',
    showCodes: false,
    pegboardSize: config.pegboardSize,
    showPegboardLines: false,
    watermark: previewWatermark,
    colStart: 0,
    colEnd: config.width - 1,
    rowStart: 0,
    rowEnd: config.height - 1,
    isTile: false,
    hideBomLegend: true,
    denseWatermark: true
  })

  const blob = await canvasToPngBlob(canvas)
  const safeName = sanitizeFilename(config.title)
  const filename = `${safeName}_客户预览图_${config.width}x${config.height}.png`
  triggerBlobDownload(blob, filename)
  return { blob, filename, width: canvas.width, height: canvas.height }
}

/**
 * Exports a Clean Watermark-Free Buyer Delivery PNG (闲鱼/定制交付无水印图):
 * - Forces watermark OFF without altering user's saved Xiaohongshu watermark preferences
 * - Crisp sharp bead codes + 4-sided coordinates + full bottom BOM legend
 * - Clean buyer-friendly footer without creator anti-theft text
 */
export async function exportCleanDeliveryPng(
  config: BlueprintExportConfig
): Promise<ExportedPngResult> {
  const effectiveGrid = resolveExportGrid(
    config.grid,
    config.width,
    config.height,
    config.mirrorH,
    config.mirrorV
  )
  const mirrorTag = getMirrorLabel(config.mirrorH, config.mirrorV)
  const mirrorSuffix = getMirrorSuffix(config.mirrorH, config.mirrorV)
  const brand = config.brandSystem ?? 'MARD'
  const kitLabel = config.paletteKit ?? config.paletteSeries

  const canvas = renderBlueprintCanvas({
    title: `${config.title}${config.mirrorH || config.mirrorV ? ' (镜像版)' : ''}`,
    subtitle: `高清无水印完整制作图纸 · 含四边坐标尺、10格基准线与精确色号清单${mirrorTag}`,
    fullWidth: config.width,
    fullHeight: config.height,
    grid: effectiveGrid,
    paletteSeries: config.paletteSeries,
    paletteKit: config.paletteKit,
    brandSystem: brand,
    renderStyle: config.renderStyle,
    showCodes: true,
    pegboardSize: config.pegboardSize,
    showPegboardLines: config.showPegboardLines ?? false,
    watermark: { enabled: false, text: '', mode: 'tile', opacity: 0, size: 'sm' },
    colStart: 0,
    colEnd: config.width - 1,
    rowStart: 0,
    rowEnd: config.height - 1,
    isTile: false,
    cleanDeliveryFooter: true
  })

  const blob = await canvasToPngBlob(canvas)
  const safeName = sanitizeFilename(config.title)
  const filename = `${safeName}_无水印交付_${config.width}x${config.height}_${brand}${kitLabel}${mirrorSuffix}.png`
  triggerBlobDownload(blob, filename)
  return { blob, filename, width: canvas.width, height: canvas.height }
}

/**
 * Exports a Xiaohongshu Share Edition PNG (小红书分享版):
 * - Automatically enforces a tasteful light diagonal watermark (12% opacity, small text)
 *   + creator footer (using user's custom nickname or neutral anti-theft notice), preventing accidental naked-image leaks even if
 *   watermark was previously turned off.
 */
export async function exportXhsSharePng(
  config: BlueprintExportConfig
): Promise<ExportedPngResult> {
  const effectiveGrid = resolveExportGrid(
    config.grid,
    config.width,
    config.height,
    config.mirrorH,
    config.mirrorV
  )
  const mirrorTag = getMirrorLabel(config.mirrorH, config.mirrorV)
  const mirrorSuffix = getMirrorSuffix(config.mirrorH, config.mirrorV)
  const brand = config.brandSystem ?? 'MARD'
  const kitLabel = config.paletteKit ?? config.paletteSeries
  const creatorText = config.watermark?.text?.trim() || '原创拼豆图纸 · 禁搬运'
  const lightWatermark: WatermarkOptions = {
    enabled: true,
    text: creatorText,
    mode: 'tile',
    opacity: 0.12,
    size: 'sm'
  }

  const canvas = renderBlueprintCanvas({
    title: `${config.title}${config.mirrorH || config.mirrorV ? ' (镜像版)' : ''}`,
    subtitle: `完整高清拼豆制作图纸（小红书分享版）· 含四边坐标尺、10格基准线与精确色号清单${mirrorTag}`,
    fullWidth: config.width,
    fullHeight: config.height,
    grid: effectiveGrid,
    paletteSeries: config.paletteSeries,
    paletteKit: config.paletteKit,
    brandSystem: brand,
    renderStyle: config.renderStyle,
    showCodes: true,
    pegboardSize: config.pegboardSize,
    showPegboardLines: config.showPegboardLines ?? false,
    watermark: lightWatermark,
    colStart: 0,
    colEnd: config.width - 1,
    rowStart: 0,
    rowEnd: config.height - 1,
    isTile: false
  })

  const blob = await canvasToPngBlob(canvas)
  const safeName = sanitizeFilename(config.title)
  const filename = `${safeName}_小红书分享_${config.width}x${config.height}_${brand}${kitLabel}${mirrorSuffix}.png`
  triggerBlobDownload(blob, filename)
  return { blob, filename, width: canvas.width, height: canvas.height }
}

/**
 * Renders a single tile canvas (also reusable for preview thumbnails in ExportModal).
 */
export function renderTileBlueprintCanvas(
  config: BlueprintExportConfig,
  tile: TileSpec
): HTMLCanvasElement {
  const effectiveGrid = resolveExportGrid(
    config.grid,
    config.width,
    config.height,
    config.mirrorH,
    config.mirrorV
  )
  const mirrorTag = getMirrorLabel(config.mirrorH, config.mirrorV)
  const overlapNotes: string[] = []
  if (tile.overlapCol !== undefined) overlapNotes.push(`含接缝参考列 ${tile.overlapCol + 1}`)
  if (tile.overlapRow !== undefined) overlapNotes.push(`含接缝参考行 ${tile.overlapRow + 1}`)
  const seamText =
    overlapNotes.length > 0
      ? ` · 红虚线标出物理拼板接缝（${overlapNotes.join(' / ')}）`
      : ' · 起始基准拼板'

  return renderBlueprintCanvas({
    title: `${config.title}${config.mirrorH || config.mirrorV ? ' (镜像版)' : ''} · 分块 ${tile.id}`,
    subtitle: `${tile.label}${seamText}${mirrorTag}`,
    fullWidth: config.width,
    fullHeight: config.height,
    grid: effectiveGrid,
    paletteSeries: config.paletteSeries,
    paletteKit: config.paletteKit,
    brandSystem: config.brandSystem ?? 'MARD',
    renderStyle: config.renderStyle,
    showCodes: config.showCodes,
    pegboardSize: config.pegboardSize,
    showPegboardLines: true,
    watermark: config.watermark,
    colStart: tile.colStart,
    colEnd: tile.colEnd,
    rowStart: tile.rowStart,
    rowEnd: tile.rowEnd,
    overlapCol: tile.overlapCol,
    overlapRow: tile.overlapRow,
    isTile: true
  })
}

export async function exportSingleTilePng(
  config: BlueprintExportConfig,
  tile: TileSpec
): Promise<ExportedPngResult> {
  const canvas = renderTileBlueprintCanvas(config, tile)
  const blob = await canvasToPngBlob(canvas)
  const mirrorSuffix = getMirrorSuffix(config.mirrorH, config.mirrorV)
  const filename = mirrorSuffix
    ? tile.filename.replace(/\.png$/i, `${mirrorSuffix}.png`)
    : tile.filename
  triggerBlobDownload(blob, filename)
  return { blob, filename, width: canvas.width, height: canvas.height }
}

/**
 * Packages all multi-board tiles into a single downloadable .zip archive.
 * When includeFullMerged is true, also includes the full merged blueprint PNG inside the zip.
 */
export async function exportAllTilesAsZip(
  config: BlueprintExportConfig,
  tiles: readonly TileSpec[],
  includeFullMerged = false
): Promise<void> {
  const entries: ZipFileEntry[] = []
  const safeName = sanitizeFilename(config.title)
  const mirrorSuffix = getMirrorSuffix(config.mirrorH, config.mirrorV)
  const mirrorTag = getMirrorLabel(config.mirrorH, config.mirrorV)
  const effectiveGrid = resolveExportGrid(
    config.grid,
    config.width,
    config.height,
    config.mirrorH,
    config.mirrorV
  )

  if (includeFullMerged) {
    const fullCanvas = renderBlueprintCanvas({
      title: `${config.title}${config.mirrorH || config.mirrorV ? ' (镜像版)' : ''}`,
      subtitle: `完整高清拼豆制作图纸（合图总览）· 含双向坐标尺、10格基准线与色号统计${mirrorTag}`,
      fullWidth: config.width,
      fullHeight: config.height,
      grid: effectiveGrid,
      paletteSeries: config.paletteSeries,
      paletteKit: config.paletteKit,
      brandSystem: config.brandSystem ?? 'MARD',
      renderStyle: config.renderStyle,
      showCodes: config.showCodes,
      pegboardSize: config.pegboardSize,
      showPegboardLines: config.showPegboardLines ?? false,
      watermark: config.watermark,
      colStart: 0,
      colEnd: config.width - 1,
      rowStart: 0,
      rowEnd: config.height - 1,
      isTile: false
    })
    const fullBlob = await canvasToPngBlob(fullCanvas)
    entries.push({
      name: `${safeName}_00_完整合图_${config.width}x${config.height}${mirrorSuffix}.png`,
      data: new Uint8Array(await fullBlob.arrayBuffer())
    })
  }

  for (const tile of tiles) {
    const canvas = renderTileBlueprintCanvas(config, tile)
    const blob = await canvasToPngBlob(canvas)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const tileName = mirrorSuffix
      ? tile.filename.replace(/\.png$/i, `${mirrorSuffix}.png`)
      : tile.filename
    entries.push({ name: tileName, data: bytes })
  }
  const zipBlob = buildZipBlob(entries)
  const suffix = includeFullMerged
    ? `全套图纸_含合图+${tiles.length}分板${mirrorSuffix}.zip`
    : `分板图纸_${tiles.length}张${mirrorSuffix}.zip`
  triggerBlobDownload(zipBlob, `${safeName}_${config.width}x${config.height}_${suffix}`)
}

/**
 * Exports pure pixel art PNG (transparent background for empty cells).
 */
export async function exportPurePixelPng(
  title: string,
  width: number,
  height: number,
  grid: ReadonlyArray<string | null>,
  pixelScale = 12,
  mirrorH = false,
  mirrorV = false
): Promise<ExportedPngResult | null> {
  const effectiveGrid = resolveExportGrid(grid, width, height, mirrorH, mirrorV)
  const scale = Math.max(1, Math.min(32, Math.round(pixelScale)))
  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.clearRect(0, 0, canvas.width, canvas.height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const code = effectiveGrid[y * width + x]
      if (!code) continue
      const bead = getBeadByCode(code)
      if (!bead) continue
      ctx.fillStyle = bead.hex
      ctx.fillRect(x * scale, y * scale, scale, scale)
    }
  }

  const blob = await canvasToPngBlob(canvas)
  const safeName = sanitizeFilename(title)
  const mirrorSuffix = getMirrorSuffix(mirrorH, mirrorV)
  const filename = `${safeName}_pixel_${width}x${height}_${scale}x${mirrorSuffix}.png`
  triggerBlobDownload(blob, filename)
  return { blob, filename, width: canvas.width, height: canvas.height }
}
