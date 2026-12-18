<script setup lang="ts">
import { computed, ref } from 'vue'
import { LICENSE_TIERS, normalizeCardKey } from '../utils/licenseCrypto'
import { useLicense } from '../composables/useLicense'
import { useStudioStore } from '../composables/useStudioStore'
import AppIcon from './AppIcon.vue'

const emit = defineEmits<{
  (e: 'close'): void
}>()

const license = useLicense()
const store = useStudioStore()

const keyInput = ref('')
const isSubmitting = ref(false)
const feedbackText = ref('')
const feedbackType = ref<'error' | 'success' | ''>('')

const formattedPreview = computed(() => normalizeCardKey(keyInput.value))

function onKeyInput(e: Event) {
  const target = e.target as HTMLInputElement
  keyInput.value = normalizeCardKey(target.value)
  feedbackText.value = ''
  feedbackType.value = ''
}

async function handleActivate() {
  if (isSubmitting.value) return
  const raw = keyInput.value.trim()
  if (!raw) {
    feedbackType.value = 'error'
    feedbackText.value = '请先粘贴或输入 16 位卡密（例如 PB30-XXXX-XXXX-XXXX）'
    return
  }

  isSubmitting.value = true
  feedbackText.value = ''
  try {
    const res = await license.redeemKey(raw)
    if (res.ok) {
      feedbackType.value = 'success'
      feedbackText.value = res.message
      keyInput.value = ''
      store.showToast(res.message, 'success')
    } else {
      feedbackType.value = 'error'
      feedbackText.value = res.message
    }
  } finally {
    isSubmitting.value = false
  }
}

const proHighlights = [
  { title: '无水印高清交付图', desc: '一键去除水印，导出带清晰色号 + 耗材表的专业原图' },
  { title: '小红书自定义水印版', desc: '自动加 12% 淡水印署名防盗图，适合日常发笔记' },
  { title: '大图多板分块 ZIP', desc: '最高 208×208 超大图按 52/29 拼板切分并保留重叠对齐缝' },
  { title: 'A4 多页 / 实寸 PDF', desc: '支持 5mm 1:1 实寸垫板打印 + 纸质打勾耗材单' },
  { title: '镜像图纸导出', desc: '一键出左右/上下镜像图，文字图案烫豆翻面不出错' },
  { title: '一键拼封面 & 三联主图', desc: '历史库勾 4～6 张拼小红书 3:4 封面，及闲鱼三联对比主图' }
]
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal-panel activation-modal">
      <div class="modal-header">
        <h3 class="modal-title">
          <AppIcon name="sparkle" :size="18" />
          {{ license.isPro.value ? 'PRO 限时通行证 · 续费与状态' : '激活限时卡密 · 解锁 PRO 导出' }}
        </h3>
        <button class="studio-btn icon-only" @click="emit('close')">
          <AppIcon name="close" :size="16" />
        </button>
      </div>

      <div class="modal-body">
        <!-- Contextual trigger banner when user clicked a gated feature -->
        <div v-if="license.pendingFeatureHint.value && !license.isPro.value" class="gate-hint-banner">
          <strong>🔒「{{ license.pendingFeatureHint.value }}」属于 PRO 导出功能</strong>
          <span>
            游客可无限免费体验图片转图纸、5 品牌 8 档色卡、画布编辑、逐行摆豆尺与「防白嫖客户预览图」；输入限时卡密即可立即解锁全部无水印高清导出！
          </span>
        </div>

        <!-- Current Entitlement Status Banner -->
        <div class="status-card" :class="{ active: license.isPro.value, expired: license.isExpired.value }">
          <div class="status-main">
            <span class="status-pill" :class="{ active: license.isPro.value }">
              {{ license.isPro.value ? 'PRO 已激活' : license.isExpired.value ? '通行证已到期' : '当前：免费体验版' }}
            </span>
            <strong v-if="license.isPro.value" class="status-tier">
              {{ license.tierLabel.value }} · {{ license.remainingShort.value }}
            </strong>
            <strong v-else-if="license.isExpired.value" class="status-tier">
              历史图纸库已完整保留，输入新卡密即可继续使用全部 PRO 导出
            </strong>
            <strong v-else class="status-tier">
              先免费试转预览，满意再入短期卡密，无长期绑卡扣费
            </strong>
          </div>
          <div v-if="license.activeLicense.value" class="status-meta mono">
            <span>卡号：{{ license.activeLicense.value.keyMasked }}</span>
            <span>到期时间：{{ license.expiresAtFormatted.value }}</span>
          </div>
        </div>

        <!-- Card Key Redemption Input Box -->
        <div class="redeem-box">
          <label class="redeem-label" for="card-key-input">
            {{ license.isPro.value ? '输入新卡密续费（剩余天数自动往后顺延）' : '输入 16 位激活卡密' }}
          </label>
          <div class="redeem-row">
            <input
              id="card-key-input"
              :value="keyInput"
              class="studio-input key-input mono"
              type="text"
              maxlength="19"
              autocomplete="off"
              spellcheck="false"
              placeholder="例如 PB30-XXXX-XXXX-XXXX"
              @input="onKeyInput"
              @keyup.enter="handleActivate"
            />
            <button
              class="studio-btn primary activate-btn"
              :disabled="isSubmitting || formattedPreview.length < 16"
              @click="handleActivate"
            >
              <AppIcon name="check" :size="15" />
              {{ isSubmitting ? '核验中...' : license.isPro.value ? '立即续费' : '立即激活' }}
            </button>
          </div>
          <div v-if="feedbackText" class="feedback-msg" :class="feedbackType">
            {{ feedbackText }}
          </div>
          <div class="redeem-tips">
            首次激活才开始倒计时 · 续费天数自动叠加 · 到期后本地历史图纸永久保留不删
          </div>
        </div>

        <!-- 4 Pure Time-Limited Tiers -->
        <div class="section-label">支持 4 档纯限时通行证（按需选用，不绑永久）</div>
        <div class="tier-grid">
          <div
            v-for="t in LICENSE_TIERS"
            :key="t.tier"
            class="tier-card"
            :class="{ recommended: t.tier === '30D' }"
          >
            <span class="tier-tag">{{ t.badge }}</span>
            <strong class="tier-name">{{ t.label }}</strong>
            <span class="tier-prefix mono">{{ t.prefix }}-****</span>
            <span class="tier-desc">有效期 {{ t.days }} 天 · 全功能解锁</span>
          </div>
        </div>

        <!-- PRO Privileges -->
        <div class="section-label">激活后立即解锁以下 6 项核心能力</div>
        <div class="feature-grid">
          <div v-for="item in proHighlights" :key="item.title" class="feature-item">
            <span class="feat-dot">✓</span>
            <div>
              <strong>{{ item.title }}</strong>
              <p>{{ item.desc }}</p>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <span class="footer-note">
          提示：请保存好购买的卡密；若清理浏览器缓存导致状态重置，建议在到期前备份历史图纸。
        </span>
        <button class="studio-btn primary" @click="emit('close')">
          {{ license.isPro.value ? '返回开始出图' : '先继续免费体验' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.activation-modal {
  width: 680px;
  max-width: 96vw;
}

.gate-hint-banner {
  padding: 11px 14px;
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(217, 111, 73, 0.14), rgba(236, 162, 107, 0.12));
  border: 1px solid rgba(217, 111, 73, 0.36);
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
}

.gate-hint-banner strong {
  font-size: 13px;
  color: var(--accent-hover);
}

.gate-hint-banner span {
  font-size: 12px;
  line-height: 1.55;
  color: var(--text-secondary);
}

.status-card {
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  margin-bottom: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.status-card.active {
  border-color: rgba(88, 129, 107, 0.45);
  background: rgba(88, 129, 107, 0.1);
}

.status-card.expired {
  border-color: rgba(217, 111, 73, 0.4);
  background: rgba(217, 111, 73, 0.08);
}

.status-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.status-pill {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  background: var(--bg-hover);
  color: var(--text-secondary);
}

.status-pill.active {
  background: var(--sage);
  color: #fff;
}

.status-tier {
  font-size: 13px;
  color: var(--text-primary);
}

.status-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  font-size: 11.5px;
  color: var(--text-muted);
}

.redeem-box {
  padding: 13px 14px;
  border-radius: 12px;
  background: var(--bg-card);
  border: 1.5px solid var(--border-strong);
  margin-bottom: 16px;
}

.redeem-label {
  display: block;
  font-size: 12.5px;
  font-weight: 800;
  color: var(--text-primary);
  margin-bottom: 8px;
}

.redeem-row {
  display: flex;
  gap: 8px;
}

.key-input {
  flex: 1;
  min-width: 0;
  height: 40px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 1px;
  text-transform: uppercase;
}

.activate-btn {
  height: 40px;
  padding: 0 18px;
  flex-shrink: 0;
}

.feedback-msg {
  margin-top: 8px;
  font-size: 12px;
  font-weight: 700;
  padding: 7px 10px;
  border-radius: 8px;
}

.feedback-msg.error {
  background: rgba(208, 69, 69, 0.1);
  color: #c23b3b;
}

.feedback-msg.success {
  background: rgba(88, 129, 107, 0.14);
  color: #366a50;
}

.redeem-tips {
  margin-top: 8px;
  font-size: 11.5px;
  color: var(--text-muted);
}

.section-label {
  font-size: 12px;
  font-weight: 800;
  color: var(--text-secondary);
  margin: 0 0 8px;
}

.tier-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 16px;
}

.tier-card {
  position: relative;
  padding: 10px 9px;
  border-radius: 11px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.tier-card.recommended {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.tier-tag {
  font-size: 10px;
  font-weight: 800;
  color: var(--accent);
}

.tier-name {
  font-size: 13.5px;
  color: var(--text-primary);
}

.tier-prefix {
  font-size: 10.5px;
  color: var(--text-muted);
}

.tier-desc {
  font-size: 10.5px;
  color: var(--text-secondary);
}

.feature-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.feature-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card-soft);
}

.feat-dot {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--sage);
  color: #fff;
  font-size: 11px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 1px;
}

.feature-item strong {
  display: block;
  font-size: 12px;
  color: var(--text-primary);
}

.feature-item p {
  margin: 2px 0 0;
  font-size: 11px;
  line-height: 1.45;
  color: var(--text-muted);
}

.footer-note {
  font-size: 11px;
  color: var(--text-muted);
  margin-right: auto;
}

@media (max-width: 640px) {
  .redeem-row {
    flex-direction: column;
  }
  .tier-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .feature-grid {
    grid-template-columns: 1fr;
  }
  .footer-note {
    display: none;
  }
}
</style>
