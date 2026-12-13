import { computed, reactive, ref, shallowRef, watch } from 'vue'
import type {
  BomItem,
  BomSortMode,
  BrandSystem,
  BrushSize,
  CellDelta,
  ExportPreviewPayload,
  HistoryEntry,
  HistoryRecordSource,
  PaletteKit,
  PaletteSeries,
  ResizeStrategy,
  SavedBlueprintRecord,
  SymmetryMode,
  ThemeMode,
  ToolType,
  ViewOptions,
  WatermarkOptions
} from '../types/bead'
import {
  BEAD_COLOR_MAP,
  compareBeadCodes,
  getBeadByCode,
  getPaletteByKit
} from '../data/beadPalette'
import { formatBrandCode } from '../data/brandMapping'
import {
  computeDenoiseDeltas,
  computeFlipHDeltas,
  computeFlipVDeltas,
  computeRotate90CW,
  computeShiftDeltas,
  computeTransparentReinforceDeltas,
  floodFillBFS,
  getSymmetricPoints
} from '../utils/drawingAlgorithms'
import {
  defaultViewOptions,
  defaultWatermarkOptions,
  detectInitialTheme,
  gridToSparseCells,
  loadDraftFromStorage,
  saveDraftToStorage,
  sparseCellsToGrid
} from '../utils/projectStorage'
import {
  deleteBlueprintRecord,
  generateBlueprintThumbnail,
  listBlueprintRecords,
  putBlueprintRecord
} from '../utils/historyDb'

const MAX_HISTORY_STEPS = 50
const MAX_RECENT_COLORS = 14

export interface ToastMessage {
  id: number
  text: string
  type: 'info' | 'success' | 'warning'
}

/**
 * Generates a cozy hand-crafted starter pixel motif (warm calico cat & heart)
 * centered in a 40x40 canvas on first visit when no draft exists.
 */
function createStarterPattern(width: number, height: number): Array<string | null> {
  const grid = new Array<string | null>(width * height).fill(null)
  const art: string[] = [
    '......KK............KK......',
    '.....KPPK..........KPPK.....',
    '.....KPOKK........KKOPK.....',
    '....KPOOOOKKKKKKKKOOOOPK....',
    '....KPOOOOOOOOOOOOOOOOPK....',
    '...KOOOOOOOOOOOOOOOOOOOOK...',
    '...KOOCCOOOOOOOOOOOOCCOOK...',
    '..KOOCCCCOOOOOOOOOOCCCCOOK..',
    '..KOOOOOOOOOOOOOOOOOOOOOOK..',
    '..KOOOOOKKOOOOOOOOOKKOOOOK..',
    '..KOOOOOKKOOOOOOOOOKKOOOOK..',
    '..KOOBBOOOOOOPPOOOOOOBBOOK..',
    '..KOOBBOOOOOOKKOOOOOOBBOOK..',
    '...KOOOOOOOOOKKOOOOOOOOOK...',
    '...KOOOOOOOKOOOOOKOOOOOOK...',
    '....KOOOOOOOOOOOOOOOOOOK....',
    '.....KKOOOOOOOOOOOOOOKK.....',
    '.......KKKKOOOOOOKKKK.......',
    '......KWWWWKKKKKKWWWWK......',
    '.....KWWWRRWWWWWWRRWWWK.....',
    '.....KWWWRRRRWWWRRRRWWK.....',
    '.....KWWWRRRRRRRRRRRWWK.....',
    '......KWWWRRRRRRRRRWWK......',
    '.......KWWWWRRRRRWWWK.......',
    '........KWWWWWRWWWWK........',
    '.........KKKKKKKKKK.........'
  ]

  const legend: Record<string, string> = {
    K: 'G08', // 深焙咖啡轮廓
    O: 'A18', // 焦糖蜜橘毛色
    P: 'E02', // 樱花浅粉内耳
    C: 'G13', // 肉桂大地花纹
    B: 'E03', // 草莓奶粉腮红
    W: 'H18', // 贝壳暖白肚皮/围兜
    R: 'F02'  // 西瓜水红爱心
  }

  const artH = art.length
  const artW = art[0].length
  const ox = Math.floor((width - artW) / 2)
  const oy = Math.floor((height - artH) / 2)

  for (let y = 0; y < artH; y++) {
    for (let x = 0; x < artW; x++) {
      const ch = art[y][x]
      const code = legend[ch]
      if (!code) continue
      const gx = ox + x
      const gy = oy + y
      if (gx >= 0 && gx < width && gy >= 0 && gy < height) {
        grid[gy * width + gx] = code
      }
    }
  }
  return grid
}

function createStudioStore() {
  const savedDraft = loadDraftFromStorage()

  const title = ref<string>(savedDraft?.title ?? '暖心小橘猫 · 拼豆图纸')
  const width = ref<number>(savedDraft?.width ?? 40)
  const height = ref<number>(savedDraft?.height ?? 40)
  const paletteSeries = ref<PaletteSeries>(savedDraft?.paletteSeries ?? '221')
  const paletteKit = ref<PaletteKit>(
    savedDraft?.paletteKit ?? (savedDraft?.paletteSeries === '291' ? '291' : '221')
  )
  const brandSystem = ref<BrandSystem>(savedDraft?.brandSystem ?? 'MARD')
  const outOfStockCodes = ref<Set<string>>(
    new Set((savedDraft?.outOfStockCodes ?? []).filter((c) => BEAD_COLOR_MAP.has(c)))
  )
  const excludeSpecialEffects = ref<boolean>(savedDraft?.excludeSpecialEffects ?? true)

  const initialGrid = savedDraft
    ? sparseCellsToGrid(savedDraft.cells, savedDraft.width, savedDraft.height)
    : createStarterPattern(width.value, height.value)

  // Non-deep reactive array for zero-overhead 10,816-cell performance
  const grid = shallowRef<Array<string | null>>(initialGrid)
  const gridVersion = ref<number>(1)
  /** When non-null, BeadCanvas can patch only these cell indices on the offscreen base cache */
  const dirtyIndices = shallowRef<number[] | null>(null)

  const activeTool = ref<ToolType>('brush')
  const brushSize = ref<BrushSize>(1)
  const symmetryMode = ref<SymmetryMode>('none')
  const focusRow = ref<number | null>(null)
  const referenceImageUrl = ref<string | null>(null)
  const showReferenceImage = ref<boolean>(false)
  const referenceOpacity = ref<number>(0.34)
  const exportPreview = shallowRef<ExportPreviewPayload | null>(null)
  const activeColorCode = ref<string>('F02')
  const recentCodes = ref<string[]>(
    savedDraft?.recentCodes?.filter((c) => BEAD_COLOR_MAP.has(c)) ?? [
      'F02',
      'A18',
      'G08',
      'E02',
      'H18',
      'B06',
      'C04',
      'A05'
    ]
  )

  const viewOptions = reactive<ViewOptions>({
    ...defaultViewOptions(),
    ...(savedDraft?.viewOptions ?? {})
  })

  const savedWmText = savedDraft?.watermark?.text?.trim() ?? ''
  const isCustomSavedWm = Boolean(savedWmText) && savedWmText !== '小红书 @予玥'
  const watermark = reactive<WatermarkOptions>({
    ...defaultWatermarkOptions(),
    ...(isCustomSavedWm ? savedDraft?.watermark : {})
  })

  const theme = ref<ThemeMode>(detectInitialTheme())

  // BOM & Studio Highlight State
  const completedCodes = ref<Set<string>>(new Set(savedDraft?.completedCodes ?? []))
  const highlightCode = ref<string | null>(null)
  const bomSortMode = ref<BomSortMode>('count-desc')

  // Right Dock UI Coordination (e.g. Eyedropper scroll-to-color pulse)
  const rightTab = ref<'palette' | 'bom'>('palette')
  const locateColorSignal = ref<{ code: string; nonce: number } | null>(null)

  // Memory-only incremental Undo / Redo Stacks (NEVER written to LocalStorage)
  const undoStack = shallowRef<HistoryEntry[]>([])
  const redoStack = shallowRef<HistoryEntry[]>([])

  // Persistent IndexedDB Local Blueprint History Library
  const historyRecords = shallowRef<SavedBlueprintRecord[]>([])

  async function refreshHistory() {
    try {
      historyRecords.value = await listBlueprintRecords()
    } catch (err) {
      console.warn('IndexedDB history load skipped:', err)
    }
  }
  void refreshHistory()

  async function saveSnapshotToHistory(params: {
    title: string
    width: number
    height: number
    paletteSeries: PaletteSeries
    grid: ReadonlyArray<string | null>
    completedCodes?: string[]
    source: HistoryRecordSource
    silent?: boolean
  }) {
    const cells = gridToSparseCells(params.grid)
    if (cells.length === 0) {
      if (!params.silent) showToast('当前画布为空，暂无法存入历史记录', 'warning')
      return
    }
    const unique = new Set(cells.map((c) => c[1]))
    const now = Date.now()

    // Deduplicate rapid auto-saves of the exact same blueprint within 15 seconds
    let id = `bp_${now}_${Math.random().toString(36).slice(2, 7)}`
    if (params.source !== 'manual') {
      const latest = historyRecords.value[0]
      if (
        latest &&
        latest.source === params.source &&
        latest.title === params.title &&
        latest.width === params.width &&
        latest.height === params.height &&
        latest.totalBeads === cells.length &&
        now - latest.savedAt < 15000
      ) {
        id = latest.id
      }
    }

    const record: SavedBlueprintRecord = {
      id,
      title: params.title.trim() || '未命名拼豆图纸',
      width: params.width,
      height: params.height,
      paletteSeries: params.paletteSeries,
      totalBeads: cells.length,
      uniqueColors: unique.size,
      cells,
      completedCodes: params.completedCodes ?? [],
      thumbnailDataUrl: generateBlueprintThumbnail(params.width, params.height, params.grid),
      savedAt: now,
      source: params.source
    }

    try {
      await putBlueprintRecord(record)
      await refreshHistory()
      if (!params.silent) {
        showToast(`已存入历史图纸库：${record.title}`, 'success')
      }
    } catch (err) {
      if (!params.silent) {
        showToast(err instanceof Error ? err.message : '保存历史记录失败', 'warning')
      }
    }
  }

  async function saveCurrentToHistory(source: HistoryRecordSource = 'manual', silent = false) {
    await saveSnapshotToHistory({
      title: title.value,
      width: width.value,
      height: height.value,
      paletteSeries: paletteSeries.value,
      grid: grid.value,
      completedCodes: Array.from(completedCodes.value),
      source,
      silent
    })
  }

  function restoreFromHistory(record: SavedBlueprintRecord) {
    const restoredGrid = sparseCellsToGrid(record.cells, record.width, record.height)
    loadProjectData({
      title: record.title,
      width: record.width,
      height: record.height,
      paletteSeries: record.paletteSeries,
      grid: restoredGrid,
      completedCodes: record.completedCodes
    })
  }

  async function renameHistoryItem(id: string, newTitle: string) {
    const trimmed = newTitle.trim()
    if (!trimmed) return
    const target = historyRecords.value.find((r) => r.id === id)
    if (!target) return
    await putBlueprintRecord({ ...target, title: trimmed })
    await refreshHistory()
    showToast(`已重命名为：${trimmed}`, 'success')
  }

  async function deleteHistoryItem(id: string) {
    await deleteBlueprintRecord(id)
    await refreshHistory()
    showToast('已删除该条历史图纸', 'info')
  }

  async function importHistoryRecords(records: SavedBlueprintRecord[]) {
    for (const r of records) {
      const thumb =
        r.thumbnailDataUrl ||
        generateBlueprintThumbnail(r.width, r.height, sparseCellsToGrid(r.cells, r.width, r.height))
      await putBlueprintRecord({ ...r, thumbnailDataUrl: thumb })
    }
    await refreshHistory()
    showToast(`已成功导入 ${records.length} 张历史图纸`, 'success')
  }

  // Toast feedback
  const toasts = ref<ToastMessage[]>([])
  let toastSeq = 1
  function showToast(text: string, type: ToastMessage['type'] = 'info') {
    const id = toastSeq++
    toasts.value = [...toasts.value, { id, text, type }]
    setTimeout(() => {
      toasts.value = toasts.value.filter((t) => t.id !== id)
    }, 2800)
  }

  // ==================== Computed Indexes & BOM ====================
  const activePalette = computed(() => getPaletteByKit(paletteKit.value, false))

  const matchingPalette = computed(() =>
    getPaletteByKit(paletteKit.value, excludeSpecialEffects.value, outOfStockCodes.value)
  )

  const activeColor = computed(() => getBeadByCode(activeColorCode.value) ?? activePalette.value[0])

  /**
   * Recomputes O(1) cell lookup per color & BOM stats only when gridVersion increments.
   */
  const boardStats = computed(() => {
    void gridVersion.value
    const g = grid.value
    const map = new Map<string, number[]>()
    let totalBeads = 0

    for (let i = 0; i < g.length; i++) {
      const code = g[i]
      if (code === null) continue
      totalBeads++
      let arr = map.get(code)
      if (!arr) {
        arr = []
        map.set(code, arr)
      }
      arr.push(i)
    }

    return {
      totalBeads,
      colorIndexMap: map
    }
  })

  const bomItems = computed<BomItem[]>(() => {
    const map = boardStats.value.colorIndexMap
    const doneSet = completedCodes.value
    const items: BomItem[] = []
    for (const [code, indices] of map.entries()) {
      const color = getBeadByCode(code)
      if (!color) continue
      items.push({
        code,
        color,
        count: indices.length,
        completed: doneSet.has(code)
      })
    }

    if (bomSortMode.value === 'count-desc') {
      items.sort((a, b) => b.count - a.count || compareBeadCodes(a.code, b.code))
    } else {
      items.sort((a, b) => compareBeadCodes(a.code, b.code))
    }
    return items
  })

  const totalBeads = computed(() => boardStats.value.totalBeads)
  const uniqueColorCount = computed(() => boardStats.value.colorIndexMap.size)

  const bomProgress = computed(() => {
    const items = bomItems.value
    if (items.length === 0) {
      return {
        completedColors: 0,
        totalColors: 0,
        completedBeads: 0,
        totalBeads: 0,
        percent: 0
      }
    }
    let completedColors = 0
    let completedBeads = 0
    for (const item of items) {
      if (item.completed) {
        completedColors++
        completedBeads += item.count
      }
    }
    const percent =
      totalBeads.value > 0 ? Math.round((completedBeads / totalBeads.value) * 100) : 0
    return {
      completedColors,
      totalColors: items.length,
      completedBeads,
      totalBeads: totalBeads.value,
      percent
    }
  })

  const physicalDimensions = computed(() => ({
    mini26: {
      wCm: ((width.value * 2.6) / 10).toFixed(1),
      hCm: ((height.value * 2.6) / 10).toFixed(1)
    },
    std50: {
      wCm: ((width.value * 5.0) / 10).toFixed(1),
      hCm: ((height.value * 5.0) / 10).toFixed(1)
    }
  }))

  const canUndo = computed(() => undoStack.value.length > 0)
  const canRedo = computed(() => redoStack.value.length > 0)

  // ==================== History & Mutation Core ====================
  function pushHistory(entry: HistoryEntry) {
    if (entry.deltas.length === 0 && !entry.resize) return
    const nextUndo = [...undoStack.value, entry]
    if (nextUndo.length > MAX_HISTORY_STEPS) {
      nextUndo.splice(0, nextUndo.length - MAX_HISTORY_STEPS)
    }
    undoStack.value = nextUndo
    redoStack.value = []
  }

  function bumpGrid(changedIndices: number[] | null = null) {
    dirtyIndices.value = changedIndices
    gridVersion.value++
    // Clear highlight if highlighted color no longer exists on canvas
    if (highlightCode.value && !boardStats.value.colorIndexMap.has(highlightCode.value)) {
      highlightCode.value = null
    }
  }

  function applyDeltas(deltas: CellDelta[], label: string) {
    if (deltas.length === 0) return
    const g = grid.value
    const indices: number[] = []
    for (let i = 0; i < deltas.length; i++) {
      const d = deltas[i]
      g[d.index] = d.next
      indices.push(d.index)
    }
    pushHistory({ label, deltas })
    bumpGrid(indices.length <= 256 ? indices : null)
  }

  /**
   * Used during live stroke drawing: mutates grid immediately without pushing history yet;
   * caller collects stroke deltas and calls commitStrokeDeltas() on pointerup.
   */
  function paintCellsLive(updates: Array<{ index: number; next: string | null }>): number[] {
    const g = grid.value
    const changed: number[] = []
    for (let i = 0; i < updates.length; i++) {
      const { index, next } = updates[i]
      if (g[index] !== next) {
        g[index] = next
        changed.push(index)
      }
    }
    if (changed.length > 0) {
      bumpGrid(changed)
    }
    return changed
  }

  function commitStrokeDeltas(deltas: CellDelta[], label: string) {
    if (deltas.length === 0) return
    pushHistory({ label, deltas })
  }

  function undo() {
    if (undoStack.value.length === 0) return
    const nextUndo = [...undoStack.value]
    const entry = nextUndo.pop()!
    undoStack.value = nextUndo
    redoStack.value = [...redoStack.value, entry]

    if (entry.resize && entry.resize.prevCells) {
      width.value = entry.resize.prevWidth
      height.value = entry.resize.prevHeight
      grid.value = sparseCellsToGrid(
        entry.resize.prevCells,
        entry.resize.prevWidth,
        entry.resize.prevHeight
      )
      bumpGrid(null)
    } else {
      const g = grid.value
      const indices: number[] = []
      for (let i = entry.deltas.length - 1; i >= 0; i--) {
        const d = entry.deltas[i]
        g[d.index] = d.prev
        indices.push(d.index)
      }
      bumpGrid(indices.length <= 256 ? indices : null)
    }
    showToast(`已撤销：${entry.label}`, 'info')
  }

  function redo() {
    if (redoStack.value.length === 0) return
    const nextRedo = [...redoStack.value]
    const entry = nextRedo.pop()!
    redoStack.value = nextRedo
    undoStack.value = [...undoStack.value, entry]

    if (entry.resize && entry.resize.nextCells) {
      width.value = entry.resize.nextWidth
      height.value = entry.resize.nextHeight
      grid.value = sparseCellsToGrid(
        entry.resize.nextCells,
        entry.resize.nextWidth,
        entry.resize.nextHeight
      )
      bumpGrid(null)
    } else {
      const g = grid.value
      const indices: number[] = []
      for (let i = 0; i < entry.deltas.length; i++) {
        const d = entry.deltas[i]
        g[d.index] = d.next
        indices.push(d.index)
      }
      bumpGrid(indices.length <= 256 ? indices : null)
    }
    showToast(`已重做：${entry.label}`, 'info')
  }

  // ==================== Palette & Tool Actions ====================
  function selectColor(code: string, options?: { fromEyedropper?: boolean }) {
    if (!BEAD_COLOR_MAP.has(code)) return
    const bead = BEAD_COLOR_MAP.get(code)!
    // If picking a 291-only color from canvas while in 221 mode, gently notify or allow switching
    if (bead.series === '291' && paletteSeries.value === '221' && options?.fromEyedropper) {
      paletteSeries.value = '291'
      paletteKit.value = '291'
      showToast(`吸取色号 ${formatBrandCode(code, brandSystem.value)} 属于 291 色库，已自动切换至 291 色库`, 'info')
    }
    activeColorCode.value = code
    const nextRecent = [code, ...recentCodes.value.filter((c) => c !== code)].slice(
      0,
      MAX_RECENT_COLORS
    )
    recentCodes.value = nextRecent

    if (options?.fromEyedropper) {
      rightTab.value = 'palette'
      locateColorSignal.value = { code, nonce: Date.now() }
      showToast(`已吸取色号：${formatBrandCode(code, brandSystem.value)}`, 'success')
    }
  }

  function setPaletteSeries(series: PaletteSeries) {
    paletteSeries.value = series
    paletteKit.value = series
    const cur = getBeadByCode(activeColorCode.value)
    if (series === '221' && cur && cur.series === '291') {
      activeColorCode.value = 'F02'
    }
    showToast(
      series === '221'
        ? '已锁定标准 221 色库（转图与配色仅从 221 色中匹配）'
        : '已切换全量 291 色库（含莫兰迪/皮肤扩展及特效豆）',
      'info'
    )
  }

  function setPaletteKit(kit: PaletteKit) {
    paletteKit.value = kit
    paletteSeries.value = kit === '291' ? '291' : '221'
    const allowed = getPaletteByKit(kit, false)
    if (allowed.length > 0 && !allowed.some((c) => c.code === activeColorCode.value)) {
      activeColorCode.value = allowed[0].code
    }
    showToast(`已锁定「${kit}色套装」：色板与图片转图仅从当前套装选色`, 'info')
  }

  function setBrandSystem(brand: BrandSystem) {
    brandSystem.value = brand
    showToast(`已切换色号体系：${brand}（画布、色板、清单与导出图已同步换算）`, 'success')
  }

  function toggleOutOfStock(code: string) {
    const next = new Set(outOfStockCodes.value)
    const display = formatBrandCode(code, brandSystem.value)
    if (next.has(code)) {
      next.delete(code)
      showToast(`已恢复库存：${display}`, 'info')
    } else {
      next.add(code)
      showToast(`已标为缺货：${display}（转图与替色将自动避开）`, 'warning')
    }
    outOfStockCodes.value = next
  }

  function clearOutOfStock() {
    if (outOfStockCodes.value.size === 0) return
    outOfStockCodes.value = new Set()
    showToast('已清空全部缺货标记', 'info')
  }

  function replaceColorEverywhere(fromCode: string, toCode: string) {
    if (fromCode === toCode || !BEAD_COLOR_MAP.has(toCode)) return
    const g = grid.value
    const deltas: CellDelta[] = []
    for (let i = 0; i < g.length; i++) {
      if (g[i] === fromCode) {
        deltas.push({ index: i, prev: fromCode, next: toCode })
      }
    }
    if (deltas.length === 0) return
    const fromLabel = formatBrandCode(fromCode, brandSystem.value)
    const toLabel = formatBrandCode(toCode, brandSystem.value)
    applyDeltas(deltas, `全图换色 (${fromLabel} → ${toLabel})`)
    if (completedCodes.value.has(fromCode)) {
      const nextDone = new Set(completedCodes.value)
      nextDone.delete(fromCode)
      completedCodes.value = nextDone
    }
    if (highlightCode.value === fromCode) {
      highlightCode.value = toCode
    }
    showToast(`已将全图 ${deltas.length} 颗 ${fromLabel} 一键替换为 ${toLabel}`, 'success')
  }

  function reinforceTransparent(mode: 'fragile' | 'outline' = 'fragile') {
    const transparentCode: 'H01' | 'T01' = paletteSeries.value === '291' ? 'T01' : 'H01'
    const { deltas, addedCount } = computeTransparentReinforceDeltas(
      grid.value,
      width.value,
      height.value,
      transparentCode,
      mode
    )
    if (addedCount === 0) {
      showToast(
        mode === 'fragile'
          ? '当前图案结构已很稳固，未检测到需要加固的悬空细枝'
          : '画布为空或已无外圈空位可加固',
        'info'
      )
      return
    }
    const label = formatBrandCode(transparentCode, brandSystem.value)
    applyDeltas(
      deltas,
      mode === 'fragile'
        ? `易断处透明豆加固 (${addedCount} 颗 ${label})`
        : `外圈 1 格透明豆加固 (${addedCount} 颗 ${label})`
    )
    showToast(`已用透明豆 ${label} 加固 ${addedCount} 处（可随时撤销）`, 'success')
  }

  function setFocusRow(row: number | null) {
    if (row === null) {
      focusRow.value = null
      return
    }
    focusRow.value = Math.max(0, Math.min(height.value - 1, Math.round(row)))
  }

  function stepFocusRow(delta: number) {
    if (focusRow.value === null) {
      focusRow.value = delta >= 0 ? 0 : Math.max(0, height.value - 1)
      return
    }
    const next = focusRow.value + delta
    if (next < 0 || next >= height.value) return
    focusRow.value = next
  }

  function setReferenceImage(url: string | null, autoShow = false) {
    referenceImageUrl.value = url
    if (!url) {
      showReferenceImage.value = false
    } else if (autoShow) {
      showReferenceImage.value = true
    }
  }

  function openExportPreview(payload: ExportPreviewPayload) {
    exportPreview.value = payload
  }

  function closeExportPreview() {
    exportPreview.value = null
  }

  function bucketFillAt(x: number, y: number) {
    const seeds = getSymmetricPoints(x, y, width.value, height.value, symmetryMode.value)
    const deltas = floodFillBFS(grid.value, width.value, height.value, seeds, activeColorCode.value)
    if (deltas.length > 0) {
      applyDeltas(deltas, `油漆桶填充 (${activeColorCode.value})`)
    }
  }

  function magicEraseAt(x: number, y: number) {
    const seeds = getSymmetricPoints(x, y, width.value, height.value, symmetryMode.value)
    const deltas = floodFillBFS(grid.value, width.value, height.value, seeds, null)
    if (deltas.length > 0) {
      applyDeltas(deltas, `区域清空镂空 (${deltas.length} 格)`)
      showToast(`已一键清空 ${deltas.length} 格镂空区域（可随时撤销）`, 'success')
    }
  }

  // ==================== Canvas Transforms & Denoise ====================
  function shiftCanvas(dx: number, dy: number) {
    const deltas = computeShiftDeltas(grid.value, width.value, height.value, dx, dy)
    if (deltas.length === 0) return
    const dir = dx < 0 ? '左移' : dx > 0 ? '右移' : dy < 0 ? '上移' : '下移'
    applyDeltas(deltas, `整图${dir} 1 格`)
  }

  function flipHorizontal() {
    const deltas = computeFlipHDeltas(grid.value, width.value, height.value)
    if (deltas.length > 0) applyDeltas(deltas, '水平翻转')
  }

  function flipVertical() {
    const deltas = computeFlipVDeltas(grid.value, width.value, height.value)
    if (deltas.length > 0) applyDeltas(deltas, '垂直翻转')
  }

  function rotate90CW() {
    const prevW = width.value
    const prevH = height.value
    const res = computeRotate90CW(grid.value, prevW, prevH)

    if (prevW === prevH) {
      if (res.deltas.length > 0) {
        applyDeltas(res.deltas, '顺时针旋转 90°')
      }
    } else {
      const prevCells = gridToSparseCells(grid.value)
      const nextCells = gridToSparseCells(res.nextGrid)
      width.value = res.nextWidth
      height.value = res.nextHeight
      grid.value = res.nextGrid
      pushHistory({
        label: '顺时针旋转 90°',
        deltas: [],
        resize: {
          prevWidth: prevW,
          prevHeight: prevH,
          nextWidth: res.nextWidth,
          nextHeight: res.nextHeight,
          prevCells,
          nextCells
        }
      })
      bumpGrid(null)
    }
  }

  function denoiseCanvas() {
    const { deltas, cleanedCount } = computeDenoiseDeltas(
      grid.value,
      width.value,
      height.value
    )
    if (cleanedCount === 0) {
      showToast('未检测到孤立单颗杂点，画面非常整洁！', 'info')
      return
    }
    applyDeltas(deltas, `孤立杂点清理 (${cleanedCount} 颗)`)
    showToast(`已同化清理 ${cleanedCount} 颗孤立杂点豆`, 'success')
  }

  function clearCanvas() {
    const deltas: CellDelta[] = []
    const g = grid.value
    for (let i = 0; i < g.length; i++) {
      if (g[i] !== null) {
        deltas.push({ index: i, prev: g[i], next: null })
      }
    }
    if (deltas.length === 0) return
    applyDeltas(deltas, '清空画布')
    highlightCode.value = null
    showToast('画布已清空（可随时撤销）', 'info')
  }

  function resizeCanvas(newW: number, newH: number, strategy: ResizeStrategy) {
    const clampedW = Math.max(4, Math.min(208, Math.round(newW)))
    const clampedH = Math.max(4, Math.min(208, Math.round(newH)))
    const prevW = width.value
    const prevH = height.value
    const prevGrid = grid.value

    const nextGrid = new Array<string | null>(clampedW * clampedH).fill(null)

    if (strategy === 'keep-center') {
      const offsetX = Math.floor((clampedW - prevW) / 2)
      const offsetY = Math.floor((clampedH - prevH) / 2)
      for (let y = 0; y < prevH; y++) {
        const ny = y + offsetY
        if (ny < 0 || ny >= clampedH) continue
        for (let x = 0; x < prevW; x++) {
          const nx = x + offsetX
          if (nx < 0 || nx >= clampedW) continue
          const val = prevGrid[y * prevW + x]
          if (val !== null) {
            nextGrid[ny * clampedW + nx] = val
          }
        }
      }
    }

    const prevCells = gridToSparseCells(prevGrid)
    const nextCells = gridToSparseCells(nextGrid)

    width.value = clampedW
    height.value = clampedH
    grid.value = nextGrid
    highlightCode.value = null

    // Auto-select matching pegboard divider size for 29/58 vs 52/104 presets
    if (clampedW === 29 || clampedH === 29 || clampedW === 58 || clampedH === 58) {
      viewOptions.pegboardSize = 29
    } else if (clampedW >= 52 || clampedH >= 52) {
      viewOptions.pegboardSize = 52
    }

    pushHistory({
      label: `画布调整至 ${clampedW}×${clampedH}`,
      deltas: [],
      resize: {
        prevWidth: prevW,
        prevHeight: prevH,
        nextWidth: clampedW,
        nextHeight: clampedH,
        prevCells,
        nextCells
      }
    })
    bumpGrid(null)
    showToast(
      `画布已切换至 ${clampedW}×${clampedH}（${strategy === 'clear' ? '清空新建' : '居中保留'}）`,
      'success'
    )
  }

  function applyConvertedGrid(
    newGrid: Array<string | null>,
    newW: number,
    newH: number,
    refImageDataUrl?: string
  ) {
    const prevW = width.value
    const prevH = height.value
    const prevCells = gridToSparseCells(grid.value)
    const nextCells = gridToSparseCells(newGrid)

    width.value = newW
    height.value = newH
    grid.value = newGrid
    completedCodes.value = new Set()
    highlightCode.value = null
    focusRow.value = null
    if (refImageDataUrl) {
      referenceImageUrl.value = refImageDataUrl
      showReferenceImage.value = false
    }

    if (newW === 58 || newH === 58 || newW === 29 || newH === 29) {
      viewOptions.pegboardSize = 29
    } else if (newW > 52 || newH > 52) {
      viewOptions.pegboardSize = 52
    }

    pushHistory({
      label: `图片转图纸 (${newW}×${newH})`,
      deltas: [],
      resize: {
        prevWidth: prevW,
        prevHeight: prevH,
        nextWidth: newW,
        nextHeight: newH,
        prevCells,
        nextCells
      }
    })
    bumpGrid(null)
    showToast(`图片图纸已导入画布 (${newW}×${newH})`, 'success')
    void saveCurrentToHistory('auto-convert', true)
  }

  function loadProjectData(data: {
    title: string
    width: number
    height: number
    paletteSeries: PaletteSeries
    grid: Array<string | null>
    completedCodes: string[]
  }) {
    title.value = data.title
    width.value = data.width
    height.value = data.height
    paletteSeries.value = data.paletteSeries
    grid.value = data.grid
    completedCodes.value = new Set(data.completedCodes)
    highlightCode.value = null
    undoStack.value = []
    redoStack.value = []
    bumpGrid(null)
    showToast(`已载入工程：${data.title}`, 'success')
  }

  // ==================== BOM Interactions ====================
  function toggleHighlightColor(code: string) {
    highlightCode.value = highlightCode.value === code ? null : code
  }

  function clearHighlight() {
    highlightCode.value = null
  }

  function toggleCompletedColor(code: string) {
    const next = new Set(completedCodes.value)
    if (next.has(code)) {
      next.delete(code)
    } else {
      next.add(code)
      if (highlightCode.value === code) {
        highlightCode.value = null
      }
    }
    completedCodes.value = next
  }

  function resetCompletedColors() {
    completedCodes.value = new Set()
    showToast('已重置全部制作进度勾选', 'info')
  }

  function toggleTheme() {
    theme.value = theme.value === 'light' ? 'dark' : 'light'
  }

  // Sync theme attribute on root document element
  watch(
    theme,
    (mode) => {
      document.documentElement.setAttribute('data-theme', mode)
    },
    { immediate: true }
  )

  // ==================== Debounced LocalStorage Draft Autosave (No History Stack!) ====================
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  function scheduleAutosave() {
    if (saveTimer !== null) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveDraftToStorage({
        version: 1,
        title: title.value,
        width: width.value,
        height: height.value,
        paletteSeries: paletteSeries.value,
        paletteKit: paletteKit.value,
        brandSystem: brandSystem.value,
        outOfStockCodes: Array.from(outOfStockCodes.value),
        excludeSpecialEffects: excludeSpecialEffects.value,
        cells: gridToSparseCells(grid.value),
        completedCodes: Array.from(completedCodes.value),
        recentCodes: recentCodes.value,
        viewOptions: { ...viewOptions },
        watermark: { ...watermark },
        theme: theme.value,
        updatedAt: Date.now()
      })
    }, 600)
  }

  watch(
    [
      title,
      width,
      height,
      paletteSeries,
      paletteKit,
      brandSystem,
      outOfStockCodes,
      excludeSpecialEffects,
      gridVersion,
      completedCodes,
      recentCodes,
      theme,
      () => ({ ...viewOptions }),
      () => ({ ...watermark })
    ],
    scheduleAutosave
  )

  return {
    title,
    width,
    height,
    paletteSeries,
    paletteKit,
    brandSystem,
    outOfStockCodes,
    excludeSpecialEffects,
    grid,
    gridVersion,
    dirtyIndices,
    activeTool,
    brushSize,
    symmetryMode,
    focusRow,
    referenceImageUrl,
    showReferenceImage,
    referenceOpacity,
    exportPreview,
    activeColorCode,
    activeColor,
    recentCodes,
    viewOptions,
    watermark,
    theme,
    completedCodes,
    highlightCode,
    bomSortMode,
    rightTab,
    locateColorSignal,
    undoStack,
    redoStack,
    canUndo,
    canRedo,
    historyRecords,
    refreshHistory,
    saveCurrentToHistory,
    saveSnapshotToHistory,
    restoreFromHistory,
    renameHistoryItem,
    deleteHistoryItem,
    importHistoryRecords,
    activePalette,
    matchingPalette,
    boardStats,
    bomItems,
    totalBeads,
    uniqueColorCount,
    bomProgress,
    physicalDimensions,
    toasts,
    showToast,
    paintCellsLive,
    commitStrokeDeltas,
    applyDeltas,
    undo,
    redo,
    selectColor,
    setPaletteSeries,
    setPaletteKit,
    setBrandSystem,
    toggleOutOfStock,
    clearOutOfStock,
    replaceColorEverywhere,
    reinforceTransparent,
    setFocusRow,
    stepFocusRow,
    setReferenceImage,
    openExportPreview,
    closeExportPreview,
    bucketFillAt,
    magicEraseAt,
    shiftCanvas,
    flipHorizontal,
    flipVertical,
    rotate90CW,
    denoiseCanvas,
    clearCanvas,
    resizeCanvas,
    applyConvertedGrid,
    loadProjectData,
    toggleHighlightColor,
    clearHighlight,
    toggleCompletedColor,
    resetCompletedColors,
    toggleTheme
  }
}

export type StudioStore = ReturnType<typeof createStudioStore>

let singletonStore: StudioStore | null = null

export function useStudioStore(): StudioStore {
  if (!singletonStore) {
    singletonStore = createStudioStore()
  }
  return singletonStore
}
