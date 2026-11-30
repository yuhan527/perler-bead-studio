import type { CellDelta, SymmetryMode } from '../types/bead'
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
