<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { BeadCategory, BeadZone } from '../types/bead'
import { BEAD_CATEGORIES, BEAD_ZONES, getBeadByCode } from '../data/beadPalette'
import { useStudioStore } from '../composables/useStudioStore'
import AppIcon from './AppIcon.vue'

const store = useStudioStore()

const searchQuery = ref('')
const selectedCategory = ref<BeadCategory | 'ALL'>('ALL')
const selectedZone = ref<BeadZone | 'ALL'>('ALL')
const pulseCode = ref<string | null>(null)
const listContainerRef = ref<HTMLDivElement | null>(null)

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
  return store.activePalette.value.filter((c) => {
    if (selectedCategory.value !== 'ALL' && c.category !== selectedCategory.value) {
      return false
    }
    if (selectedZone.value !== 'ALL' && c.zone !== selectedZone.value) {
      return false
    }
    if (q) {
      return (
        c.code.toLowerCase().includes(q) ||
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
</script>

<template>
  <div class="palette-panel">
    <!-- Mobile Palette Series Switcher (Visible on mobile where top bar is compact) -->
    <div class="mobile-series-bar">
      <div class="pill-toggle">
        <button
          :class="{ active: store.paletteSeries.value === '221' }"
          @click="store.setPaletteSeries('221')"
        >
          标准 221色
        </button>
        <button
          :class="{ active: store.paletteSeries.value === '291' }"
          @click="store.setPaletteSeries('291')"
        >
          全量 291色
        </button>
      </div>
      <label class="mobile-effect-check">
        <input type="checkbox" v-model="store.excludeSpecialEffects.value" />
        <span>匹配排除特效色</span>
      </label>
    </div>

    <!-- Recent Colors Bar -->
    <div class="recent-section" v-if="recentBeads.length > 0">
      <div class="sub-label">最近使用色</div>
      <div class="recent-row">
        <button
          v-for="bead in recentBeads"
          :key="bead.code"
          class="recent-dot"
          :class="{ active: store.activeColorCode.value === bead.code }"
          :style="{ backgroundColor: bead.hex, color: bead.textColor }"
          :title="`${bead.code} ${bead.name}`"
          @click="onPickSwatch(bead.code)"
        >
          <span class="mono">{{ bead.code }}</span>
        </button>
      </div>
    </div>

    <!-- Search Input -->
    <div class="search-wrap">
      <AppIcon name="search" :size="14" class="search-icon" />
      <input
        v-model="searchQuery"
        class="studio-input search-input"
        type="text"
        placeholder="搜索色号 / 中文名（如 A05、樱花、珠光）"
      />
      <button v-if="searchQuery" class="clear-search" @click="searchQuery = ''">
        <AppIcon name="close" :size="12" />
      </button>
    </div>

    <!-- Zone Filter Pills -->
    <div class="filter-block">
      <div class="sub-label">
        <span>字母分区筛选</span>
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
            active: store.activeColorCode.value === bead.code,
            pulsing: pulseCode === bead.code
          }"
          :title="`${bead.code} ${bead.name} (${bead.hex})${bead.isSpecialEffect ? ' · 特殊效果色: ' + bead.effectType : ''}`"
          @click="onPickSwatch(bead.code)"
        >
          <div
            class="swatch-color"
            :style="{ backgroundColor: bead.hex, color: bead.textColor }"
          >
            <span class="swatch-code mono">{{ bead.code }}</span>
            <span v-if="bead.isSpecialEffect" class="effect-corner" title="特殊效果色（屏幕取近似色值）">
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
