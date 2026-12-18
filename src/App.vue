<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { BrandSystem, PaletteKit } from './types/bead'
import { PALETTE_KIT_OPTIONS } from './data/beadPalette'
import { BRAND_SYSTEMS } from './data/brandMapping'
import { useStudioStore } from './composables/useStudioStore'
import TopToolbar from './components/TopToolbar.vue'
import LeftToolbox from './components/LeftToolbox.vue'
import BeadCanvas from './components/BeadCanvas.vue'
import PalettePanel from './components/PalettePanel.vue'
import BomPanel from './components/BomPanel.vue'
import ResizeModal from './components/ResizeModal.vue'
import ImageConverterModal from './components/ImageConverterModal.vue'
import ExportModal from './components/ExportModal.vue'
import ExportResultModal from './components/ExportResultModal.vue'
import HistoryModal from './components/HistoryModal.vue'
import HelpModal from './components/HelpModal.vue'
import ActivationModal from './components/ActivationModal.vue'
import AdminKeyGenModal from './components/AdminKeyGenModal.vue'
import MobileExpressStudio from './components/MobileExpressStudio.vue'
import AppIcon from './components/AppIcon.vue'
import { useLicense } from './composables/useLicense'

const store = useStudioStore()
const license = useLicense()

const showResizeModal = ref(false)
const showConverterModal = ref(false)
const showExportModal = ref(false)
const showHistoryModal = ref(false)
const showHelpModal = ref(false)

// Mobile Express Mode: opens cleanly on mobile (<= 860px) for 1-minute order fulfillment;
// users can switch freely between "极速转图" and "专业工作台" at any time!
const isMobileViewport = ref(typeof window !== 'undefined' ? window.innerWidth <= 860 : false)
const mobileExpressMode = ref(isMobileViewport.value)

function onWindowResize() {
  isMobileViewport.value = window.innerWidth <= 860
}

onMounted(() => {
  window.addEventListener('resize', onWindowResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onWindowResize)
})

// Mobile bottom drawer state (<= 860px)
type MobileSheetTab = 'tools' | 'palette' | 'bom' | null
const mobileSheet = ref<MobileSheetTab>(null)

function toggleMobileSheet(tab: Exclude<MobileSheetTab, null>) {
  mobileSheet.value = mobileSheet.value === tab ? null : tab
}

function closeMobileSheet() {
  mobileSheet.value = null
}

function onBomHighlightSelected() {
  // Collapse bottom sheet on mobile so user immediately sees glowing beads on full-screen canvas
  if (mobileSheet.value === 'bom') {
    mobileSheet.value = null
  }
}

// When eyedropper picks a color on mobile, open the palette drawer to show located swatch
watch(
  () => store.locateColorSignal.value,
  (sig) => {
    if (sig && window.innerWidth <= 860) {
      mobileSheet.value = 'palette'
    }
  }
)
</script>

<template>
  <div class="studio-shell">
    <!-- Mobile Express Converter View (default on <= 860px, switchable to full workbench in 1 tap!) -->
    <MobileExpressStudio
      v-if="isMobileViewport && mobileExpressMode"
      @switch-studio="mobileExpressMode = false"
      @open-history="showHistoryModal = true"
      @open-help="showHelpModal = true"
      @open-export="showExportModal = true"
    />

    <template v-else>
      <TopToolbar
        @open-resize="showResizeModal = true"
        @open-converter="showConverterModal = true"
        @open-export="showExportModal = true"
        @open-history="showHistoryModal = true"
        @open-help="showHelpModal = true"
      />

      <!-- Mobile Quick Return Banner to Express Mode + Always-Visible Status & Help -->
      <div v-if="isMobileViewport" class="mobile-mode-strip">
        <button class="mode-tab-btn" @click="mobileExpressMode = true">
          ⚡ 切回极速转图
        </button>
        <div class="mobile-strip-right">
          <button
            class="strip-status-btn"
            :class="{ active: license.isPro.value }"
            @click="license.openActivationModal()"
          >
            {{ license.isOwner.value ? '👑 永久' : license.isPro.value ? license.remainingShort.value : '未激活' }}
          </button>
          <button class="strip-help-btn" @click="showHelpModal = true">帮助</button>
        </div>
      </div>

    <main class="studio-workspace">
      <div class="desktop-only-left">
        <LeftToolbox />
      </div>

      <BeadCanvas />

      <!-- Desktop Right Studio Dock: Mard Palette & BOM Tracker -->
      <aside class="right-dock studio-card desktop-only-right">
        <div class="dock-tabs">
          <button
            class="dock-tab"
            :class="{ active: store.rightTab.value === 'palette' }"
            @click="store.rightTab.value = 'palette'"
          >
            <AppIcon name="palette" :size="14" />
            <span>{{ store.brandSystem.value }} 色卡库</span>
            <span class="tab-badge mono">{{ store.paletteKit.value }}</span>
          </button>
          <button
            class="dock-tab"
            :class="{ active: store.rightTab.value === 'bom' }"
            @click="store.rightTab.value = 'bom'"
          >
            <AppIcon name="list" :size="14" />
            <span>耗材清单</span>
            <span class="tab-badge mono">{{ store.uniqueColorCount.value }}</span>
          </button>
        </div>

        <div class="dock-content">
          <PalettePanel v-show="store.rightTab.value === 'palette'" />
          <BomPanel v-show="store.rightTab.value === 'bom'" />
        </div>
      </aside>
    </main>

    <!-- Mobile Bottom Quick Action Bar (<= 860px) -->
    <nav class="mobile-bottom-bar studio-card" aria-label="移动端快捷操作栏">
      <button
        class="m-nav-btn"
        :class="{ active: store.activeTool.value === 'hand' }"
        title="单指自由拖拽看图，防止误画"
        @click="store.activeTool.value = 'hand'"
      >
        <AppIcon name="hand" :size="17" />
        <span>浏览</span>
      </button>

      <button
        class="m-nav-btn"
        :class="{ active: store.activeTool.value === 'brush' }"
        @click="store.activeTool.value = 'brush'"
      >
        <span class="m-brush-icon">
          <AppIcon name="brush" :size="16" />
          <span
            v-if="store.activeColor.value"
            class="m-color-dot"
            :style="{ backgroundColor: store.activeColor.value.hex }"
          />
        </span>
        <span>画笔</span>
      </button>

      <button
        class="m-nav-btn"
        :disabled="!store.canUndo.value"
        @click="store.undo()"
      >
        <AppIcon name="undo" :size="17" />
        <span>撤销</span>
      </button>

      <button
        class="m-nav-btn"
        :class="{ active: mobileSheet === 'tools' }"
        @click="toggleMobileSheet('tools')"
      >
        <AppIcon name="layers" :size="17" />
        <span>工具</span>
      </button>

      <button
        class="m-nav-btn"
        :class="{ active: mobileSheet === 'palette' }"
        @click="toggleMobileSheet('palette')"
      >
        <AppIcon name="palette" :size="17" />
        <span>色卡</span>
      </button>

      <button
        class="m-nav-btn"
        :class="{ active: mobileSheet === 'bom' }"
        @click="toggleMobileSheet('bom')"
      >
        <span class="m-badge-wrap">
          <AppIcon name="list" :size="17" />
          <span v-if="store.uniqueColorCount.value > 0" class="m-count-pill mono">
            {{ store.uniqueColorCount.value }}
          </span>
        </span>
        <span>耗材</span>
      </button>
    </nav>

    <!-- Mobile Slide-Up Bottom Drawer -->
    <div
      v-if="mobileSheet"
      class="mobile-sheet-backdrop"
      @click.self="closeMobileSheet"
    >
      <div class="mobile-sheet studio-card">
        <div class="mobile-sheet-header">
          <div class="sheet-drag-pill" />
          <div class="sheet-title-row">
            <strong>
              {{
                mobileSheet === 'tools'
                  ? '绘图工具箱与画布设置'
                  : mobileSheet === 'palette'
                  ? `${store.brandSystem.value} ${store.paletteKit.value} 色卡库`
                  : `耗材清单与摆豆追踪 (${store.totalBeads.value} 颗)`
              }}
            </strong>
            <button class="studio-btn small" @click="closeMobileSheet">
              完成
            </button>
          </div>
        </div>

        <div class="mobile-sheet-body">
          <div v-if="mobileSheet === 'tools'" class="mobile-tools-wrap">
            <div class="mobile-quick-palette">
              <span class="mobile-qp-label">色卡切换</span>
              <select
                class="studio-input mobile-qp-select"
                :value="store.brandSystem.value"
                aria-label="拼豆品牌色号"
                @change="store.setBrandSystem(($event.target as HTMLSelectElement).value as BrandSystem)"
              >
                <option v-for="b in BRAND_SYSTEMS" :key="b" :value="b">{{ b }}色号</option>
              </select>
              <select
                class="studio-input mobile-qp-select mono"
                :value="store.paletteKit.value"
                aria-label="拼豆套装色数"
                @change="store.setPaletteKit(($event.target as HTMLSelectElement).value as PaletteKit)"
              >
                <option v-for="k in PALETTE_KIT_OPTIONS" :key="k.value" :value="k.value">
                  {{ k.short }}
                </option>
              </select>
            </div>
            <div class="mobile-title-edit">
              <span>图纸标题</span>
              <input
                v-model="store.title.value"
                class="studio-input"
                type="text"
                maxlength="40"
                placeholder="输入图纸名称..."
              />
            </div>
            <LeftToolbox embedded />
          </div>
          <PalettePanel v-else-if="mobileSheet === 'palette'" />
          <BomPanel
            v-else-if="mobileSheet === 'bom'"
            @highlight-selected="onBomHighlightSelected"
          />
        </div>
      </div>
    </div>
    </template>

    <!-- Studio Modals -->
    <ResizeModal v-if="showResizeModal" @close="showResizeModal = false" />
    <ImageConverterModal v-if="showConverterModal" @close="showConverterModal = false" />
    <ExportModal v-if="showExportModal" @close="showExportModal = false" />
    <ExportResultModal
      v-if="store.exportPreview.value"
      :payload="store.exportPreview.value"
      @close="store.closeExportPreview()"
    />
    <HistoryModal v-if="showHistoryModal" @close="showHistoryModal = false" />
    <HelpModal v-if="showHelpModal" @close="showHelpModal = false" />
    <ActivationModal
      v-if="license.showActivationModal.value"
      @close="license.closeActivationModal()"
    />
    <AdminKeyGenModal
      v-if="license.showAdminModal.value"
      @close="license.closeAdminModal()"
    />

    <!-- Floating Toast Notifications -->
    <div class="toast-stack" aria-live="polite">
      <div
        v-for="t in store.toasts.value"
        :key="t.id"
        class="toast-item"
        :class="t.type"
      >
        {{ t.text }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.studio-shell {
  width: 100%;
  max-width: 100vw;
  height: 100%;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--bg-app);
  overflow-x: hidden;
}

.mobile-mode-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 10px;
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  font-size: 11.5px;
  flex-shrink: 0;
}

.mode-tab-btn {
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 800;
  font-size: 11px;
}

.mode-tab-active {
  color: var(--text-muted);
  font-weight: 600;
}

.mobile-strip-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

.strip-status-btn {
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  border: 1px solid rgba(217, 111, 73, 0.45);
  background: rgba(217, 111, 73, 0.14);
  color: var(--accent-hover);
}

.strip-status-btn.active {
  border-color: rgba(88, 129, 107, 0.45);
  background: rgba(88, 129, 107, 0.14);
  color: #366a50;
}

.strip-help-btn {
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  color: var(--text-secondary);
}

.studio-workspace {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 10px;
}

.desktop-only-left {
  display: flex;
  height: 100%;
}

.right-dock {
  width: 316px;
  flex-shrink: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.dock-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 10px 10px 8px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
}

.dock-tab {
  height: 34px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  border: 1px solid transparent;
  transition: all 0.14s ease;
}

.dock-tab:hover {
  background: var(--bg-hover);
}

.dock-tab.active {
  background: var(--bg-card);
  border-color: var(--border-subtle);
  color: var(--accent);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05);
}

.tab-badge {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
}

.dock-content {
  flex: 1;
  min-height: 0;
  padding: 10px;
  display: flex;
  flex-direction: column;
}

/* Mobile Dock & Bottom Drawer (Hidden on Desktop) */
.mobile-bottom-bar {
  display: none;
}

.mobile-sheet-backdrop {
  display: none;
}

.toast-stack {
  position: fixed;
  top: 72px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2000;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  pointer-events: none;
  max-width: calc(100vw - 24px);
}

.toast-item {
  padding: 8px 16px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 600;
  background: var(--bg-card);
  color: var(--text-primary);
  border: 1.5px solid var(--border-strong);
  box-shadow: var(--shadow-modal);
  animation: toastIn 0.2s ease-out;
  text-align: center;
}

.toast-item.success {
  border-color: var(--sage);
}

.toast-item.warning {
  border-color: var(--danger);
}

@keyframes toastIn {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes sheetSlideUp {
  from {
    transform: translateY(28px);
    opacity: 0.7;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

/* Mobile Responsive Mode (<= 860px) */
@media (max-width: 860px) {
  .studio-shell {
    padding: calc(6px + env(safe-area-inset-top)) 6px calc(6px + env(safe-area-inset-bottom));
    gap: 6px;
  }

  .desktop-only-left,
  .desktop-only-right {
    display: none;
  }

  .mobile-bottom-bar {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 4px;
    padding: 5px 6px;
    border-radius: 14px;
    flex-shrink: 0;
  }

  .m-nav-btn {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    height: 44px;
    border-radius: 10px;
    color: var(--text-secondary);
    font-size: 10.5px;
    font-weight: 600;
    transition: all 0.14s ease;
  }

  .m-nav-btn.active {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .m-brush-icon,
  .m-badge-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .m-color-dot {
    position: absolute;
    right: -5px;
    bottom: -3px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 1.5px solid var(--bg-card);
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.2);
  }

  .m-count-pill {
    position: absolute;
    top: -5px;
    right: -12px;
    font-size: 9px;
    padding: 0 4px;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-text);
    line-height: 14px;
  }

  .mobile-sheet-backdrop {
    position: fixed;
    inset: 0;
    z-index: 900;
    background: rgba(24, 18, 12, 0.45);
    backdrop-filter: blur(3px);
    display: flex;
    align-items: flex-end;
  }

  .mobile-sheet {
    width: 100%;
    height: 72dvh;
    border-radius: 20px 20px 0 0;
    border-bottom: none;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    animation: sheetSlideUp 0.2s ease-out;
  }

  .mobile-sheet-header {
    padding: 8px 14px 10px;
    border-bottom: 1px solid var(--border-subtle);
    background: var(--bg-card-soft);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .sheet-drag-pill {
    width: 38px;
    height: 4px;
    border-radius: 999px;
    background: var(--border-strong);
    margin: 0 auto;
  }

  .sheet-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 13.5px;
  }

  .mobile-sheet-body {
    flex: 1;
    min-height: 0;
    padding: 12px 14px calc(12px + env(safe-area-inset-bottom));
    overflow-y: auto;
    display: flex;
    flex-direction: column;
  }

  .mobile-tools-wrap {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .mobile-quick-palette {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    border-radius: 10px;
    background: var(--bg-card-soft);
    border: 1px solid var(--border-subtle);
  }

  .mobile-qp-label {
    font-size: 12px;
    font-weight: 700;
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .mobile-qp-select {
    flex: 1;
    min-width: 0;
    height: 30px;
    padding: 0 6px;
    font-size: 12px;
  }

  .mobile-title-edit {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    font-weight: 700;
    color: var(--text-secondary);
  }

  .mobile-title-edit input {
    flex: 1;
  }

  .toast-stack {
    top: 60px;
  }
}
</style>
