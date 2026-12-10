import type {
  PaletteSeries,
  ProjectFileV1,
  StudioDraftV1,
  ThemeMode,
  ViewOptions,
  WatermarkOptions
} from '../types/bead'
import { BEAD_COLOR_MAP } from '../data/beadPalette'

const DRAFT_STORAGE_KEY = 'perler_bead_studio_pro_draft_v1'

export function gridToSparseCells(grid: ReadonlyArray<string | null>): Array<[number, string]> {
  const cells: Array<[number, string]> = []
  for (let i = 0; i < grid.length; i++) {
    const code = grid[i]
    if (code !== null) {
      cells.push([i, code])
    }
  }
  return cells
}

export function sparseCellsToGrid(
  cells: ReadonlyArray<[number, string]>,
  width: number,
  height: number
): Array<string | null> {
  const total = width * height
  const grid = new Array<string | null>(total).fill(null)
  for (const [idx, code] of cells) {
    if (idx >= 0 && idx < total && BEAD_COLOR_MAP.has(code)) {
      grid[idx] = code
    }
  }
  return grid
}

/**
 * Persists ONLY the current canvas state & studio preferences into LocalStorage.
 * History stack is NEVER serialized here to prevent exceeding the 5MB quota.
 */
export function saveDraftToStorage(draft: StudioDraftV1): boolean {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft))
    return true
  } catch (err) {
    console.warn('LocalStorage draft autosave skipped (quota or restricted):', err)
    return false
  }
}

export function loadDraftFromStorage(): StudioDraftV1 | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StudioDraftV1>
    if (
      parsed.version !== 1 ||
      typeof parsed.width !== 'number' ||
      typeof parsed.height !== 'number' ||
      parsed.width < 1 ||
      parsed.width > 208 ||
      parsed.height < 1 ||
      parsed.height > 208 ||
      !Array.isArray(parsed.cells)
    ) {
      return null
    }
    return parsed as StudioDraftV1
  } catch {
    return null
  }
}

export function buildProjectJson(params: {
  title: string
  width: number
  height: number
  paletteSeries: PaletteSeries
  grid: ReadonlyArray<string | null>
  completedCodes: string[]
}): string {
  const payload: ProjectFileV1 = {
    app: 'PerlerBeadBlueprintStudioPro',
    version: 1,
    title: params.title,
    width: params.width,
    height: params.height,
    paletteSeries: params.paletteSeries,
    cells: gridToSparseCells(params.grid),
    completedCodes: params.completedCodes,
    exportedAt: new Date().toISOString()
  }
  return JSON.stringify(payload, null, 2)
}

export function parseProjectJson(rawText: string): {
  title: string
  width: number
  height: number
  paletteSeries: PaletteSeries
  grid: Array<string | null>
  completedCodes: string[]
} {
  const parsed = JSON.parse(rawText) as Partial<ProjectFileV1>
  if (
    typeof parsed.width !== 'number' ||
    typeof parsed.height !== 'number' ||
    parsed.width < 1 ||
    parsed.width > 208 ||
    parsed.height < 1 ||
    parsed.height > 208 ||
    !Array.isArray(parsed.cells)
  ) {
    throw new Error('无效的拼豆图纸工程文件格式，请确认文件来自本工作台。')
  }

  const width = Math.round(parsed.width)
  const height = Math.round(parsed.height)
  const grid = sparseCellsToGrid(parsed.cells, width, height)
  const paletteSeries: PaletteSeries = parsed.paletteSeries === '291' ? '291' : '221'
  const completedCodes = Array.isArray(parsed.completedCodes)
    ? parsed.completedCodes.filter((c): c is string => typeof c === 'string')
    : []

  return {
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : '导入的拼豆图纸',
    width,
    height,
    paletteSeries,
    grid,
    completedCodes
  }
}

export function defaultViewOptions(): ViewOptions {
  return {
    showGrid: true,
    showSubGrid5: true,
    showMajorGrid10: true,
    showPegboardLines: true,
    pegboardSize: 52,
    showRulers: true,
    showCodes: true,
    showCrosshair: false,
    renderStyle: 'flat'
  }
}

export function defaultWatermarkOptions(): WatermarkOptions {
  return {
    enabled: true,
    text: '小红书 @予玥',
    mode: 'tile',
    opacity: 0.11,
    size: 'sm'
  }
}

export function detectInitialTheme(): ThemeMode {
  try {
    const draft = loadDraftFromStorage()
    if (draft?.theme === 'dark' || draft?.theme === 'light') {
      return draft.theme
    }
  } catch {
    // ignore
  }
  return 'light'
}
