import type { BeadColor, ConvertOptions, DeltaEMetric } from '../types/bead'
import { getActivePalette, getBeadByCode, getPaletteByKit } from '../data/beadPalette'
import { computeDenoiseDeltas } from './drawingAlgorithms'
import {
  BeadColorMatcher,
  clampByte,
  computeDeltaE,
  rgbDistance,
  rgbToLab
} from './colorScience'

export interface ConversionResult {
  grid: Array<string | null>
  width: number
  height: number
  totalBeads: number
  uniqueColors: number
}

function adjustPixelColor(
  r: number,
  g: number,
  b: number,
  brightness: number,
  contrast: number,
  saturation: number
): [number, number, number] {
  // 1. Brightness (-100..100 -> -128..128)
  const brightOffset = brightness * 1.28
  let rr = r + brightOffset
  let gg = g + brightOffset
  let bb = b + brightOffset

  // 2. Contrast (-100..100)
  const cVal = contrast * 2.55
  const cFactor = (259 * (cVal + 255)) / (255 * (259 - cVal))
  rr = cFactor * (rr - 128) + 128
  gg = cFactor * (gg - 128) + 128
  bb = cFactor * (bb - 128) + 128

  // 3. Saturation (-100..100 -> factor 0..2)
  const satFactor = 1 + saturation / 100
  const gray = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb
  rr = gray + (rr - gray) * satFactor
  gg = gray + (gg - gray) * satFactor
  bb = gray + (bb - gray) * satFactor

  return [clampByte(rr), clampByte(gg), clampByte(bb)]
}

/**
 * Computes a boolean mask (1 = empty/removed, 0 = active foreground bead)
 * handling BOTH alpha transparency (alpha < 128) AND solid-color background removal
 * (with RGB Euclidean tolerance + optional edge-connected flood fill to avoid deleting interior regions).
 */
function buildEmptyMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  removeBg: boolean,
  bgColor: readonly [number, number, number],
  bgTolerance: number,
  bgEdgeOnly: boolean,
  defringeEdge: boolean
): Uint8Array {
  const total = width * height
  const empty = new Uint8Array(total)

  // Step 1: Alpha channel transparency always maps to empty cell (no bead)
  for (let i = 0; i < total; i++) {
    if (rgba[i * 4 + 3] < 128) {
      empty[i] = 1
    }
  }

  if (!removeBg) return empty

  const isBgMatch = (idx: number): boolean => {
    if (empty[idx] === 1) return true
    const off = idx * 4
    const dist = rgbDistance([rgba[off], rgba[off + 1], rgba[off + 2]], bgColor)
    return dist <= bgTolerance
  }

  if (!bgEdgeOnly) {
    // Global color keying
    for (let i = 0; i < total; i++) {
      if (empty[i] === 0 && isBgMatch(i)) {
        empty[i] = 1
      }
    }
  } else {
    // Edge-connected BFS flood fill: starts from all 4 border edges (including pixels adjacent to transparent borders)
    const visited = new Uint8Array(total)
    const queue = new Int32Array(total)
    let head = 0
    let tail = 0

    const enqueueIfMatch = (idx: number) => {
      if (visited[idx]) return
      if (isBgMatch(idx)) {
        visited[idx] = 1
        empty[idx] = 1
        queue[tail++] = idx
      }
    }

    // Seed top & bottom rows
    for (let x = 0; x < width; x++) {
      enqueueIfMatch(x)
      enqueueIfMatch((height - 1) * width + x)
    }
    // Seed left & right columns
    for (let y = 0; y < height; y++) {
      enqueueIfMatch(y * width)
      enqueueIfMatch(y * width + (width - 1))
    }
    // Also seed transparent pixels so Contain-mode margins propagate cleanly into solid borders
    for (let i = 0; i < total; i++) {
      if (empty[i] === 1 && !visited[i]) {
        visited[i] = 1
        queue[tail++] = i
      }
    }

    while (head < tail) {
      const idx = queue[head++]
      const x = idx % width
      const y = (idx - x) / width

      if (x > 0) enqueueIfMatch(idx - 1)
      if (x + 1 < width) enqueueIfMatch(idx + 1)
      if (y > 0) enqueueIfMatch(idx - width)
      if (y + 1 < height) enqueueIfMatch(idx + width)
    }
  }

  // Step 2: Optional 1-pixel anti-aliasing halo cleanup (边缘去灰边/去白边)
  // Strips semi-blended fringe beads touching empty background without eroding crisp subject interiors.
  if (defringeEdge) {
    const fringeThresh = Math.min(195, bgTolerance * 2.25 + 26)
    const toStrip: number[] = []
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x
        if (empty[idx] === 1) continue
        const touchesEmpty =
          (x > 0 && empty[idx - 1] === 1) ||
          (x + 1 < width && empty[idx + 1] === 1) ||
          (y > 0 && empty[idx - width] === 1) ||
          (y + 1 < height && empty[idx + width] === 1)
        if (!touchesEmpty) continue

        const off = idx * 4
        const dist = rgbDistance([rgba[off], rgba[off + 1], rgba[off + 2]], bgColor)
        if (dist <= fringeThresh) {
          toStrip.push(idx)
        }
      }
    }
    for (let i = 0; i < toStrip.length; i++) {
      empty[toStrip[i]] = 1
    }
  }

  return empty
}

/**
 * Finds a tight bounding box around the foreground subject by scanning a lightweight
 * proxy copy of the source image, eliminating wasted blank margins before pixelating.
 */
function computeTrimmedSourceRect(
  img: HTMLImageElement,
  removeBg: boolean,
  bgColor: readonly [number, number, number],
  bgTolerance: number
): { sx: number; sy: number; sw: number; sh: number } {
  const srcW = img.naturalWidth || img.width
  const srcH = img.naturalHeight || img.height
  const maxProxy = 240
  const scale = Math.min(1, maxProxy / Math.max(srcW, srcH))
  const pw = Math.max(8, Math.round(srcW * scale))
  const ph = Math.max(8, Math.round(srcH * scale))

  const canvas = document.createElement('canvas')
  canvas.width = pw
  canvas.height = ph
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return { sx: 0, sy: 0, sw: srcW, sh: srcH }

  ctx.clearRect(0, 0, pw, ph)
  ctx.drawImage(img, 0, 0, pw, ph)
  const rgba = ctx.getImageData(0, 0, pw, ph).data

  const empty = buildEmptyMask(rgba, pw, ph, removeBg, bgColor, bgTolerance, true, false)

  let minX = pw
  let minY = ph
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      if (empty[y * pw + x] === 0) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return { sx: 0, sy: 0, sw: srcW, sh: srcH }
  }

  // Keep a small 1.5% breathing margin so subject borders never touch the grid rim harshly
  const padX = Math.max(1, Math.round((maxX - minX) * 0.015))
  const padY = Math.max(1, Math.round((maxY - minY) * 0.015))
  const x0 = Math.max(0, minX - padX)
  const y0 = Math.max(0, minY - padY)
  const x1 = Math.min(pw - 1, maxX + padX)
  const y1 = Math.min(ph - 1, maxY + padY)

  return {
    sx: (x0 / pw) * srcW,
    sy: (y0 / ph) * srcH,
    sw: ((x1 - x0 + 1) / pw) * srcW,
    sh: ((y1 - y0 + 1) / ph) * srcH
  }
}

/**
 * Deterministic K-Means++ in CIELAB space followed by perceptual snapping to distinct
 * bead colors in the active palette, ensuring crisp color reduction (Color Limit).
 */
function selectReducedPalette(
  labSamples: Array<[number, number, number]>,
  candidates: readonly BeadColor[],
  maxColors: number,
  metric: DeltaEMetric
): BeadColor[] {
  if (labSamples.length === 0) return candidates.slice(0, Math.max(1, maxColors))

  // First, check how many unique bead colors naturally appear without limiting
  const initialCounts = new Map<string, { bead: BeadColor; count: number }>()
  for (let i = 0; i < labSamples.length; i++) {
    const lab = labSamples[i]
    let best = candidates[0]
    let bestDist = Infinity
    for (let j = 0; j < candidates.length; j++) {
      const c = candidates[j]
      const dL = lab[0] - c.lab[0]
      const da = lab[1] - c.lab[1]
      const db = lab[2] - c.lab[2]
      const d = dL * dL + da * da + db * db
      if (d < bestDist) {
        bestDist = d
        best = c
      }
    }
    const existing = initialCounts.get(best.code)
    if (existing) {
      existing.count++
    } else {
      initialCounts.set(best.code, { bead: best, count: 1 })
    }
  }

  if (initialCounts.size <= maxColors) {
    return Array.from(initialCounts.values()).map((v) => v.bead)
  }

  // Weighted distinct color histogram from initial pass for fast, stable K-Means++
  const weighted = Array.from(initialCounts.values()).sort((a, b) => b.count - a.count)
  const k = Math.min(maxColors, weighted.length)

  // Deterministic K-Means++ initialization: pick most frequent color first, then farthest-weighted
  const centroids: Array<[number, number, number]> = [[...weighted[0].bead.lab]]
  const minDists = new Float64Array(weighted.length).fill(Infinity)

  for (let cIdx = 1; cIdx < k; cIdx++) {
    const last = centroids[cIdx - 1]
    let bestScore = -1
    let bestItemIdx = 0

    for (let i = 0; i < weighted.length; i++) {
      const lab = weighted[i].bead.lab
      const dL = lab[0] - last[0]
      const da = lab[1] - last[1]
      const db = lab[2] - last[2]
      const distSq = dL * dL + da * da + db * db
      if (distSq < minDists[i]) {
        minDists[i] = distSq
      }
      // Boost perceptual importance of vivid accents & dark/light details (eyes, lips, catchlights)
      // so small facial features are never swallowed by large flat background/body regions!
      const chroma = Math.hypot(lab[1], lab[2])
      const accentBoost =
        1 +
        Math.min(1.2, chroma / 55) +
        (lab[0] < 22 || lab[0] > 92 ? 0.65 : 0)
      const score = minDists[i] * Math.pow(weighted[i].count, 0.35) * accentBoost
      if (score > bestScore) {
        bestScore = score
        bestItemIdx = i
      }
    }
    centroids.push([...weighted[bestItemIdx].bead.lab])
  }

  // Run 10 iterations of weighted Lloyd's K-Means in CIELAB
  const assignments = new Int32Array(weighted.length)
  for (let iter = 0; iter < 10; iter++) {
    let changed = false
    for (let i = 0; i < weighted.length; i++) {
      const lab = weighted[i].bead.lab
      let bestCluster = 0
      let bestDist = Infinity
      for (let c = 0; c < k; c++) {
        const cen = centroids[c]
        const dL = lab[0] - cen[0]
        const da = lab[1] - cen[1]
        const db = lab[2] - cen[2]
        const d = dL * dL + da * da + db * db
        if (d < bestDist) {
          bestDist = d
          bestCluster = c
        }
      }
      if (assignments[i] !== bestCluster) {
        assignments[i] = bestCluster
        changed = true
      }
    }

    const sumL = new Float64Array(k)
    const sumA = new Float64Array(k)
    const sumB = new Float64Array(k)
    const sumW = new Float64Array(k)

    for (let i = 0; i < weighted.length; i++) {
      const c = assignments[i]
      const w = weighted[i].count
      const lab = weighted[i].bead.lab
      sumL[c] += lab[0] * w
      sumA[c] += lab[1] * w
      sumB[c] += lab[2] * w
      sumW[c] += w
    }

    for (let c = 0; c < k; c++) {
      if (sumW[c] > 0) {
        centroids[c] = [sumL[c] / sumW[c], sumA[c] / sumW[c], sumB[c] / sumW[c]]
      }
    }

    if (!changed) break
  }

  // Snap each centroid to the closest unique BeadColor in candidates using exact Delta E metric
  const chosen: BeadColor[] = []
  const usedCodes = new Set<string>()

  // Sort clusters by total pixel weight descending so dominant tones pick first
  const clusterWeight = new Float64Array(k)
  for (let i = 0; i < weighted.length; i++) {
    clusterWeight[assignments[i]] += weighted[i].count
  }
  const order = Array.from({ length: k }, (_, i) => i).sort(
    (a, b) => clusterWeight[b] - clusterWeight[a]
  )

  for (const c of order) {
    const cen = centroids[c]
    let best: BeadColor | null = null
    let bestDist = Infinity
    for (let j = 0; j < candidates.length; j++) {
      const cand = candidates[j]
      if (usedCodes.has(cand.code)) continue
      const d = computeDeltaE(cen, cand.lab, metric)
      if (d < bestDist) {
        bestDist = d
        best = cand
      }
    }
    if (best) {
      usedCodes.add(best.code)
      chosen.push(best)
    }
  }

  return chosen.length > 0 ? chosen : candidates.slice(0, 1)
}

/**
 * Applies a clean 3x3 unsharp-mask sharpen pass on active foreground pixels
 * to preserve facial features & crisp line art before quantization.
 */
function applyUnsharpMask(
  bufR: Float32Array,
  bufG: Float32Array,
  bufB: Float32Array,
  emptyMask: Uint8Array,
  width: number,
  height: number,
  amountPercent: number
): void {
  if (amountPercent <= 0) return
  const strength = (amountPercent / 100) * 1.15
  const srcR = new Float32Array(bufR)
  const srcG = new Float32Array(bufG)
  const srcB = new Float32Array(bufB)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x
      if (emptyMask[idx] === 1) continue

      let sumR = 0
      let sumG = 0
      let sumB = 0
      let wSum = 0

      for (let oy = -1; oy <= 1; oy++) {
        const ny = y + oy
        if (ny < 0 || ny >= height) continue
        for (let ox = -1; ox <= 1; ox++) {
          const nx = x + ox
          if (nx < 0 || nx >= width) continue
          const nIdx = ny * width + nx
          if (emptyMask[nIdx] === 1) continue
          const w = ox === 0 && oy === 0 ? 4 : ox === 0 || oy === 0 ? 2 : 1
          sumR += srcR[nIdx] * w
          sumG += srcG[nIdx] * w
          sumB += srcB[nIdx] * w
          wSum += w
        }
      }

      if (wSum > 0) {
        const blurR = sumR / wSum
        const blurG = sumG / wSum
        const blurB = sumB / wSum
        bufR[idx] = Math.max(0, Math.min(255, srcR[idx] + (srcR[idx] - blurR) * strength))
        bufG[idx] = Math.max(0, Math.min(255, srcG[idx] + (srcG[idx] - blurG) * strength))
        bufB[idx] = Math.max(0, Math.min(255, srcB[idx] + (srcB[idx] - blurB) * strength))
      }
    }
  }
}

/**
 * High-resolution background removal + clean foreground-only downsampling.
 *
 * Crucial design: Runs edge-connected background removal & anti-aliasing defringe
 * at HIGH resolution (up to 720px) BEFORE downsampling to the bead grid.
 * That guarantees:
 * 1) Thin cartoon outlines (e.g. around a white Santa hat pom-pom or white paws) remain
 *    100% airtight at high resolution so outer background removal NEVER leaks inside!
 * 2) Removed outer background pixels become alpha=0 before downsampling, so they NEVER
 *    bleed muddy grey/white fringe into subject edges!
 * 3) In Cartoon Mode, mode-based dominant-color pooling + crisp dark-outline preservation
 *    (>= 14% dark pixels) keeps flat fills solid and outlines sharp without breaking.
 */
interface DownsampleResult {
  canvas: HTMLCanvasElement
  strokeMask: Uint8Array | null
}

function highResMaskAndDownsample(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dstW: number,
  dstH: number,
  options: ConvertOptions
): DownsampleResult {
  const maxWorkEdge = 960
  const idealScale = Math.max(2, Math.min(8, Math.floor(Math.max(sw / dstW, sh / dstH))))
  const scale = Math.max(
    2,
    Math.min(idealScale, Math.floor(maxWorkEdge / Math.max(dstW, dstH)))
  )
  const workW = Math.max(dstW, dstW * scale)
  const workH = Math.max(dstH, dstH * scale)

  const srcCanvas = document.createElement('canvas')
  srcCanvas.width = workW
  srcCanvas.height = workH
  const sctx = srcCanvas.getContext('2d', { willReadFrequently: true })!
  sctx.clearRect(0, 0, workW, workH)
  sctx.imageSmoothingEnabled = true
  sctx.imageSmoothingQuality = 'high'
  sctx.drawImage(img, sx, sy, sw, sh, 0, 0, workW, workH)

  const workImg = sctx.getImageData(0, 0, workW, workH)
  const srcData = workImg.data

  // Step 1: Run background removal & subtle edge defringe AT HIGH RESOLUTION before downsampling!
  const workEmpty = buildEmptyMask(
    srcData,
    workW,
    workH,
    options.removeBg,
    options.bgColor,
    options.bgTolerance,
    options.bgEdgeOnly,
    options.defringeEdge
  )
  for (let i = 0; i < workEmpty.length; i++) {
    if (workEmpty[i] === 1) {
      srcData[i * 4 + 3] = 0
    }
  }

  // Step 1.5 (Cartoon/Illustration Mode):
  // (A) 4-Axis Valley Stroke Detector: detects BOTH black ink AND colored line-art outlines
  //     (such as warm rose-brown / coffee-brown outlines on pastel characters like LinaBell/Sanrio)
  //     by finding thin darker valleys bounded by brighter pixels on both opposite sides!
  // (B) 4-Neighbor Anti-Halation Seam Mask: excludes muddy transition pixels around edges from fill voting.
  let highStrokeMask: Uint8Array | null = null
  let seamMask: Uint8Array | null = null
  if (options.cartoonMode) {
    const workTotal = workW * workH
    highStrokeMask = new Uint8Array(workTotal)
    seamMask = new Uint8Array(workTotal)
    const lumaBuf = new Uint8Array(workTotal)

    for (let i = 0; i < workTotal; i++) {
      const off = i * 4
      if (srcData[off + 3] < 128) {
        // Treat removed outer background as bright backdrop so outer colored outlines pass valley test
        lumaBuf[i] = 248
      } else {
        lumaBuf[i] = Math.round(
          0.2126 * srcData[off] + 0.7152 * srcData[off + 1] + 0.0722 * srcData[off + 2]
        )
      }
    }

    const rStep = Math.max(3, Math.min(6, Math.round(scale * 0.75)))
    const rStep2 = Math.max(2, Math.round(rStep * 0.6))
    const getL = (x: number, y: number): number => {
      if (x < 0 || x >= workW || y < 0 || y >= workH) return 248
      return lumaBuf[y * workW + x]
    }

    for (let py = 0; py < workH; py++) {
      for (let px = 0; px < workW; px++) {
        const idx = py * workW + px
        const off = idx * 4
        if (srcData[off + 3] < 128) continue
        const r = srcData[off]
        const g = srcData[off + 1]
        const b = srcData[off + 2]
        const luma = lumaBuf[idx]
        const chroma = Math.max(r, g, b) - Math.min(r, g, b)

        // 1) Classic dark/black ink
        if (luma < 72 && chroma < 48) {
          highStrokeMask[idx] = 1
          continue
        }

        // 2) Colored line-art outline (warm brown, rose-brown, maroon, dark navy, etc.):
        //    must have moderate chroma (< 84), mid-dark luma (< 158), AND be a true 2-sided valley
        if (luma < 158 && chroma < 84) {
          const thresh = luma < 120 ? 28 : 38
          const isValleyAt = (d: number): boolean => {
            const lL = getL(px - d, py)
            const lR = getL(px + d, py)
            if (lL - luma >= thresh && lR - luma >= thresh) return true
            const lU = getL(px, py - d)
            const lD = getL(px, py + d)
            if (lU - luma >= thresh && lD - luma >= thresh) return true
            const lUL = getL(px - d, py - d)
            const lDR = getL(px + d, py + d)
            if (lUL - luma >= thresh && lDR - luma >= thresh) return true
            const lUR = getL(px + d, py - d)
            const lDL = getL(px - d, py + d)
            if (lUR - luma >= thresh && lDL - luma >= thresh) return true
            return false
          }
          if (isValleyAt(rStep) || isValleyAt(rStep2)) {
            highStrokeMask[idx] = 1
          }
        }
      }
    }

    const seamSq = 38 * 38
    for (let py = 0; py < workH; py++) {
      for (let px = 0; px < workW; px++) {
        const idx = py * workW + px
        if (highStrokeMask[idx] === 1) continue
        const off = idx * 4
        if (srcData[off + 3] < 128) continue
        const r = srcData[off]
        const g = srcData[off + 1]
        const b = srcData[off + 2]

        const checkDiff = (nOff: number): boolean => {
          if (srcData[nOff + 3] < 128) return false
          const dr = r - srcData[nOff]
          const dg = g - srcData[nOff + 1]
          const db = b - srcData[nOff + 2]
          return dr * dr + dg * dg + db * db > seamSq
        }

        if (
          (px > 0 && checkDiff(off - 4)) ||
          (px + 1 < workW && checkDiff(off + 4)) ||
          (py > 0 && checkDiff(off - workW * 4)) ||
          (py + 1 < workH && checkDiff(off + workW * 4))
        ) {
          seamMask[idx] = 1
        }
      }
    }
  }

  // Step 2: Downsample ONLY surviving foreground pixels (alpha >= 128) into exact (dstW x dstH)
  const outCanvas = document.createElement('canvas')
  outCanvas.width = dstW
  outCanvas.height = dstH
  const octx = outCanvas.getContext('2d', { willReadFrequently: true })!
  const outImg = octx.createImageData(dstW, dstH)
  const outData = outImg.data
  const outStrokeMask = options.cartoonMode ? new Uint8Array(dstW * dstH) : null

  interface SoftCluster {
    count: number
    cleanCount: number
    sumR: number
    sumG: number
    sumB: number
    meanR: number
    meanG: number
    meanB: number
    isStroke: boolean
  }

  const outlineRatio =
    options.outlineWeight === 'thin'
      ? 0.44
      : options.outlineWeight === 'bold'
      ? 0.2
      : 0.28

  for (let dy = 0; dy < dstH; dy++) {
    const y0 = Math.floor((dy * workH) / dstH)
    const y1 = Math.max(y0 + 1, Math.floor(((dy + 1) * workH) / dstH))
    for (let dx = 0; dx < dstW; dx++) {
      const x0 = Math.floor((dx * workW) / dstW)
      const x1 = Math.max(x0 + 1, Math.floor(((dx + 1) * workW) / dstW))

      let totalPx = 0
      let opaquePx = 0
      let cleanNonStrokePx = 0
      let sumR = 0
      let sumG = 0
      let sumB = 0
      let strokePx = 0
      let strokeR = 0
      let strokeG = 0
      let strokeB = 0
      const clusters: SoftCluster[] | null = options.cartoonMode ? [] : null

      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          totalPx++
          const pIdx = py * workW + px
          const off = pIdx * 4
          if (srcData[off + 3] < 128) continue
          opaquePx++
          const r = srcData[off]
          const g = srcData[off + 1]
          const b = srcData[off + 2]
          sumR += r
          sumG += g
          sumB += b

          if (clusters) {
            const isStroke = highStrokeMask !== null && highStrokeMask[pIdx] === 1
            const isClean = !isStroke && (!seamMask || seamMask[pIdx] === 0)
            if (isStroke) {
              strokePx++
              strokeR += r
              strokeG += g
              strokeB += b
            } else if (isClean) {
              cleanNonStrokePx++
            }

            // Boundary-free soft RGB clustering (radius 26) avoids 16-bin bit-shift flip-flopping
            let matchedCluster: SoftCluster | null = null
            for (let ci = 0; ci < clusters.length; ci++) {
              const cl = clusters[ci]
              const dr = r - cl.meanR
              const dg = g - cl.meanG
              const db = b - cl.meanB
              if (dr * dr + dg * dg + db * db <= 26 * 26) {
                matchedCluster = cl
                break
              }
            }
            if (matchedCluster) {
              matchedCluster.count++
              if (isClean) matchedCluster.cleanCount++
              matchedCluster.sumR += r
              matchedCluster.sumG += g
              matchedCluster.sumB += b
              matchedCluster.meanR = matchedCluster.sumR / matchedCluster.count
              matchedCluster.meanG = matchedCluster.sumG / matchedCluster.count
              matchedCluster.meanB = matchedCluster.sumB / matchedCluster.count
            } else {
              clusters.push({
                count: 1,
                cleanCount: isClean ? 1 : 0,
                sumR: r,
                sumG: g,
                sumB: b,
                meanR: r,
                meanG: g,
                meanB: b,
                isStroke
              })
            }
          }
        }
      }

      const cellIdx = dy * dstW + dx
      const oOff = cellIdx * 4

      // Pixel-Art 1:1 Center-Core Sampling: reads ONLY the central 50%x50% core of each pixel block
      // so 1-cell outlines NEVER bloat to 2 cells, JPG block-edge ringing disappears, and 1-cell blush dots stay 100% crisp!
      if (options.pixelArtMode) {
        const bw = x1 - x0
        const bh = y1 - y0
        const cx0 = x0 + Math.floor(bw * 0.25)
        const cx1 = Math.max(cx0 + 1, x1 - Math.floor(bw * 0.25))
        const cy0 = y0 + Math.floor(bh * 0.25)
        const cy1 = Math.max(cy0 + 1, y1 - Math.floor(bh * 0.25))

        let coreTotal = 0
        let coreOpaque = 0
        let cR = 0
        let cG = 0
        let cB = 0
        for (let py = cy0; py < cy1; py++) {
          for (let px = cx0; px < cx1; px++) {
            coreTotal++
            const off = (py * workW + px) * 4
            if (srcData[off + 3] < 128) continue
            coreOpaque++
            cR += srcData[off]
            cG += srcData[off + 1]
            cB += srcData[off + 2]
          }
        }
        if (coreOpaque < Math.max(1, coreTotal * 0.45)) {
          outData[oOff + 3] = 0
        } else {
          outData[oOff] = Math.round(cR / coreOpaque)
          outData[oOff + 1] = Math.round(cG / coreOpaque)
          outData[oOff + 2] = Math.round(cB / coreOpaque)
          outData[oOff + 3] = 255
        }
        continue
      }

      // Cell is empty if foreground coverage is below threshold
      const coverageThresh = options.cartoonMode ? 0.35 : 0.44
      if (opaquePx < totalPx * coverageThresh) {
        outData[oOff + 3] = 0
        continue
      }

      if (clusters) {
        // Prefer clean non-seam interior pixels whenever at least 2 exist, eliminating muddy AA halos!
        const useCleanWeight = cleanNonStrokePx >= 2
        const nonStrokeDenom = Math.max(1, useCleanWeight ? cleanNonStrokePx : opaquePx - strokePx)
        let vividAccent: SoftCluster | null = null
        let bestFill: SoftCluster | null = null
        let bestFillScore = -1
        let bestVividScore = -1

        for (let ci = 0; ci < clusters.length; ci++) {
          const cl = clusters[ci]
          if (cl.isStroke) continue
          const score = useCleanWeight ? cl.cleanCount : cl.count
          if (score <= 0) continue
          const chroma =
            Math.max(cl.meanR, cl.meanG, cl.meanB) - Math.min(cl.meanR, cl.meanG, cl.meanB)
          if (chroma >= 42 && score >= nonStrokeDenom * 0.34 && score > bestVividScore) {
            bestVividScore = score
            vividAccent = cl
          }
          if (score > bestFillScore) {
            bestFillScore = score
            bestFill = cl
          }
        }

        // Preserve crisp line-art outlines (black OR warm brown/colored!) unless a strong vivid accent fills the cell
        const effectiveOutlineRatio = vividAccent ? Math.max(outlineRatio, 0.46) : outlineRatio
        if (strokePx >= Math.max(1, opaquePx * effectiveOutlineRatio)) {
          outData[oOff] = Math.round(strokeR / strokePx)
          outData[oOff + 1] = Math.round(strokeG / strokePx)
          outData[oOff + 2] = Math.round(strokeB / strokePx)
          outData[oOff + 3] = 255
          if (outStrokeMask) outStrokeMask[cellIdx] = 1
          continue
        }

        const chosen = vividAccent ?? bestFill ?? clusters[0]
        if (chosen) {
          outData[oOff] = Math.round(chosen.meanR)
          outData[oOff + 1] = Math.round(chosen.meanG)
          outData[oOff + 2] = Math.round(chosen.meanB)
          outData[oOff + 3] = 255
        }
      } else {
        // Photo mode: foreground-only mean (zero background color bleeding!)
        outData[oOff] = Math.round(sumR / opaquePx)
        outData[oOff + 1] = Math.round(sumG / opaquePx)
        outData[oOff + 2] = Math.round(sumB / opaquePx)
        outData[oOff + 3] = 255
      }
    }
  }

  octx.putImageData(outImg, 0, 0)
  return { canvas: outCanvas, strokeMask: outStrokeMask }
}

/**
 * Edge-preserving 3x3 bilateral smoother for Cartoon Mode:
 * flattens tiny JPEG/shading fluctuations inside uniform regions (like smooth grey fur)
 * BEFORE discrete bead quantization, eliminating Voronoi boundary speckling while keeping
 * sharp outlines, eyes, and color borders 100% crisp.
 */
function applyCartoonEdgePreservingSmooth(
  bufR: Float32Array,
  bufG: Float32Array,
  bufB: Float32Array,
  emptyMask: Uint8Array,
  width: number,
  height: number,
  passes = 2
): void {
  const total = width * height
  const tmpR = new Float32Array(total)
  const tmpG = new Float32Array(total)
  const tmpB = new Float32Array(total)
  const radiusSq = 32 * 32

  for (let p = 0; p < passes; p++) {
    tmpR.set(bufR)
    tmpG.set(bufG)
    tmpB.set(bufB)

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x
        if (emptyMask[idx] === 1) continue

        const r0 = tmpR[idx]
        const g0 = tmpG[idx]
        const b0 = tmpB[idx]
        let sumR = r0 * 2
        let sumG = g0 * 2
        let sumB = b0 * 2
        let sumW = 2

        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy
          if (ny < 0 || ny >= height) continue
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue
            const nx = x + dx
            if (nx < 0 || nx >= width) continue
            const nIdx = ny * width + nx
            if (emptyMask[nIdx] === 1) continue

            const dr = tmpR[nIdx] - r0
            const dg = tmpG[nIdx] - g0
            const db = tmpB[nIdx] - b0
            if (dr * dr + dg * dg + db * db <= radiusSq) {
              const w = dx === 0 || dy === 0 ? 1.0 : 0.65
              sumR += tmpR[nIdx] * w
              sumG += tmpG[nIdx] * w
              sumB += tmpB[nIdx] * w
              sumW += w
            }
          }
        }

        bufR[idx] = sumR / sumW
        bufG[idx] = sumG / sumW
        bufB[idx] = sumB / sumW
      }
    }
  }
}

/**
 * Connected-Component Flat Region Flattening for Cartoon Mode:
 * AI-generated / JPEG "flat" cartoons often contain subtle +/-15 RGB shading fluctuations
 * inside a single fur/clothing block. When that subtle drift straddles the Voronoi midpoint
 * between two Mard bead colors, the body breaks into mottled two-tone camo speckles.
 * Grouping 4-connected interior pixels (bounded by both neighbor step <=22 and region mean <=34,
 * never crossing dark outlines or sharp cel-edges) and unifying each connected region to its
 * mean RGB before bead snapping makes every cartoon surface spotless while preserving crisp details.
 */
function flattenCartoonRegions(
  bufR: Float32Array,
  bufG: Float32Array,
  bufB: Float32Array,
  emptyMask: Uint8Array,
  strokeMask: Uint8Array | null,
  width: number,
  height: number
): void {
  const total = width * height
  const visited = new Uint8Array(total)
  const queue = new Int32Array(total)
  const neighborMaxSq = 18 * 18
  const regionMaxSq = 28 * 28

  const isOutlineWall = (idx: number): boolean => {
    if (strokeMask && strokeMask[idx] === 1) return true
    const r = bufR[idx]
    const g = bufG[idx]
    const b = bufB[idx]
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const chroma = Math.max(r, g, b) - Math.min(r, g, b)
    return luma < 74 && chroma < 48
  }

  // Unify outline stroke pixels (black OR warm brown!) within RGB<=40 of the dominant outline color
  // so outlines stay crisp & consistent without splitting into 4-5 mottled edge tones
  let inkCount = 0
  let inkR = 0
  let inkG = 0
  let inkB = 0
  for (let i = 0; i < total; i++) {
    if (emptyMask[i] === 1 || !isOutlineWall(i)) continue
    inkCount++
    inkR += bufR[i]
    inkG += bufG[i]
    inkB += bufB[i]
  }
  if (inkCount >= 4) {
    const mR = inkR / inkCount
    const mG = inkG / inkCount
    const mB = inkB / inkCount
    for (let i = 0; i < total; i++) {
      if (emptyMask[i] === 1 || !isOutlineWall(i)) continue
      const dr = bufR[i] - mR
      const dg = bufG[i] - mG
      const db = bufB[i] - mB
      if (dr * dr + dg * dg + db * db <= 42 * 42) {
        bufR[i] = mR
        bufG[i] = mG
        bufB[i] = mB
      }
    }
  }

  for (let seed = 0; seed < total; seed++) {
    if (visited[seed] || emptyMask[seed] === 1 || isOutlineWall(seed)) continue

    let head = 0
    let tail = 0
    visited[seed] = 1
    queue[tail++] = seed

    let sumR = bufR[seed]
    let sumG = bufG[seed]
    let sumB = bufB[seed]
    let count = 1

    const tryAdd = (curIdx: number, nIdx: number) => {
      if (visited[nIdx] || emptyMask[nIdx] === 1 || isOutlineWall(nIdx)) return
      const drN = bufR[nIdx] - bufR[curIdx]
      const dgN = bufG[nIdx] - bufG[curIdx]
      const dbN = bufB[nIdx] - bufB[curIdx]
      if (drN * drN + dgN * dgN + dbN * dbN > neighborMaxSq) return

      const meanR = sumR / count
      const meanG = sumG / count
      const meanB = sumB / count
      const drM = bufR[nIdx] - meanR
      const dgM = bufG[nIdx] - meanG
      const dbM = bufB[nIdx] - meanB
      if (drM * drM + dgM * dgM + dbM * dbM > regionMaxSq) return

      // Hue / rosy-blush barrier: prevent soft pink cheek blush (higher R-G) from being flattened into peach skin!
      const rgDiff = Math.abs((bufR[nIdx] - bufG[nIdx]) - (meanR - meanG))
      const gbDiff = Math.abs((bufG[nIdx] - bufB[nIdx]) - (meanG - meanB))
      if (rgDiff > 11 || gbDiff > 11) return

      visited[nIdx] = 1
      queue[tail++] = nIdx
      sumR += bufR[nIdx]
      sumG += bufG[nIdx]
      sumB += bufB[nIdx]
      count++
    }

    while (head < tail) {
      const cur = queue[head++]
      const x = cur % width
      const y = (cur - x) / width
      if (x > 0) tryAdd(cur, cur - 1)
      if (x + 1 < width) tryAdd(cur, cur + 1)
      if (y > 0) tryAdd(cur, cur - width)
      if (y + 1 < height) tryAdd(cur, cur + width)
    }

    if (count >= 2) {
      const avgR = sumR / count
      const avgG = sumG / count
      const avgB = sumB / count
      for (let i = 0; i < tail; i++) {
        const idx = queue[i]
        bufR[idx] = avgR
        bufG[idx] = avgG
        bufB[idx] = avgB
      }
    }
  }
}

/**
 * Merges visually near-identical minor bead colors into dominant bead colors
 * while strictly protecting small high-contrast facial details (dark pupils/outlines,
 * pure highlights, and distinct saturated accent hues like eyes, blush, and lips).
 */
function consolidateSimilarColors(
  grid: Array<string | null>,
  mergeDeltaE: number,
  metric: DeltaEMetric
): void {
  if (mergeDeltaE <= 0) return
  const counts = new Map<string, number>()
  let totalBeads = 0
  for (let i = 0; i < grid.length; i++) {
    const c = grid[i]
    if (!c) continue
    counts.set(c, (counts.get(c) ?? 0) + 1)
    totalBeads++
  }
  if (counts.size <= 1) return

  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])
  const primaries: BeadColor[] = []
  const remap = new Map<string, string>()
  const minorCutoff = Math.max(4, Math.round(totalBeads * 0.015))

  for (const [code, count] of sorted) {
    const bead = getBeadByCode(code)
    if (!bead) continue
    const [L, a, b] = bead.lab
    const chroma = Math.hypot(a, b)
    // Protect critical focal details (eyes/outlines L<20, catchlights L>94, vivid accents, and rosy blush a*>16)
    const isProtectedDetail = L < 20 || L > 94 || chroma > 24 || a > 16
    const threshold = isProtectedDetail
      ? mergeDeltaE * 0.45
      : count <= minorCutoff
      ? mergeDeltaE * 1.35
      : mergeDeltaE

    let bestTarget: BeadColor | null = null
    let bestDist = Infinity
    for (const p of primaries) {
      const d = computeDeltaE(bead.lab, p.lab, metric)
      if (d <= threshold && d < bestDist) {
        bestDist = d
        bestTarget = p
      }
    }

    if (bestTarget) {
      remap.set(code, bestTarget.code)
    } else {
      primaries.push(bead)
    }
  }

  if (remap.size === 0) return
  for (let i = 0; i < grid.length; i++) {
    const c = grid[i]
    if (c && remap.has(c)) {
      grid[i] = remap.get(c)!
    }
  }
}

/**
 * Converts an HTMLImageElement into a pixel-accurate Perler Bead blueprint grid
 * using either Cartoon Flat-Color Mode (dominant block pooling + outline preservation +
 * color consolidation + denoise) or Photo Mode (progressive downsampling + unsharp mask +
 * Floyd-Steinberg dithering).
 */
export function convertImageToBeadGrid(
  img: HTMLImageElement,
  options: ConvertOptions
): ConversionResult {
  const width = Math.max(1, Math.min(208, Math.round(options.targetWidth)))
  const height = Math.max(1, Math.min(208, Math.round(options.targetHeight)))

  // Render image onto an offscreen canvas at exact output pixel dimensions
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    throw new Error('Failed to create offscreen 2D context for image conversion.')
  }

  ctx.clearRect(0, 0, width, height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  // Optional horizontal / vertical mirror before sampling
  ctx.save()
  if (options.mirrorH || options.mirrorV) {
    ctx.translate(options.mirrorH ? width : 0, options.mirrorV ? height : 0)
    ctx.scale(options.mirrorH ? -1 : 1, options.mirrorV ? -1 : 1)
  }

  const fullW = img.naturalWidth || img.width
  const fullH = img.naturalHeight || img.height
  const baseCrop = options.autoTrimMargin
    ? computeTrimmedSourceRect(img, options.removeBg, options.bgColor, options.bgTolerance)
    : { sx: 0, sy: 0, sw: fullW, sh: fullH }

  // Apply interactive subject zoom & pan crop (1.0x ~ 3.0x) so users can frame faces/details closely!
  const zoom = Math.max(1, Math.min(3, options.cropZoom || 1))
  let crop = baseCrop
  if (zoom > 1.001) {
    const zw = baseCrop.sw / zoom
    const zh = baseCrop.sh / zoom
    const maxShiftX = (baseCrop.sw - zw) / 2
    const maxShiftY = (baseCrop.sh - zh) / 2
    const shiftX = ((options.cropOffsetX || 0) / 50) * maxShiftX
    const shiftY = ((options.cropOffsetY || 0) / 50) * maxShiftY
    crop = {
      sx: Math.max(0, Math.min(fullW - zw, baseCrop.sx + maxShiftX + shiftX)),
      sy: Math.max(0, Math.min(fullH - zh, baseCrop.sy + maxShiftY + shiftY)),
      sw: zw,
      sh: zh
    }
  }

  const srcAspect = crop.sw / Math.max(1, crop.sh)
  const dstAspect = width / Math.max(1, height)

  let alignedStrokeMask: Uint8Array | null = options.cartoonMode ? new Uint8Array(width * height) : null

  if (options.fitMode === 'cover') {
    let sx = crop.sx
    let sy = crop.sy
    let sw = crop.sw
    let sh = crop.sh
    if (srcAspect > dstAspect) {
      sw = crop.sh * dstAspect
      sx = crop.sx + (crop.sw - sw) / 2
    } else {
      sh = crop.sw / dstAspect
      sy = crop.sy + (crop.sh - sh) / 2
    }
    const stepped = highResMaskAndDownsample(img, sx, sy, sw, sh, width, height, options)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(stepped.canvas, 0, 0, stepped.canvas.width, stepped.canvas.height, 0, 0, width, height)
    if (alignedStrokeMask && stepped.strokeMask) {
      for (let y = 0; y < height; y++) {
        const syM = options.mirrorV ? height - 1 - y : y
        for (let x = 0; x < width; x++) {
          const sxM = options.mirrorH ? width - 1 - x : x
          alignedStrokeMask[y * width + x] = stepped.strokeMask[syM * width + sxM]
        }
      }
    }
  } else {
    let dx = 0
    let dy = 0
    let dw = width
    let dh = height
    if (srcAspect > dstAspect) {
      dh = Math.max(1, Math.round(width / srcAspect))
      dy = Math.floor((height - dh) / 2)
    } else {
      dw = Math.max(1, Math.round(height * srcAspect))
      dx = Math.floor((width - dw) / 2)
    }
    const stepped = highResMaskAndDownsample(
      img,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      dw,
      dh,
      options
    )
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(stepped.canvas, 0, 0, stepped.canvas.width, stepped.canvas.height, dx, dy, dw, dh)
    if (alignedStrokeMask && stepped.strokeMask) {
      for (let ly = 0; ly < dh; ly++) {
        const ty = options.mirrorV ? height - 1 - (dy + ly) : dy + ly
        for (let lx = 0; lx < dw; lx++) {
          const tx = options.mirrorH ? width - 1 - (dx + lx) : dx + lx
          alignedStrokeMask[ty * width + tx] = stepped.strokeMask[ly * dw + lx]
        }
      }
    }
  }
  ctx.restore()

  const imageData = ctx.getImageData(0, 0, width, height)
  const rawRgba = imageData.data
  const total = width * height

  // Background removal already ran cleanly at high resolution before downsampling!
  // Only transparent cells (alpha < 128) map to empty grid cells now.
  const emptyMask = new Uint8Array(total)
  for (let i = 0; i < total; i++) {
    if (rawRgba[i * 4 + 3] < 128) {
      emptyMask[i] = 1
    }
  }

  // Floating-point RGB working buffer for preprocessing + optional sharpen + Floyd-Steinberg diffusion
  const bufR = new Float32Array(total)
  const bufG = new Float32Array(total)
  const bufB = new Float32Array(total)

  const hasColorAdjust =
    options.brightness !== 0 || options.contrast !== 0 || options.saturation !== 0

  for (let i = 0; i < total; i++) {
    if (emptyMask[i] === 1) continue
    const off = i * 4
    let r = rawRgba[off]
    let g = rawRgba[off + 1]
    let b = rawRgba[off + 2]
    if (hasColorAdjust) {
      ;[r, g, b] = adjustPixelColor(
        r,
        g,
        b,
        options.brightness,
        options.contrast,
        options.saturation
      )
    }
    bufR[i] = r
    bufG[i] = g
    bufB[i] = b
  }

  // In Cartoon Flat-Color Mode (not Pixel-Art 1:1 or soft Illustration), smooth tiny noise & unify flat regions
  // so smooth fur/clothes never mottle, while soft blush & gradients remain untouched in Illustration/Pixel modes!
  if (options.cartoonMode && !options.pixelArtMode) {
    applyCartoonEdgePreservingSmooth(bufR, bufG, bufB, emptyMask, width, height, options.colorMergeDeltaE >= 6 ? 2 : 1)
    if (options.colorMergeDeltaE >= 6) {
      flattenCartoonRegions(bufR, bufG, bufB, emptyMask, alignedStrokeMask, width, height)
    }
  }

  // Optional 3x3 unsharp mask to crisp up eyes/edges on small pixel grids
  if (options.sharpen > 0) {
    applyUnsharpMask(bufR, bufG, bufB, emptyMask, width, height, options.sharpen)
  }

  const labSamples: Array<[number, number, number]> = []
  if (options.useColorLimit) {
    for (let i = 0; i < total; i++) {
      if (emptyMask[i] === 1) continue
      labSamples.push(rgbToLab(clampByte(bufR[i]), clampByte(bufG[i]), clampByte(bufB[i])))
    }
  }

  // Active palette locked to kit (48/72/96/144/221/291) + special-effect & out-of-stock exclusion
  const kit = options.paletteKit ?? options.paletteSeries
  const excludedSet =
    options.excludedCodes && options.excludedCodes.length > 0
      ? new Set(options.excludedCodes)
      : undefined
  let candidates = getPaletteByKit(kit, options.excludeSpecialEffects, excludedSet)
  if (candidates.length === 0) {
    candidates = getActivePalette(options.paletteSeries, options.excludeSpecialEffects)
  }
  if (options.useColorLimit && options.maxColors > 0) {
    candidates = selectReducedPalette(
      labSamples,
      candidates,
      Math.max(2, Math.min(64, options.maxColors)),
      options.deltaEMetric
    )
  }

  const matcher = new BeadColorMatcher(candidates, options.deltaEMetric)
  const grid = new Array<string | null>(total).fill(null)
  const ditherFactor = Math.max(0, Math.min(1, (options.ditherStrength ?? 75) / 100))

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x
      if (emptyMask[idx] === 1) {
        grid[idx] = null
        continue
      }

      const oldR = clampByte(bufR[idx])
      const oldG = clampByte(bufG[idx])
      const oldB = clampByte(bufB[idx])

      const matched = matcher.matchRgb(oldR, oldG, oldB)
      grid[idx] = matched.code

      if (options.dithering && ditherFactor > 0) {
        const errR = (oldR - matched.rgb[0]) * ditherFactor
        const errG = (oldG - matched.rgb[1]) * ditherFactor
        const errB = (oldB - matched.rgb[2]) * ditherFactor

        const diffuse = (nx: number, ny: number, weight: number) => {
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) return
          const nIdx = ny * width + nx
          if (emptyMask[nIdx] === 1) return
          bufR[nIdx] = Math.max(0, Math.min(255, bufR[nIdx] + errR * weight))
          bufG[nIdx] = Math.max(0, Math.min(255, bufG[nIdx] + errG * weight))
          bufB[nIdx] = Math.max(0, Math.min(255, bufB[nIdx] + errB * weight))
        }

        diffuse(x + 1, y, 7 / 16)
        diffuse(x - 1, y + 1, 3 / 16)
        diffuse(x, y + 1, 5 / 16)
        diffuse(x + 1, y + 1, 1 / 16)
      }
    }
  }

  // Post-pass 1: Consolidate visually similar shades into clean dominant flat colors
  if (options.colorMergeDeltaE > 0) {
    consolidateSimilarColors(grid, options.colorMergeDeltaE, options.deltaEMetric)
  }

  // Post-pass 2: In Cartoon Flat-Color Mode, clean up isolated 1-bead AND 2-bead stray speckles automatically
  // (strictly protecting outlines, eyes, highlights, AND rosy cheek blush dots a*>16!)
  if (options.cartoonMode && !options.pixelArtMode && options.colorMergeDeltaE >= 6) {
    const { deltas } = computeDenoiseDeltas(grid, width, height)
    for (let i = 0; i < deltas.length; i++) {
      const idx = deltas[i].index
      if (alignedStrokeMask && alignedStrokeMask[idx] === 1) continue
      const prevBead = getBeadByCode(deltas[i].prev)
      if (prevBead) {
        const [L, a, b] = prevBead.lab
        if (L < 22 || L > 93 || Math.hypot(a, b) > 24 || a > 16) continue
      }
      grid[idx] = deltas[i].next
    }
    cleanupTwoBeadSpeckles(grid, alignedStrokeMask, width, height)
  }

  // Recount exact final stats after consolidation/denoise
  const finalUnique = new Set<string>()
  let finalTotal = 0
  for (let i = 0; i < grid.length; i++) {
    const c = grid[i]
    if (c !== null) {
      finalTotal++
      finalUnique.add(c)
    }
  }

  return {
    grid,
    width,
    height,
    totalBeads: finalTotal,
    uniqueColors: finalUnique.size
  }
}

/**
 * Cleans stray 2-bead micro-islands of non-focal edge noise (e.g. two stray grey pixels
 * sitting inside a large flat region) while strictly protecting dark ink, bright white
 * highlights, and vivid accent hues (eyes/blush/lips).
 */
function cleanupTwoBeadSpeckles(
  grid: Array<string | null>,
  strokeMask: Uint8Array | null,
  width: number,
  height: number
): void {
  const total = width * height
  const visited = new Uint8Array(total)

  for (let i = 0; i < total; i++) {
    if (visited[i]) continue
    if (strokeMask && strokeMask[i] === 1) continue
    const code = grid[i]
    if (!code) continue
    const bead = getBeadByCode(code)
    if (!bead) continue
    const [L, a, b] = bead.lab
    const chroma = Math.hypot(a, b)
    // Never erase black pupils/lines, pure white highlights, vivid eye accents, or rosy blush dots
    if (L < 22 || L > 93 || chroma > 24 || a > 16) continue

    // Check 4-connected component up to size 3
    const comp = [i]
    visited[i] = 1
    let head = 0
    while (head < comp.length && comp.length <= 3) {
      const cur = comp[head++]
      const cx = cur % width
      const cy = (cur - cx) / width
      const neighs = [
        cx > 0 ? cur - 1 : -1,
        cx + 1 < width ? cur + 1 : -1,
        cy > 0 ? cur - width : -1,
        cy + 1 < height ? cur + width : -1
      ]
      for (const n of neighs) {
        if (n >= 0 && !visited[n] && grid[n] === code) {
          visited[n] = 1
          comp.push(n)
        }
      }
    }

    if (comp.length > 2) continue

    // Count surrounding 4-connected non-empty neighbor colors
    const borderCounts = new Map<string, number>()
    let totalBorder = 0
    for (const cur of comp) {
      const cx = cur % width
      const cy = (cur - cx) / width
      const neighs = [
        cx > 0 ? cur - 1 : -1,
        cx + 1 < width ? cur + 1 : -1,
        cy > 0 ? cur - width : -1,
        cy + 1 < height ? cur + width : -1
      ]
      for (const n of neighs) {
        if (n < 0) continue
        const nc = grid[n]
        if (!nc || nc === code) continue
        totalBorder++
        borderCounts.set(nc, (borderCounts.get(nc) ?? 0) + 1)
      }
    }

    if (totalBorder < 3) continue
    let bestCode: string | null = null
    let bestCnt = 0
    for (const [nc, cnt] of borderCounts.entries()) {
      if (cnt > bestCnt) {
        bestCnt = cnt
        bestCode = nc
      }
    }
    if (bestCode && bestCnt >= Math.ceil(totalBorder * 0.67)) {
      for (const cur of comp) {
        grid[cur] = bestCode
      }
    }
  }
}

export type ImageStyleKind = 'cartoon' | 'illustration' | 'photo'

/**
 * 3-tier foreground image classifier:
 * - 'cartoon': crisp flat-color cartoons, anime, stickers, line-art icons
 * - 'illustration': soft-shaded chibi, 3D cute figurines, watercolor illustrations
 * - 'photo': continuous real-world photography / complex paintings
 */
export function classifyImageStyle(
  img: HTMLImageElement,
  bgColor?: readonly [number, number, number]
): ImageStyleKind {
  // Sample at high enough resolution (up to 360px, preserving aspect ratio) so slim cartoons
  // with crisp outlines NEVER get blurred into false-positive "photos"!
  const natW = img.naturalWidth || img.width || 256
  const natH = img.naturalHeight || img.height || 256
  const scale = Math.min(1, 360 / Math.max(natW, natH))
  const w = Math.max(32, Math.round(natW * scale))
  const h = Math.max(32, Math.round(natH * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return 'cartoon'
  ctx.drawImage(img, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h).data

  let pairs = 0
  let flatPairs = 0
  let fgPx = 0
  let darkInkPx = 0
  const buckets = new Map<number, number>()
  const isBg = (off: number) =>
    bgColor
      ? rgbDistance([data[off], data[off + 1], data[off + 2]], bgColor) <= 30
      : false

  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x + 1 < w; x++) {
      const o1 = (y * w + x) * 4
      const o2 = o1 + 4
      if (data[o1 + 3] < 128) continue
      const bg1 = isBg(o1)
      if (!bg1) {
        fgPx++
        const r = data[o1]
        const g = data[o1 + 1]
        const b = data[o1 + 2]
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
        const chroma = Math.max(r, g, b) - Math.min(r, g, b)
        if (luma < 72 && chroma < 46) darkInkPx++
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
        buckets.set(key, (buckets.get(key) ?? 0) + 1)
      }
      if (data[o2 + 3] < 128) continue
      if (bg1 && isBg(o2)) continue
      pairs++
      const diff =
        Math.abs(data[o1] - data[o2]) +
        Math.abs(data[o1 + 1] - data[o2 + 1]) +
        Math.abs(data[o1 + 2] - data[o2 + 2])
      if (diff <= 18) flatPairs++
    }
  }

  // How many quantized RGB buckets cover 85% of foreground pixels? (Cartoons use very few!)
  const sortedBuckets = Array.from(buckets.values()).sort((a, b) => b - a)
  let accum = 0
  let bucketsFor85 = 0
  const target85 = fgPx * 0.85
  for (let i = 0; i < sortedBuckets.length; i++) {
    accum += sortedBuckets[i]
    bucketsFor85++
    if (accum >= target85) break
  }

  const flatRatio = pairs > 0 ? flatPairs / pairs : 1
  const inkRatio = fgPx > 0 ? darkInkPx / fgPx : 0

  if (bucketsFor85 <= 14 || flatRatio >= 0.62 || (flatRatio >= 0.42 && inkRatio >= 0.05)) {
    return 'cartoon'
  }
  if (bucketsFor85 <= 30 || flatRatio >= 0.34) {
    return 'illustration'
  }
  return 'photo'
}

export function detectIsCartoonImage(
  img: HTMLImageElement,
  bgColor?: readonly [number, number, number]
): boolean {
  return classifyImageStyle(img, bgColor) !== 'photo'
}

/**
 * Estimates the native logical pixel-art grid dimensions (width x height in beads)
 * for pixel-art source images (e.g. AI-generated pixel-art stickers) by analyzing
 * periodic gradient spikes (autocorrelation of row/column edge energy) across the trimmed subject.
 */
export function detectNativePixelGrid(
  img: HTMLImageElement,
  removeBg: boolean,
  bgColor: readonly [number, number, number],
  bgTolerance: number
): { width: number; height: number; pitch: number; confidence: number } {
  const crop = computeTrimmedSourceRect(img, removeBg, bgColor, bgTolerance)

  // Work at up to 768px on the cropped subject so block edges are sharp
  const maxWork = 768
  const scale = Math.min(1, maxWork / Math.max(crop.sw, crop.sh))
  const w = Math.max(32, Math.round(crop.sw * scale))
  const h = Math.max(32, Math.round(crop.sh * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    return { width: 64, height: 64, pitch: 8, confidence: 0 }
  }
  ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h).data

  const colEnergy = new Float64Array(w)
  const rowEnergy = new Float64Array(h)

  for (let y = 1; y < h; y++) {
    for (let x = 1; x < w; x++) {
      const off = (y * w + x) * 4
      const offL = off - 4
      const offU = off - w * 4
      const gx =
        Math.abs(data[off] - data[offL]) +
        Math.abs(data[off + 1] - data[offL + 1]) +
        Math.abs(data[off + 2] - data[offL + 2])
      const gy =
        Math.abs(data[off] - data[offU]) +
        Math.abs(data[off + 1] - data[offU + 1]) +
        Math.abs(data[off + 2] - data[offU + 2])
      if (gx > 32) colEnergy[x] += gx
      if (gy > 32) rowEnergy[y] += gy
    }
  }

  // Zero-mean normalize signals before autocorrelation
  const normalize = (arr: Float64Array) => {
    let mean = 0
    for (let i = 0; i < arr.length; i++) mean += arr[i]
    mean /= Math.max(1, arr.length)
    let norm = 0
    for (let i = 0; i < arr.length; i++) {
      arr[i] -= mean
      norm += arr[i] * arr[i]
    }
    return Math.sqrt(norm) || 1
  }
  const normC = normalize(colEnergy)
  const normR = normalize(rowEnergy)

  // Search integer pitch lags p in [4..28] corresponding to grids roughly 24..180 cells wide
  const minLag = Math.max(4, Math.floor(Math.max(w, h) / 160))
  const maxLag = Math.min(32, Math.floor(Math.min(w, h) / 18))
  let bestLag = Math.max(minLag, Math.round(Math.max(w, h) / 72))
  let bestScore = -Infinity

  for (let lag = minLag; lag <= maxLag; lag++) {
    let scC = 0
    for (let x = lag; x < w; x++) scC += colEnergy[x] * colEnergy[x - lag]
    let scR = 0
    for (let y = lag; y < h; y++) scR += rowEnergy[y] * rowEnergy[y - lag]

    // Combine normalized lag correlation + slight harmonic bonus at 2*lag (characteristic of periodic pixel grids!)
    let score = scC / (normC * normC) + scR / (normR * normR)
    if (lag * 2 < Math.min(w, h) * 0.45) {
      let sc2C = 0
      for (let x = lag * 2; x < w; x++) sc2C += colEnergy[x] * colEnergy[x - lag * 2]
      let sc2R = 0
      for (let y = lag * 2; y < h; y++) sc2R += rowEnergy[y] * rowEnergy[y - lag * 2]
      score += 0.45 * (sc2C / (normC * normC) + sc2R / (normR * normR))
    }

    if (score > bestScore) {
      bestScore = score
      bestLag = lag
    }
  }

  // Refine pitch to 0.25px sub-pixel precision around bestLag by measuring phase alignment energy
  let refinedPitch = bestLag
  let bestPhaseEnergy = -1
  for (let p = Math.max(3.5, bestLag - 1.2); p <= bestLag + 1.2; p += 0.2) {
    let peakSum = 0
    let samples = 0
    for (let pos = p; pos < w - 1; pos += p) {
      const idx = Math.round(pos)
      peakSum += Math.max(0, colEnergy[idx])
      samples++
    }
    for (let pos = p; pos < h - 1; pos += p) {
      const idx = Math.round(pos)
      peakSum += Math.max(0, rowEnergy[idx])
      samples++
    }
    const avgPeak = samples > 0 ? peakSum / samples : 0
    if (avgPeak > bestPhaseEnergy) {
      bestPhaseEnergy = avgPeak
      refinedPitch = p
    }
  }

  const estW = Math.max(16, Math.min(208, Math.round(w / refinedPitch)))
  const estH = Math.max(16, Math.min(208, Math.round(h / refinedPitch)))
  return {
    width: estW,
    height: estH,
    pitch: refinedPitch / scale,
    confidence: Math.max(0, bestScore)
  }
}

/**
 * Samples the RGB color at a normalized coordinate (0..1, 0..1) on an image
 * for the interactive solid-background eyedropper.
 */
export function sampleImageColorAt(
  img: HTMLImageElement,
  normX: number,
  normY: number
): [number, number, number] {
  const srcW = img.naturalWidth || img.width
  const srcH = img.naturalHeight || img.height
  const px = Math.max(0, Math.min(srcW - 1, Math.floor(normX * srcW)))
  const py = Math.max(0, Math.min(srcH - 1, Math.floor(normY * srcH)))

  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const ctx = canvas.getContext('2d')
  if (!ctx) return [255, 255, 255]
  ctx.drawImage(img, px, py, 1, 1, 0, 0, 1, 1)
  const data = ctx.getImageData(0, 0, 1, 1).data
  return [data[0], data[1], data[2]]
}

/**
 * Automatically detects the most frequent opaque color along the 4 outer edges
 * of an uploaded image (quantized into 16-level buckets for robustness against JPEG noise).
 * Returns `{ color, hasTransparentBorder }` so the UI can cleanly leave outer margins empty.
 */
export function detectBorderBgColor(img: HTMLImageElement): {
  color: [number, number, number]
  hasTransparentBorder: boolean
} {
  const sampleSize = 64
  const canvas = document.createElement('canvas')
  canvas.width = sampleSize
  canvas.height = sampleSize
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return { color: [255, 255, 255], hasTransparentBorder: false }

  ctx.clearRect(0, 0, sampleSize, sampleSize)
  ctx.drawImage(img, 0, 0, sampleSize, sampleSize)
  const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data

  const buckets = new Map<number, { count: number; sumR: number; sumG: number; sumB: number }>()
  let totalEdge = 0
  let transparentEdge = 0

  const visit = (x: number, y: number) => {
    totalEdge++
    const off = (y * sampleSize + x) * 4
    const a = data[off + 3]
    if (a < 128) {
      transparentEdge++
      return
    }
    const r = data[off]
    const g = data[off + 1]
    const b = data[off + 2]
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const entry = buckets.get(key)
    if (entry) {
      entry.count++
      entry.sumR += r
      entry.sumG += g
      entry.sumB += b
    } else {
      buckets.set(key, { count: 1, sumR: r, sumG: g, sumB: b })
    }
  }

  for (let i = 0; i < sampleSize; i++) {
    visit(i, 0)
    visit(i, sampleSize - 1)
    if (i > 0 && i < sampleSize - 1) {
      visit(0, i)
      visit(sampleSize - 1, i)
    }
  }

  const hasTransparentBorder = transparentEdge > totalEdge * 0.2
  let best: { count: number; sumR: number; sumG: number; sumB: number } | null = null
  for (const b of buckets.values()) {
    if (!best || b.count > best.count) {
      best = b
    }
  }

  if (!best) {
    return { color: [255, 255, 255], hasTransparentBorder }
  }
  return {
    color: [
      Math.round(best.sumR / best.count),
      Math.round(best.sumG / best.count),
      Math.round(best.sumB / best.count)
    ],
    hasTransparentBorder
  }
}

/**
 * Renders a lightweight pixel-aligned reference image (max 512px long side)
 * matching the exact framing, auto-trim, zoom/pan crop, fitMode, and mirror settings
 * used during conversion, so users can toggle semi-transparent underlay tracing on the canvas.
 */
export function renderAlignedReferenceDataUrl(
  img: HTMLImageElement,
  options: ConvertOptions
): string {
  const width = Math.max(1, Math.min(208, Math.round(options.targetWidth)))
  const height = Math.max(1, Math.min(208, Math.round(options.targetHeight)))
  const scale = Math.max(2, Math.min(8, Math.floor(512 / Math.max(width, height))))
  const outW = width * scale
  const outH = height * scale

  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  ctx.clearRect(0, 0, outW, outH)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  ctx.save()
  if (options.mirrorH || options.mirrorV) {
    ctx.translate(options.mirrorH ? outW : 0, options.mirrorV ? outH : 0)
    ctx.scale(options.mirrorH ? -1 : 1, options.mirrorV ? -1 : 1)
  }

  const fullW = img.naturalWidth || img.width
  const fullH = img.naturalHeight || img.height
  const baseCrop = options.autoTrimMargin
    ? computeTrimmedSourceRect(img, options.removeBg, options.bgColor, options.bgTolerance)
    : { sx: 0, sy: 0, sw: fullW, sh: fullH }

  const zoom = Math.max(1, Math.min(3, options.cropZoom || 1))
  let crop = baseCrop
  if (zoom > 1.001) {
    const zw = baseCrop.sw / zoom
    const zh = baseCrop.sh / zoom
    const maxShiftX = (baseCrop.sw - zw) / 2
    const maxShiftY = (baseCrop.sh - zh) / 2
    const shiftX = ((options.cropOffsetX || 0) / 50) * maxShiftX
    const shiftY = ((options.cropOffsetY || 0) / 50) * maxShiftY
    crop = {
      sx: Math.max(0, Math.min(fullW - zw, baseCrop.sx + maxShiftX + shiftX)),
      sy: Math.max(0, Math.min(fullH - zh, baseCrop.sy + maxShiftY + shiftY)),
      sw: zw,
      sh: zh
    }
  }

  const srcAspect = crop.sw / Math.max(1, crop.sh)
  const dstAspect = width / Math.max(1, height)

  if (options.fitMode === 'cover') {
    let sx = crop.sx
    let sy = crop.sy
    let sw = crop.sw
    let sh = crop.sh
    if (srcAspect > dstAspect) {
      sw = crop.sh * dstAspect
      sx = crop.sx + (crop.sw - sw) / 2
    } else {
      sh = crop.sw / dstAspect
      sy = crop.sy + (crop.sh - sh) / 2
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH)
  } else {
    let dx = 0
    let dy = 0
    let dw = width
    let dh = height
    if (srcAspect > dstAspect) {
      dh = Math.max(1, Math.round(width / srcAspect))
      dy = Math.floor((height - dh) / 2)
    } else {
      dw = Math.max(1, Math.round(height * srcAspect))
      dx = Math.floor((width - dw) / 2)
    }
    ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, dx * scale, dy * scale, dw * scale, dh * scale)
  }

  ctx.restore()
  return canvas.toDataURL('image/png')
}
