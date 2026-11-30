import type { BeadColor, DeltaEMetric } from '../types/bead'

const DEG_TO_RAD = Math.PI / 180
const RAD_TO_DEG = 180 / Math.PI
const POW25_7 = Math.pow(25, 7)

// D65 reference white point
const REF_X = 0.95047
const REF_Y = 1.0
const REF_Z = 1.08883

export function clampByte(v: number): number {
  if (v <= 0) return 0
  if (v >= 255) return 255
  return Math.round(v)
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim()
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16)
    const g = parseInt(clean[1] + clean[1], 16)
    const b = parseInt(clean[2] + clean[2], 16)
    return [r, g, b]
  }
  const num = parseInt(clean.slice(0, 6), 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

export function rgbToHex(r: number, g: number, b: number): string {
  const rr = clampByte(r).toString(16).padStart(2, '0')
  const gg = clampByte(g).toString(16).padStart(2, '0')
  const bb = clampByte(b).toString(16).padStart(2, '0')
  return `#${rr}${gg}${bb}`.toUpperCase()
}

function srgbChannelToLinear(c: number): number {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}

/**
 * WCAG 2.1 relative luminance in [0, 1]
 */
export function getRelativeLuminance(r: number, g: number, b: number): number {
  const rl = srgbChannelToLinear(r)
  const gl = srgbChannelToLinear(g)
  const bl = srgbChannelToLinear(b)
  return 0.2126 * rl + 0.7152 * gl + 0.0722 * bl
}

/**
 * Returns crisp high-contrast label color (#111111 or #FFFFFF)
 * based on WCAG contrast ratio against pure white vs near-black.
 */
export function getContrastTextColor(r: number, g: number, b: number): '#111111' | '#FFFFFF' {
  const lum = getRelativeLuminance(r, g, b)
  const contrastWhite = 1.05 / (lum + 0.05)
  const contrastDark = (lum + 0.05) / 0.055
  return contrastDark >= contrastWhite ? '#111111' : '#FFFFFF'
}

function labF(t: number): number {
  const epsilon = 216 / 24389 // 0.008856...
  const kappa = 24389 / 27 // 903.296...
  return t > epsilon ? Math.cbrt(t) : (kappa * t + 16) / 116
}

/**
 * Converts sRGB [0..255] to CIE L*a*b* (D65 illuminant, 2° observer)
 */
export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const rl = srgbChannelToLinear(r)
  const gl = srgbChannelToLinear(g)
  const bl = srgbChannelToLinear(b)

  // sRGB -> CIE XYZ (D65)
  const x = rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375
  const y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.0721750
  const z = rl * 0.0193339 + gl * 0.1191920 + bl * 0.9503041

  const fx = labF(x / REF_X)
  const fy = labF(y / REF_Y)
  const fz = labF(z / REF_Z)

  const L = 116 * fy - 16
  const a = 500 * (fx - fy)
  const bVal = 200 * (fy - fz)
  return [L, a, bVal]
}

/**
 * Euclidean CIE76 Delta E
 */
export function deltaE76(
  lab1: readonly [number, number, number],
  lab2: readonly [number, number, number]
): number {
  const dL = lab1[0] - lab2[0]
  const da = lab1[1] - lab2[1]
  const db = lab1[2] - lab2[2]
  return Math.sqrt(dL * dL + da * da + db * db)
}

/**
 * Full CIEDE2000 perceptual color difference (Sharma, Wu, Dalal 2005)
 * Parametric weighting factors kL = kC = kH = 1.
 */
export function deltaE2000(
  lab1: readonly [number, number, number],
  lab2: readonly [number, number, number]
): number {
  const [L1, a1, b1] = lab1
  const [L2, a2, b2] = lab2

  const C1 = Math.sqrt(a1 * a1 + b1 * b1)
  const C2 = Math.sqrt(a2 * a2 + b2 * b2)
  const Cbar = 0.5 * (C1 + C2)

  const Cbar7 = Math.pow(Cbar, 7)
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + POW25_7)))

  const a1Prime = (1 + G) * a1
  const a2Prime = (1 + G) * a2

  const C1Prime = Math.sqrt(a1Prime * a1Prime + b1 * b1)
  const C2Prime = Math.sqrt(a2Prime * a2Prime + b2 * b2)

  const h1Prime =
    b1 === 0 && a1Prime === 0
      ? 0
      : (Math.atan2(b1, a1Prime) * RAD_TO_DEG + 360) % 360
  const h2Prime =
    b2 === 0 && a2Prime === 0
      ? 0
      : (Math.atan2(b2, a2Prime) * RAD_TO_DEG + 360) % 360

  const dLPrime = L2 - L1
  const dCPrime = C2Prime - C1Prime

  let dhPrime = 0
  if (C1Prime * C2Prime !== 0) {
    const diff = h2Prime - h1Prime
    if (Math.abs(diff) <= 180) {
      dhPrime = diff
    } else if (diff > 180) {
      dhPrime = diff - 360
    } else {
      dhPrime = diff + 360
    }
  }

  const dHPrime = 2 * Math.sqrt(C1Prime * C2Prime) * Math.sin((dhPrime * 0.5) * DEG_TO_RAD)

  const LbarPrime = 0.5 * (L1 + L2)
  const CbarPrime = 0.5 * (C1Prime + C2Prime)

  let hbarPrime = h1Prime + h2Prime
  if (C1Prime * C2Prime !== 0) {
    if (Math.abs(h1Prime - h2Prime) <= 180) {
      hbarPrime = 0.5 * (h1Prime + h2Prime)
    } else if (h1Prime + h2Prime < 360) {
      hbarPrime = 0.5 * (h1Prime + h2Prime + 360)
    } else {
      hbarPrime = 0.5 * (h1Prime + h2Prime - 360)
    }
  }

  const T =
    1 -
    0.17 * Math.cos((hbarPrime - 30) * DEG_TO_RAD) +
    0.24 * Math.cos((2 * hbarPrime) * DEG_TO_RAD) +
    0.32 * Math.cos((3 * hbarPrime + 6) * DEG_TO_RAD) -
    0.20 * Math.cos((4 * hbarPrime - 63) * DEG_TO_RAD)

  const dTheta = 30 * Math.exp(-Math.pow((hbarPrime - 275) / 25, 2))
  const CbarPrime7 = Math.pow(CbarPrime, 7)
  const RC = 2 * Math.sqrt(CbarPrime7 / (CbarPrime7 + POW25_7))

  const LbarMinus50Sq = (LbarPrime - 50) * (LbarPrime - 50)
  const SL = 1 + (0.015 * LbarMinus50Sq) / Math.sqrt(20 + LbarMinus50Sq)
  const SC = 1 + 0.045 * CbarPrime
  const SH = 1 + 0.015 * CbarPrime * T
  const RT = -Math.sin(2 * dTheta * DEG_TO_RAD) * RC

  const termL = dLPrime / SL
  const termC = dCPrime / SC
  const termH = dHPrime / SH

  return Math.sqrt(
    termL * termL +
      termC * termC +
      termH * termH +
      RT * termC * termH
  )
}

export function computeDeltaE(
  lab1: readonly [number, number, number],
  lab2: readonly [number, number, number],
  metric: DeltaEMetric
): number {
  return metric === 'ciede2000' ? deltaE2000(lab1, lab2) : deltaE76(lab1, lab2)
}

export function rgbDistance(
  c1: readonly [number, number, number],
  c2: readonly [number, number, number]
): number {
  const dr = c1[0] - c2[0]
  const dg = c1[1] - c2[1]
  const db = c1[2] - c2[2]
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

export function findNearestBeadByLab(
  lab: readonly [number, number, number],
  candidates: readonly BeadColor[],
  metric: DeltaEMetric = 'ciede2000'
): BeadColor {
  let best = candidates[0]
  let bestDist = Infinity
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i]
    const d = metric === 'ciede2000' ? deltaE2000(lab, c.lab) : deltaE76(lab, c.lab)
    if (d < bestDist) {
      bestDist = d
      best = c
    }
  }
  return best
}

/**
 * High-speed RGB -> BeadColor matcher backed by a 6-bit-per-channel lazy cache
 * (64x64x64 = 262,144 max buckets; exact enough that quantization error is < 1 ΔE,
 * making 104x104 CIEDE2000 + Floyd-Steinberg dithering run in < 20ms).
 */
export class BeadColorMatcher {
  private readonly candidates: readonly BeadColor[]
  private readonly metric: DeltaEMetric
  private readonly cache = new Map<number, BeadColor>()

  constructor(candidates: readonly BeadColor[], metric: DeltaEMetric = 'ciede2000') {
    if (candidates.length === 0) {
      throw new Error('BeadColorMatcher requires at least one candidate bead color.')
    }
    this.candidates = candidates
    this.metric = metric
  }

  public matchRgb(r: number, g: number, b: number): BeadColor {
    const qr = clampByte(r) >> 2
    const qg = clampByte(g) >> 2
    const qb = clampByte(b) >> 2
    const key = (qr << 12) | (qg << 6) | qb
    const cached = this.cache.get(key)
    if (cached) return cached

    // Reconstruct bin center for unbiased CIELAB lookup
    const cr = Math.min(255, (qr << 2) + 2)
    const cg = Math.min(255, (qg << 2) + 2)
    const cb = Math.min(255, (qb << 2) + 2)
    const lab = rgbToLab(cr, cg, cb)
    const best = findNearestBeadByLab(lab, this.candidates, this.metric)
    this.cache.set(key, best)
    return best
  }
}
