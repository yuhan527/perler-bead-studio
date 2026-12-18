export const MAX_CANVAS_DIM = 208

export type PaletteSeries = '221' | '291'

export type PaletteKit = '24' | '48' | '72' | '96' | '120' | '144' | '221' | '291'

export type BrandSystem = 'MARD' | 'COCO' | '漫漫' | '盼盼' | '咪小窝'

export type BrushSize = 1 | 2 | 3

export interface ExportPreviewPayload {
  blob: Blob
  filename: string
  title: string
  width: number
  height: number
}

export type BeadZone =
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H'
  | 'M'
  | 'P'
  | 'Q'
  | 'R'
  | 'T'
  | 'Y'
  | 'ZG'

export type BeadCategory =
  | '黄橙'
  | '绿色'
  | '蓝色'
  | '紫色'
  | '粉红'
  | '正红'
  | '棕肤'
  | '黑白灰'
  | '莫兰迪'
  | '特殊效果'

export type SpecialEffectType = '珠光' | '温变' | '果冻' | '透明' | '夜光' | '光变'

export interface RawBeadColor {
  code: string
  name: string
  hex: string
  series: PaletteSeries
  zone: BeadZone
  category: BeadCategory
  isSpecialEffect: boolean
  effectType?: SpecialEffectType
}

export interface BeadColor extends RawBeadColor {
  rgb: [number, number, number]
  lab: [number, number, number]
  textColor: '#111111' | '#FFFFFF'
}

export type ToolType = 'brush' | 'eraser' | 'bucket' | 'magic-eraser' | 'eyedropper' | 'hand'

export type SymmetryMode = 'none' | 'horizontal' | 'vertical' | 'quad'

export type RenderStyle = 'flat' | 'bead'

export type ThemeMode = 'light' | 'dark'

export type DeltaEMetric = 'ciede2000' | 'cie76'

export type ImageFitMode = 'cover' | 'contain'

export type ResizeStrategy = 'clear' | 'keep-center'

export type BomSortMode = 'count-desc' | 'code-asc'

export type WatermarkMode = 'tile' | 'corner' | 'center'

export type WatermarkSize = 'sm' | 'md' | 'lg'

export interface WatermarkOptions {
  enabled: boolean
  text: string
  mode: WatermarkMode
  opacity: number // 0.05 ~ 0.45
  size: WatermarkSize
}

export interface CellDelta {
  index: number
  prev: string | null
  next: string | null
}

export interface ResizeMeta {
  prevWidth: number
  prevHeight: number
  nextWidth: number
  nextHeight: number
  /** Sparse non-null cells in old dimensions for reversible undo on dimension change */
  prevCells?: Array<[number, string]>
  /** Sparse non-null cells in new dimensions for reversible redo on dimension change */
  nextCells?: Array<[number, string]>
}

export interface HistoryEntry {
  label: string
  deltas: CellDelta[]
  resize?: ResizeMeta
}

export interface ViewOptions {
  showGrid: boolean
  showSubGrid5: boolean
  showMajorGrid10: boolean
  showPegboardLines: boolean
  pegboardSize: 29 | 52
  showRulers: boolean
  showCodes: boolean
  showCrosshair: boolean
  renderStyle: RenderStyle
}

export interface BomItem {
  code: string
  color: BeadColor
  count: number
  completed: boolean
}

export interface StudioDraftV1 {
  version: 1
  title: string
  width: number
  height: number
  paletteSeries: PaletteSeries
  paletteKit?: PaletteKit
  brandSystem?: BrandSystem
  outOfStockCodes?: string[]
  excludeSpecialEffects: boolean
  /** Sparse list [index, code] keeps LocalStorage tiny even for 104x104 */
  cells: Array<[number, string]>
  completedCodes: string[]
  recentCodes: string[]
  viewOptions: ViewOptions
  watermark?: WatermarkOptions
  theme: ThemeMode
  updatedAt: number
}

export interface ProjectFileV1 {
  app: 'PerlerBeadBlueprintStudioPro'
  version: 1
  title: string
  width: number
  height: number
  paletteSeries: PaletteSeries
  cells: Array<[number, string]>
  completedCodes: string[]
  exportedAt: string
}

export interface ConvertOptions {
  targetWidth: number
  targetHeight: number
  fitMode: ImageFitMode
  cropZoom: number // 1.0 ~ 3.0 zoom into subject for sharper facial detail
  cropOffsetX: number // -50 ~ 50 (%)
  cropOffsetY: number // -50 ~ 50 (%)
  mirrorH: boolean
  mirrorV: boolean
  cartoonMode: boolean
  pixelArtMode?: boolean
  outlineWeight: 'thin' | 'normal' | 'bold' // controls black line-art thickness in cartoon mode
  colorMergeDeltaE: number // 0 ~ 16: merge minor visually-similar bead colors into dominant colors
  deltaEMetric: DeltaEMetric
  useColorLimit: boolean
  maxColors: number
  dithering: boolean
  ditherStrength: number // 0 ~ 100
  sharpen: number // 0 ~ 100
  brightness: number // -100 ~ 100
  contrast: number // -100 ~ 100
  saturation: number // -100 ~ 100
  removeBg: boolean
  bgColor: [number, number, number]
  bgTolerance: number // 0 ~ 180
  bgEdgeOnly: boolean
  defringeEdge: boolean
  autoTrimMargin: boolean
  paletteSeries: PaletteSeries
  paletteKit?: PaletteKit
  excludedCodes?: string[]
  excludeSpecialEffects: boolean
}

export interface TileSpec {
  id: string // e.g. 'A1', 'A2', 'B1', 'B2'
  label: string // e.g. '左上 A1'
  colStart: number // 0-based inclusive
  colEnd: number // 0-based inclusive
  rowStart: number // 0-based inclusive
  rowEnd: number // 0-based inclusive
  overlapCol?: number // 0-based index of shared boundary column
  overlapRow?: number // 0-based index of shared boundary row
  filename: string
}

export type HistoryRecordSource = 'manual' | 'auto-convert' | 'auto-export'

export interface SavedBlueprintRecord {
  id: string
  title: string
  width: number
  height: number
  paletteSeries: PaletteSeries
  totalBeads: number
  uniqueColors: number
  cells: Array<[number, string]>
  completedCodes: string[]
  thumbnailDataUrl: string
  savedAt: number
  source: HistoryRecordSource
}
