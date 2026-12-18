<script setup lang="ts">
import { computed, ref } from 'vue'
import type { RenderStyle, TileSpec } from '../types/bead'
import { useStudioStore } from '../composables/useStudioStore'
import { useLicense } from '../composables/useLicense'
import {
  computeTileSpecs,
  exportAllTilesAsZip,
  exportCleanDeliveryPng,
  exportClientPreviewPng,
  exportFullBlueprintPng,
  exportPurePixelPng,
  exportSingleTilePng,
  exportXhsSharePng,
  type BlueprintExportConfig
} from '../utils/blueprintExporter'
import { exportXianyuTriptychPng } from '../utils/collageExporter'
import { exportA4PrintablePdf, type PdfPrintMode } from '../utils/pdfExporter'
import AppIcon from './AppIcon.vue'

const emit = defineEmits<{
  (e: 'close'): void
}>()

const store = useStudioStore()
const license = useLicense()

const exportRenderStyle = ref<RenderStyle>(store.viewOptions.renderStyle)
const exportShowCodes = ref<boolean>(true)
const exportShowSplitLines = ref<boolean>(false)
const exportMirrorH = ref<boolean>(false)
const exportMirrorV = ref<boolean>(false)
const tileBoardSize = ref<29 | 52>(
  store.width.value === 58 || store.height.value === 58 ? 29 : 52
)
const purePixelScale = ref<number>(12)
const isBusy = ref(false)

const tileSpecs = computed<TileSpec[]>(() =>
  computeTileSpecs(store.width.value, store.height.value, tileBoardSize.value, store.title.value)
)

const isMultiBoard = computed(() => tileSpecs.value.length > 1)

function calcAxisPages(total: number, maxPerPage: number): number {
  if (total <= maxPerPage) return 1
  return 1 + Math.ceil((total - maxPerPage) / (maxPerPage - 1))
}

const pdfPageEstimates = computed(() => {
  const stdGrid =
    calcAxisPages(store.width.value, 42) * calcAxisPages(store.height.value, 54)
  const actual5mmGrid =
    calcAxisPages(store.width.value, 34) * calcAxisPages(store.height.value, 46)
  return {
    standardTotal: 1 + stdGrid,
    actual5mmTotal: 1 + actual5mmGrid
  }
})

async function handleA4PdfExport(mode: PdfPrintMode) {
  if (!license.requirePro(mode === 'actual-5mm' ? '5mm 1:1 实寸垫板 A4 PDF' : 'A4 多页清晰打印 PDF')) return
  isBusy.value = true
  try {
    const res = await exportA4PrintablePdf({
      title: store.title.value,
      width: store.width.value,
      height: store.height.value,
      grid: store.grid.value,
      paletteSeries: store.paletteSeries.value,
      paletteKit: store.paletteKit.value,
      brandSystem: store.brandSystem.value,
      renderStyle: exportRenderStyle.value,
      showCodes: exportShowCodes.value,
      mode,
      mirrorH: exportMirrorH.value,
      mirrorV: exportMirrorV.value,
      creatorTag: store.watermark.text.trim()
    })
    store.showToast(
      mode === 'actual-5mm'
        ? `已导出 5mm 1:1 实寸垫板 A4 PDF（共 ${res.pageCount} 页，打印请选 100% 实际大小）`
        : `已导出 A4 多页清晰打印 PDF（共 ${res.pageCount} 页，含纸质打勾耗材单）`,
      'success'
    )
    void store.saveCurrentToHistory('auto-export', true)
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : 'PDF 导出失败', 'warning')
  } finally {
    isBusy.value = false
  }
}

function buildConfig(): BlueprintExportConfig {
  return {
    title: store.title.value,
    width: store.width.value,
    height: store.height.value,
    grid: store.grid.value,
    paletteSeries: store.paletteSeries.value,
    paletteKit: store.paletteKit.value,
    brandSystem: store.brandSystem.value,
    renderStyle: exportRenderStyle.value,
    showCodes: exportShowCodes.value,
    pegboardSize: tileBoardSize.value,
    showPegboardLines: exportShowSplitLines.value,
    watermark: { ...store.watermark },
    mirrorH: exportMirrorH.value,
    mirrorV: exportMirrorV.value
  }
}

async function handleMeltedBeadExport() {
  if (!license.requirePro('真实烫豆效果图导出')) return
  isBusy.value = true
  try {
    const cfg = buildConfig()
    cfg.renderStyle = 'bead'
    cfg.showCodes = false
    const res = await exportFullBlueprintPng(cfg)
    store.openExportPreview({
      blob: res.blob,
      filename: res.filename.replace(/\.png$/i, '_真实烫豆图.png'),
      title: `${store.title.value}（真实烫豆效果图）`,
      width: res.width,
      height: res.height
    })
    store.showToast('已生成真实烫豆效果图（支持长按保存）', 'success')
    void store.saveCurrentToHistory('auto-export', true)
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '烫豆效果图导出失败', 'warning')
  } finally {
    isBusy.value = false
  }
}

async function handleClientPreviewExport() {
  isBusy.value = true
  try {
    const res = await exportClientPreviewPng(buildConfig())
    store.openExportPreview({
      blob: res.blob,
      filename: res.filename,
      title: `${store.title.value}（防盗效果预览图）`,
      width: res.width,
      height: res.height
    })
    store.showToast('已生成防盗水印预览图（隐色号 + 真实烫豆 + 高浓水印）', 'success')
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '预览图导出失败', 'warning')
  } finally {
    isBusy.value = false
  }
}

async function handleCleanDeliveryExport() {
  if (!license.requirePro('无水印高清原图导出')) return
  isBusy.value = true
  try {
    const res = await exportCleanDeliveryPng(buildConfig())
    store.openExportPreview({
      blob: res.blob,
      filename: res.filename,
      title: `${store.title.value}（纯净无水印版）`,
      width: res.width,
      height: res.height
    })
    store.showToast('已生成纯净无水印高清图纸（已自动关闭水印）', 'success')
    void store.saveCurrentToHistory('auto-export', true)
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '导出失败', 'warning')
  } finally {
    isBusy.value = false
  }
}

async function handleXhsShareExport() {
  if (!license.requirePro('小红书淡水印分享版')) return
  isBusy.value = true
  try {
    const res = await exportXhsSharePng(buildConfig())
    store.openExportPreview({
      blob: res.blob,
      filename: res.filename,
      title: `${store.title.value}（小红书分享版）`,
      width: res.width,
      height: res.height
    })
    store.showToast('已生成小红书分享版（自动带 12% 淡水印署名防盗）', 'success')
    void store.saveCurrentToHistory('auto-export', true)
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '小红书版导出失败', 'warning')
  } finally {
    isBusy.value = false
  }
}

async function handleXianyuTriptychExport() {
  if (!license.requirePro('三联对比展示图')) return
  isBusy.value = true
  try {
    let refImg: HTMLImageElement | null = null
    if (store.referenceImageUrl.value) {
      refImg = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image()
        img.onload = () => resolve(img)
        img.onerror = () => resolve(null)
        img.src = store.referenceImageUrl.value!
      })
    }
    const res = await exportXianyuTriptychPng({
      title: store.title.value,
      width: store.width.value,
      height: store.height.value,
      grid: store.grid.value,
      brandSystem: store.brandSystem.value,
      creatorTag: store.watermark.text.trim(),
      sourceImage: refImg
    })
    store.openExportPreview({
      blob: res.blob,
      filename: res.filename,
      title: `${store.title.value}（三联对比展示图）`,
      width: res.width,
      height: res.height
    })
    store.showToast('已生成三联对比展示图（支持长按直接保存）', 'success')
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '三联展示图导出失败', 'warning')
  } finally {
    isBusy.value = false
  }
}

async function handleFullExport(overrideMirrorH?: boolean) {
  const isMirror = overrideMirrorH ?? (exportMirrorH.value || exportMirrorV.value)
  if (!license.requirePro(isMirror ? '镜像超清整图导出' : '超清完整带色号图纸导出')) return
  isBusy.value = true
  try {
    const cfg = buildConfig()
    if (overrideMirrorH !== undefined) {
      cfg.mirrorH = overrideMirrorH
    }
    const res = await exportFullBlueprintPng(cfg)
    store.openExportPreview({
      blob: res.blob,
      filename: res.filename,
      title: store.title.value,
      width: res.width,
      height: res.height
    })
    store.showToast(
      cfg.mirrorH || cfg.mirrorV
        ? '已生成镜像版超清完整图纸（支持长按保存）'
        : '已生成普通版超清完整图纸（支持长按保存）',
      'success'
    )
    void store.saveCurrentToHistory('auto-export', true)
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '整图导出失败', 'warning')
  } finally {
    isBusy.value = false
  }
}

async function handleTileSingleExport(tile: TileSpec) {
  if (!license.requirePro('多板分块图纸导出')) return
  isBusy.value = true
  try {
    const res = await exportSingleTilePng(buildConfig(), tile)
    store.openExportPreview({
      blob: res.blob,
      filename: res.filename,
      title: `${store.title.value} · ${tile.id}`,
      width: res.width,
      height: res.height
    })
    store.showToast(`已生成分块图纸：${tile.filename}`, 'success')
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '分块导出失败', 'warning')
  } finally {
    isBusy.value = false
  }
}

async function handleTileZipExport(includeMerged = false) {
  if (!license.requirePro('多板分块打包 ZIP 导出')) return
  isBusy.value = true
  try {
    await exportAllTilesAsZip(buildConfig(), tileSpecs.value, includeMerged)
    store.showToast(
      includeMerged
        ? `已打包下载全套图纸（1张完整合图 + ${tileSpecs.value.length}张分板图 .zip）`
        : `已打包下载 ${tileSpecs.value.length} 张分板图纸 (.zip)`,
      'success'
    )
    void store.saveCurrentToHistory('auto-export', true)
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '分块打包失败', 'warning')
  } finally {
    isBusy.value = false
  }
}

async function handlePurePixelExport() {
  if (!license.requirePro('纯像素透明底原图 PNG')) return
  isBusy.value = true
  try {
    const res = await exportPurePixelPng(
      store.title.value,
      store.width.value,
      store.height.value,
      store.grid.value,
      purePixelScale.value,
      exportMirrorH.value,
      exportMirrorV.value
    )
    if (res) {
      store.openExportPreview({
        blob: res.blob,
        filename: res.filename,
        title: `${store.title.value} (纯像素图)`,
        width: res.width,
        height: res.height
      })
    }
    store.showToast('纯像素透明底原图已生成 (PNG)', 'success')
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '像素图导出失败', 'warning')
  } finally {
    isBusy.value = false
  }
}
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal-panel export-modal">
      <div class="modal-header">
        <h3 class="modal-title">
          <AppIcon name="download" :size="18" /> 超清图纸排版与分块导出中心
        </h3>
        <button class="studio-btn icon-only" @click="emit('close')">
          <AppIcon name="close" :size="16" />
        </button>
      </div>

      <div class="modal-body">
        <!-- Blueprint Title Rename Field -->
        <div class="title-edit-bar">
          <label class="title-edit-label" for="export-blueprint-title">图纸命名</label>
          <input
            id="export-blueprint-title"
            v-model="store.title.value"
            class="studio-input title-edit-input"
            type="text"
            maxlength="40"
            placeholder="输入图纸名称（同步显示在图纸标题栏与下载文件名中）"
          />
        </div>

        <!-- Common Export Styling Bar -->
        <div class="options-bar">
          <div class="opt-item">
            <span class="opt-label">渲染质感</span>
            <div class="pill-toggle">
              <button
                :class="{ active: exportRenderStyle === 'flat' }"
                @click="exportRenderStyle = 'flat'"
              >
                纯色扁平
              </button>
              <button
                :class="{ active: exportRenderStyle === 'bead' }"
                @click="exportRenderStyle = 'bead'"
              >
                真实烫豆
              </button>
            </div>
          </div>

          <label class="opt-check">
            <input type="checkbox" v-model="exportShowCodes" />
            <span>格内锐利色号文字</span>
          </label>

          <label
            class="opt-check"
            title="导出左右镜像图纸，不改动原画布，适合带文字图案或烫豆翻面摆豆"
          >
            <input type="checkbox" v-model="exportMirrorH" />
            <span>左右镜像导出</span>
          </label>

          <label class="opt-check" title="导出上下镜像图纸，不改动原画布">
            <input type="checkbox" v-model="exportMirrorV" />
            <span>上下镜像导出</span>
          </label>

          <div class="opt-item">
            <span class="opt-label">物理拼板规格</span>
            <div class="pill-toggle">
              <button
                :class="{ active: tileBoardSize === 52 }"
                @click="tileBoardSize = 52"
              >
                52×52 大板
              </button>
              <button
                :class="{ active: tileBoardSize === 29 }"
                @click="tileBoardSize = 29"
              >
                29×29 小板
              </button>
            </div>
          </div>
        </div>

        <!-- Watermark Settings Bar -->
        <div class="watermark-card">
          <div class="wm-head">
            <label class="opt-check">
              <input type="checkbox" v-model="store.watermark.enabled" />
              <span>添加图纸水印（防盗图 / 署名，整图与分板同步生效）</span>
            </label>
            <div v-if="store.watermark.enabled" class="pill-toggle">
              <button
                :class="{ active: store.watermark.mode === 'tile' }"
                @click="store.watermark.mode = 'tile'"
              >
                全图斜铺
              </button>
              <button
                :class="{ active: store.watermark.mode === 'corner' }"
                @click="store.watermark.mode = 'corner'"
              >
                右下署名
              </button>
              <button
                :class="{ active: store.watermark.mode === 'center' }"
                @click="store.watermark.mode = 'center'"
              >
                居中大字
              </button>
            </div>
          </div>

          <div v-if="store.watermark.enabled" class="wm-body">
            <input
              v-model="store.watermark.text"
              class="studio-input wm-text-input"
              type="text"
              maxlength="40"
              placeholder="输入你的昵称/水印（留空则仅显示通用声明）"
            />
            <div class="wm-controls">
              <div class="wm-opacity">
                <span>透明度</span>
                <input
                  type="range"
                  min="0.04"
                  max="0.40"
                  step="0.01"
                  v-model.number="store.watermark.opacity"
                />
                <span class="mono">{{ Math.round(store.watermark.opacity * 100) }}%</span>
              </div>
              <div class="pill-toggle">
                <button
                  :class="{ active: store.watermark.size === 'sm' }"
                  @click="store.watermark.size = 'sm'"
                >
                  小字
                </button>
                <button
                  :class="{ active: store.watermark.size === 'md' }"
                  @click="store.watermark.size = 'md'"
                >
                  中字
                </button>
                <button
                  :class="{ active: store.watermark.size === 'lg' }"
                  @click="store.watermark.size = 'lg'"
                >
                  大字
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Card 1: Full Ultra-HD Blueprint / Mirror / Melted Bead -->
        <div class="export-card featured">
          <div class="export-card-head">
            <div>
              <h4>
                1. 高清整图导出（带色号 + 底部耗材清单）
                <span class="tile-badge active">推荐直接下载</span>
              </h4>
              <p>
                一键生成单张完整超清图纸（最高 208×208 放大后每格色号依然锐利），包含标题栏、{{ store.brandSystem.value }}
                {{ store.paletteKit.value }}色标识、四向坐标标尺、10格基准线及底部色号用量统计表。
              </p>
              <label class="opt-check" style="margin-top: 8px">
                <input type="checkbox" v-model="exportShowSplitLines" />
                <span>在整图上额外显示拼板分界红虚线（不勾则为纯净整图）</span>
              </label>
            </div>
          </div>
          <div class="xianyu-actions" style="margin-top: 10px">
            <button
              class="studio-btn primary"
              :disabled="isBusy"
              @click="handleFullExport(false)"
            >
              <AppIcon name="download" :size="14" /> 高清带色号整图
              <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
            </button>
            <button
              class="studio-btn sage"
              :disabled="isBusy"
              title="一键导出左右镜像版整图 PNG（不改动原画布，适合烫豆翻面）"
              @click="handleFullExport(true)"
            >
              <AppIcon name="flip-h" :size="14" /> 左右镜像图纸
              <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
            </button>
            <button
              class="studio-btn"
              :disabled="isBusy"
              title="导出仿真真实烫豆质感大图（隐藏格内色号，适合看成品效果）"
              @click="handleMeltedBeadExport"
            >
              <AppIcon name="sparkle" :size="14" /> 真实烫豆效果图
              <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
            </button>
          </div>
        </div>

        <!-- Card 2: Multi-Board Tiled Export -->
        <div class="export-card">
          <div class="export-card-head">
            <div>
              <h4>
                2. 超大图纸物理拼板分块导出
                <span class="tile-badge" :class="{ active: isMultiBoard }">
                  {{ isMultiBoard ? `已切分为 ${tileSpecs.length} 块拼板` : '当前尺寸单板即可容纳' }}
                </span>
              </h4>
              <p>
                按 {{ tileBoardSize }}×{{ tileBoardSize }} 物理拼板自动编号（A1/A2/B1/B2），
                <strong>相邻分块自动共享并完整标注边界参考列/行</strong>（如 104×104 切分为列 1–52 与列 52–104，第 52 列双图均保留色号），方便在 iPad 上逐板精准拼接。
              </p>
            </div>
            <div v-if="isMultiBoard" class="tile-zip-actions">
              <button
                class="studio-btn sage"
                :disabled="isBusy"
                @click="handleTileZipExport(false)"
              >
                <AppIcon name="download" :size="14" /> 仅打包分板 (.zip)
                <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
              </button>
              <button
                class="studio-btn primary"
                :disabled="isBusy"
                @click="handleTileZipExport(true)"
              >
                <AppIcon name="download" :size="14" /> 打包合图+全部分板
                <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
              </button>
            </div>
          </div>

          <div class="tile-grid">
            <div v-for="tile in tileSpecs" :key="tile.id" class="tile-item">
              <div class="tile-info">
                <span class="tile-id mono">{{ tile.id }}</span>
                <div>
                  <div class="tile-name">{{ tile.label }}</div>
                  <div class="tile-file mono">{{ tile.filename }}</div>
                  <div
                    v-if="tile.overlapCol !== undefined || tile.overlapRow !== undefined"
                    class="tile-seam"
                  >
                    接缝参考：
                    <span v-if="tile.overlapCol !== undefined">含第 {{ tile.overlapCol + 1 }} 列</span>
                    <span v-if="tile.overlapCol !== undefined && tile.overlapRow !== undefined"> / </span>
                    <span v-if="tile.overlapRow !== undefined">含第 {{ tile.overlapRow + 1 }} 行</span>
                  </div>
                </div>
              </div>
              <button
                class="studio-btn small"
                :disabled="isBusy"
                @click="handleTileSingleExport(tile)"
              >
                <AppIcon name="download" :size="13" /> 单独下载
                <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Card 3: A4 Multi-Page Print PDF (Standard & 1:1 5mm Pegboard Underlay) -->
        <div class="export-card pdf-card">
          <div class="export-card-head">
            <div>
              <h4>
                3. A4 多页打印 PDF（学生党 & 宝妈纸质拼豆神器）
                <span class="tile-badge active">含打勾耗材单 + 5cm 实寸校准尺</span>
              </h4>
              <p>
                第 1 页自带真实烫豆预览 + <strong>带 <code>☐</code> 勾选框的纸质备豆清单</strong>，后续页按 A4 自动切分并保留 1 列/1 行重叠对齐拼缝。
                选择 <strong>5mm 1:1 实寸垫板</strong>（打印选 100% 实际大小），纸张可直接垫在 5mm 透明拼豆板下照着放豆！
              </p>
            </div>
          </div>
          <div class="xianyu-actions">
            <button
              class="studio-btn primary"
              :disabled="isBusy"
              @click="handleA4PdfExport('actual-5mm')"
            >
              <AppIcon name="download" :size="14" /> 5mm 1:1 实寸垫板 PDF（约 {{ pdfPageEstimates.actual5mmTotal }} 页）
              <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
            </button>
            <button
              class="studio-btn sage"
              :disabled="isBusy"
              @click="handleA4PdfExport('standard')"
            >
              <AppIcon name="download" :size="14" /> 标准 A4 清晰多页 PDF（约 {{ pdfPageEstimates.standardTotal }} 页）
              <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
            </button>
          </div>
        </div>

        <!-- Card 4: Pure Pixel PNG -->
        <div class="export-card">
          <div class="export-card-head">
            <div>
              <h4>4. 纯像素原图 (透明底 PNG)</h4>
              <p>无网格线与文字，空位保留 Alpha 透明通道，适合分享展示或二次像素编辑。</p>
            </div>
            <div class="pixel-actions">
              <select v-model.number="purePixelScale" class="studio-input mono">
                <option :value="1">1× ({{ store.width.value }}×{{ store.height.value }}px)</option>
                <option :value="8">8× ({{ store.width.value * 8 }}×{{ store.height.value * 8 }}px)</option>
                <option :value="12">12× ({{ store.width.value * 12 }}×{{ store.height.value * 12 }}px)</option>
                <option :value="20">20× ({{ store.width.value * 20 }}×{{ store.height.value * 20 }}px)</option>
              </select>
              <button
                class="studio-btn"
                :disabled="isBusy"
                @click="handlePurePixelExport"
              >
                <AppIcon name="download" :size="14" /> 导出像素图
                <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Hidden Owner / Seller-Only Mode (?mode=seller or Owner Permanent Pass) -->
        <div v-if="license.isSellerMode.value" class="export-card xianyu-card">
          <div class="export-card-head">
            <div>
              <h4>
                👑 店主专属运营导出（仅店主可见，普通玩家页面完全隐藏）
              </h4>
              <p>
                专供店主日常做小红书图文或展示使用：一键生成小红书淡水印版、三联对比展示图、隐色号防盗预览图与纯净无水印图。
              </p>
            </div>
          </div>
          <div class="xianyu-actions">
            <button
              class="studio-btn primary"
              :disabled="isBusy"
              @click="handleXhsShareExport"
            >
              <AppIcon name="download" :size="14" /> 小红书淡水印分享版
            </button>
            <button
              class="studio-btn sage"
              :disabled="isBusy"
              @click="handleXianyuTriptychExport"
            >
              <AppIcon name="image" :size="14" /> 三联对比展示图
            </button>
            <button
              class="studio-btn"
              :disabled="isBusy"
              @click="handleClientPreviewExport"
            >
              <AppIcon name="sparkle" :size="14" /> 隐色号水印预览图
            </button>
            <button
              class="studio-btn"
              :disabled="isBusy"
              @click="handleCleanDeliveryExport"
            >
              <AppIcon name="download" :size="14" /> 强制去水印纯净图
            </button>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <span class="footer-note">
          当前图纸：{{ store.width.value }}×{{ store.height.value }} · {{ store.totalBeads.value }} 颗豆 · {{ store.uniqueColorCount.value }} 色
        </span>
        <button class="studio-btn" @click="emit('close')">关闭</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.export-modal {
  width: 720px;
}

.title-edit-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 12px;
  background: var(--bg-card-soft);
  border: 1.5px solid var(--border-subtle);
  margin-bottom: 12px;
}

.title-edit-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--accent);
  white-space: nowrap;
}

.title-edit-input {
  flex: 1;
  font-weight: 600;
}

.options-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--bg-card-soft);
  border: 1px solid var(--border-subtle);
  margin-bottom: 14px;
}

.opt-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.opt-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}

.opt-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.opt-check input {
  accent-color: var(--accent);
}

.watermark-card {
  padding: 11px 14px;
  border-radius: 12px;
  background: var(--bg-card-soft);
  border: 1px solid var(--border-subtle);
  margin-bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.wm-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.wm-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.wm-text-input {
  width: 100%;
  font-weight: 600;
}

.wm-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.wm-opacity {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);
}

.wm-opacity input {
  width: 120px;
}

.export-card {
  padding: 14px;
  border-radius: 14px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  margin-bottom: 12px;
}

.export-card:last-child {
  margin-bottom: 0;
}

.xianyu-card {
  border: 1.5px solid var(--accent);
  background: color-mix(in srgb, var(--accent-soft) 55%, var(--bg-card-soft));
}

.pdf-card {
  border: 1.5px solid var(--sage);
  background: color-mix(in srgb, var(--sage-soft) 45%, var(--bg-card-soft));
}

.xianyu-actions {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.xianyu-actions .studio-btn {
  flex: 1;
  min-width: 170px;
  justify-content: center;
}

.export-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
}

.export-card h4 {
  margin: 0 0 4px;
  font-size: 14px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.export-card p {
  margin: 0;
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.5;
}

.tile-badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--bg-input);
  color: var(--text-muted);
  border: 1px solid var(--border-subtle);
}

.tile-badge.active {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: var(--accent);
}

.tile-zip-actions,
.full-export-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex-shrink: 0;
}

.tile-grid {
  margin-top: 12px;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.tile-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 10px;
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
}

.tile-info {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.tile-id {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.tile-name {
  font-size: 12px;
  font-weight: 700;
}

.tile-file {
  font-size: 10px;
  color: var(--text-muted);
  word-break: break-all;
}

.tile-seam {
  font-size: 10.5px;
  color: var(--accent);
  font-weight: 600;
}

.pixel-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.footer-note {
  margin-right: auto;
  font-size: 12px;
  color: var(--text-muted);
}

.studio-btn.small {
  height: 28px;
  padding: 0 8px;
  font-size: 11px;
}

@media (max-width: 680px) {
  .export-card-head {
    flex-direction: column;
    align-items: stretch;
  }

  .tile-zip-actions,
  .full-export-actions {
    flex-direction: row;
  }

  .tile-zip-actions button,
  .full-export-actions button {
    flex: 1;
  }

  .tile-grid {
    grid-template-columns: 1fr;
  }

  .pixel-actions {
    width: 100%;
    justify-content: space-between;
  }

  .footer-note {
    width: 100%;
    margin-bottom: 4px;
  }
}
</style>
