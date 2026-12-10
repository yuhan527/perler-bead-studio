import type { SavedBlueprintRecord } from '../types/bead'
import { BEAD_COLOR_MAP, getBeadByCode } from '../data/beadPalette'

const DB_NAME = 'PerlerBeadBlueprintStudioDB'
const DB_VERSION = 1
const STORE_NAME = 'blueprints'
const MAX_STORED_RECORDS = 120

function openHistoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前浏览器不支持 IndexedDB 本地存储。'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' })
        store.createIndex('savedAt', 'savedAt', { unique: false })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('打开本地历史数据库失败'))
  })
}

export async function listBlueprintRecords(): Promise<SavedBlueprintRecord[]> {
  const db = await openHistoryDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const store = tx.objectStore(STORE_NAME)
    const req = store.getAll()
    req.onsuccess = () => {
      const list = (req.result as SavedBlueprintRecord[]) ?? []
      list.sort((a, b) => b.savedAt - a.savedAt)
      resolve(list)
    }
    req.onerror = () => reject(req.error ?? new Error('读取历史记录失败'))
  })
}

export async function putBlueprintRecord(record: SavedBlueprintRecord): Promise<void> {
  const db = await openHistoryDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put(record)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('保存历史记录失败'))
  })

  // Auto-prune oldest records beyond MAX_STORED_RECORDS (prefer pruning auto-saved first)
  const all = await listBlueprintRecords()
  if (all.length > MAX_STORED_RECORDS) {
    const excess = all.length - MAX_STORED_RECORDS
    const candidates = [
      ...all.filter((r) => r.source !== 'manual').reverse(),
      ...all.filter((r) => r.source === 'manual').reverse()
    ].slice(0, excess)

    const tx2 = db.transaction(STORE_NAME, 'readwrite')
    const os = tx2.objectStore(STORE_NAME)
    for (const old of candidates) {
      os.delete(old.id)
    }
  }
}

export async function deleteBlueprintRecord(id: string): Promise<void> {
  const db = await openHistoryDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('删除历史记录失败'))
  })
}

export async function clearAllBlueprintRecords(): Promise<void> {
  const db = await openHistoryDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).clear()
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('清空历史记录失败'))
  })
}

/**
 * Generates a crisp 180x180 PNG thumbnail data URL for the gallery card.
 */
export function generateBlueprintThumbnail(
  width: number,
  height: number,
  grid: ReadonlyArray<string | null>
): string {
  const thumbSize = 180
  const canvas = document.createElement('canvas')
  canvas.width = thumbSize
  canvas.height = thumbSize
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, thumbSize, thumbSize)

  const pad = 8
  const avail = thumbSize - pad * 2
  const scale = Math.min(avail / Math.max(1, width), avail / Math.max(1, height))
  const drawW = width * scale
  const drawH = height * scale
  const ox = (thumbSize - drawW) / 2
  const oy = (thumbSize - drawH) / 2

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const code = grid[y * width + x]
      if (!code) continue
      const bead = getBeadByCode(code)
      if (!bead) continue
      ctx.fillStyle = bead.effectType === '透明' ? '#E4F0F7' : bead.hex
      ctx.fillRect(
        ox + x * scale,
        oy + y * scale,
        Math.ceil(scale),
        Math.ceil(scale)
      )
    }
  }

  return canvas.toDataURL('image/png')
}

export function buildLibraryBackupJson(records: readonly SavedBlueprintRecord[]): string {
  return JSON.stringify(
    {
      app: 'PerlerBeadBlueprintStudioPro_Library',
      version: 1,
      exportedAt: new Date().toISOString(),
      records
    },
    null,
    2
  )
}

export function parseLibraryBackupJson(raw: string): SavedBlueprintRecord[] {
  const parsed = JSON.parse(raw) as { records?: unknown }
  if (!parsed || !Array.isArray(parsed.records)) {
    throw new Error('无效的图纸库备份文件格式。')
  }
  const valid: SavedBlueprintRecord[] = []
  for (const item of parsed.records) {
    if (!item || typeof item !== 'object') continue
    const r = item as Partial<SavedBlueprintRecord>
    if (
      typeof r.width !== 'number' ||
      typeof r.height !== 'number' ||
      r.width < 1 ||
      r.width > 208 ||
      r.height < 1 ||
      r.height > 208 ||
      !Array.isArray(r.cells)
    ) {
      continue
    }
    const cleanCells = r.cells.filter(
      (pair): pair is [number, string] =>
        Array.isArray(pair) &&
        typeof pair[0] === 'number' &&
        typeof pair[1] === 'string' &&
        BEAD_COLOR_MAP.has(pair[1])
    )
    const unique = new Set(cleanCells.map((p) => p[1]))
    valid.push({
      id: typeof r.id === 'string' && r.id ? r.id : `bp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      title: typeof r.title === 'string' && r.title.trim() ? r.title.trim() : '导入的图纸',
      width: Math.round(r.width),
      height: Math.round(r.height),
      paletteSeries: r.paletteSeries === '291' ? '291' : '221',
      totalBeads: cleanCells.length,
      uniqueColors: unique.size,
      cells: cleanCells,
      completedCodes: Array.isArray(r.completedCodes)
        ? r.completedCodes.filter((c): c is string => typeof c === 'string')
        : [],
      thumbnailDataUrl: typeof r.thumbnailDataUrl === 'string' ? r.thumbnailDataUrl : '',
      savedAt: typeof r.savedAt === 'number' ? r.savedAt : Date.now(),
      source: r.source === 'auto-convert' || r.source === 'auto-export' ? r.source : 'manual'
    })
  }
  if (valid.length === 0) {
    throw new Error('备份文件中未找到有效的图纸记录。')
  }
  return valid
}
