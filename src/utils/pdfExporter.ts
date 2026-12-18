import type {
  BeadColor,
  BrandSystem,
  PaletteKit,
  PaletteSeries,
  RenderStyle
} from '../types/bead'
import { compareBeadCodes, getBeadByCode } from '../data/beadPalette'
import { formatBrandCode } from '../data/brandMapping'
import {
  drawMeltedBeadCell,
  drawTransparentBeadSheen,
  sanitizeFilename,
  triggerBlobDownload
} from './blueprintExporter'

export type PdfPrintMode = 'standard' | 'actual-5mm'

export interface A4PdfExportConfig {
  title: string
  width: number
  height: number
  grid: ReadonlyArray<string | null>
  paletteSeries: PaletteSeries
  paletteKit?: PaletteKit
  brandSystem?: BrandSystem
  renderStyle: RenderStyle
  showCodes: boolean
  mode: PdfPrintMode
  mirrorH?: boolean
  mirrorV?: boolean
  creatorTag?: string
}

// Standard ISO A4 geometry: 210mm x 297mm = 595.276pt x 841.890pt
const A4_MM_W = 210
const A4_MM_H = 297
const A4_PT_W = 595.28
const A4_PT_H = 841.89
// 200 DPI offscreen canvas -> ultra-crisp print quality while staying fast on mobile Safari/Chrome
const PRINT_DPI = 200
const PX_PER_MM = PRINT_DPI / 25.4 // 7.87401575 px/mm
const PAGE_PX_W = Math.round(A4_MM_W * PX_PER_MM) // 1654 px
const PAGE_PX_H = Math.round(A4_MM_H * PX_PER_MM) // 2339 px

const encoder = new TextEncoder()

function resolveGrid(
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

function collectFullBom(
  grid: ReadonlyArray<string | null>
): { items: Array<{ color: BeadColor; count: number }>; totalBeads: number } {
  const map = new Map<string, number>()
  let totalBeads = 0
  for (let i = 0; i < grid.length; i++) {
    const c = grid[i]
    if (!c) continue
    map.set(c, (map.get(c) ?? 0) + 1)
    totalBeads++
  }
  const items: Array<{ color: BeadColor; count: number }> = []
  for (const [code, count] of map.entries()) {
    const color = getBeadByCode(code)
    if (color) items.push({ color, count })
  }
  items.sort((a, b) => b.count - a.count || compareBeadCodes(a.color.code, b.color.code))
  return { items, totalBeads }
}

/**
 * Splits a 1D range [0..total-1] into pages of at most `maxPerPage` cells,
 * sharing 1 boundary overlap cell between consecutive pages so paper sheets align effortlessly.
 */
function splitAxisForA4(
  total: number,
  maxPerPage: number
): Array<{ start: number; end: number; overlapIdx?: number }> {
  if (total <= maxPerPage) {
    return [{ start: 0, end: total - 1 }]
  }
  const chunks: Array<{ start: number; end: number; overlapIdx?: number }> = []
  let start = 0
  while (start < total) {
    const isFirst = chunks.length === 0
    const end = Math.min(total - 1, start + maxPerPage - 1)
    chunks.push({
      start,
      end,
      overlapIdx: isFirst ? undefined : start
    })
    if (end >= total - 1) break
    // Next page starts on `end` so the shared seam row/column appears on both adjacent sheets
    start = end
  }
  return chunks
}

function createA4PageCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas')
  canvas.width = PAGE_PX_W
  canvas.height = PAGE_PX_H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建 A4 打印离屏画布上下文。')
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, PAGE_PX_W, PAGE_PX_H)
  return { canvas, ctx }
}

function drawPageFooter(
  ctx: CanvasRenderingContext2D,
  pageNum: number,
  totalPages: number,
  creatorTag: string,
  extraTip: string
) {
  const marginX = Math.round(12 * PX_PER_MM)
  const y = PAGE_PX_H - Math.round(9 * PX_PER_MM)
  ctx.strokeStyle = '#DFD5C7'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(marginX, y - 16)
  ctx.lineTo(PAGE_PX_W - marginX, y - 16)
  ctx.stroke()

  ctx.fillStyle = '#7E7065'
  ctx.font = '500 21px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const leftLabel = creatorTag ? `${creatorTag} · ${extraTip}` : `拼豆像素图纸工作台 · ${extraTip}`
  ctx.fillText(leftLabel, marginX, y + 6)

  ctx.textAlign = 'right'
  ctx.font = '700 22px "JetBrains Mono", Consolas, monospace'
  ctx.fillStyle = '#3B2F27'
  ctx.fillText(`第 ${pageNum} / ${totalPages} 页 (A4)`, PAGE_PX_W - marginX, y + 6)
}

function drawOverviewAndBomPages(
  config: A4PdfExportConfig,
  effectiveGrid: ReadonlyArray<string | null>,
  bomItems: Array<{ color: BeadColor; count: number }>,
  totalBeads: number,
  gridPageCount: number
): HTMLCanvasElement[] {
  const brand: BrandSystem = config.brandSystem ?? 'MARD'
  const kitLabel = config.paletteKit ?? config.paletteSeries
  const marginX = Math.round(12 * PX_PER_MM)
  const contentW = PAGE_PX_W - marginX * 2

  const pages: HTMLCanvasElement[] = []
  const { canvas: p1, ctx } = createA4PageCanvas()
  pages.push(p1)

  // Header Banner
  const headY = Math.round(12 * PX_PER_MM)
  const headH = Math.round(28 * PX_PER_MM)
  ctx.fillStyle = '#FAF6F0'
  ctx.fillRect(marginX, headY, contentW, headH)
  ctx.strokeStyle = '#DFD3C3'
  ctx.lineWidth = 2
  ctx.strokeRect(marginX, headY, contentW, headH)

  ctx.fillStyle = '#D96F49'
  ctx.fillRect(marginX, headY, 12, headH)

  const titleText = `${config.title}${config.mirrorH || config.mirrorV ? ' (镜像版)' : ''}`
  ctx.fillStyle = '#2B211B'
  ctx.font = '800 44px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(titleText, marginX + 34, headY + 26)

  const modeBadge =
    config.mode === 'actual-5mm'
      ? 'A4 打印版 · 5mm 大豆 1:1 实寸垫板模式（可直接垫透明板下摆豆）'
      : 'A4 多页清晰打印版 · 含纸质勾选耗材单与接缝坐标图'
  ctx.fillStyle = '#6D5D51'
  ctx.font = '600 24px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.fillText(modeBadge, marginX + 34, headY + 88)

  const miniW = ((config.width * 2.6) / 10).toFixed(1)
  const miniH = ((config.height * 2.6) / 10).toFixed(1)
  const stdW = ((config.width * 5.0) / 10).toFixed(1)
  const stdH = ((config.height * 5.0) / 10).toFixed(1)
  ctx.fillStyle = '#4A3F37'
  ctx.font = '600 22px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.fillText(
    `${brand} ${kitLabel}色库  |  画布 ${config.width}×${config.height} 格  |  共 ${totalBeads} 颗 / ${bomItems.length} 色  |  2.6mm约 ${miniW}×${miniH}cm · 5mm约 ${stdW}×${stdH}cm`,
    marginX + 34,
    headY + 136
  )

  // Realistic Melted-Bead Full Preview Box
  const prevTop = headY + headH + Math.round(6 * PX_PER_MM)
  const prevH = Math.round(92 * PX_PER_MM)
  ctx.fillStyle = '#FFFDF9'
  ctx.fillRect(marginX, prevTop, contentW, prevH)
  ctx.strokeStyle = '#E5DACB'
  ctx.lineWidth = 1.8
  ctx.strokeRect(marginX, prevTop, contentW, prevH)

  const pad = 28
  const maxPW = contentW - pad * 2
  const maxPH = prevH - pad * 2
  const cellPx = Math.max(2, Math.min(20, Math.floor(Math.min(maxPW / config.width, maxPH / config.height))))
  const drawW = config.width * cellPx
  const drawH = config.height * cellPx
  const ox = Math.round(marginX + (contentW - drawW) / 2)
  const oy = Math.round(prevTop + (prevH - drawH) / 2)

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(ox - 4, oy - 4, drawW + 8, drawH + 8)
  ctx.strokeStyle = '#E0D6C8'
  ctx.strokeRect(ox - 4, oy - 4, drawW + 8, drawH + 8)

  for (let y = 0; y < config.height; y++) {
    for (let x = 0; x < config.width; x++) {
      const code = effectiveGrid[y * config.width + x]
      if (!code) continue
      const bead = getBeadByCode(code)
      if (!bead) continue
      if (cellPx >= 5) {
        drawMeltedBeadCell(ctx, ox + x * cellPx, oy + y * cellPx, cellPx, bead)
      } else {
        ctx.fillStyle = bead.effectType === '透明' ? '#E4F0F7' : bead.hex
        ctx.fillRect(ox + x * cellPx, oy + y * cellPx, cellPx, cellPx)
      }
    }
  }

  // Printable Checkbox BOM Checklist Table
  const bomTop = prevTop + prevH + Math.round(6 * PX_PER_MM)
  const bottomLimit = PAGE_PX_H - Math.round(18 * PX_PER_MM)
  const cols = 4
  const colGap = 18
  const rowGap = 14
  const rowH = 58
  const cardW = (contentW - colGap * (cols - 1)) / cols

  ctx.fillStyle = '#2B211B'
  ctx.font = '800 28px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(
    `纸质备豆打勾清单（共 ${bomItems.length} 色 · 总计 ${totalBeads} 颗 · 后续共 ${gridPageCount} 页网格图）`,
    marginX,
    bomTop + 20
  )

  let curCtx = ctx
  let curY = bomTop + 56
  let colIdx = 0

  for (let i = 0; i < bomItems.length; i++) {
    if (colIdx === 0 && curY + rowH > bottomLimit) {
      // Spill remaining BOM items onto a clean continuation A4 page so nothing clips
      const next = createA4PageCanvas()
      pages.push(next.canvas)
      curCtx = next.ctx
      curCtx.fillStyle = '#2B211B'
      curCtx.font = '800 30px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
      curCtx.textAlign = 'left'
      curCtx.textBaseline = 'middle'
      curCtx.fillText(`${titleText} · 备豆打勾清单（续页）`, marginX, Math.round(16 * PX_PER_MM))
      curY = Math.round(26 * PX_PER_MM)
    }

    const item = bomItems[i]
    const cx = marginX + colIdx * (cardW + colGap)

    curCtx.fillStyle = '#FAF6F0'
    curCtx.fillRect(cx, curY, cardW, rowH)
    curCtx.strokeStyle = '#DFD5C7'
    curCtx.lineWidth = 1.4
    curCtx.strokeRect(cx, curY, cardW, rowH)

    // Printable Checkbox Square (☐) for pen check-off
    const cbSize = 24
    const cbX = cx + 12
    const cbY = curY + (rowH - cbSize) / 2
    curCtx.fillStyle = '#FFFFFF'
    curCtx.fillRect(cbX, cbY, cbSize, cbSize)
    curCtx.strokeStyle = '#7A6B5E'
    curCtx.lineWidth = 2
    curCtx.strokeRect(cbX, cbY, cbSize, cbSize)

    // Color swatch
    const sw = 34
    const sx = cbX + cbSize + 12
    const sy = curY + (rowH - sw) / 2
    if (item.color.effectType === '透明') {
      drawTransparentBeadSheen(curCtx, sx, sy, sw)
    } else {
      curCtx.fillStyle = item.color.hex
      curCtx.fillRect(sx, sy, sw, sw)
    }
    curCtx.strokeStyle = 'rgba(0,0,0,0.28)'
    curCtx.lineWidth = 1.2
    curCtx.strokeRect(sx, sy, sw, sw)

    // Brand Bead Code
    const codeLabel = formatBrandCode(item.color.code, brand)
    curCtx.fillStyle = '#241B15'
    curCtx.font = '800 24px "JetBrains Mono", Consolas, monospace'
    curCtx.textAlign = 'left'
    curCtx.textBaseline = 'middle'
    curCtx.fillText(codeLabel, sx + sw + 12, curY + rowH / 2 + 1)

    // Count
    curCtx.fillStyle = '#C85A34'
    curCtx.font = '700 23px "JetBrains Mono", Consolas, monospace'
    curCtx.textAlign = 'right'
    curCtx.fillText(`×${item.count}`, cx + cardW - 14, curY + rowH / 2 + 1)

    colIdx++
    if (colIdx >= cols) {
      colIdx = 0
      curY += rowH + rowGap
    }
  }

  return pages
}

function drawGridPrintPage(params: {
  config: A4PdfExportConfig
  effectiveGrid: ReadonlyArray<string | null>
  colStart: number
  colEnd: number
  rowStart: number
  rowEnd: number
  overlapCol?: number
  overlapRow?: number
  tileId: string
  pageIndex: number
  totalPages: number
}): HTMLCanvasElement {
  const { canvas, ctx } = createA4PageCanvas()
  const { config, effectiveGrid } = params
  const brand: BrandSystem = config.brandSystem ?? 'MARD'
  const cols = params.colEnd - params.colStart + 1
  const rows = params.rowEnd - params.rowStart + 1

  const marginX = Math.round(11 * PX_PER_MM)
  const contentW = PAGE_PX_W - marginX * 2
  const headerTop = Math.round(10 * PX_PER_MM)
  const isActual5mm = config.mode === 'actual-5mm'

  // Top Header Strip
  ctx.fillStyle = '#2B211B'
  ctx.font = '800 30px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(
    `${config.title}  ·  分区 ${params.tileId}（列 ${params.colStart + 1}-${params.colEnd + 1} / 行 ${params.rowStart + 1}-${params.rowEnd + 1}）`,
    marginX,
    headerTop + 20
  )

  ctx.fillStyle = '#75665A'
  ctx.font = '600 20px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  const seamHint =
    params.overlapCol !== undefined || params.overlapRow !== undefined
      ? '  ·  橙色标尺列/行为与相邻页的重叠对齐参考线'
      : ''
  ctx.fillText(
    `${brand} 色号${isActual5mm ? ' · 5.0mm 1:1 实寸垫板（打印请选 100% 实际大小）' : ' · 高清放大打印页'}${seamHint}`,
    marginX,
    headerTop + 56
  )

  // Draw Exact 5.0cm (50mm) Physical Calibration Ruler in 1:1 Underlay Mode!
  if (isActual5mm) {
    const rulerW = 50 * PX_PER_MM // EXACT 50.0mm
    const rx = PAGE_PX_W - marginX - rulerW
    const ry = headerTop + 12
    const rh = 34
    ctx.fillStyle = '#FAF4EB'
    ctx.fillRect(rx, ry, rulerW, rh)
    ctx.strokeStyle = '#2B211B'
    ctx.lineWidth = 2
    ctx.strokeRect(rx, ry, rulerW, rh)

    ctx.fillStyle = '#2B211B'
    ctx.font = '700 16px "JetBrains Mono", Consolas, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    for (let cm = 0; cm <= 5; cm++) {
      const tx = rx + cm * 10 * PX_PER_MM
      ctx.beginPath()
      ctx.moveTo(tx, ry)
      ctx.lineTo(tx, ry + 14)
      ctx.stroke()
      ctx.fillText(cm === 5 ? '5cm' : String(cm), tx, ry + 15)
    }
  }

  // Compute exact cell size & grid placement
  const gridAreaTop = headerTop + (isActual5mm ? 96 : 86)
  const gridAreaBottom = PAGE_PX_H - Math.round(18 * PX_PER_MM)
  const rulerSize = isActual5mm ? Math.round(7.5 * PX_PER_MM) : Math.round(8.5 * PX_PER_MM)
  const availW = contentW - rulerSize * 2
  const availH = gridAreaBottom - gridAreaTop - rulerSize * 2

  // Exact floating-point 5.0mm cell width in actual-5mm mode, or maximum crisp fit in standard mode
  const cellSize = isActual5mm
    ? 5.0 * PX_PER_MM
    : Math.min(48, Math.floor(Math.min(availW / cols, availH / rows)))

  const gridW = cols * cellSize
  const gridH = rows * cellSize
  const gridLeft = Math.round(marginX + rulerSize + (availW - gridW) / 2)
  const gridTop = Math.round(gridAreaTop + rulerSize + (availH - gridH) / 2)

  // Rulers on all 4 sides
  const rFontBase = Math.max(13, Math.min(20, Math.floor(cellSize * 0.42)))
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (let lc = 0; lc < cols; lc++) {
    const gc = params.colStart + lc
    const num = gc + 1
    const x = gridLeft + lc * cellSize
    const isOverlap = params.overlapCol !== undefined && gc === params.overlapCol
    const isMajor = num % 10 === 0
    const isFive = num % 5 === 0

    ctx.fillStyle = isOverlap ? '#FDE7DC' : isMajor ? '#EAE0D2' : '#F8F4EE'
    ctx.fillRect(x, gridTop - rulerSize, cellSize, rulerSize)
    ctx.fillRect(x, gridTop + gridH, cellSize, rulerSize)
    ctx.strokeStyle = '#D5C7B6'
    ctx.lineWidth = 1
    ctx.strokeRect(x, gridTop - rulerSize, cellSize, rulerSize)
    ctx.strokeRect(x, gridTop + gridH, cellSize, rulerSize)

    const fSize = num >= 100 ? Math.max(11, rFontBase - 3) : rFontBase
    ctx.fillStyle = isOverlap ? '#C84B28' : isMajor ? '#1D1510' : isFive ? '#3B2F27' : '#5E5146'
    ctx.font = `${isMajor || isOverlap ? '800' : '600'} ${fSize}px "JetBrains Mono", Consolas, monospace`
    ctx.fillText(String(num), x + cellSize / 2, gridTop - rulerSize / 2 + 0.5)
    ctx.fillText(String(num), x + cellSize / 2, gridTop + gridH + rulerSize / 2 + 0.5)
  }

  for (let lr = 0; lr < rows; lr++) {
    const gr = params.rowStart + lr
    const num = gr + 1
    const y = gridTop + lr * cellSize
    const isOverlap = params.overlapRow !== undefined && gr === params.overlapRow
    const isMajor = num % 10 === 0
    const isFive = num % 5 === 0

    ctx.fillStyle = isOverlap ? '#FDE7DC' : isMajor ? '#EAE0D2' : '#F8F4EE'
    ctx.fillRect(gridLeft - rulerSize, y, rulerSize, cellSize)
    ctx.fillRect(gridLeft + gridW, y, rulerSize, cellSize)
    ctx.strokeStyle = '#D5C7B6'
    ctx.lineWidth = 1
    ctx.strokeRect(gridLeft - rulerSize, y, rulerSize, cellSize)
    ctx.strokeRect(gridLeft + gridW, y, rulerSize, cellSize)

    const fSize = num >= 100 ? Math.max(11, rFontBase - 3) : rFontBase
    ctx.fillStyle = isOverlap ? '#C84B28' : isMajor ? '#1D1510' : isFive ? '#3B2F27' : '#5E5146'
    ctx.font = `${isMajor || isOverlap ? '800' : '600'} ${fSize}px "JetBrains Mono", Consolas, monospace`
    ctx.fillText(String(num), gridLeft - rulerSize / 2, y + cellSize / 2 + 0.5)
    ctx.fillText(String(num), gridLeft + gridW + rulerSize / 2, y + cellSize / 2 + 0.5)
  }

  // Ruler corners
  ctx.fillStyle = '#E6DACB'
  ctx.fillRect(gridLeft - rulerSize, gridTop - rulerSize, rulerSize, rulerSize)
  ctx.fillRect(gridLeft + gridW, gridTop - rulerSize, rulerSize, rulerSize)
  ctx.fillRect(gridLeft - rulerSize, gridTop + gridH, rulerSize, rulerSize)
  ctx.fillRect(gridLeft + gridW, gridTop + gridH, rulerSize, rulerSize)

  // Bead cells & crisp codes
  const codeFontBase = Math.max(9, Math.floor(cellSize * 0.29))
  for (let lr = 0; lr < rows; lr++) {
    const gr = params.rowStart + lr
    const y = gridTop + lr * cellSize
    for (let lc = 0; lc < cols; lc++) {
      const gc = params.colStart + lc
      const x = gridLeft + lc * cellSize
      const code = effectiveGrid[gr * config.width + gc]
      if (!code) continue
      const bead = getBeadByCode(code)
      if (!bead) continue

      if (config.renderStyle === 'bead') {
        drawMeltedBeadCell(ctx, x, y, cellSize, bead)
      } else if (bead.effectType === '透明') {
        drawTransparentBeadSheen(ctx, x, y, cellSize)
      } else {
        ctx.fillStyle = bead.hex
        ctx.fillRect(x, y, cellSize, cellSize)
      }

      if (config.showCodes) {
        const display = formatBrandCode(code, brand)
        const fSize = display.length >= 4 ? Math.max(8, codeFontBase - 2) : codeFontBase
        ctx.font = `700 ${fSize}px "JetBrains Mono", Consolas, sans-serif`
        ctx.fillStyle = bead.textColor
        ctx.fillText(display, x + cellSize / 2, y + cellSize / 2 + 0.5)
      }
    }
  }

  // Fine 1-cell grid
  ctx.strokeStyle = 'rgba(72, 60, 50, 0.28)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let lc = 0; lc <= cols; lc++) {
    const x = gridLeft + lc * cellSize
    ctx.moveTo(x, gridTop)
    ctx.lineTo(x, gridTop + gridH)
  }
  for (let lr = 0; lr <= rows; lr++) {
    const y = gridTop + lr * cellSize
    ctx.moveTo(gridLeft, y)
    ctx.lineTo(gridLeft + gridW, y)
  }
  ctx.stroke()

  // 5-cell sub-major lines
  ctx.strokeStyle = 'rgba(56, 45, 36, 0.5)'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  for (let lc = 0; lc <= cols; lc++) {
    const gb = params.colStart + lc
    if (gb > 0 && gb % 5 === 0 && gb % 10 !== 0) {
      const x = gridLeft + lc * cellSize
      ctx.moveTo(x, gridTop)
      ctx.lineTo(x, gridTop + gridH)
    }
  }
  for (let lr = 0; lr <= rows; lr++) {
    const gb = params.rowStart + lr
    if (gb > 0 && gb % 5 === 0 && gb % 10 !== 0) {
      const y = gridTop + lr * cellSize
      ctx.moveTo(gridLeft, y)
      ctx.lineTo(gridLeft + gridW, y)
    }
  }
  ctx.stroke()

  // 10-cell major lines
  ctx.strokeStyle = 'rgba(28, 20, 16, 0.88)'
  ctx.lineWidth = 2.4
  ctx.beginPath()
  for (let lc = 0; lc <= cols; lc++) {
    const gb = params.colStart + lc
    if (gb > 0 && gb % 10 === 0) {
      const x = gridLeft + lc * cellSize
      ctx.moveTo(x, gridTop)
      ctx.lineTo(x, gridTop + gridH)
    }
  }
  for (let lr = 0; lr <= rows; lr++) {
    const gb = params.rowStart + lr
    if (gb > 0 && gb % 10 === 0) {
      const y = gridTop + lr * cellSize
      ctx.moveTo(gridLeft, y)
      ctx.lineTo(gridLeft + gridW, y)
    }
  }
  ctx.stroke()

  // Crisp outer frame
  ctx.strokeStyle = '#2B211B'
  ctx.lineWidth = 2.4
  ctx.strokeRect(gridLeft, gridTop, gridW, gridH)

  drawPageFooter(
    ctx,
    params.pageIndex,
    params.totalPages,
    config.creatorTag?.trim() ?? '',
    isActual5mm ? '5mm 1:1 实寸垫板页（打印请选 100% 实际大小）' : 'A4 多页清晰图纸'
  )

  return canvas
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement, quality = 0.92): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('无法编码 PDF 页面图像'))),
      'image/jpeg',
      quality
    )
  })
  return new Uint8Array(await blob.arrayBuffer())
}

/**
 * Pure TypeScript standards-compliant PDF 1.4 multi-page A4 document builder.
 * Embeds each high-DPI A4 page JPEG via /Filter /DCTDecode with exact A4 MediaBox [0 0 595.28 841.89].
 */
export function buildA4PdfFromJpegPages(
  pages: ReadonlyArray<{ jpeg: Uint8Array; width: number; height: number }>
): Blob {
  const parts: BlobPart[] = []
  let byteOffset = 0

  const pushStr = (s: string) => {
    const bytes = encoder.encode(s)
    parts.push(bytes as unknown as BlobPart)
    byteOffset += bytes.length
  }
  const pushBytes = (b: Uint8Array) => {
    parts.push(b as unknown as BlobPart)
    byteOffset += b.length
  }

  // Binary comment header ensures all PDF readers treat streams as binary
  pushStr('%PDF-1.4\n%')
  pushBytes(new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))

  const offsets: number[] = [0] // index 0 = free obj 0
  const pageObjIds: number[] = []
  const totalPages = pages.length
  // Object IDs: 1 = Catalog, 2 = Pages, then 3 objects per page (img, content, page)
  for (let i = 0; i < totalPages; i++) {
    pageObjIds.push(3 + i * 3 + 2)
  }

  const startObj = (id: number) => {
    offsets[id] = byteOffset
    pushStr(`${id} 0 obj\n`)
  }

  // Obj 1: Catalog
  startObj(1)
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')

  // Obj 2: Pages Tree
  startObj(2)
  pushStr(
    `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`
  )

  for (let i = 0; i < totalPages; i++) {
    const p = pages[i]
    const imgId = 3 + i * 3
    const contentId = imgId + 1
    const pageId = imgId + 2

    // Image XObject
    startObj(imgId)
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`
    )
    pushBytes(p.jpeg)
    pushStr('\nendstream\nendobj\n')

    // Page Drawing Stream (fit image cleanly to exact A4 595.28 x 841.89 pt)
    const contentStr = `q\n${A4_PT_W.toFixed(2)} 0 0 ${A4_PT_H.toFixed(2)} 0 0 cm\n/Im0 Do\nQ\n`
    const contentBytes = encoder.encode(contentStr)
    startObj(contentId)
    pushStr(`<< /Length ${contentBytes.length} >>\nstream\n`)
    pushBytes(contentBytes)
    pushStr('endstream\nendobj\n')

    // Page Object
    startObj(pageId)
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_PT_W.toFixed(2)} ${A4_PT_H.toFixed(2)}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    )
  }

  // Cross-reference table
  const xrefStart = byteOffset
  const objCount = 3 + totalPages * 3
  pushStr(`xref\n0 ${objCount}\n`)
  pushStr('0000000000 65535 f \n')
  for (let id = 1; id < objCount; id++) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`)
  }
  pushStr(
    `trailer\n<< /Size ${objCount} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  )

  return new Blob(parts, { type: 'application/pdf' })
}

/**
 * Exports a complete A4 multi-page printable PDF (Page 1: Melted-bead overview + checkbox BOM;
 * Pages 2..N: crisp multi-page grid sheets OR exact 1:1 5.0mm pegboard underlay sheets).
 */
export async function exportA4PrintablePdf(
  config: A4PdfExportConfig
): Promise<{ pageCount: number; filename: string }> {
  const effectiveGrid = resolveGrid(
    config.grid,
    config.width,
    config.height,
    config.mirrorH,
    config.mirrorV
  )
  const { items: bomItems, totalBeads } = collectFullBom(effectiveGrid)

  // Page tiling dimensions:
  // - actual-5mm: 34 cols x 46 rows per A4 sheet at EXACT 5.0mm x 5.0mm
  // - standard: 42 cols x 54 rows per A4 sheet (~4.1mm+ per cell, effortless to read printed codes)
  const maxCols = config.mode === 'actual-5mm' ? 34 : 42
  const maxRows = config.mode === 'actual-5mm' ? 46 : 54
  const colChunks = splitAxisForA4(config.width, maxCols)
  const rowChunks = splitAxisForA4(config.height, maxRows)
  const gridPageCount = colChunks.length * rowChunks.length

  const overviewCanvases = drawOverviewAndBomPages(
    config,
    effectiveGrid,
    bomItems,
    totalBeads,
    gridPageCount
  )
  const totalPages = overviewCanvases.length + gridPageCount

  // Stamp footers on overview pages now that we know totalPages
  for (let i = 0; i < overviewCanvases.length; i++) {
    const octx = overviewCanvases[i].getContext('2d')
    if (octx) {
      drawPageFooter(
        octx,
        i + 1,
        totalPages,
        config.creatorTag?.trim() ?? '',
        '作品总览与纸质备豆打勾清单'
      )
    }
  }

  const allCanvases: HTMLCanvasElement[] = [...overviewCanvases]
  const rowLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  let curPageNum = overviewCanvases.length + 1

  for (let rIdx = 0; rIdx < rowChunks.length; rIdx++) {
    for (let cIdx = 0; cIdx < colChunks.length; cIdx++) {
      const rRange = rowChunks[rIdx]
      const cRange = colChunks[cIdx]
      const tileId = `${rowLetters[rIdx] ?? `R${rIdx + 1}`}${cIdx + 1}`
      allCanvases.push(
        drawGridPrintPage({
          config,
          effectiveGrid,
          colStart: cRange.start,
          colEnd: cRange.end,
          rowStart: rRange.start,
          rowEnd: rRange.end,
          overlapCol: cRange.overlapIdx,
          overlapRow: rRange.overlapIdx,
          tileId,
          pageIndex: curPageNum++,
          totalPages
        })
      )
    }
  }

  const jpegPages: Array<{ jpeg: Uint8Array; width: number; height: number }> = []
  for (const c of allCanvases) {
    jpegPages.push({
      jpeg: await canvasToJpegBytes(c, 0.92),
      width: c.width,
      height: c.height
    })
  }

  const pdfBlob = buildA4PdfFromJpegPages(jpegPages)
  const safeName = sanitizeFilename(config.title)
  const modeTag = config.mode === 'actual-5mm' ? 'A4实寸5mm垫板打印' : 'A4多页高清打印'
  const mirrorTag = config.mirrorH ? '_镜像' : ''
  const filename = `${safeName}_${config.width}x${config.height}_${modeTag}${mirrorTag}_${totalPages}页.pdf`
  triggerBlobDownload(pdfBlob, filename)
  return { pageCount: totalPages, filename }
}
