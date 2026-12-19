<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { PRODUCT_BY_KEY, STYLES, productMetrics } from '../shared/studio.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  previewUrl: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  styleKey: { type: String, default: 'woodcut' },
  productKey: { type: String, default: 'postcard' },
  info: { type: Object, default: () => ({}) },
  exporting: { type: String, default: '' },
})
const emit = defineEmits(['close', 'download-pdf', 'download-png'])

const showGuides = ref(true)

const product = computed(() => PRODUCT_BY_KEY[props.productKey] || PRODUCT_BY_KEY.postcard)
const metrics = computed(() => productMetrics(product.value))
const style = computed(() => STYLES.find((item) => item.key === props.styleKey) || STYLES[0])
const ratio = computed(() => metrics.value.printW / metrics.value.printH)
const exportKey = computed(() => `${props.styleKey}:${props.productKey}`)
const pdfBusy = computed(() => props.exporting === `${exportKey.value}:pdf`)
const pngBusy = computed(() => props.exporting === `${exportKey.value}:png`)

// 参考线位置：以出血画面为 100%，成品裁切线向内收 bleed，安全线再向内收 safe
const guideInset = computed(() => {
  const p = product.value
  const m = metrics.value
  const x = (p.bleed / m.printW) * 100
  const y = (p.bleed / m.printH) * 100
  const sx = ((p.bleed + p.safe) / m.printW) * 100
  const sy = ((p.bleed + p.safe) / m.printH) * 100
  return {
    trim: `${y.toFixed(3)}% ${x.toFixed(3)}%`,
    safe: `${sy.toFixed(3)}% ${sx.toFixed(3)}%`,
  }
})

const specRows = computed(() => {
  const p = product.value
  const m = metrics.value
  return [
    ['成品尺寸', `${p.trim.w} × ${p.trim.h} mm`],
    ['四边留边', `${p.bleed} mm`],
    ['安全边距', `${p.safe} mm`],
    ['含留边尺寸', `${m.printW} × ${m.printH} mm`],
    ['像素（300dpi）', `${m.pxW} × ${m.pxH} px`],
    ['裁切标记', '已包含（画面外）'],
    ['画面格式', 'RGB · 300dpi · AI 生成'],
    ['材质建议', p.material],
  ]
})

function onKeydown(event) {
  if (event.key === 'Escape') emit('close')
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      showGuides.value = true
      window.addEventListener('keydown', onKeydown)
      document.body.style.overflow = 'hidden'
    } else {
      window.removeEventListener('keydown', onKeydown)
      document.body.style.overflow = ''
    }
  },
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = ''
})
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="open"
        class="modal-mask"
        role="dialog"
        aria-modal="true"
        :aria-label="`${product.name}印刷稿预览`"
        @click.self="emit('close')"
      >
        <div class="modal-panel">
          <button type="button" class="close-btn" aria-label="关闭预览" @click="emit('close')">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            </svg>
          </button>

          <div class="modal-body">
            <div class="proof-side">
              <div class="proof-head">
                <div>
                  <p class="proof-kicker">印刷稿预览 · {{ style.cn }}</p>
                  <h2>{{ info.key || '老街' }} · {{ product.name }}</h2>
                </div>
                <button
                  type="button"
                  class="guide-toggle"
                  :class="{ on: showGuides }"
                  :aria-pressed="showGuides"
                  @click="showGuides = !showGuides"
                >
                  {{ showGuides ? '隐藏参考线' : '显示参考线' }}
                </button>
              </div>

              <div class="sheet-stage">
                <div class="sheet" :style="{ '--ratio': ratio }">
                  <img v-if="previewUrl" :src="previewUrl" :alt="`${info.key} ${product.name}印刷稿平面预览`" />
                  <div v-if="loading || !previewUrl" class="sheet-loading">
                    <span class="ring" aria-hidden="true"></span>
                    <span>正在准备预览…</span>
                  </div>
                  <template v-if="showGuides && previewUrl">
                    <div class="guide guide-bleed" aria-hidden="true"></div>
                    <div class="guide guide-trim" :style="{ inset: guideInset.trim }" aria-hidden="true"></div>
                    <div class="guide guide-safe" :style="{ inset: guideInset.safe }" aria-hidden="true"></div>
                  </template>
                </div>
              </div>

              <div class="guide-legend" aria-label="参考线图例">
                <span><i class="lg lg-bleed"></i>裁切余量</span>
                <span><i class="lg lg-trim"></i>成品裁切线</span>
                <span><i class="lg lg-safe"></i>安全区（重要内容不越线）</span>
              </div>
              <p class="proof-tip">
                图中是含裁切余量的完整印刷画面；下载 PDF 时会在画面外加裁切标记，裁切后不影响成品。
              </p>
            </div>

            <aside class="proof-info">
              <div class="info-block">
                <h3>产品规格</h3>
                <dl class="spec-list">
                  <div v-for="row in specRows" :key="row[0]">
                    <dt>{{ row[0] }}</dt>
                    <dd>{{ row[1] }}</dd>
                  </div>
                </dl>
              </div>

              <div class="info-block">
                <h3>AI 与印刷标识</h3>
                <p class="info-text">
                  稿面安全区内有「AI 生成图案」文字；PDF 和 PNG 文件里也注明了 AI 生成，PNG 图片标明了 300dpi 分辨率。
                </p>
              </div>

              <div class="proof-actions">
                <button
                  type="button"
                  class="btn-primary"
                  :disabled="pdfBusy || pngBusy || loading"
                  @click="emit('download-pdf')"
                >
                  {{ pdfBusy ? '正在生成 PDF…' : '下载 PDF 印刷稿' }}
                </button>
                <button
                  type="button"
                  class="btn-line"
                  :disabled="pdfBusy || pngBusy || loading"
                  @click="emit('download-png')"
                >
                  {{ pngBusy ? '正在生成 PNG…' : '下载 PNG 图片' }}
                </button>
              </div>
              <p class="info-foot">
                手机端下载大图（帆布袋 {{ metrics.pxW }}×{{ metrics.pxH }}px）需要一点时间，请保持页面在前台。
              </p>
            </aside>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-mask {
  position: fixed;
  inset: 0;
  z-index: 110;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--overlay);
}

.modal-panel {
  position: relative;
  width: min(1120px, 100%);
  max-height: calc(100vh - 48px);
  background: var(--paper-3);
  border: 1px solid var(--modal-border);
  border-radius: 5px;
  box-shadow: 0 40px 80px var(--modal-shadow);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.close-btn {
  position: absolute;
  right: 12px;
  top: 12px;
  z-index: 6;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: var(--ink);
  background: var(--surface);
  border: 1px solid var(--line);
  transition:
    background 0.16s ease,
    color 0.16s ease;
}

.close-btn:hover {
  background: var(--surface);
  color: var(--brick);
}

.modal-body {
  display: grid;
  grid-template-columns: minmax(0, 1.38fr) minmax(0, 0.82fr);
  min-height: 0;
  overflow: auto;
}

.proof-side {
  padding: 22px 26px 20px;
  background: var(--paper-2);
  border-right: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.proof-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding-right: 40px;
}

.proof-kicker {
  font-size: 12px;
  color: var(--muted);
}

.proof-head h2 {
  margin-top: 4px;
  font-size: 20px;
  letter-spacing: 0.03em;
}

.guide-toggle {
  flex-shrink: 0;
  font-size: 11.5px;
  padding: 5px 10px;
  border: 1px solid var(--line-strong);
  border-radius: 2px;
  color: var(--ink-2);
  background: transparent;
  white-space: nowrap;
  margin-top: 2px;
}

.guide-toggle:hover {
  border-color: var(--brick);
  color: var(--brick);
}

.guide-toggle.on {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--on-ink);
}

.sheet-stage {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px 0 12px;
  min-height: 0;
}

/* 关键：宽度由可用高度 × 比例反推，保证整张稿面完整显示、不被裁切 */
.sheet {
  --sheet-max-h: 54vh;
  position: relative;
  width: min(100%, calc(var(--sheet-max-h) * var(--ratio)));
  aspect-ratio: var(--ratio);
  background: var(--artboard-bg);
  border-radius: 2px;
  box-shadow:
    0 20px 36px -20px var(--shadow-strong),
    0 2px 5px var(--shadow);
  overflow: hidden;
  flex-shrink: 0;
}

.sheet img {
  width: 100%;
  height: 100%;
  object-fit: fill;
  display: block;
}

.sheet-loading {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  font-size: 12.5px;
  color: var(--ink-2);
  background: var(--surface-glass);
}

.ring {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 2px solid var(--ring-track);
  border-top-color: var(--brick);
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.guide {
  position: absolute;
  pointer-events: none;
}

.guide-bleed {
  inset: 0;
  border: 1px solid var(--guide-bleed);
}

.guide-trim {
  border: 1.5px dashed var(--guide-trim);
  box-shadow: 0 0 0 1px var(--guide-halo);
}

.guide-safe {
  border: 1.5px dotted var(--guide-safe);
}

.guide-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  font-size: 11px;
  color: var(--ink-2);
  padding-top: 4px;
}

.guide-legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.lg {
  display: inline-block;
  width: 16px;
  height: 10px;
  border: 1px solid transparent;
}

.lg-bleed {
  border-color: var(--guide-bleed);
  background: var(--brick-tint);
}

.lg-trim {
  border: 1.4px dashed var(--guide-trim);
}

.lg-safe {
  border: 1.4px dotted var(--guide-safe);
}

.proof-tip {
  margin-top: 8px;
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--muted);
}

.proof-info {
  padding: 24px 24px 22px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}

.info-block h3 {
  font-family: var(--sans);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
  color: var(--muted);
  margin-bottom: 9px;
}

.spec-list {
  display: flex;
  flex-direction: column;
}

.spec-list > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 14px;
  padding: 7px 0;
  border-bottom: 1px dashed var(--line);
  font-size: 12.5px;
}

.spec-list dt {
  color: var(--muted);
  flex-shrink: 0;
}

.spec-list dd {
  color: var(--ink);
  text-align: right;
  font-variant-numeric: tabular-nums;
  line-height: 1.5;
}

.info-text {
  font-size: 12.5px;
  line-height: 1.8;
  color: var(--ink-2);
}

.proof-actions {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin-top: auto;
}

.btn-primary,
.btn-line {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 42px;
  padding: 0 16px;
  font-size: 13.5px;
  letter-spacing: 0.04em;
  border-radius: 3px;
  transition: all 0.16s ease;
}

.btn-primary {
  background: var(--brick);
  color: var(--on-accent);
  font-weight: 600;
}

.btn-primary:hover:not(:disabled) {
  background: var(--brick-hover);
}

.btn-line {
  border: 1px solid var(--line-strong);
  color: var(--ink);
}

.btn-line:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
}

.btn-primary:disabled,
.btn-line:disabled {
  opacity: 0.45;
}

.info-foot {
  font-size: 11px;
  line-height: 1.65;
  color: var(--muted);
}

.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.18s ease;
}

.modal-enter-active .modal-panel,
.modal-leave-active .modal-panel {
  transition: transform 0.2s ease;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-from .modal-panel,
.modal-leave-to .modal-panel {
  transform: translateY(10px) scale(0.985);
}

@media (max-width: 920px) {
  .modal-mask {
    padding: 0;
    align-items: flex-end;
  }

  .modal-panel {
    width: 100%;
    max-height: 94vh;
    border-radius: 14px 14px 0 0;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
  }

  .modal-body {
    grid-template-columns: 1fr;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }

  .proof-side {
    border-right: 0;
    border-bottom: 1px solid var(--line);
    padding: 16px 16px 14px;
  }

  .proof-head {
    padding-right: 42px;
  }

  .proof-head h2 {
    font-size: 17.5px;
  }

  .sheet-stage {
    padding: 12px 0 10px;
  }

  .sheet {
    --sheet-max-h: 38vh;
    width: min(100%, calc(var(--sheet-max-h) * var(--ratio)));
    max-width: 86vw;
  }

  .guide-legend {
    font-size: 10.5px;
    gap: 4px 12px;
  }

  .proof-info {
    padding: 16px 16px calc(20px + env(safe-area-inset-bottom));
    gap: 14px;
  }

  .proof-actions {
    margin-top: 4px;
  }
}

@media (max-width: 420px) {
  .sheet {
    --sheet-max-h: 34vh;
  }
}
</style>
