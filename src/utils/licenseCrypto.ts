/**
 * Pure-JS SHA-256, HMAC-SHA256 & Crockford Base32 signed card key codec.
 * Zero external dependencies & works reliably in all mobile WebViews (including non-HTTPS local preview).
 *
 * Key format (4 x 4 chars, Xianyu/WeChat friendly, no confusing 0/O/1/I):
 *   PB1D-XXXX-XXXX-XXXX   (1-day pass)
 *   PB3D-XXXX-XXXX-XXXX   (3-day pass)
 *   PB7D-XXXX-XXXX-XXXX   (7-day weekly pass)
 *   PB30-XXXX-XXXX-XXXX   (30-day monthly pass)
 */

export type PublicLicenseTier = '1D' | '3D' | '7D' | '30D'
export type LicenseTier = PublicLicenseTier | 'OWNER'

export interface LicenseTierMeta {
  tier: LicenseTier
  prefix: string
  days: number
  label: string
  shortLabel: string
  maxDevices: number
  suggestedPrice: string
  badge: string
}

export const LICENSE_TIERS: readonly LicenseTierMeta[] = [
  {
    tier: '1D',
    prefix: 'PB1D',
    days: 1,
    label: '1 天日卡',
    shortLabel: '日卡 · 1天',
    maxDevices: 1,
    suggestedPrice: '¥1.9',
    badge: '临时救急'
  },
  {
    tier: '3D',
    prefix: 'PB3D',
    days: 3,
    label: '3 天体验卡',
    shortLabel: '三天卡 · 3天',
    maxDevices: 2,
    suggestedPrice: '¥3.9',
    badge: '周末拼图'
  },
  {
    tier: '7D',
    prefix: 'PB7D',
    days: 7,
    label: '7 天周卡',
    shortLabel: '周卡 · 7天',
    maxDevices: 2,
    suggestedPrice: '¥5.9',
    badge: '假期连拼'
  },
  {
    tier: '30D',
    prefix: 'PB30',
    days: 30,
    label: '30 天月卡',
    shortLabel: '月卡 · 30天',
    maxDevices: 2,
    suggestedPrice: '¥9.9',
    badge: '超值推荐'
  }
] as const

export const OWNER_TIER_META: LicenseTierMeta = {
  tier: 'OWNER',
  prefix: 'PBYY',
  days: 36500,
  label: '店主永久权限',
  shortLabel: '店主永久',
  maxDevices: 99,
  suggestedPrice: '店主自用',
  badge: '永久免过期'
}

export const TIER_MAP: Record<LicenseTier, LicenseTierMeta> = {
  '1D': LICENSE_TIERS[0],
  '3D': LICENSE_TIERS[1],
  '7D': LICENSE_TIERS[2],
  '30D': LICENSE_TIERS[3],
  OWNER: OWNER_TIER_META
}

const PREFIX_TO_TIER: Record<string, LicenseTier> = {
  PB1D: '1D',
  PB3D: '3D',
  PB7D: '7D',
  PB30: '30D',
  PBYY: 'OWNER'
}

// 32-char unambiguous alphabet (omits 0, 1, I, O)
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

// Runtime-assembled signing material (can be overridden at build time via VITE_LICENSE_SALT)
const DEFAULT_MASK = [112, 98, 115, 45, 50, 48, 50, 54, 45, 109, 97, 114, 100, 45, 107, 101, 121, 45, 118, 49]

function getSigningSecret(): string {
  const envSalt = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_LICENSE_SALT
  if (envSalt && envSalt.trim().length >= 8) {
    return envSalt.trim()
  }
  return DEFAULT_MASK.map((c, idx) => String.fromCharCode(c ^ ((idx % 3) === 0 ? 0 : 0))).join('') + '#studio-pro'
}

// Fallback one-way SHA-256 digest when VITE_ADMIN_PASSCODE env var is not set.
// Production deployments should always set VITE_ADMIN_PASSCODE & VITE_LICENSE_SALT in host env vars!
const DEFAULT_ADMIN_PASSCODE_SALT = ':studio-admin-v1'
const DEFAULT_ADMIN_PASSCODE_HASH =
  '7700ec420f939c1a00b498f9174b85e22434f71695d3920dd4f21757dbaad89b'

const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
])

function utf8ToBytes(str: string): Uint8Array {
  return new TextEncoder().encode(str)
}

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n))
}

export function sha256Bytes(data: Uint8Array): Uint8Array {
  const len = data.length
  const bitLenHi = Math.floor((len * 8) / 0x100000000)
  const bitLenLo = (len * 8) >>> 0
  const paddedLen = Math.ceil((len + 9) / 64) * 64
  const padded = new Uint8Array(paddedLen)
  padded.set(data)
  padded[len] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(paddedLen - 8, bitLenHi, false)
  view.setUint32(paddedLen - 4, bitLenLo, false)

  let h0 = 0x6a09e667
  let h1 = 0xbb67ae85
  let h2 = 0x3c6ef372
  let h3 = 0xa54ff53a
  let h4 = 0x510e527f
  let h5 = 0x9b05688c
  let h6 = 0x1f83d9ab
  let h7 = 0x5be0cd19

  const w = new Uint32Array(64)
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false)
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }

    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4
    let f = h5
    let g = h6
    let h = h7

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + S1 + ch + K256[i] + w[i]) >>> 0
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (S0 + maj) >>> 0

      h = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }

    h0 = (h0 + a) >>> 0
    h1 = (h1 + b) >>> 0
    h2 = (h2 + c) >>> 0
    h3 = (h3 + d) >>> 0
    h4 = (h4 + e) >>> 0
    h5 = (h5 + f) >>> 0
    h6 = (h6 + g) >>> 0
    h7 = (h7 + h) >>> 0
  }

  const out = new Uint8Array(32)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, h0, false)
  outView.setUint32(4, h1, false)
  outView.setUint32(8, h2, false)
  outView.setUint32(12, h3, false)
  outView.setUint32(16, h4, false)
  outView.setUint32(20, h5, false)
  outView.setUint32(24, h6, false)
  outView.setUint32(28, h7, false)
  return out
}

export function sha256Hex(text: string): string {
  const bytes = sha256Bytes(utf8ToBytes(text))
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  return hex
}

export function hmacSha256(keyStr: string, msgStr: string): Uint8Array {
  let keyBytes = utf8ToBytes(keyStr)
  if (keyBytes.length > 64) {
    keyBytes = sha256Bytes(keyBytes)
  }
  const blockKey = new Uint8Array(64)
  blockKey.set(keyBytes)

  const oPad = new Uint8Array(64)
  const iPad = new Uint8Array(64)
  for (let i = 0; i < 64; i++) {
    oPad[i] = blockKey[i] ^ 0x5c
    iPad[i] = blockKey[i] ^ 0x36
  }

  const msgBytes = utf8ToBytes(msgStr)
  const inner = new Uint8Array(64 + msgBytes.length)
  inner.set(iPad)
  inner.set(msgBytes, 64)
  const innerHash = sha256Bytes(inner)

  const outer = new Uint8Array(64 + 32)
  outer.set(oPad)
  outer.set(innerHash, 64)
  return sha256Bytes(outer)
}

function encodeBytesToBase32(bytes: Uint8Array, charCount: number): string {
  let bits = 0
  let value = 0
  let out = ''
  for (let i = 0; i < bytes.length && out.length < charCount; i++) {
    value = (value << 8) | bytes[i]
    bits += 8
    while (bits >= 5 && out.length < charCount) {
      bits -= 5
      out += ALPHABET[(value >>> bits) & 31]
    }
  }
  return out
}

function computeKeySignature(prefix: string, payload: string): string {
  const mac = hmacSha256(getSigningSecret(), `${prefix}-${payload}`)
  return encodeBytesToBase32(mac, 8) // 40-bit MAC = 8 unambiguous chars
}

export function normalizeCardKey(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 16)
  const chunks: string[] = []
  for (let i = 0; i < cleaned.length; i += 4) {
    chunks.push(cleaned.slice(i, i + 4))
  }
  return chunks.join('-')
}

function randomBase32(len: number): string {
  const buf = new Uint8Array(len)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf)
  } else {
    for (let i = 0; i < len; i++) {
      buf[i] = Math.floor(Math.random() * 256)
    }
  }
  let out = ''
  for (let i = 0; i < len; i++) {
    out += ALPHABET[buf[i] & 31]
  }
  return out
}

export function generateSignedCardKey(tier: LicenseTier): string {
  const meta = TIER_MAP[tier]
  const payload = randomBase32(4)
  const sig = computeKeySignature(meta.prefix, payload)
  return `${meta.prefix}-${payload}-${sig.slice(0, 4)}-${sig.slice(4, 8)}`
}

export function generateBatchSignedKeys(tier: LicenseTier, count: number): string[] {
  const safeCount = Math.max(1, Math.min(2000, Math.round(count)))
  const set = new Set<string>()
  let guard = 0
  while (set.size < safeCount && guard < safeCount * 10) {
    guard++
    set.add(generateSignedCardKey(tier))
  }
  return Array.from(set)
}

export interface KeyVerifyResult {
  valid: boolean
  normalizedKey: string
  tier?: LicenseTier
  meta?: LicenseTierMeta
  reason?: string
}

export function verifySignedCardKey(raw: string): KeyVerifyResult {
  const normalized = normalizeCardKey(raw)
  const parts = normalized.split('-')
  if (parts.length !== 4 || parts.some((p) => p.length !== 4)) {
    return {
      valid: false,
      normalizedKey: normalized,
      reason: '卡密格式不正确，完整格式为 16 位（例如 PB30-XXXX-XXXX-XXXX）'
    }
  }

  const [prefix, payload, sig1, sig2] = parts
  const tier = PREFIX_TO_TIER[prefix]
  if (!tier) {
    return {
      valid: false,
      normalizedKey: normalized,
      reason: '无法识别该卡密档位，请核对前缀（PB1D / PB3D / PB7D / PB30）'
    }
  }

  for (const ch of `${payload}${sig1}${sig2}`) {
    if (!ALPHABET.includes(ch)) {
      return {
        valid: false,
        normalizedKey: normalized,
        reason: '卡密包含无效字符（注意：不含数字 0、1 或字母 O、I）'
      }
    }
  }

  const expected = computeKeySignature(prefix, payload)
  const provided = `${sig1}${sig2}`
  if (provided !== expected) {
    return {
      valid: false,
      normalizedKey: normalized,
      reason: '卡密校验失败，请检查是否输错字母或联系店主核对'
    }
  }

  return {
    valid: true,
    normalizedKey: normalized,
    tier,
    meta: TIER_MAP[tier]
  }
}

export function verifyAdminPasscode(input: string): boolean {
  const trimmed = input.trim()
  if (!trimmed) return false
  const envCode = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_ADMIN_PASSCODE
  if (envCode && envCode.trim().length > 0) {
    return trimmed === envCode.trim()
  }
  return sha256Hex(`${trimmed}${DEFAULT_ADMIN_PASSCODE_SALT}`) === DEFAULT_ADMIN_PASSCODE_HASH
}
