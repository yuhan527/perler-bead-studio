import type { BrandSystem, SavedBlueprintRecord } from '../types/bead'
import { getBeadByCode } from '../data/beadPalette'
import { formatBrandCode } from '../data/brandMapping'
import { sparseCellsToGrid } from './projectStorage'
import {
  canvasToPngBlob,
  drawMeltedBeadCell,
  drawTransparentBeadSheen,
  drawWatermarkOnRect,
  sanitizeFilename,
  triggerBlobDownload,
  type ExportedPngResult
} from './blueprintExporter'

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.arcTo(x + w, y, x + w, y + h, rad)
  ctx.arcTo(x + w, y + h, x, y + h, rad)
  ctx.arcTo(x, y + h, x, y, rad)
  ctx.arcTo(x, y, x + w, y, rad)
  ctx.closePath()
}

/**
 * Renders a bead grid tightly cropped to its non-empty bounding box in realistic melted-bead
 * texture centered inside the target rectangle.
 */
function drawTrimmedMeltedBeadsInRect(
  ctx: CanvasRenderingContext2D,
  grid: ReadonlyArray<string | null>,
  width: number,
  height: number,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
) {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (grid[y * width + x] !== null) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    minX = 0
    minY = 0
    maxX = width - 1
    maxY = height - 1
  }

  const trimW = maxX - minX + 1
  const trimH = maxY - minY + 1
  const pad = 10
  const availW = Math.max(20, boxW - pad * 2)
  const availH = Math.max(20, boxH - pad * 2)
  const cellSize = Math.max(2, Math.min(26, Math.floor(Math.min(availW / trimW, availH / trimH))))
  const drawW = trimW * cellSize
  const drawH = trimH * cellSize
  const startX = Math.round(boxX + (boxW - drawW) / 2)
  const startY = Math.round(boxY + (boxH - drawH) / 2)

  // Soft studio drop shadow behind motif
  ctx.save()
  ctx.shadowColor = 'rgba(72, 52, 36, 0.14)'
  ctx.shadowBlur = 10
  ctx.shadowOffsetY = 4
  for (let ly = 0; ly < trimH; ly++) {
    for (let lx = 0; lx < trimW; lx++) {
      const code = grid[(minY + ly) * width + (minX + lx)]
      if (!code) continue
      const bead = getBeadByCode(code)
      if (!bead) continue
      if (cellSize >= 5) {
        drawMeltedBeadCell(ctx, startX + lx * cellSize, startY + ly * cellSize, cellSize, bead)
      } else {
        ctx.fillStyle = bead.effectType === '透明' ? '#E4F0F7' : bead.hex
        ctx.fillRect(startX + lx * cellSize, startY + ly * cellSize, cellSize, cellSize)
      }
    }
  }
  ctx.restore()
}

/**
 * Generates a Xiaohongshu 3:4 vertical magazine-style cover collage (1200x1600 PNG)
 * showcasing 2~6 saved blueprints in realistic melted-bead texture (2x2 or 2x3 grid).
 */
export async function exportXhsCoverCollagePng(params: {
  records: readonly SavedBlueprintRecord[]
  coverTitle: string
  coverSubtitle: string
  creatorTag: string
  brandSystem: BrandSystem
}): Promise<ExportedPngResult> {
  const items = params.records.slice(0, 6)
  if (items.length === 0) {
    throw new Error('请至少勾选 1 张历史图纸再生成封面。')
  }

  const canvasW = 1200
  const canvasH = 1600
  const canvas = document.createElement('canvas')
  canvas.width = canvasW
  canvas.height = canvasH
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建离屏画布上下文。')

  // 1. Warm healing notebook backdrop + delicate dot pattern
  const bgGrad = ctx.createLinearGradient(0, 0, 0, canvasH)
  bgGrad.addColorStop(0, '#FDF7EE')
  bgGrad.addColorStop(1, '#F6ECE0')
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, canvasW, canvasH)

  ctx.fillStyle = 'rgba(180, 152, 126, 0.16)'
  for (let y = 26; y < canvasH; y += 34) {
    for (let x = 26; x < canvasW; x += 34) {
      ctx.beginPath()
      ctx.arc(x, y, 2, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Soft outer decorative frame
  ctx.strokeStyle = '#E5D6C3'
  ctx.lineWidth = 3
  roundRectPath(ctx, 26, 26, canvasW - 52, canvasH - 52, 28)
  ctx.stroke()

  // 2. Top Cover Header Banner
  const headerTop = 64
  const tagText = `${params.brandSystem} 精准色号 · ${items.length}张高清图纸合集`
  ctx.font = '700 26px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  const pillW = Math.min(canvasW - 140, ctx.measureText(tagText).width + 64)
  const pillX = (canvasW - pillW) / 2

  ctx.fillStyle = '#D96F49'
  roundRectPath(ctx, pillX, headerTop, pillW, 50, 25)
  ctx.fill()

  ctx.fillStyle = '#FFFDF9'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(tagText, canvasW / 2, headerTop + 26)

  // Main Cover Title (auto-fit font size so long titles never clip)
  const mainTitle = params.coverTitle.trim() || `新手也能拼！${items.length}张超可爱拼豆图纸`
  let titleFontSize = 54
  ctx.font = `800 ${titleFontSize}px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif`
  while (ctx.measureText(mainTitle).width > canvasW - 120 && titleFontSize > 32) {
    titleFontSize -= 2
    ctx.font = `800 ${titleFontSize}px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif`
  }
  ctx.fillStyle = '#2B211B'
  ctx.fillText(mainTitle, canvasW / 2, headerTop + 106)

  // Subtitle
  const subTitle = params.coverSubtitle.trim() || '真实烫豆预览 · 左滑领取高清带坐标色号图 · 建议点赞收藏'
  ctx.fillStyle = '#7A685A'
  ctx.font = '600 24px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.fillText(subTitle, canvasW / 2, headerTop + 162)

  // 3. Polaroid Grid (2x2 for <=4 cards, 2x3 for 5~6 cards)
  const cols = items.length === 1 ? 1 : 2
  const rows = items.length <= 2 ? 1 : items.length <= 4 ? 2 : 3
  const gridTop = 272
  const gridBottom = canvasH - 102
  const gridLeft = 64
  const gridRight = canvasW - 64
  const gap = 28
  const cardW = (gridRight - gridLeft - gap * (cols - 1)) / cols
  const cardH = (gridBottom - gridTop - gap * (rows - 1)) / rows

  for (let i = 0; i < items.length; i++) {
    const rec = items[i]
    const col = i % cols
    const row = Math.floor(i / cols)
    const cx = gridLeft + col * (cardW + gap)
    const cy = gridTop + row * (cardH + gap)

    // Card surface + gentle elevation
    ctx.save()
    ctx.shadowColor = 'rgba(72, 52, 34, 0.12)'
    ctx.shadowBlur = 18
    ctx.shadowOffsetY = 7
    ctx.fillStyle = '#FFFFFF'
    roundRectPath(ctx, cx, cy, cardW, cardH, 22)
    ctx.fill()
    ctx.restore()

    ctx.strokeStyle = '#EADFD0'
    ctx.lineWidth = 2
    roundRectPath(ctx, cx, cy, cardW, cardH, 22)
    ctx.stroke()

    // Number badge top-left
    ctx.fillStyle = '#F7E7DC'
    roundRectPath(ctx, cx + 16, cy + 16, 44, 30, 15)
    ctx.fill()
    ctx.fillStyle = '#C85A34'
    ctx.font = '800 18px "JetBrains Mono", Consolas, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`0${i + 1}`, cx + 38, cy + 32)

    // Dim badge top-right
    const dimText = `${rec.width}×${rec.height}`
    ctx.font = '700 16px "JetBrains Mono", Consolas, monospace'
    const dimW = ctx.measureText(dimText).width + 22
    ctx.fillStyle = '#F4EFE8'
    roundRectPath(ctx, cx + cardW - dimW - 16, cy + 16, dimW, 30, 15)
    ctx.fill()
    ctx.fillStyle = '#6D5D50'
    ctx.fillText(dimText, cx + cardW - dimW / 2 - 16, cy + 32)

    // Realistic melted-bead artwork area
    const artTop = cy + 54
    const artH = cardH - 118
    const grid = sparseCellsToGrid(rec.cells, rec.width, rec.height)
    drawTrimmedMeltedBeadsInRect(ctx, grid, rec.width, rec.height, cx + 16, artTop, cardW - 32, artH)

    // Card footer strip
    const footY = cy + cardH - 36
    ctx.fillStyle = '#2F251E'
    ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const maxTitleChars = cols === 2 ? 10 : 18
    const shortTitle =
      rec.title.length > maxTitleChars ? `${rec.title.slice(0, maxTitleChars)}…` : rec.title
    ctx.fillText(shortTitle, cx + 22, footY)

    ctx.fillStyle = '#C85A34'
    ctx.font = '700 18px "JetBrains Mono", Consolas, monospace'
    ctx.textAlign = 'right'
    ctx.fillText(`${rec.uniqueColors}色 · ${rec.totalBeads}颗`, cx + cardW - 22, footY)
  }

  // 4. Bottom Creator Footer
  const sig = params.creatorTag.trim()
  ctx.fillStyle = '#857466'
  ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(
    sig
      ? `${sig}  ·  原创拼豆图纸合集  ·  喜欢记得点个关注呀`
      : '原创拼豆图纸合集  ·  附精准色号  ·  喜欢记得点赞收藏呀',
    canvasW / 2,
    canvasH - 56
  )

  const blob = await canvasToPngBlob(canvas)
  const safeName = sanitizeFilename(mainTitle)
  const filename = `${safeName}_小红书3比4封面_${items.length}合1.png`
  triggerBlobDownload(blob, filename)
  return { blob, filename, width: canvasW, height: canvasH }
}

/**
 * Generates a Xianyu Showcase Triptych (1680x1260 4:3 PNG):
 * Panel 1: Original Photo Reference (when provided)
 * Panel 2: Realistic Melted Bead Simulation (真实烫豆成品模拟)
 * Panel 3: Zoomed-in Sharp Color-Code Blueprint Preview (清晰色号局部特写 + 防盗水印)
 */
export async function exportXianyuTriptychPng(params: {
  title: string
  width: number
  height: number
  grid: ReadonlyArray<string | null>
  brandSystem: BrandSystem
  creatorTag: string
  sourceImage?: HTMLImageElement | null
}): Promise<ExportedPngResult> {
  const hasSource = Boolean(params.sourceImage && params.sourceImage.complete)
  const canvasW = 1680
  const canvasH = 1260
  const canvas = document.createElement('canvas')
  canvas.width = canvasW
  canvas.height = canvasH
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建离屏画布上下文。')

  // Count stats
  let totalBeads = 0
  const uniq = new Set<string>()
  for (let i = 0; i < params.grid.length; i++) {
    const c = params.grid[i]
    if (c) {
      totalBeads++
      uniq.add(c)
    }
  }

  // 1. Warm craft studio backdrop
  const bg = ctx.createLinearGradient(0, 0, canvasW, canvasH)
  bg.addColorStop(0, '#FDF7EE')
  bg.addColorStop(1, '#F3E7D7')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, canvasW, canvasH)

  ctx.strokeStyle = '#E2D2BE'
  ctx.lineWidth = 3
  roundRectPath(ctx, 24, 24, canvasW - 48, canvasH - 48, 28)
  ctx.stroke()

  // 2. Top Banner Header
  ctx.fillStyle = '#2B211B'
  ctx.font = '800 46px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText('拼豆图纸来图定制 · 1:1 真实效果还原', 66, 98)

  const badgeText = `支持 ${params.brandSystem} / COCO / 漫漫 / 盼盼 / 咪小窝 色号`
  ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  const bW = ctx.measureText(badgeText).width + 44
  ctx.fillStyle = '#D96F49'
  roundRectPath(ctx, canvasW - 66 - bW, 74, bW, 48, 24)
  ctx.fill()
  ctx.fillStyle = '#FFFDF9'
  ctx.textAlign = 'center'
  ctx.fillText(badgeText, canvasW - 66 - bW / 2, 99)

  ctx.fillStyle = '#756456'
  ctx.font = '600 23px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(
    `定制样例：${params.title}  ·  ${params.width}×${params.height} 格  ·  共 ${totalBeads} 颗 / ${uniq.size} 色  ·  含高清四边坐标与精准色号表`,
    66,
    152
  )

  // 3. Panel Cards (3 panels if sourceImage exists, 2 panels otherwise)
  const panelCount = hasSource ? 3 : 2
  const panelTop = 202
  const panelH = 890
  const sideMargin = 62
  const gap = 32
  const panelW = (canvasW - sideMargin * 2 - gap * (panelCount - 1)) / panelCount

  const drawPanelFrame = (idx: number, stepNum: string, stepTitle: string, accentColor: string) => {
    const px = sideMargin + idx * (panelW + gap)
    ctx.save()
    ctx.shadowColor = 'rgba(72, 52, 34, 0.13)'
    ctx.shadowBlur = 20
    ctx.shadowOffsetY = 8
    ctx.fillStyle = '#FFFFFF'
    roundRectPath(ctx, px, panelTop, panelW, panelH, 24)
    ctx.fill()
    ctx.restore()

    ctx.strokeStyle = '#E6D9C8'
    ctx.lineWidth = 2
    roundRectPath(ctx, px, panelTop, panelW, panelH, 24)
    ctx.stroke()

    // Panel header bar
    ctx.fillStyle = accentColor
    roundRectPath(ctx, px + 22, panelTop + 22, 54, 34, 17)
    ctx.fill()
    ctx.fillStyle = '#FFFFFF'
    ctx.font = '800 18px "JetBrains Mono", Consolas, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(stepNum, px + 49, panelTop + 40)

    ctx.fillStyle = '#2B211B'
    ctx.font = '800 26px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(stepTitle, px + 88, panelTop + 40)

    return {
      px,
      contentX: px + 22,
      contentY: panelTop + 74,
      contentW: panelW - 44,
      contentH: panelH - 100
    }
  }

  let curPanel = 0

  // Panel 1: Original Reference Photo
  if (hasSource && params.sourceImage) {
    const box = drawPanelFrame(curPanel++, '01', '客户原图参考', '#6B8E78')
    ctx.save()
    roundRectPath(ctx, box.contentX, box.contentY, box.contentW, box.contentH, 16)
    ctx.fillStyle = '#FAF6F0'
    ctx.fill()
    ctx.clip()

    const img = params.sourceImage
    const iw = img.naturalWidth || img.width
    const ih = img.naturalHeight || img.height
    const scale = Math.min((box.contentW - 24) / Math.max(1, iw), (box.contentH - 24) / Math.max(1, ih))
    const dw = iw * scale
    const dh = ih * scale
    ctx.drawImage(
      img,
      box.contentX + (box.contentW - dw) / 2,
      box.contentY + (box.contentH - dh) / 2,
      dw,
      dh
    )
    ctx.restore()
  }

  // Panel 2: Realistic Melted Bead Simulation
  {
    const box = drawPanelFrame(curPanel++, hasSource ? '02' : '01', '真实烫豆成品模拟', '#D96F49')
    ctx.fillStyle = '#FAF6F0'
    roundRectPath(ctx, box.contentX, box.contentY, box.contentW, box.contentH, 16)
    ctx.fill()
    drawTrimmedMeltedBeadsInRect(
      ctx,
      params.grid,
      params.width,
      params.height,
      box.contentX + 8,
      box.contentY + 8,
      box.contentW - 16,
      box.contentH - 16
    )
  }

  // Panel 3: Crisp Zoomed-in Blueprint Detail with Codes + Protective Watermark
  {
    const box = drawPanelFrame(curPanel++, hasSource ? '03' : '02', '超清带色号图纸细节', '#4A6FA5')
    ctx.save()
    roundRectPath(ctx, box.contentX, box.contentY, box.contentW, box.contentH, 16)
    ctx.fillStyle = '#FFFFFF'
    ctx.fill()
    ctx.clip()

    // Find centroid of filled beads so the zoomed detail window showcases the clearest central area
    let sumX = 0
    let sumY = 0
    let cnt = 0
    for (let y = 0; y < params.height; y++) {
      for (let x = 0; x < params.width; x++) {
        if (params.grid[y * params.width + x] !== null) {
          sumX += x
          sumY += y
          cnt++
        }
      }
    }
    const centerX = cnt > 0 ? Math.round(sumX / cnt) : Math.floor(params.width / 2)
    const centerY = cnt > 0 ? Math.round(sumY / cnt) : Math.floor(params.height / 2)

    // Render a crisp ~16~24 cell zoomed window so bead codes look razor-sharp on Xianyu mobile feed!
    const viewCols = Math.min(params.width, Math.max(14, Math.min(22, params.width)))
    const cellPx = Math.floor(box.contentW / viewCols)
    const viewRows = Math.min(params.height, Math.ceil(box.contentH / cellPx))
    const startCol = Math.max(0, Math.min(params.width - viewCols, centerX - Math.floor(viewCols / 2)))
    const startRow = Math.max(0, Math.min(params.height - viewRows, centerY - Math.floor(viewRows / 2)))
    const gridW = viewCols * cellPx
    const gridH = viewRows * cellPx
    const ox = Math.round(box.contentX + (box.contentW - gridW) / 2)
    const oy = Math.round(box.contentY + (box.contentH - gridH) / 2)

    const fontPx = Math.max(9, Math.floor(cellPx * 0.31))
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    for (let lr = 0; lr < viewRows; lr++) {
      for (let lc = 0; lc < viewCols; lc++) {
        const gx = startCol + lc
        const gy = startRow + lr
        const code = params.grid[gy * params.width + gx]
        const cx = ox + lc * cellPx
        const cy = oy + lr * cellPx
        if (!code) continue
        const bead = getBeadByCode(code)
        if (!bead) continue
        if (bead.effectType === '透明') {
          drawTransparentBeadSheen(ctx, cx, cy, cellPx)
        } else {
          ctx.fillStyle = bead.hex
          ctx.fillRect(cx, cy, cellPx, cellPx)
        }
        const label = formatBrandCode(code, params.brandSystem)
        ctx.fillStyle = bead.textColor
        ctx.font = `700 ${label.length >= 4 ? Math.max(8, fontPx - 2) : fontPx}px "JetBrains Mono", Consolas, monospace`
        ctx.fillText(label, cx + cellPx / 2, cy + cellPx / 2 + 0.5)
      }
    }

    // Crisp grid lines + 5/10 emphasis
    ctx.strokeStyle = 'rgba(65, 52, 42, 0.25)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let lc = 0; lc <= viewCols; lc++) {
      const x = ox + lc * cellPx + 0.5
      ctx.moveTo(x, oy)
      ctx.lineTo(x, oy + gridH)
    }
    for (let lr = 0; lr <= viewRows; lr++) {
      const y = oy + lr * cellPx + 0.5
      ctx.moveTo(ox, y)
      ctx.lineTo(ox + gridW, y)
    }
    ctx.stroke()

    // Subtle showcase watermark over detail panel so codes remain readable as quality proof without leaking full sheet
    drawWatermarkOnRect(
      ctx,
      box.contentX,
      box.contentY,
      box.contentW,
      box.contentH,
      {
        enabled: true,
        text: params.creatorTag.trim() ? `${params.creatorTag.trim()} · 样例展示` : '样例展示 · 禁搬运',
        mode: 'tile',
        opacity: 0.2,
        size: 'sm'
      },
      true
    )

    ctx.restore()
  }

  // 4. Bottom Selling-Point Footer Bar
  const miniW = ((params.width * 2.6) / 10).toFixed(1)
  const miniH = ((params.height * 2.6) / 10).toFixed(1)
  const stdW = ((params.width * 5.0) / 10).toFixed(1)
  const stdH = ((params.height * 5.0) / 10).toFixed(1)
  const sig = params.creatorTag.trim() || '高清定制图纸'

  ctx.fillStyle = '#FFFDF9'
  roundRectPath(ctx, sideMargin, canvasH - 128, canvasW - sideMargin * 2, 74, 18)
  ctx.fill()
  ctx.strokeStyle = '#E5D7C6'
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.fillStyle = '#3B2F27'
  ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(
    `成品尺寸：2.6mm迷你豆 ${miniW}×${miniH}cm  |  5mm标准豆 ${stdW}×${stdH}cm  ·  拍下发无水印超清原图`,
    sideMargin + 28,
    canvasH - 91
  )

  ctx.fillStyle = '#C85A34'
  ctx.textAlign = 'right'
  ctx.fillText(sig, canvasW - sideMargin - 28, canvasH - 91)

  const blob = await canvasToPngBlob(canvas)
  const safeName = sanitizeFilename(params.title)
  const filename = `${safeName}_闲鱼三联展示图_${params.width}x${params.height}.png`
  triggerBlobDownload(blob, filename)
  return { blob, filename, width: canvasW, height: canvasH }
}
