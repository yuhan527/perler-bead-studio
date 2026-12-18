<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { BeadCategory, BeadZone } from '../types/bead'
import {
  BEAD_CATEGORIES,
  BEAD_ZONES,
  PALETTE_KIT_OPTIONS,
  getBeadByCode
} from '../data/beadPalette'
import { BRAND_SYSTEMS, formatBrandCode } from '../data/brandMapping'
import { useStudioStore } from '../composables/useStudioStore'
import { useLicense } from '../composables/useLicense'
import AppIcon from './AppIcon.vue'

const store = useStudioStore()
const license = useLicense()

const searchQuery = ref('')
const selectedCategory = ref<BeadCategory | 'ALL'>('ALL')
const selectedZone = ref<BeadZone | 'ALL'>('ALL')
const pulseCode = ref<string | null>(null)
const stockEditMode = ref(false)
const listContainerRef = ref<HTMLDivElement | null>(null)

function displayCode(code: string): string {
  return formatBrandCode(code, store.brandSystem.value)
}

const availableZones = computed<BeadZone[]>(() => {
  if (store.paletteSeries.value === '221') {
    return BEAD_ZONES.filter((z) => !['P', 'Q', 'R', 'T', 'Y', 'ZG'].includes(z))
  }
  return [...BEAD_ZONES]
})

const availableCategories = computed<BeadCategory[]>(() => {
  if (store.paletteSeries.value === '221') {
    return BEAD_CATEGORIES.filter((c) => c !== '特殊效果')
  }
  return [...BEAD_CATEGORIES]
})

/** Colors currently used on the canvas, sorted by bead count descending */
const canvasUsedBeads = computed(() => {
  const map = store.boardStats.value.colorIndexMap
  const list: Array<{ code: string; count: number; color: NonNullable<ReturnType<typeof getBeadByCode>> }> = []
  for (const [code, indices] of map.entries()) {
    const color = getBeadByCode(code)
    if (!color) continue
    list.push({ code, count: indices.length, color })
  }
  list.sort((a, b) => b.count - a.count)
  return list
})

const recentBeads = computed(() =>
  store.recentCodes.value
    .map((c) => getBeadByCode(c))
    .filter((b): b is NonNullable<typeof b> => {
      if (!b) return false
      if (store.paletteSeries.value === '221' && b.series === '291') return false
      return true
    })
)

const filteredColors = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const brand = store.brandSystem.value
  return store.activePalette.value.filter((c) => {
    if (selectedCategory.value !== 'ALL' && c.category !== selectedCategory.value) {
      return false
    }
    if (selectedZone.value !== 'ALL' && c.zone !== selectedZone.value) {
      return false
    }
    if (q) {
      const bCode = formatBrandCode(c.code, brand).toLowerCase()
      return (
        c.code.toLowerCase().includes(q) ||
        bCode.includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.effectType && c.effectType.includes(q)) ||
        c.hex.toLowerCase().includes(q)
      )
    }
    return true
  })
})

// Reset unavailable filters when switching from 291 -> 221
watch(
  () => store.paletteSeries.value,
  (series) => {
    if (series === '221') {
      if (selectedCategory.value === '特殊效果') selectedCategory.value = 'ALL'
      if (['P', 'Q', 'R', 'T', 'Y', 'ZG'].includes(selectedZone.value)) {
        selectedZone.value = 'ALL'
      }
    }
  }
)

// Auto-locate, scroll, and pulse swatch when Eyedropper picks a color on canvas
watch(
  () => store.locateColorSignal.value,
  async (signal) => {
    if (!signal) return
    searchQuery.value = ''
    selectedCategory.value = 'ALL'
    selectedZone.value = 'ALL'
    pulseCode.value = signal.code
    await nextTick()
    const el = listContainerRef.value?.querySelector<HTMLElement>(
      `[data-bead-code="${signal.code}"]`
    )
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    setTimeout(() => {
      if (pulseCode.value === signal.code) {
        pulseCode.value = null
      }
    }, 1400)
  }
)

function onPickSwatch(code: string) {
  if (stockEditMode.value) {
    store.toggleOutOfStock(code)
    return
  }
  store.selectColor(code)
  if (
    store.activeTool.value === 'eraser' ||
    store.activeTool.value === 'magic-eraser' ||
    store.activeTool.value === 'eyedropper' ||
    store.activeTool.value === 'hand'
  ) {
    store.activeTool.value = 'brush'
  }
}

function toggleStockEditMode() {
  if (!stockEditMode.value && !license.requirePro('标缺货自动避色')) return
  stockEditMode.value = !stockEditMode.value
}

function toggleEyedropperTool() {
  store.activeTool.value = store.activeTool.value === 'eyedropper' ? 'brush' : 'eyedropper'
}
</script>

<template>
  <div class="palette-panel">
    <!-- Mobile Brand & Kit Switcher (Visible on mobile where top bar is compact) -->
    <div class="mobile-series-bar">
      <select
        class="studio-select compact-select"
        :value="store.brandSystem.value"
        aria-label="拼豆品牌色号体系"
        @change="store.setBrandSystem(($event.target as HTMLSelectElement).value as any)"
      >
        <option v-for="b in BRAND_SYSTEMS" :key="b" :value="b">{{ b }}色号</option>
      </select>
      <select
        class="studio-select compact-select"
        :value="store.paletteKit.value"
        aria-label="拼豆套装规格"
        @change="store.setPaletteKit(($event.target as HTMLSelectElement).value as any)"
      >
        <option v-for="k in PALETTE_KIT_OPTIONS" :key="k.value" :value="k.value">
          {{ k.label }}
        </option>
      </select>
      <label class="mobile-effect-check">
        <input type="checkbox" v-model="store.excludeSpecialEffects.value" />
        <span>排除特效色</span>
      </label>
    </div>

    <!-- Current Canvas Used Colors (当前图纸已用色 - 吸管/补色最常用!) -->
    <div class="used-section" v-if="canvasUsedBeads.length > 0">
      <div class="sub-label">
        <span class="used-title">
          当前图纸已用色 <strong class="mono">({{ canvasUsedBeads.length }})</strong>
        </span>
        <button
          class="eyedrop-pill"
          :class="{ active: store.activeTool.value === 'eyedropper' }"
          title="点击画布任意豆子吸取色号 (快捷键 I)"
          @click="toggleEyedropperTool"
        >
          <AppIcon name="eyedropper" :size="11" />
          <span>{{ store.activeTool.value === 'eyedropper' ? '正在吸色' : '画布吸色' }}</span>
        </button>
      </div>
      <div class="used-grid">
        <button
          v-for="item in canvasUsedBeads"
          :key="item.code"
          class="used-chip"
          :class="{
            active: store.activeColorCode.value === item.code,
            pulsing: pulseCode === item.code,
            oos: store.outOfStockCodes.value.has(item.code)
          }"
          :title="`${displayCode(item.code)} ${item.color.name} · 共 ${item.count} 颗（点击设为画笔色）`"
          @click="onPickSwatch(item.code)"
        >
          <span
            class="used-dot"
            :style="{ backgroundColor: item.color.hex }"
          />
          <span class="used-code mono">{{ displayCode(item.code) }}</span>
          <span class="used-count mono">{{ item.count }}</span>
        </button>
      </div>
    </div>

    <!-- Recent Colors Bar -->
    <div class="recent-section" v-if="recentBeads.length > 0">
      <div class="sub-label">最近使用色</div>
      <div class="recent-row">
        <button
          v-for="bead in recentBeads"
          :key="bead.code"
          class="recent-dot"
          :class="{
            active: store.activeColorCode.value === bead.code,
            oos: store.outOfStockCodes.value.has(bead.code)
          }"
          :style="{ backgroundColor: bead.hex, color: bead.textColor }"
          :title="`${displayCode(bead.code)} ${bead.name}`"
          @click="onPickSwatch(bead.code)"
        >
          <span class="mono">{{ displayCode(bead.code) }}</span>
        </button>
      </div>
    </div>

    <!-- Search Input + Out-of-Stock Mode Bar -->
    <div class="search-row">
      <div class="search-wrap">
        <AppIcon name="search" :size="14" class="search-icon" />
        <input
          v-model="searchQuery"
          class="studio-input search-input"
          type="text"
          :placeholder="`搜索 ${store.brandSystem.value} 色号 / 中文名`"
        />
        <button v-if="searchQuery" class="clear-search" @click="searchQuery = ''">
          <AppIcon name="close" :size="12" />
        </button>
      </div>
      <button
        class="stock-toggle-btn"
        :class="{ active: stockEditMode, hasCount: store.outOfStockCodes.value.size > 0 }"
        title="开启后点击色块即可标记/取消「缺货」，转图与平替推荐将自动避开缺货豆"
        @click="toggleStockEditMode"
      >
        {{ stockEditMode ? '完成缺货' : '标缺货' }}
        <span v-if="!license.isPro.value" class="pro-tag">PRO</span>
        <span v-if="store.outOfStockCodes.value.size > 0" class="mono">({{ store.outOfStockCodes.value.size }})</span>
      </button>
    </div>

    <div v-if="stockEditMode" class="stock-banner">
      <span>点击下方色块标记/取消缺货，转图将自动避开</span>
      <button
        v-if="store.outOfStockCodes.value.size > 0"
        class="stock-clear-link"
        @click="store.clearOutOfStock()"
      >
        清空缺货
      </button>
    </div>

    <!-- Zone Filter Pills -->
    <div class="filter-block">
      <div class="sub-label">
        <span>字母分区筛选 · {{ store.paletteKit.value }}色库</span>
        <span class="count-hint mono">{{ filteredColors.length }} / {{ store.activePalette.value.length }} 色</span>
      </div>
      <div class="pill-wrap">
        <button
          class="filter-pill"
          :class="{ active: selectedZone === 'ALL' }"
          @click="selectedZone = 'ALL'"
        >
          全部
        </button>
        <button
          v-for="zone in availableZones"
          :key="zone"
          class="filter-pill mono"
          :class="{ active: selectedZone === zone }"
          @click="selectedZone = zone"
        >
          {{ zone }}
        </button>
      </div>
    </div>

    <!-- Category Chips -->
    <div class="filter-block">
      <div class="sub-label">色系标签</div>
      <div class="pill-wrap">
        <button
          class="filter-pill"
          :class="{ active: selectedCategory === 'ALL' }"
          @click="selectedCategory = 'ALL'"
        >
          全部
        </button>
        <button
          v-for="cat in availableCategories"
          :key="cat"
          class="filter-pill"
          :class="{ active: selectedCategory === cat }"
          @click="selectedCategory = cat"
        >
          {{ cat }}
        </button>
      </div>
    </div>

    <!-- Color Swatch Grid -->
    <div ref="listContainerRef" class="swatch-scroll">
      <div class="swatch-grid" v-if="filteredColors.length > 0">
        <button
          v-for="bead in filteredColors"
          :key="bead.code"
          :data-bead-code="bead.code"
          class="swatch-card"
          :class="{
            active: store.activeColorCode.value === bead.code && !stockEditMode,
            pulsing: pulseCode === bead.code,
            oos: store.outOfStockCodes.value.has(bead.code)
          }"
          :title="`${displayCode(bead.code)}${store.brandSystem.value !== 'MARD' ? ' (Mard ' + bead.code + ')' : ''} ${bead.name} (${bead.hex})${store.outOfStockCodes.value.has(bead.code) ? ' · [缺货]' : ''}`"
          @click="onPickSwatch(bead.code)"
        >
          <div
            class="swatch-color"
            :style="{ backgroundColor: bead.hex, color: bead.textColor }"
          >
            <span class="swatch-code mono">{{ displayCode(bead.code) }}</span>
            <span v-if="store.outOfStockCodes.value.has(bead.code)" class="oos-corner">
              缺货
            </span>
            <span v-else-if="bead.isSpecialEffect" class="effect-corner" title="特殊效果色（屏幕取近似色值）">
              效果色
            </span>
          </div>
          <div class="swatch-name">{{ bead.name }}</div>
        </button>
      </div>
      <div v-else class="empty-state">
        未找到匹配色号，请调整筛选条件。
      </div>
    </div>
  </div>
</template>

<style scoped>
.palette-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 0;
}

.mobile-series-bar {
  display: none;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.mobile-effect-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--text-secondary);
}

.mobile-effect-check input {
  accent-color: var(--accent);
}

@media (max-width: 860px) {
  .mobile-series-bar {
    display: flex;
  }

  .swatch-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.compact-select {
  height: 28px;
  font-size: 11.5px;
  padding: 0 6px;
}

.used-section {
  padding: 8px;
  border-radius: 12px;
  background: var(--bg-card-soft);
  border: 1px solid var(--border-subtle);
}

.used-title {
  color: var(--text-primary);
}

.eyedrop-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 21px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card);
  color: var(--text-secondary);
  transition: all 0.12s ease;
}

.eyedrop-pill:hover,
.eyedrop-pill.active {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-text);
}

.used-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  max-height: 92px;
  overflow-y: auto;
  padding-top: 2px;
}

.used-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 6px 0 4px;
  border-radius: 7px;
  border: 1.5px solid var(--border-subtle);
  background: var(--bg-card);
  color: var(--text-primary);
  font-size: 10.5px;
  transition: transform 0.12s ease, border-color 0.12s ease;
}

.used-chip:hover {
  transform: translateY(-1px);
  border-color: var(--border-strong);
}

.used-chip.active {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.used-chip.pulsing {
  animation: eyedropperPulse 0.45s ease-in-out 3;
}

.used-chip.oos {
  opacity: 0.55;
  text-decoration: line-through;
}

.used-dot {
  width: 13px;
  height: 13px;
  border-radius: 4px;
  border: 1px solid rgba(0, 0, 0, 0.18);
  flex-shrink: 0;
}

.used-code {
  font-weight: 800;
  font-size: 10.5px;
}

.used-count {
  font-size: 9.5px;
  color: var(--text-muted);
}

.search-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.search-row .search-wrap {
  flex: 1;
  min-width: 0;
}

.stock-toggle-btn {
  height: 32px;
  padding: 0 8px;
  border-radius: 9px;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  border: 1px solid var(--border-subtle);
  background: var(--bg-input);
  color: var(--text-secondary);
  transition: all 0.12s ease;
}

.stock-toggle-btn.hasCount {
  border-color: rgba(217, 79, 79, 0.45);
  color: #c84040;
}

.stock-toggle-btn.active {
  background: #c84040;
  border-color: #c84040;
  color: #ffffff;
}

.stock-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 9px;
  border-radius: 9px;
  font-size: 11px;
  background: rgba(200, 64, 64, 0.1);
  border: 1px solid rgba(200, 64, 64, 0.3);
  color: #b53434;
}

.stock-clear-link {
  font-size: 11px;
  font-weight: 700;
  color: #b53434;
  text-decoration: underline;
  white-space: nowrap;
}

.swatch-card.oos {
  opacity: 0.52;
}

.oos-corner {
  position: absolute;
  top: 2px;
  right: 2px;
  font-size: 8.5px;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 4px;
  background: #c84040;
  color: #ffffff;
  font-weight: 800;
}

.sub-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.count-hint {
  font-size: 10.5px;
  font-weight: 600;
}

.recent-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.recent-dot {
  height: 24px;
  min-width: 34px;
  padding: 0 5px;
  border-radius: 7px;
  font-size: 10px;
  font-weight: 700;
  border: 1.5px solid rgba(0, 0, 0, 0.14);
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}

.recent-dot:hover {
  transform: translateY(-1px);
}

.recent-dot.active {
  box-shadow: 0 0 0 2px var(--bg-card), 0 0 0 4px var(--accent);
}

.search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 10px;
  color: var(--text-muted);
  pointer-events: none;
}

.search-input {
  width: 100%;
  padding-left: 30px;
  padding-right: 26px;
}

.clear-search {
  position: absolute;
  right: 8px;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
}

.pill-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.filter-pill {
  height: 23px;
  padding: 0 7px;
  border-radius: 7px;
  font-size: 11px;
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  color: var(--text-secondary);
  transition: all 0.12s ease;
}

.filter-pill:hover {
  background: var(--bg-hover);
}

.filter-pill.active {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-text);
  font-weight: 700;
}

.swatch-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-right: 2px;
}

.swatch-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.swatch-card {
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  overflow: hidden;
  border: 1.5px solid var(--border-subtle);
  background: var(--bg-card-soft);
  text-align: left;
  transition: transform 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease;
}

.swatch-card:hover {
  transform: translateY(-1px);
  border-color: var(--border-strong);
}

.swatch-card.active {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.swatch-card.pulsing {
  animation: eyedropperPulse 0.45s ease-in-out 3;
}

@keyframes eyedropperPulse {
  0%, 100% {
    box-shadow: 0 0 0 0 rgba(217, 111, 73, 0.7);
    transform: scale(1);
  }
  50% {
    box-shadow: 0 0 0 6px rgba(217, 111, 73, 0.2);
    transform: scale(1.05);
  }
}

.swatch-color {
  position: relative;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.swatch-code {
  font-size: 11px;
  font-weight: 800;
}

.effect-corner {
  position: absolute;
  top: 2px;
  right: 2px;
  font-size: 8.5px;
  line-height: 1;
  padding: 2px 3.5px;
  border-radius: 4px;
  background: var(--special-badge-bg);
  color: var(--special-badge-text);
  font-weight: 800;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.16);
}

.swatch-name {
  padding: 4px 5px;
  font-size: 10.5px;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: center;
}

.empty-state {
  padding: 28px 12px;
  text-align: center;
  color: var(--text-muted);
  font-size: 12px;
}
</style>
