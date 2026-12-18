#!/usr/bin/env node
/**
 * 予玥拼好豆 · 本地批量随机卡密生成脚本（零依赖，一行命令一键生成 500 个卡密导出 .txt + .sql）
 *
 * 用法示例：
 *   node scripts/generate-keys.cjs ALL 100          # 一次性分别生成 1天/3天/7天/30天 4个独立 .txt + .sql！
 *   node scripts/generate-keys.cjs 30D 500          # 生成 500 个 30天月卡 (PB30-XXXX-XXXX-XXXX)
 *   node scripts/generate-keys.cjs 7D 500           # 生成 500 个 7天周卡  (PB7D-...)
 *   node scripts/generate-keys.cjs 3D 200           # 生成 200 个 3天卡    (PB3D-...)
 *   node scripts/generate-keys.cjs 1D 200           # 生成 200 个 1天日卡  (PB1D-...)
 *   node scripts/generate-keys.cjs OWNER 3          # 生成 3 个店主永久码  (PBYY-...，仅限自用)
 *
 * 若生产环境在 AWS / EdgeOne 自定义了 VITE_LICENSE_SALT，运行前可传入同名环境变量：
 *   $env:VITE_LICENSE_SALT="你的自定义密钥"; node scripts/generate-keys.cjs 30D 500
 */

const crypto = require('crypto')
const fs = require('fs')
const path = require('path')

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const DEFAULT_MASK = [112, 98, 115, 45, 50, 48, 50, 54, 45, 109, 97, 114, 100, 45, 107, 101, 121, 45, 118, 1]

const TIERS = {
  '1D': { prefix: 'PB1D', days: 1, maxDevices: 1, label: '1天日卡' },
  '3D': { prefix: 'PB3D', days: 3, maxDevices: 2, label: '3天体验卡' },
  '7D': { prefix: 'PB7D', days: 7, maxDevices: 2, label: '7天周卡' },
  '30D': { prefix: 'PB30', days: 30, maxDevices: 2, label: '30天月卡' },
  OWNER: { prefix: 'PBYY', days: 36500, maxDevices: 99, label: '店主永久特权码' }
}

function getSigningSecret() {
  const envSalt = process.env.VITE_LICENSE_SALT
  if (envSalt && envSalt.trim().length >= 8) {
    return envSalt.trim()
  }
  return [112, 98, 115, 45, 50, 48, 50, 54, 45, 109, 97, 114, 100, 45, 107, 101, 121, 45, 118, 49]
    .map((c) => String.fromCharCode(c))
    .join('') + '#studio-pro'
}

function encodeBase32(buf, charCount) {
  let bits = 0
  let value = 0
  let out = ''
  for (let i = 0; i < buf.length && out.length < charCount; i++) {
    value = (value << 8) | buf[i]
    bits += 8
    while (bits >= 5 && out.length < charCount) {
      bits -= 5
      out += ALPHABET[(value >>> bits) & 31]
    }
  }
  return out
}

function randomBase32(len) {
  const bytes = crypto.randomBytes(len)
  let out = ''
  for (let i = 0; i < len; i++) {
    out += ALPHABET[bytes[i] & 31]
  }
  return out
}

function generateKey(prefix, secret) {
  const payload = randomBase32(4)
  const mac = crypto.createHmac('sha256', secret).update(`${prefix}-${payload}`).digest()
  const sig = encodeBase32(mac, 8)
  return `${prefix}-${payload}-${sig.slice(0, 4)}-${sig.slice(4, 8)}`
}

const rawTier = (process.argv[2] || 'ALL').toUpperCase()
const count = Math.max(1, Math.min(5000, parseInt(process.argv[3] || '100', 10) || 100))
const targetTiers = rawTier === 'ALL' ? ['1D', '3D', '7D', '30D'] : [rawTier]

for (const t of targetTiers) {
  if (!TIERS[t]) {
    console.error(`未知档位 "${t}"，可选：ALL | 1D | 3D | 7D | 30D | OWNER`)
    process.exit(1)
  }
}

const secret = getSigningSecret()
const outDir = path.resolve(process.cwd(), 'generated-keys')
fs.mkdirSync(outDir, { recursive: true })
const stamp = new Date().toISOString().slice(0, 10)
const nowMs = Date.now()

for (const tierKey of targetTiers) {
  const meta = TIERS[tierKey]
  const keys = new Set()
  while (keys.size < count) {
    keys.add(generateKey(meta.prefix, secret))
  }
  const list = Array.from(keys)

  const txtPath = path.join(outDir, `予玥拼好豆_${meta.label}_${meta.prefix}_${count}个_${stamp}.txt`)
  const sqlPath = path.join(outDir, `予玥拼好豆_${meta.label}_${meta.prefix}_${count}个_${stamp}.sql`)

  fs.writeFileSync(txtPath, list.join('\n') + '\n', 'utf8')

  const sqlRows = list.map(
    (k) =>
      `('${k}', '${tierKey}', ${meta.days}, ${meta.maxDevices}, ${nowMs}, NULL, NULL, '[]', 0)`
  )
  const sql =
    `-- 予玥拼好豆 批量卡密导入 SQL (${meta.label}, ${count} 条)\n` +
    `INSERT OR IGNORE INTO license_keys (card_key, tier, duration_days, max_devices, created_at, activated_at, expires_at, bound_devices_json, revoked) VALUES\n` +
    sqlRows.join(',\n') +
    ';\n'
  fs.writeFileSync(sqlPath, sql, 'utf8')

  console.log(`✓ 已生成 ${list.length} 个「${meta.label}」(${meta.prefix}) -> ${txtPath}`)
}
