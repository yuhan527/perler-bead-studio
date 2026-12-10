import type { BrushSize, CellDelta, SymmetryMode } from '../types/bead'
import { getBeadByCode } from '../data/beadPalette'
import { deltaE2000 } from './colorScience'

export interface GridPoint {
  x: number
  y: number
}

/**
 * Classic integer Bresenham line rasterization algorithm.
 * Guarantees continuous 8-connected strokes without gaps during rapid pointer dragging.
 */
export function bresenhamLine(x0: number, y0: number, x1: number, y1: number): GridPoint[] {
  const points: GridPoint[] = []
  let cx = Math.trunc(x0)
  let cy = Math.trunc(y0)
  const tx = Math.trunc(x1)
  const ty = Math.trunc(y1)

  const dx = Math.abs(tx - cx)
  const dy = Math.abs(ty - cy)
  const sx = cx < tx ? 1 : -1
  const sy = cy < ty ? 1 : -1
  let err = dx - dy

  while (true) {
    points.push({ x: cx, y: cy })
    if (cx === tx && cy === ty) break
    const e2 = err * 2
    if (e2 > -dy) {
      err -= dy
      cx += sx
    }
    if (e2 < dx) {
      err += dx
      cy += sy
    }
  }
  return points
}

/**
 * Expands a single grid coordinate into its symmetric counterparts,
 * deduplicated and clamped within [0..width-1, 0..height-1].
 */
export function getSymmetricPoints(
  x: number,
  y: number,
  width: number,
  height: number,
  symmetry: SymmetryMode
): GridPoint[] {
  if (x < 0 || x >= width || y < 0 || y >= height) return []
  const raw: GridPoint[] = [{ x, y }]
  const mx = width - 1 - x
  const my = height - 1 - y

  if (symmetry === 'horizontal' || symmetry === 'quad') {
    raw.push({ x: mx, y })
  }
  if (symmetry === 'vertical' || symmetry === 'quad') {
    raw.push({ x, y: my })
  }
  if (symmetry === 'quad') {
    raw.push({ x: mx, y: my })
  }

  const seen = new Set<number>()
  const result: GridPoint[] = []
  for (const pt of raw) {
    const idx = pt.y * width + pt.x
    if (!seen.has(idx)) {
      seen.add(idx)
      result.push(pt)
    }
  }
  return result
}

/**
 * Iterative BFS 4-connected region flood fill.
 * Returns only the changed cell deltas (never copies full grid snapshots).
 */
export function floodFillBFS(
  grid: ReadonlyArray<string | null>,
  width: number,
  height: number,
  seedPoints: readonly GridPoint[],
  replacementCode: string | null
): CellDelta[] {
  const total = width * height
  const visited = new Uint8Array(total)
  const deltas: CellDelta[] = []

  for (const seed of seedPoints) {
    if (seed.x < 0 || seed.x >= width || seed.y < 0 || seed.y >= height) continue
    const startIdx = seed.y * width + seed.x
    if (visited[startIdx]) continue

    const targetCode = grid[startIdx]
    if (targetCode === replacementCode) continue

    const queue = new Int32Array(total)
    let head = 0
    let tail = 0
    queue[tail++] = startIdx
    visited[startIdx] = 1

    while (head < tail) {
      const idx = queue[head++]
      deltas.push({
        index: idx,
        prev: targetCode,
        next: replacementCode
      })

      const x = idx % width
      const y = (idx - x) / width

      // Left
      if (x > 0) {
        const nIdx = idx - 1
        if (!visited[nIdx] && grid[nIdx] === targetCode) {
          visited[nIdx] = 1
          queue[tail++] = nIdx
        }
      }
      // Right
      if (x + 1 < width) {
        const nIdx = idx + 1
        if (!visited[nIdx] && grid[nIdx] === targetCode) {
          visited[nIdx] = 1
          queue[tail++] = nIdx
        }
      }
      // Up
      if (y > 0) {
        const nIdx = idx - width
        if (!visited[nIdx] && grid[nIdx] === targetCode) {
          visited[nIdx] = 1
          queue[tail++] = nIdx
        }
      }
      // Down
      if (y + 1 < height) {
        const nIdx = idx + width
        if (!visited[nIdx] && grid[nIdx] === targetCode) {
          visited[nIdx] = 1
          queue[tail++] = nIdx
        }
      }
    }
  }

  return deltas
}

/**
 * Shift entire canvas by (dx, dy) cells, computing incremental deltas.
 */
export function computeShiftDeltas(
  grid: ReadonlyArray<string | null>,
  width: number,
  height: number,
  dx: number,
  dy: number
): CellDelta[] {
  const deltas: CellDelta[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dstIdx = y * width + x
      const sx = x - dx
      const sy = y - dy
      const nextVal =
        sx >= 0 && sx < width && sy >= 0 && sy < height ? grid[sy * width + sx] : null
      const prevVal = grid[dstIdx]
      if (prevVal !== nextVal) {
        deltas.push({ index: dstIdx, prev: prevVal, next: nextVal })
      }
    }
  }
  return deltas
}

/**
 * Horizontal mirror transform deltas.
 */
export function computeFlipHDeltas(
  grid: ReadonlyArray<string | null>,
  width: number,
  height: number
): CellDelta[] {
  const deltas: CellDelta[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dstIdx = y * width + x
      const srcIdx = y * width + (width - 1 - x)
      const prevVal = grid[dstIdx]
      const nextVal = grid[srcIdx]
      if (prevVal !== nextVal) {
        deltas.push({ index: dstIdx, prev: prevVal, next: nextVal })
      }
    }
  }
  return deltas
}

/**
 * Vertical mirror transform deltas.
 */
export function computeFlipVDeltas(
  grid: ReadonlyArray<string | null>,
  width: number,
  height: number
): CellDelta[] {
  const deltas: CellDelta[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dstIdx = y * width + x
      const srcIdx = (height - 1 - y) * width + x
      const prevVal = grid[dstIdx]
      const nextVal = grid[srcIdx]
      if (prevVal !== nextVal) {
        deltas.push({ index: dstIdx, prev: prevVal, next: nextVal })
      }
    }
  }
  return deltas
}

/**
 * Rotate 90° clockwise: (x, y) -> (height - 1 - y, x)
 * For square canvases returns deltas directly; for non-square canvases returns
 * the new dimensions and sparse cell list.
 */
export function computeRotate90CW(
  grid: ReadonlyArray<string | null>,
  width: number,
  height: number
): {
  nextWidth: number
  nextHeight: number
  nextGrid: Array<string | null>
  deltas: CellDelta[]
} {
  const nextWidth = height
  const nextHeight = width
  const nextGrid = new Array<string | null>(nextWidth * nextHeight).fill(null)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const val = grid[y * width + x]
      if (val !== null) {
        const nx = height - 1 - y
        const ny = x
        nextGrid[ny * nextWidth + nx] = val
      }
    }
  }

  const deltas: CellDelta[] = []
  if (width === height) {
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] !== nextGrid[i]) {
        deltas.push({ index: i, prev: grid[i], next: nextGrid[i] })
      }
    }
  }

  return { nextWidth, nextHeight, nextGrid, deltas }
}

/**
 * Isolated single-bead denoiser (孤立杂点一键清理):
 * Scans every non-empty bead; if NONE of its 8 neighbors share the same color code,
 * assimilates it into the most frequent non-empty neighbor color (breaking ties by
 * smallest CIEDE2000 perceptual color distance to the original bead).
 */
export function getBrushStampPoints(
  cx: number,
  cy: number,
  brushSize: BrushSize,
  width: number,
  height: number
): GridPoint[] {
  if (brushSize === 1) {
    if (cx < 0 || cx >= width || cy < 0 || cy >= height) return []
    return [{ x: cx, y: cy }]
  }
  const pts: GridPoint[] = []
  const startOffset = brushSize === 2 ? 0 : -1
  const endOffset = brushSize === 2 ? 1 : 1
  for (let dy = startOffset; dy <= endOffset; dy++) {
    for (let dx = startOffset; dx <= endOffset; dx++) {
      const nx = cx + dx
      const ny = cy + dy
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
        pts.push({ x: nx, y: ny })
      }
    }
  }
  return pts
}

/**
 * Transparent Bead Reinforcement (透明豆外轮廓加固):
 * - 'fragile': detects structurally thin/protruding beads (tips with <=1 neighbor,
 *   1-bead-thick necks/bridges, or tight corners next to protruding parts) and reinforces
 *   adjacent empty pockets with transparent beads so delicate shapes don't snap after ironing.
 * - 'outline': adds a clean 1-cell transparent halo around every non-transparent bead.
 */
export function computeTransparentReinforceDeltas(
  grid: ReadonlyArray<string | null>,
  width: number,
  height: number,
  transparentCode: 'H01' | 'T01',
  mode: 'fragile' | 'outline' = 'fragile'
): { deltas: CellDelta[]; addedCount: number } {
  const isSolid = (x: number, y: number): boolean => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false
    const c = grid[y * width + x]
    return c !== null && c !== 'H01' && c !== 'T01'
  }

  const isFilled = (x: number, y: number): boolean => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false
    return grid[y * width + x] !== null
  }

  const deltas: CellDelta[] = []

  if (mode === 'outline') {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x
        if (grid[idx] !== null) continue
        if (
          isSolid(x - 1, y) ||
          isSolid(x + 1, y) ||
          isSolid(x, y - 1) ||
          isSolid(x, y + 1)
        ) {
          deltas.push({ index: idx, prev: null, next: transparentCode })
        }
      }
    }
    return { deltas, addedCount: deltas.length }
  }

  // 'fragile' mode: identify weak/protruding beads first
  const fragile = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x
      if (!isSolid(x, y)) continue
      const up = isFilled(x, y - 1) ? 1 : 0
      const dn = isFilled(x, y + 1) ? 1 : 0
      const lf = isFilled(x - 1, y) ? 1 : 0
      const rt = isFilled(x + 1, y) ? 1 : 0
      const n4 = up + dn + lf + rt

      // Protruding tip (<=1 neighbor) or 1-bead-thick horizontal/vertical bridge (2 opposite neighbors)
      if (n4 <= 1 || (n4 === 2 && ((up && dn) || (lf && rt)))) {
        fragile[idx] = 1
      }
    }
  }

  const isFragile = (x: number, y: number): boolean => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false
    return fragile[y * width + x] === 1
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x
      if (grid[idx] !== null) continue

      const adjFragile =
        isFragile(x - 1, y) ||
        isFragile(x + 1, y) ||
        isFragile(x, y - 1) ||
        isFragile(x, y + 1)

      if (!adjFragile) continue

      // Count 4-connected filled neighbors and 8-connected filled neighbors
      let n4 = 0
      if (isFilled(x - 1, y)) n4++
      if (isFilled(x + 1, y)) n4++
      if (isFilled(x, y - 1)) n4++
      if (isFilled(x, y + 1)) n4++

      let n8 = n4
      if (isFilled(x - 1, y - 1)) n8++
      if (isFilled(x + 1, y - 1)) n8++
      if (isFilled(x - 1, y + 1)) n8++
      if (isFilled(x + 1, y + 1)) n8++

      // Fill concave pockets or side-supports touching >=2 filled cells in 8-neighborhood
      if (n4 >= 2 || n8 >= 2) {
        deltas.push({ index: idx, prev: null, next: transparentCode })
      }
    }
  }

  return { deltas, addedCount: deltas.length }
}

export function computeDenoiseDeltas(
  grid: ReadonlyArray<string | null>,
  width: number,
  height: number
): { deltas: CellDelta[]; cleanedCount: number } {
  const deltas: CellDelta[] = []
  const offsets: ReadonlyArray<readonly [number, number]> = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [0, 1],
    [1, 1]
  ]

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x
      const current = grid[idx]
      if (current === null) continue

      let hasSameNeighbor = false
      const freq = new Map<string, number>()

      for (const [ox, oy] of offsets) {
        const nx = x + ox
        const ny = y + oy
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
        const neighbor = grid[ny * width + nx]
        if (neighbor === current) {
          hasSameNeighbor = true
          break
        }
        if (neighbor !== null) {
          freq.set(neighbor, (freq.get(neighbor) ?? 0) + 1)
        }
      }

      if (hasSameNeighbor || freq.size === 0) continue

      // Choose most frequent neighbor; tie-break by closest perceptual CIEDE2000 color
      const originBead = getBeadByCode(current)
      let bestCode: string | null = null
      let bestCount = -1
      let bestDist = Infinity

      for (const [code, count] of freq.entries()) {
        if (count > bestCount) {
          bestCount = count
          bestCode = code
          const candidateBead = getBeadByCode(code)
          bestDist =
            originBead && candidateBead ? deltaE2000(originBead.lab, candidateBead.lab) : Infinity
        } else if (count === bestCount && originBead) {
          const candidateBead = getBeadByCode(code)
          const dist = candidateBead ? deltaE2000(originBead.lab, candidateBead.lab) : Infinity
          if (dist < bestDist) {
            bestDist = dist
            bestCode = code
          }
        }
      }

      if (bestCode && bestCode !== current) {
        deltas.push({ index: idx, prev: current, next: bestCode })
      }
    }
  }

  return { deltas, cleanedCount: deltas.length }
}
