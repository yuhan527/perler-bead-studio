<script setup lang="ts">
import AppIcon from './AppIcon.vue'

const emit = defineEmits<{
  (e: 'close'): void
}>()
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal-panel help-modal">
      <div class="modal-header">
        <h3 class="modal-title">
          <AppIcon name="sparkle" :size="18" /> 新手 1 分钟上手指南（高频问题速查）
        </h3>
        <button class="studio-btn icon-only" @click="emit('close')">
          <AppIcon name="close" :size="16" />
        </button>
      </div>

      <div class="modal-body help-body">
        <!-- Card 1 -->
        <section class="help-card">
          <div class="help-head">
            <span class="help-badge">01</span>
            <h4>图片转出来太花 / 腮红不见了？看这 3 个核心参数</h4>
          </div>
          <ul>
            <li>
              <strong>卡通纯色采样</strong>：动漫、贴纸、小挂件必开！自动滤掉黑线周围的脏灰边、把大片毛发/衣服拉成平整纯色，并清理孤立杂点。只有转写实真人照片时才关闭。
            </li>
            <li>
              <strong>ΔE 相似色合并（治“花花”神器）</strong>：觉得画面杂色多 → 往<strong>右</strong>拖到 <code>7~10</code> 立刻变干净；如果柔粉腮红、裙子浅格纹被并掉了 → 点顶部「<strong>插画渐变</strong>」或把合并往<strong>左</strong>拖到 <code>3~4</code>。
            </li>
            <li>
              <strong>AI 像素风原图黑线变粗？</strong> 直接点转图弹窗最顶部的「<strong>像素1:1还原</strong>」，自动测出原图真实格子数，1 格细线绝不变粗！
            </li>
          </ul>
        </section>

        <!-- Card 2 -->
        <section class="help-card">
          <div class="help-head">
            <span class="help-badge">02</span>
            <h4>大板拼豆不错行：逐行摆豆尺 & 分板拼缝规则</h4>
          </div>
          <ul>
            <li>
              <strong>逐行摆豆高亮尺</strong>：点击画布右下角「<strong>逐行尺</strong>」（或在左侧工具栏开启），其余行自动压暗，只高亮当前行；点 <code>↑ 上一行 / ↓ 下一行</code>（电脑可用方向键）一行行推进，大板数格子绝不串行！
            </li>
            <li>
              <strong>分板导出接缝重叠列/行</strong>：超过 52×52 切分多板时（如 104×104 切 A1/A2/B1/B2），相邻两张图会<strong>自动共享并橙红标出边界那 1 列/行</strong>（例如第 52 列在 A1 最右和 A2 最左都会出现），方便对齐拼接、不丢参考。
            </li>
            <li>
              <strong>手头缺某个色号怎么办？</strong> 在右侧色板点「<strong>标缺货</strong>」点亮缺货色，转图会自动避开；或者在右侧「<strong>耗材清单</strong>」点对应色号旁的「<strong>换色</strong>」，系统按色差推荐前 6 个最相近平替，一键全图替换！
            </li>
          </ul>
        </section>

        <!-- Card 3 -->
        <section class="help-card">
          <div class="help-head">
            <span class="help-badge">03</span>
            <h4>A4 多页打印 PDF（1:1 实寸垫板打印指南）</h4>
          </div>
          <ul>
            <li>
              点击顶栏「<strong>分板/更多</strong>」即可导出 <strong>A4 多页打印 PDF</strong>：第 1 页自带真实烫豆预览图 + <strong>带 <code>☐</code> 勾选框的纸质耗材采购单</strong>，打印出来拿笔边备豆边打勾。
            </li>
            <li>
              <strong>5mm 大豆 1:1 实寸垫板模式</strong>：每格严格按 <code>5.0mm × 5.0mm</code> 排版！打印弹窗里请务必勾选「<strong>实际大小 / 100% 缩放</strong>」（不要选“适合页面”），打印后用直尺量页眉的 <code>5cm 校准尺</code> 正好 5 厘米，即可直接垫在 5mm 透明拼豆板底下照着放豆！
            </li>
          </ul>
        </section>

        <!-- Card 4 -->
        <section class="help-card">
          <div class="help-head">
            <span class="help-badge">04</span>
            <h4>5 大品牌互转、水印署名与手机存图</h4>
          </div>
          <ul>
            <li>
              <strong>5 品牌 × 8 档套装</strong>：顶部（及手机极速版首页）可一键切换 <strong>MARD / COCO / 漫漫 / 盼盼 / 咪小窝</strong> 色号，并锁定 <code>24 / 48 / 72 / 96 / 120 / 144 / 221 / 291色</code> 套装。
            </li>
            <li>
              <strong>自定义水印防盗</strong>：可在左侧「防盗水印与署名」或导出中心填上自己的昵称（如 <code>@你的小红书号</code>），系统会自动记住；导出「无水印交付版」时会自动隐藏水印，不会影响你平时发图设置。
            </li>
            <li>
              <strong>手机 / 微信保存高清图</strong>：导出后会自动弹出预览大图，<strong>直接长按图片 → 保存到相册</strong> 即可原图直存。
            </li>
          </ul>
        </section>
      </div>

      <div class="modal-footer">
        <span class="help-foot-note">所有图纸均在本地浏览器实时生成，不上传隐私图片。</span>
        <button class="studio-btn primary" @click="emit('close')">我知道了，开始做图</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.help-modal {
  width: 680px;
  max-width: 95vw;
  max-height: 90vh;
}

.help-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.help-card {
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--bg-card-soft);
  border: 1px solid var(--border-subtle);
}

.help-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 7px;
}

.help-badge {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  background: var(--accent);
  color: var(--accent-text);
  font-size: 11px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.help-head h4 {
  margin: 0;
  font-size: 13.5px;
  color: var(--text-primary);
}

.help-card ul {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.55;
}

.help-card strong {
  color: var(--text-primary);
}

.help-card code {
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  font-family: 'JetBrains Mono', Consolas, monospace;
  font-size: 11px;
  color: var(--accent);
}

.help-foot-note {
  margin-right: auto;
  font-size: 11.5px;
  color: var(--text-muted);
}

@media (max-width: 560px) {
  .help-foot-note {
    display: none;
  }
}
</style>
