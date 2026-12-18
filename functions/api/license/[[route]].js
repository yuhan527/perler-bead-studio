/**
 * Tencent Cloud EdgeOne Pages Edge Function (Cloud KV License Verification)
 * Route: /api/license/*  (activate | verify | admin/batch | admin/revoke | admin/reset-devices)
 *
 * Bind a KV namespace named `LICENSE_KV` in EdgeOne Pages console and set env var `ADMIN_PASSCODE`.
 * Works with the exact same 4 pure time-limited tiers: PB1D (1d) / PB3D (3d) / PB7D (7d) / PB30 (30d).
 */

const DAY_MS = 24 * 60 * 60 * 1000

const TIER_CONFIG = {
  PB1D: { tier: '1D', days: 1, maxDevices: 1, label: '1 天日卡' },
  PB3D: { tier: '3D', days: 3, maxDevices: 2, label: '3 天体验卡' },
  PB7D: { tier: '7D', days: 7, maxDevices: 2, label: '7 天周卡' },
  PB30: { tier: '30D', days: 30, maxDevices: 2, label: '30 天月卡' },
  PBYY: { tier: 'OWNER', days: 36500, maxDevices: 99, label: '店主永久权限' }
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Passcode'
    }
  })
}

function normalizeKey(raw) {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 16)
  return cleaned.match(/.{1,4}/g)?.join('-') || ''
}

export async function onRequest(context) {
  const { request, env } = context
  if (request.method === 'OPTIONS') {
    return json({ ok: true })
  }
  if (request.method !== 'POST') {
    return json({ ok: false, message: 'Method Not Allowed' }, 405)
  }

  const kv = env.LICENSE_KV
  if (!kv) {
    return json({ ok: false, message: '服务端尚未绑定 LICENSE_KV 命名空间' }, 500)
  }

  const url = new URL(request.url)
  const subpath = url.pathname.replace(/^\/api\/license\/?/, '').replace(/\/+$/, '')
  const body = await request.json().catch(() => ({}))

  // 1) User Activate / Renew
  if (subpath === 'activate') {
    const key = normalizeKey(body.key)
    const deviceId = String(body.deviceId || '').trim()
    if (!key || !deviceId) {
      return json({ ok: false, message: '缺少卡密或设备标识' }, 400)
    }

    const prefix = key.slice(0, 4)
    const meta = TIER_CONFIG[prefix]
    if (!meta) {
      return json({ ok: false, message: '卡密前缀无效' }, 400)
    }

    const rawRecord = await kv.get(`key:${key}`)
    if (!rawRecord) {
      return json({ ok: false, message: '卡密不存在，请核对是否输入有误' }, 404)
    }

    const rec = JSON.parse(rawRecord)
    if (rec.revoked) {
      return json({ ok: false, message: '该卡密已被管理员停用，如有疑问请联系店主' }, 403)
    }

    const now = Date.now()
    if (!rec.activatedAt) {
      rec.activatedAt = now
      rec.expiresAt = now + meta.days * DAY_MS
      rec.devices = [deviceId]
    } else {
      if (rec.expiresAt <= now) {
        return json({ ok: false, message: '该卡密已过期，请重新购买新卡密' }, 403)
      }
      const devices = Array.isArray(rec.devices) ? rec.devices : []
      if (!devices.includes(deviceId)) {
        if (devices.length >= (rec.maxDevices || meta.maxDevices)) {
          return json(
            {
              ok: false,
              message: `该卡密已达到最大绑定设备数（${rec.maxDevices || meta.maxDevices} 台），请勿多人共用`
            },
            403
          )
        }
        devices.push(deviceId)
        rec.devices = devices
      }
    }

    await kv.put(`key:${key}`, JSON.stringify(rec))
    return json({
      ok: true,
      message: `激活成功！已解锁 ${meta.label}`,
      tier: meta.tier,
      activatedAt: rec.activatedAt,
      expiresAt: rec.expiresAt,
      boundDevices: rec.devices.length,
      maxDevices: rec.maxDevices || meta.maxDevices
    })
  }

  // 2) Admin Endpoints (protected by ADMIN_PASSCODE env var — never fallback to a public password)
  const adminHeader = request.headers.get('X-Admin-Passcode') || ''
  const expectedPass = (env.ADMIN_PASSCODE || '').trim()
  if (!expectedPass || adminHeader !== expectedPass) {
    return json({ ok: false, message: '管理员口令未配置或校验失败' }, 401)
  }

  if (subpath === 'admin/batch') {
    const keys = Array.isArray(body.keys) ? body.keys : []
    const note = String(body.note || '').slice(0, 50)
    const now = Date.now()
    let saved = 0
    for (const rawK of keys) {
      const key = normalizeKey(rawK)
      const meta = TIER_CONFIG[key.slice(0, 4)]
      if (!meta) continue
      await kv.put(
        `key:${key}`,
        JSON.stringify({
          key,
          tier: meta.tier,
          days: meta.days,
          maxDevices: meta.maxDevices,
          note,
          createdAt: now,
          activatedAt: null,
          expiresAt: null,
          devices: [],
          revoked: false
        })
      )
      saved++
    }
    return json({ ok: true, message: `已成功写入 ${saved} 个卡密到云端 KV` })
  }

  if (subpath === 'admin/revoke' || subpath === 'admin/reset-devices') {
    const key = normalizeKey(body.key)
    const rawRecord = await kv.get(`key:${key}`)
    if (!rawRecord) {
      return json({ ok: false, message: '未找到该卡密' }, 404)
    }
    const rec = JSON.parse(rawRecord)
    if (subpath === 'admin/revoke') {
      rec.revoked = true
      await kv.put(`key:${key}`, JSON.stringify(rec))
      return json({ ok: true, message: `已封禁卡密 ${key}` })
    }
    rec.devices = []
    await kv.put(`key:${key}`, JSON.stringify(rec))
    return json({ ok: true, message: `已清空卡密 ${key} 的绑定设备列表` })
  }

  return json({ ok: false, message: 'Not Found' }, 404)
}
