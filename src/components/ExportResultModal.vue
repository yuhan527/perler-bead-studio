<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import type { ExportPreviewPayload } from '../types/bead'
import { triggerBlobDownload } from '../utils/blueprintExporter'
import AppIcon from './AppIcon.vue'

const props = defineProps<{
  payload: ExportPreviewPayload
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const objectUrl = ref<string>('')
const fileSizeLabel = ref<string>('')

function revokeUrl() {
  if (objectUrl.value) {
    URL.revokeObjectURL(objectUrl.value)
    objectUrl.value = ''
  }
}

watch(
  () => props.payload,
  (next) => {
    revokeUrl()
    objectUrl.value = URL.createObjectURL(next.blob)
    const kb = next.blob.size / 1024
    fileSizeLabel.value = kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${Math.round(kb)} KB`
  },
  { immediate: true }
)

function handleDownloadAgain() {
  triggerBlobDownload(props.payload.blob, props.payload.filename)
}

onBeforeUnmount(() => {
  revokeUrl()
})
</script>

<template>
  <div class="modal-overlay result-overlay" @click.self="emit('close')">
    <div class="modal-panel result-modal">
      <div class="modal-header">
        <h3 class="modal-title">
          <AppIcon name="download" :size="17" /> 图纸已生成 · 预览与保存
        </h3>
        <button class="studio-btn icon-only" @click="emit('close')">
          <AppIcon name="close" :size="16" />
        </button>
      </div>

      <div class="modal-body result-body">
        <div class="mobile-save-tip">
          📱 <strong>手机 / 微信 / iPad 用户：</strong>长按下方高清图纸即可直接「保存到相册」或转发好友；电脑端也可点击下方按钮重新下载。
        </div>

        <div class="result-stage">
          <img
            v-if="objectUrl"
            :src="objectUrl"
            :alt="payload.title"
            class="result-img"
          />
        </div>

        <div class="result-meta mono">
          <span>{{ payload.filename }}</span>
          <span>{{ payload.width }}×{{ payload.height }} px · {{ fileSizeLabel }}</span>
        </div>
      </div>

      <div class="modal-footer">
        <button class="studio-btn" @click="emit('close')">关闭</button>
        <button class="studio-btn primary" @click="handleDownloadAgain">
          <AppIcon name="download" :size="14" /> 保存 / 下载 PNG
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.result-overlay {
  z-index: 120;
}

.result-modal {
  width: 780px;
  max-width: 96vw;
  max-height: 92vh;
}

.result-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.mobile-save-tip {
  padding: 9px 12px;
  border-radius: 10px;
  background: var(--accent-soft);
  border: 1px solid var(--accent);
  color: var(--text-primary);
  font-size: 12px;
  line-height: 1.5;
}

.result-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px;
  border-radius: 12px;
  background: var(--bg-canvas-stage);
  border: 1px solid var(--border-subtle);
  max-height: 60vh;
  overflow: auto;
}

.result-img {
  max-width: 100%;
  max-height: 56vh;
  width: auto;
  height: auto;
  border-radius: 8px;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.16);
  -webkit-touch-callout: default;
  user-select: auto;
}

.result-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  color: var(--text-muted);
  word-break: break-all;
}
</style>
