-- 予玥拼好豆 · 轻量卡密激活系统单表结构（兼容 SQLite / Cloudflare D1 / PostgreSQL / MySQL）
-- 配合 POST /api/activate 接口，每码限绑 2～3 台设备，首次激活开始倒计时。

CREATE TABLE IF NOT EXISTS license_keys (
  card_key           TEXT PRIMARY KEY,          -- 例如 PB30-XXXX-XXXX-XXXX / PBYY-XXXX-XXXX-XXXX
  tier               TEXT NOT NULL,             -- '1D' | '3D' | '7D' | '30D' | 'OWNER'
  duration_days      INTEGER NOT NULL,          -- 1 | 3 | 7 | 30 | 36500
  max_devices        INTEGER NOT NULL DEFAULT 2,-- 每码最多绑定设备数（建议 2~3 台）
  created_at         INTEGER NOT NULL,          -- 生成时间戳 (ms)
  activated_at       INTEGER,                   -- 首次激活时间戳 (ms)，未激活为 NULL
  expires_at         INTEGER,                   -- 到期时间戳 (ms)，首次激活后写入 activated_at + duration_days * 86400000
  bound_devices_json TEXT NOT NULL DEFAULT '[]',-- 已绑定的设备 ID JSON 数组，如 ["dev_a1b2","dev_c3d4"]
  revoked            INTEGER NOT NULL DEFAULT 0 -- 0=正常，1=已封禁
);

CREATE INDEX IF NOT EXISTS idx_license_tier ON license_keys (tier);
CREATE INDEX IF NOT EXISTS idx_license_expires ON license_keys (expires_at);
