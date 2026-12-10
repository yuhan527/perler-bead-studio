<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ResizeStrategy } from '../types/bead'
import { useStudioStore } from '../composables/useStudioStore'
import AppIcon from './AppIcon.vue'

const emit = defineEmits<{
  (e: 'close'): void
}>()

const store = useStudioStore()

const targetW = ref(store.width.value)
const targetH = ref(store.height.value)
const strategy = ref<ResizeStrategy>('keep-center')

const presets = [
  { w: 29, h: 29, label: '29×29', desc: '单小板' },
  { w: 40, h: 40, label: '40×40', desc: '默认推荐' },
  { w: 52, h: 52, label: '52×52', desc: '单大板' },
  { w: 58, h: 58, label: '58×58', desc: '2×2 小板' },
  { w: 80, h: 80, label: '80×80', desc: '中大图幅' },
  { w: 104, h: 104, label: '104×104', desc: '2×2 大板四拼' },
  { w: 156, h: 156, label: '156×156', desc: '3×3 大板九拼' },
  { w: 208, h: 208, label: '208×208', desc: '4×4 大板巨幅' }
]

const totalCells = computed(() => targetW.value * targetH.value)
const miniSize = computed(
  () => `${((targetW.value * 2.6) / 10).toFixed(1)} × ${((targetH.value * 2.6) / 10).toFixed(1)} cm`
)
const stdSize = computed(
  () => `${((targetW.value * 5.0) / 10).toFixed(1)} × ${((targetH.value * 5.0) / 10).toFixed(1)} cm`
)

function pickPreset(w: number, h: number) {
  targetW.value = w
  targetH.value = h
}

function clampInputs() {
  targetW.value = Math.max(4, Math.min(208, Math.round(targetW.value || 40)))
  targetH.value = Math.max(4, Math.min(208, Math.round(targetH.value || 40)))
}

function handleApply() {
  clampInputs()
  store.resizeCanvas(targetW.value, targetH.value, strategy.value)
  emit('close')
}
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal-panel resize-modal">
      <div class="modal-header">
        <h3 class="modal-title">
          <AppIcon name="resize" :size="18" /> 画布尺寸与拼板规格设置
        </h3>
        <button class="studio-btn icon-only" @click="emit('close')">
          <AppIcon name="close" :size="16" />
        </button>
      </div>

      <div class="modal-body">
        <div class="block-label">常用物理拼板快捷预设</div>
        <div class="preset-grid">
          <button
            v-for="p in presets"
            :key="p.label"
            class="preset-card"
            :class="{ active: targetW === p.w && targetH === p.h }"
            @click="pickPreset(p.w, p.h)"
          >
            <strong class="mono">{{ p.label }}</strong>
            <span>{{ p.desc }}</span>
          </button>
        </div>

        <div class="block-label" style="margin-top: 16px">自定义任意宽高（上限 208×208）</div>
        <div class="custom-row">
          <label class="field">
            <span>宽度 (列)</span>
            <input
              v-model.number="targetW"
              type="number"
              min="4"
              max="208"
              class="studio-input mono"
              @blur="clampInputs"
            />
          </label>
          <span class="times">×</span>
          <label class="field">
            <span>高度 (行)</span>
            <input
              v-model.number="targetH"
              type="number"
              min="4"
              max="208"
              class="studio-input mono"
              @blur="clampInputs"
            />
          </label>
          <div class="preview-info">
            <div class="mono">共 {{ totalCells.toLocaleString() }} 格</div>
            <div class="sub">2.6mm: {{ miniSize }} · 5mm: {{ stdSize }}</div>
          </div>
        </div>

        <div class="block-label" style="margin-top: 16px">切换尺寸处理方式</div>
        <div class="strategy-grid">
          <label class="strategy-card" :class="{ active: strategy === 'keep-center' }">
            <input type="radio" value="keep-center" v-model="strategy" />
            <div>
              <strong>居中保留原有图案</strong>
              <p>放大时四周自动补白，缩小时居中保留核心区域并自动裁切。</p>
            </div>
          </label>
          <label class="strategy-card" :class="{ active: strategy === 'clear' }">
            <input type="radio" value="clear" v-model="strategy" />
            <div>
              <strong>清空新建空白画布</strong>
              <p>以全新空白图纸开始创作（仍支持 Ctrl+Z 一键撤销恢复）。</p>
            </div>
          </label>
        </div>
      </div>

      <div class="modal-footer">
        <button class="studio-btn" @click="emit('close')">取消</button>
        <button class="studio-btn primary" @click="handleApply">应用新画布尺寸</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.resize-modal {
  width: 560px;
}

.block-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-secondary);
  margin-bottom: 8px;
}

.preset-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

.preset-card {
  padding: 10px;
  border-radius: 12px;
  border: 1.5px solid var(--border-subtle);
  background: var(--bg-card-soft);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  transition: all 0.14s ease;
}

.preset-card:hover {
  border-color: var(--border-strong);
  background: var(--bg-hover);
}

.preset-card.active {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.preset-card strong {
  font-size: 14px;
  color: var(--text-primary);
}

.preset-card span {
  font-size: 11px;
  color: var(--text-muted);
}

.custom-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
  color: var(--text-muted);
}

.field input {
  width: 86px;
  font-size: 13px;
  font-weight: 700;
}

.times {
  padding-bottom: 6px;
  font-weight: 700;
  color: var(--text-muted);
}

.preview-info {
  margin-left: auto;
  text-align: right;
  font-size: 12px;
}

.preview-info .sub {
  font-size: 11px;
  color: var(--text-muted);
}

.strategy-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.strategy-card {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 11px;
  border-radius: 12px;
  border: 1.5px solid var(--border-subtle);
  background: var(--bg-card-soft);
  cursor: pointer;
}

.strategy-card.active {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.strategy-card input {
  margin-top: 3px;
  accent-color: var(--accent);
}

.strategy-card strong {
  font-size: 12.5px;
  display: block;
  margin-bottom: 3px;
}

.strategy-card p {
  margin: 0;
  font-size: 11px;
  color: var(--text-secondary);
}

@media (max-width: 640px) {
  .preset-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .custom-row {
    flex-wrap: wrap;
  }

  .preview-info {
    width: 100%;
    text-align: left;
  }

  .strategy-grid {
    grid-template-columns: 1fr;
  }
}
</style>
