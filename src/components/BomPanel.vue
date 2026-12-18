<script setup lang="ts">
import { computed, ref } from 'vue'
import { findClosestSubstitutes } from '../data/beadPalette'
import { formatBrandCode } from '../data/brandMapping'
import { useStudioStore } from '../composables/useStudioStore'
import { useLicense } from '../composables/useLicense'
import AppIcon from './AppIcon.vue'

const emit = defineEmits<{
  (e: 'highlight-selected', code: string): void
}>()

const store = useStudioStore()
const license = useLicense()
const swapTargetCode = ref<string | null>(null)

function displayCode(code: string): string {
  return formatBrandCode(code, store.brandSystem.value)
}

const swapCandidates = computed(() => {
  if (!swapTargetCode.value) return []
  return findClosestSubstitutes(swapTargetCode.value, store.matchingPalette.value, 6)
})

function onRowClick(code: string) {
  const willActivate = store.highlightCode.value !== code
  store.toggleHighlightColor(code)
  if (willActivate) {
    emit('highlight-selected', code)
  }
}

function toggleSwapTray(code: string) {
  swapTargetCode.value = swapTargetCode.value === code ? null : code
}

function handleToggleOutOfStock(code: string) {
  if (!license.requirePro('标缺货自动避色')) return
  store.toggleOutOfStock(code)
}

function applySwap(fromCode: string, toCode: string) {
  store.replaceColorEverywhere(fromCode, toCode)
  swapTargetCode.value = null
}
</script>

<template>
  <div class="bom-panel">
    <!-- Summary Telemetry Cards -->
    <div class="stat-grid">
      <div class="stat-card">
        <span class="stat-label">总需豆数</span>
        <strong class="stat-value mono">{{ store.totalBeads.value.toLocaleString() }}</strong>
      </div>
      <div class="stat-card">
        <span class="stat-label">涉及色号</span>
        <strong class="stat-value mono">{{ store.uniqueColorCount.value }} 色</strong>
      </div>
    </div>

    <div class="size-card">
      <div class="size-row">
        <span class="size-badge mini">2.6mm 迷你豆</span>
        <strong class="mono">
          {{ store.physicalDimensions.value.mini26.wCm }} × {{ store.physicalDimensions.value.mini26.hCm }} cm
        </strong>
      </div>
      <div class="size-row">
        <span class="size-badge std">5.0mm 标准豆</span>
        <strong class="mono">
          {{ store.physicalDimensions.value.std50.wCm }} × {{ store.physicalDimensions.value.std50.hCm }} cm
        </strong>
      </div>
    </div>

    <!-- Handcrafting Progress Bar -->
    <div class="progress-card">
      <div class="progress-top">
        <span>手工作业进度</span>
        <span class="mono progress-num">
          {{ store.bomProgress.value.completedColors }}/{{ store.bomProgress.value.totalColors }} 色 ·
          <strong>{{ store.bomProgress.value.percent }}%</strong>
        </span>
      </div>
      <div class="progress-track">
        <div
          class="progress-fill"
          :style="{ width: `${store.bomProgress.value.percent}%` }"
        />
      </div>
      <div class="progress-foot">
        <span class="hint">点击下方任意色号，画布高亮闪烁定位</span>
        <button
          v-if="store.bomProgress.value.completedColors > 0"
          class="link-btn"
          @click="store.resetCompletedColors()"
        >
          重置进度
        </button>
      </div>
    </div>

    <!-- Sort & Highlight Clear Bar -->
    <div class="bom-controls">
      <div class="pill-toggle">
        <button
          :class="{ active: store.bomSortMode.value === 'count-desc' }"
          @click="store.bomSortMode.value = 'count-desc'"
        >
          数量降序
        </button>
        <button
          :class="{ active: store.bomSortMode.value === 'code-asc' }"
          @click="store.bomSortMode.value = 'code-asc'"
        >
          色号升序
        </button>
      </div>
      <button
        v-if="store.highlightCode.value"
        class="studio-btn small"
        @click="store.clearHighlight()"
      >
        取消高亮
      </button>
    </div>

    <!-- BOM Items List -->
    <div class="bom-scroll">
      <div v-if="store.bomItems.value.length === 0" class="empty-bom">
        画布暂无拼豆，绘制或导入图片后自动生成耗材清单。
      </div>

      <div
        v-for="item in store.bomItems.value"
        :key="item.code"
        class="bom-item-wrap"
      >
        <div
          class="bom-row"
          :class="{
            highlighted: store.highlightCode.value === item.code,
            completed: item.completed
          }"
          @click="onRowClick(item.code)"
        >
          <label class="done-check" @click.stop title="勾选：该色已摆豆完成">
            <input
              type="checkbox"
              :checked="item.completed"
              @change="store.toggleCompletedColor(item.code)"
            />
          </label>

          <div
            class="bom-swatch"
            :style="{ backgroundColor: item.color.hex }"
            :title="`${displayCode(item.code)} (${item.color.hex})`"
          />

          <div class="bom-meta">
            <div class="bom-code-row">
              <strong class="mono bom-code">{{ displayCode(item.code) }}</strong>
              <span v-if="store.outOfStockCodes.value.has(item.code)" class="oos-mini">
                缺货
              </span>
              <span v-else-if="item.color.isSpecialEffect" class="effect-mini">
                {{ item.color.effectType ?? '效果色' }}
              </span>
            </div>
          </div>

          <div class="bom-right">
            <span class="bom-count mono">×{{ item.count }}</span>
            <button
              class="swap-trigger-btn"
              :class="{ active: swapTargetCode === item.code }"
              title="全图一键替换为最相近色号（缺豆救急）"
              @click.stop="toggleSwapTray(item.code)"
            >
              换色
            </button>
            <button
              class="pick-btn"
              title="设为当前画笔颜色"
              @click.stop="store.selectColor(item.code)"
            >
              <AppIcon name="brush" :size="12" />
            </button>
          </div>
        </div>

        <!-- Inline Closest-Color Global Swap Tray -->
        <div v-if="swapTargetCode === item.code" class="swap-tray" @click.stop>
          <div class="swap-tray-head">
            <span>替色 {{ displayCode(item.code) }}（按色差推荐平替）</span>
            <button
              class="stock-mini-btn"
              :class="{ active: store.outOfStockCodes.value.has(item.code) }"
              @click="handleToggleOutOfStock(item.code)"
            >
              {{ store.outOfStockCodes.value.has(item.code) ? '已标缺货' : '标为缺货' }}
              <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
            </button>
          </div>
          <div class="swap-options">
            <button
              v-for="cand in swapCandidates"
              :key="cand.color.code"
              class="swap-chip"
              :title="`点击将全图 ${item.count} 颗 ${displayCode(item.code)} 替换为 ${displayCode(cand.color.code)} (ΔE ${cand.deltaE.toFixed(1)})`"
              @click="applySwap(item.code, cand.color.code)"
            >
              <span class="swap-dot" :style="{ backgroundColor: cand.color.hex }" />
              <span class="mono swap-code">{{ displayCode(cand.color.code) }}</span>
              <span class="mono swap-de">Δ{{ cand.deltaE.toFixed(0) }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.bom-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 0;
}

.stat-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.stat-card {
  padding: 8px 10px;
  border-radius: 12px;
  background: var(--bg-card-soft);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.stat-label {
  font-size: 11px;
  color: var(--text-muted);
}

.stat-value {
  font-size: 16px;
  color: var(--accent);
}

.size-card {
  padding: 8px 10px;
  border-radius: 12px;
  background: var(--bg-card-soft);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 11.5px;
}

.size-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.size-badge {
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 600;
}

.size-badge.mini {
  background: var(--accent-soft);
  color: var(--accent);
}

.size-badge.std {
  background: var(--sage-soft);
  color: var(--sage);
}

.progress-card {
  padding: 9px 10px;
  border-radius: 12px;
  background: var(--bg-card-soft);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.progress-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  font-weight: 600;
}

.progress-num {
  color: var(--sage);
}

.progress-track {
  height: 7px;
  border-radius: 999px;
  background: var(--bg-input);
  overflow: hidden;
  border: 1px solid var(--border-subtle);
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--sage) 0%, #83b89a 100%);
  border-radius: 999px;
  transition: width 0.25s ease;
}

.progress-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10.5px;
  color: var(--text-muted);
}

.link-btn {
  color: var(--accent);
  font-size: 11px;
  font-weight: 600;
}

.link-btn:hover {
  text-decoration: underline;
}

.bom-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.studio-btn.small {
  height: 26px;
  padding: 0 8px;
  font-size: 11px;
}

.bom-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-right: 2px;
}

.empty-bom {
  padding: 28px 12px;
  text-align: center;
  color: var(--text-muted);
  font-size: 12px;
}

.bom-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 10px;
  border: 1.5px solid var(--border-subtle);
  background: var(--bg-card-soft);
  cursor: pointer;
  transition: all 0.14s ease;
}

.bom-row:hover {
  border-color: var(--border-strong);
  background: var(--bg-hover);
}

.bom-row.highlighted {
  border-color: var(--accent);
  background: var(--accent-soft);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.bom-row.completed {
  opacity: 0.56;
}

.bom-row.completed .bom-code,
.bom-row.completed .bom-count {
  text-decoration: line-through;
}

.done-check {
  display: flex;
  align-items: center;
  cursor: pointer;
}

.done-check input {
  width: 15px;
  height: 15px;
  accent-color: var(--sage);
  cursor: pointer;
}

.bom-swatch {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  border: 1px solid rgba(0, 0, 0, 0.18);
  flex-shrink: 0;
}

.bom-meta {
  flex: 1;
  min-width: 0;
}

.bom-code-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.bom-code {
  font-size: 13.5px;
  font-weight: 800;
  color: var(--text-primary);
}

.effect-mini {
  font-size: 9px;
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--special-badge-bg);
  color: var(--special-badge-text);
  font-weight: 700;
}

.bom-sub {
  font-size: 10px;
  color: var(--text-muted);
}

.bom-right {
  display: flex;
  align-items: center;
  gap: 5px;
}

.bom-count {
  font-size: 12.5px;
  font-weight: 800;
  color: var(--accent);
}

.pick-btn {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
}

.pick-btn:hover {
  background: var(--bg-card);
  color: var(--accent);
}

.bom-item-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.oos-mini {
  font-size: 9px;
  padding: 1px 4px;
  border-radius: 4px;
  background: #c84040;
  color: #ffffff;
  font-weight: 700;
}

.swap-trigger-btn {
  height: 22px;
  padding: 0 6px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 700;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card);
  color: var(--text-secondary);
  transition: all 0.12s ease;
}

.swap-trigger-btn:hover,
.swap-trigger-btn.active {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-text);
}

.swap-tray {
  padding: 8px;
  border-radius: 10px;
  background: var(--bg-card);
  border: 1px dashed var(--accent);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.swap-tray-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 10.5px;
  color: var(--text-secondary);
  font-weight: 600;
}

.stock-mini-btn {
  height: 20px;
  padding: 0 6px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  border: 1px solid rgba(200, 64, 64, 0.35);
  color: #c84040;
  background: rgba(200, 64, 64, 0.08);
}

.stock-mini-btn.active {
  background: #c84040;
  color: #ffffff;
}

.swap-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
}

.swap-chip {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 5px;
  border-radius: 7px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  color: var(--text-primary);
  font-size: 10.5px;
  transition: all 0.12s ease;
}

.swap-chip:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.swap-dot {
  width: 13px;
  height: 13px;
  border-radius: 4px;
  border: 1px solid rgba(0, 0, 0, 0.18);
  flex-shrink: 0;
}

.swap-code {
  font-weight: 800;
  font-size: 10.5px;
}

.swap-de {
  margin-left: auto;
  font-size: 9px;
  color: var(--text-muted);
}
</style>
