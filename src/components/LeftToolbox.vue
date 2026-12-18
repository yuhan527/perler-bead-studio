<script setup lang="ts">
import type { BrushSize, SymmetryMode, ToolType } from '../types/bead'
import { formatBrandCode } from '../data/brandMapping'
import { useStudioStore } from '../composables/useStudioStore'
import { useLicense } from '../composables/useLicense'
import AppIcon from './AppIcon.vue'

defineProps<{
  embedded?: boolean
}>()

const store = useStudioStore()
const license = useLicense()

const brushSizes: BrushSize[] = [1, 2, 3]

function displayCode(code: string): string {
  return formatBrandCode(code, store.brandSystem.value)
}

function toggleFocusRow() {
  if (store.focusRow.value !== null) {
    store.setFocusRow(null)
  } else {
    if (!license.requirePro('逐行摆豆高亮尺')) return
    store.setFocusRow(0)
  }
}

function handleReinforce(mode: 'fragile' | 'outline') {
  if (!license.requirePro(mode === 'fragile' ? '透明豆加固易断处' : '外圈透明豆防散加固')) return
  store.reinforceTransparent(mode)
}

const tools: Array<{
  id: ToolType
  label: string
  shortcut: string
  icon: 'brush' | 'eraser' | 'bucket' | 'sparkle' | 'eyedropper' | 'hand'
}> = [
  { id: 'brush', label: '画笔', shortcut: 'B', icon: 'brush' },
  { id: 'eraser', label: '橡皮', shortcut: 'E', icon: 'eraser' },
  { id: 'bucket', label: '填充', shortcut: 'G', icon: 'bucket' },
  { id: 'magic-eraser', label: '镂空清空', shortcut: 'W', icon: 'sparkle' },
  { id: 'eyedropper', label: '吸管', shortcut: 'I', icon: 'eyedropper' },
  { id: 'hand', label: '浏览防误触', shortcut: 'H', icon: 'hand' }
]

const symmetryOptions: Array<{ id: SymmetryMode; label: string }> = [
  { id: 'none', label: '关闭' },
  { id: 'horizontal', label: '左右' },
  { id: 'vertical', label: '上下' },
  { id: 'quad', label: '四象限' }
]
</script>

<template>
  <aside class="left-toolbox" :class="{ 'studio-card': !embedded, embedded }">
    <!-- Active Bead Preview -->
    <div class="section">
      <div class="section-title">当前画笔色号</div>
      <div class="active-bead-card" v-if="store.activeColor.value">
        <div
          class="active-swatch"
          :style="{
            backgroundColor: store.activeColor.value.hex,
            color: store.activeColor.value.textColor
          }"
        >
          <span class="mono">{{ displayCode(store.activeColor.value.code) }}</span>
        </div>
        <div class="active-info">
          <div class="active-name">
            {{ store.activeColor.value.name }}
            <span
              v-if="store.activeColor.value.isSpecialEffect"
              class="effect-chip"
            >
              {{ store.activeColor.value.effectType ?? '效果色' }}
            </span>
          </div>
          <div class="active-meta mono">
            {{ store.activeColor.value.hex }} · {{ store.activeColor.value.zone }}区
          </div>
        </div>
      </div>
    </div>

    <!-- Drawing Tools -->
    <div class="section">
      <div class="section-title">绘图工具箱</div>
      <div class="tool-grid">
        <button
          v-for="t in tools"
          :key="t.id"
          class="tool-btn"
          :class="{ active: store.activeTool.value === t.id }"
          :title="
            t.id === 'magic-eraser'
              ? '镂空清空 (W)：点击任意封闭白色/同色镂空区域，一键清空为空白网格'
              : `${t.label} (${t.shortcut})`
          "
          @click="store.activeTool.value = t.id"
        >
          <AppIcon :name="t.icon" :size="16" />
          <span>{{ t.label }}</span>
          <kbd class="kbd">{{ t.shortcut }}</kbd>
        </button>
      </div>

      <!-- Brush / Eraser Size Selector -->
      <div class="brush-size-row">
        <span class="brush-size-label">笔触粗细</span>
        <div class="pill-toggle">
          <button
            v-for="sz in brushSizes"
            :key="sz"
            :class="{ active: store.brushSize.value === sz }"
            @click="store.brushSize.value = sz"
          >
            {{ sz }}×{{ sz }}
          </button>
        </div>
      </div>
    </div>

    <!-- Undo / Redo -->
    <div class="section">
      <div class="section-title">
        <span>历史记录</span>
        <span class="meta-badge mono">{{ store.undoStack.value.length }}/50</span>
      </div>
      <div class="row-2">
        <button
          class="studio-btn"
          :disabled="!store.canUndo.value"
          title="撤销 (Ctrl+Z)"
          @click="store.undo()"
        >
          <AppIcon name="undo" :size="14" /> 撤销
        </button>
        <button
          class="studio-btn"
          :disabled="!store.canRedo.value"
          title="重做 (Ctrl+Y)"
          @click="store.redo()"
        >
          <AppIcon name="redo" :size="14" /> 重做
        </button>
      </div>
    </div>

    <!-- Symmetry Mode -->
    <div class="section">
      <div class="section-title">对称绘制</div>
      <div class="sym-grid">
        <button
          v-for="opt in symmetryOptions"
          :key="opt.id"
          class="studio-btn small"
          :class="{ active: store.symmetryMode.value === opt.id }"
          @click="store.symmetryMode.value = opt.id"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>

    <!-- Canvas Transforms -->
    <div class="section">
      <div class="section-title">整图变换</div>
      <div class="nudge-row">
        <button class="studio-btn icon-only" title="整图左移 1 格" @click="store.shiftCanvas(-1, 0)">
          <AppIcon name="arrow-left" :size="14" />
        </button>
        <button class="studio-btn icon-only" title="整图上移 1 格" @click="store.shiftCanvas(0, -1)">
          <AppIcon name="arrow-up" :size="14" />
        </button>
        <button class="studio-btn icon-only" title="整图下移 1 格" @click="store.shiftCanvas(0, 1)">
          <AppIcon name="arrow-down" :size="14" />
        </button>
        <button class="studio-btn icon-only" title="整图右移 1 格" @click="store.shiftCanvas(1, 0)">
          <AppIcon name="arrow-right" :size="14" />
        </button>
      </div>
      <div class="row-2">
        <button class="studio-btn small" title="整图左右镜像翻转" @click="store.flipHorizontal()">
          <AppIcon name="flip-h" :size="13" /> 左右镜像
        </button>
        <button class="studio-btn small" title="整图上下镜像翻转" @click="store.flipVertical()">
          <AppIcon name="flip-v" :size="13" /> 上下镜像
        </button>
      </div>
      <button class="studio-btn small full" title="顺时针旋转 90°" @click="store.rotate90CW()">
        <AppIcon name="rotate" :size="13" /> 顺时针旋转 90°
      </button>
    </div>

    <!-- Smart Cleanup -->
    <div class="section">
      <div class="section-title">智能整理</div>
      <div class="col-stack">
        <button
          class="studio-btn sage full"
          title="扫描全图：将 8 邻域无同色的孤立单颗豆子同化为周围频率最高的邻近色"
          @click="store.denoiseCanvas()"
        >
          <AppIcon name="sparkle" :size="14" /> 一键清理孤立杂点
        </button>
        <div class="row-2">
          <button
            class="studio-btn small"
            title="智能检测悬空/单排易断部位（如胡须、帽球连接处），用透明豆 (H01/T01) 加固防折断"
            @click="handleReinforce('fragile')"
          >
            加固易断处
            <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
          </button>
          <button
            class="studio-btn small"
            title="给整个图案最外圈补 1 圈透明豆 (H01/T01)，适合挂件防散"
            @click="handleReinforce('outline')"
          >
            外圈透明豆
            <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
          </button>
        </div>
        <button class="studio-btn danger full" @click="store.clearCanvas()">
          <AppIcon name="trash" :size="14" /> 清空当前画布
        </button>
      </div>
    </div>

    <!-- Visual Overlays & Render Texture -->
    <div class="section">
      <div class="section-title">
        <span>视觉质感与辅助线</span>
      </div>

      <div class="pill-toggle full-pill">
        <button
          :class="{ active: store.viewOptions.renderStyle === 'flat' }"
          @click="store.viewOptions.renderStyle = 'flat'"
        >
          纯色像素
        </button>
        <button
          :class="{ active: store.viewOptions.renderStyle === 'bead' }"
          @click="store.viewOptions.renderStyle = 'bead'"
        >
          真实烫豆
        </button>
      </div>

      <div class="check-list">
        <label class="check-row">
          <input type="checkbox" v-model="store.viewOptions.showGrid" />
          <span>单格网格线</span>
        </label>
        <label class="check-row">
          <input type="checkbox" v-model="store.viewOptions.showSubGrid5" />
          <span>每 5 格次基准线</span>
        </label>
        <label class="check-row">
          <input type="checkbox" v-model="store.viewOptions.showMajorGrid10" />
          <span>每 10 格主基准线</span>
        </label>
        <label class="check-row">
          <input type="checkbox" v-model="store.viewOptions.showPegboardLines" />
          <span>拼板分块红虚线</span>
          <select
            class="mini-select mono"
            v-model.number="store.viewOptions.pegboardSize"
            @click.stop
          >
            <option :value="52">52板</option>
            <option :value="29">29板</option>
          </select>
        </label>
        <label class="check-row">
          <input type="checkbox" v-model="store.viewOptions.showRulers" />
          <span>四边数字坐标 (1,2,3...)</span>
        </label>
        <label class="check-row">
          <input type="checkbox" v-model="store.viewOptions.showCodes" />
          <span>格内色号显示</span>
        </label>
        <label class="check-row">
          <input type="checkbox" v-model="store.viewOptions.showCrosshair" />
          <span>十字参考准星</span>
        </label>
      </div>

      <!-- Focus Row Crafting Guide Toggle -->
      <button
        class="studio-btn small full"
        :class="{ active: store.focusRow.value !== null }"
        title="开启后压暗其余行，逐行高亮防串行（可用键盘 ↑ ↓ 切行）"
        @click="toggleFocusRow"
      >
        {{ store.focusRow.value !== null ? `逐行摆豆中（第 ${store.focusRow.value + 1} 行）` : '开启逐行摆豆高亮尺' }}
        <span v-if="!license.isPro.value && store.focusRow.value === null" class="pro-tag">PRO</span>
      </button>

      <!-- Reference Original Image Underlay (available after image-to-bead import) -->
      <div v-if="store.referenceImageUrl.value" class="ref-box">
        <label class="check-row">
          <input type="checkbox" v-model="store.showReferenceImage.value" />
          <span>原图半透明垫底对照</span>
        </label>
        <div v-if="store.showReferenceImage.value" class="ref-slider-row">
          <span>透明度</span>
          <input
            type="range"
            min="0.1"
            max="0.65"
            step="0.02"
            v-model.number="store.referenceOpacity.value"
          />
          <span class="mono">{{ Math.round(store.referenceOpacity.value * 100) }}%</span>
        </div>
      </div>
    </div>

    <!-- Quick Watermark Control right on Canvas -->
    <div class="section">
      <div class="section-title">防盗水印与署名</div>
      <label class="check-row">
        <input type="checkbox" v-model="store.watermark.enabled" />
        <span>开启图纸防盗水印</span>
      </label>
      <template v-if="store.watermark.enabled">
        <input
          v-model="store.watermark.text"
          class="studio-input wm-quick-input"
          type="text"
          maxlength="40"
          placeholder="输入你的昵称/水印（如 @你的小红书）"
        />
        <div class="pill-toggle full-pill">
          <button
            :class="{ active: store.watermark.mode === 'tile' }"
            @click="store.watermark.mode = 'tile'"
          >
            斜铺
          </button>
          <button
            :class="{ active: store.watermark.mode === 'corner' }"
            @click="store.watermark.mode = 'corner'"
          >
            右下
          </button>
          <button
            :class="{ active: store.watermark.mode === 'center' }"
            @click="store.watermark.mode = 'center'"
          >
            居中
          </button>
        </div>
        <div class="ref-slider-row">
          <span>浓度</span>
          <input
            type="range"
            min="0.04"
            max="0.40"
            step="0.01"
            v-model.number="store.watermark.opacity"
          />
          <span class="mono">{{ Math.round(store.watermark.opacity * 100) }}%</span>
        </div>
      </template>
    </div>
  </aside>
</template>

<style scoped>
.left-toolbox {
  width: 228px;
  flex-shrink: 0;
  height: 100%;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 13px;
  overflow-y: auto;
}

.left-toolbox.embedded {
  width: 100%;
  height: auto;
  padding: 2px 0 8px;
  overflow: visible;
}

.tool-btn.span-2 {
  grid-column: span 2;
}

.section {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.section-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
  letter-spacing: 0.3px;
}

.meta-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
}

.active-bead-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border-radius: 12px;
  background: var(--bg-card-soft);
  border: 1px solid var(--border-subtle);
}

.active-swatch {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 800;
  border: 1px solid rgba(0, 0, 0, 0.16);
  flex-shrink: 0;
}

.active-info {
  min-width: 0;
  flex: 1;
}

.active-name {
  font-size: 12.5px;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.active-meta {
  font-size: 11px;
  color: var(--text-muted);
}

.effect-chip {
  font-size: 9px;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--special-badge-bg);
  color: var(--special-badge-text);
  font-weight: 700;
}

.tool-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.tool-btn {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 9px;
  border-radius: 10px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  font-size: 12px;
  font-weight: 600;
  transition: all 0.15s ease;
}

.tool-btn:hover {
  background: var(--bg-hover);
}

.tool-btn.active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent);
}

.kbd {
  margin-left: auto;
  font-size: 10px;
  opacity: 0.55;
  font-family: monospace;
}

.row-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.row-3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 5px;
}

.sym-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 5px;
}

.nudge-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
}

.nudge-row .studio-btn.icon-only {
  width: 100%;
}

.studio-btn.small {
  height: 28px;
  padding: 0 6px;
  font-size: 11.5px;
}

.col-stack {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.studio-btn.full {
  width: 100%;
}

.full-pill {
  width: 100%;
}

.full-pill button {
  flex: 1;
}

.check-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 2px;
}

.check-row {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: var(--text-secondary);
  cursor: pointer;
  user-select: none;
}

.check-row input {
  accent-color: var(--accent);
  margin: 0;
}

.mini-select {
  margin-left: auto;
  height: 22px;
  padding: 0 4px;
  font-size: 11px;
  border-radius: 6px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-input);
}

.brush-size-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: 2px;
}

.brush-size-label {
  font-size: 11px;
  color: var(--text-muted);
  font-weight: 600;
}

.ref-box {
  margin-top: 2px;
  padding: 7px 8px;
  border-radius: 10px;
  background: var(--bg-card-soft);
  border: 1px dashed var(--accent);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ref-slider-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10.5px;
  color: var(--text-secondary);
}

.ref-slider-row input {
  flex: 1;
  min-width: 0;
  accent-color: var(--accent);
}

.wm-quick-input {
  width: 100%;
  height: 28px;
  font-size: 11.5px;
  font-weight: 600;
}
</style>
