<script setup>
import { computed, ref, watch } from 'vue'
import { PRODUCTS, STYLES, outputNames, productMetrics } from '../shared/studio.js'
import ProductMockup from './ProductMockup.vue'

const props = defineProps({
  project: { type: Object, default: null },
  activeStyle: { type: String, default: 'woodcut' },
  previews: { type: Object, default: () => ({}) },
  exporting: { type: String, default: '' },
})
const emit = defineEmits([
  'select-style',
  'open-preview',
  'download-pdf',
  'download-png',
  'go-patterns',
  'go-delivery',
  'go-create',
])

const info = computed(() => props.project?.info || {})
const sets = computed(() => props.project?.sets || [])
const activeSet = computed(() => sets.value.find((set) => set.key === props.activeStyle) || null)
const readyCount = computed(() => sets.value.filter((set) => set.artwork).length)
const hasArt = computed(() => Boolean(activeSet.value?.artwork))

const activeStyleInfo = computed(() => STYLES.find((item) => item.key === props.activeStyle) || STYLES[0])
const metaLine = computed(() => `${activeStyleInfo.value?.cn || ''} · ${activeStyleInfo.value?.desc || ''}`)

const productKey = ref('postcard')
const activeProduct = computed(() => PRODUCTS.find((item) => item.key === productKey.value) || PRODUCTS[0])
const metrics = computed(() => productMetrics(activeProduct.value))
const names = computed(() => outputNames(info.value, props.activeStyle, activeProduct.value.key))

const zoom = ref(1)
const ZOOM_MIN = 0.6
const ZOOM_MAX = 1.6
const zoomText = computed(() => `${Math.round(zoom.value * 100)}%`)

watch(
  () => props.activeStyle,
  () => {
    // 切换套系时保留当前产品选择，仅重置缩放
    zoom.value = 1
  },
)

function thumbOf(styleKey) {
  return sets.value.find((set) => set.key === styleKey)?.artwork || ''
}

function previewOf(key) {
  return props.previews[`${props.activeStyle}:${key}`] || ''
}

function isBusy(key, kind) {
  return props.exporting === `${props.activeStyle}:${key}:${kind}`
}

function busyAny(key) {
  return isBusy(key, 'pdf') || isBusy(key, 'png')
}

function altOf(product) {
  return `${info.value.key || '老街'}·${metaLine.value} 套用在${product.name}上的样机示意`
}

function stepZoom(delta) {
  const next = Math.round((zoom.value + delta) * 10) / 10
  zoom.value = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next))
}

function resetZoom() {
  zoom.value = 1
}

function pickProduct(key) {
  productKey.value = key
}
</script>

<template>
  <section class="products-view">
    <div v-if="!project || !readyCount" class="empty-panel">
      <span class="empty-no" aria-hidden="true">03</span>
      <h2>还没有可套用的图案</h2>
      <p>先选一条老街并生成图案，再回来预览三款产品。</p>
      <div class="empty-actions">
        <button type="button" class="btn-primary" @click="emit('go-create')">去选主题</button>
        <button v-if="project" type="button" class="btn-line" @click="emit('go-patterns')">回设计工作台</button>
      </div>
    </div>

    <template v-else>
      <div class="studio-shell">
        <header class="studio-bar">
          <div class="bar-left">
            <span class="bar-kicker">产品样机</span>
            <div class="bar-title">
              <h1>预览与下载印刷稿</h1>
              <span v-if="hasArt" class="bar-meta">《{{ info.key }}》{{ metaLine }}</span>
              <span v-else class="bar-meta warn-text">这套图案还没生成，请在左侧切换其他风格</span>
            </div>
          </div>
          <div class="bar-right">
            <button type="button" class="btn-line" @click="emit('go-patterns')">回设计工作台</button>
            <button type="button" class="btn-primary" :disabled="!readyCount" @click="emit('go-delivery')">
              去交付文件
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M2.5 8h10M8.5 3.5 13 8l-4.5 4.5"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
          </div>
        </header>

        <div class="studio-grid">
          <!-- 左栏：套系 + 产品 -->
          <aside class="studio-rail" aria-label="风格与产品选择">
            <div class="rail-block">
              <h2 class="rail-title">图案风格</h2>
              <div class="style-list">
                <button
                  v-for="style in STYLES"
                  :key="style.key"
                  type="button"
                  class="style-item"
                  :class="{ active: activeStyle === style.key, empty: !thumbOf(style.key) }"
                  :disabled="!thumbOf(style.key)"
                  :aria-pressed="activeStyle === style.key"
                  @click="emit('select-style', style.key)"
                >
                  <span class="style-thumb">
                    <img v-if="thumbOf(style.key)" :src="thumbOf(style.key)" :alt="`${style.cn}缩略图`" />
                    <i v-else :style="{ background: style.palette.bg }"></i>
                  </span>
                  <span class="style-text">
                    <strong>{{ style.cn }}</strong>
                    <em>{{ style.desc }}</em>
                  </span>
                  <span v-if="activeStyle === style.key" class="style-mark" aria-hidden="true"></span>
                </button>
              </div>
            </div>

            <div class="rail-block">
              <h2 class="rail-title">三款产品</h2>
              <div class="prod-list">
                <button
                  v-for="product in PRODUCTS"
                  :key="product.key"
                  type="button"
                  class="prod-item"
                  :class="{ active: productKey === product.key }"
                  :aria-pressed="productKey === product.key"
                  @click="pickProduct(product.key)"
                >
                  <span class="prod-text">
                    <strong>{{ product.name }}</strong>
                    <em
                      >{{ product.trim.w }} × {{ product.trim.h }} mm ·
                      {{ product.key === 'tote' ? '竖版' : '横版' }}</em
                    >
                  </span>
                  <span class="prod-swatch" :class="`sw-${product.key}`" aria-hidden="true"></span>
                </button>
              </div>
            </div>

            <div class="rail-foot">
              <button type="button" class="rail-link" @click="emit('go-patterns')">去调整设计 →</button>
            </div>
          </aside>

          <!-- 中间：大样机画布 -->
          <div class="studio-stage">
            <template v-if="hasArt">
              <div class="stage-toolbar">
                <div class="product-tabs" role="tablist" aria-label="选择产品">
                  <button
                    v-for="product in PRODUCTS"
                    :key="product.key"
                    type="button"
                    role="tab"
                    class="ptab"
                    :class="{ active: productKey === product.key }"
                    :aria-selected="productKey === product.key"
                    @click="pickProduct(product.key)"
                  >
                    {{ product.name }}
                  </button>
                </div>
                <div class="zoom-ctl" role="group" aria-label="缩放样机">
                  <button type="button" :disabled="zoom <= ZOOM_MIN" aria-label="缩小" @click="stepZoom(-0.1)">
                    −
                  </button>
                  <button type="button" class="zoom-val" title="点击恢复 100%" @click="resetZoom">
                    {{ zoomText }}
                  </button>
                  <button type="button" :disabled="zoom >= ZOOM_MAX" aria-label="放大" @click="stepZoom(0.1)">+</button>
                </div>
              </div>

              <div class="stage-frame">
                <div class="stage-canvas">
                  <div class="canvas-holder" :style="{ transform: `scale(${zoom})` }">
                    <div class="mockup-box">
                      <ProductMockup
                        :product-key="activeProduct.key"
                        :image-url="previewOf(activeProduct.key)"
                        :alt="altOf(activeProduct)"
                      />
                    </div>
                    <div v-if="!previewOf(activeProduct.key)" class="media-mask">
                      <span class="ring" aria-hidden="true"></span>
                      <span>正在生成样机…</span>
                    </div>
                  </div>
                </div>
                <div class="stage-foot">
                  <span class="foot-tag">样机示意</span>
                  <span>{{ altOf(activeProduct) }}</span>
                </div>
              </div>
            </template>

            <div v-else class="stage-empty">
              <span class="empty-no" aria-hidden="true">03</span>
              <h2>这一套还没有图案</h2>
              <p>在左侧切换到已生成的风格，或回到设计工作台重新生成。</p>
              <button type="button" class="btn-primary" @click="emit('go-patterns')">回设计工作台</button>
            </div>
          </div>

          <!-- 右栏：规格与导出检查器 -->
          <aside class="studio-inspector" aria-label="产品规格与下载">
            <div class="insp-head">
              <div>
                <span class="insp-kicker">规格与下载</span>
                <h2>{{ activeProduct.name }}</h2>
              </div>
              <span class="fmt-tag">{{ activeProduct.key === 'tote' ? '竖版' : '横版' }}</span>
            </div>
            <p class="insp-desc">{{ activeProduct.material }}</p>

            <section class="insp-section">
              <h3>产品规格</h3>
              <dl class="spec-grid">
                <div>
                  <dt>成品尺寸</dt>
                  <dd>{{ activeProduct.trim.w }} × {{ activeProduct.trim.h }} mm</dd>
                </div>
                <div>
                  <dt>四边留边</dt>
                  <dd>{{ activeProduct.bleed }} mm</dd>
                </div>
                <div>
                  <dt>安全边距</dt>
                  <dd>{{ activeProduct.safe }} mm</dd>
                </div>
                <div>
                  <dt>含留边尺寸</dt>
                  <dd>{{ metrics.printW }} × {{ metrics.printH }} mm</dd>
                </div>
                <div>
                  <dt>清晰度（300dpi）</dt>
                  <dd>{{ metrics.pxW }} × {{ metrics.pxH }} px</dd>
                </div>
                <div>
                  <dt>裁切标记</dt>
                  <dd>已包含（画面外）</dd>
                </div>
              </dl>
            </section>

            <section class="insp-section">
              <h3>将下载的文件</h3>
              <div class="file-list">
                <div class="file-row">
                  <span class="file-kind">PDF</span>
                  <code>{{ names.pdf }}</code>
                </div>
                <div class="file-row">
                  <span class="file-kind">PNG</span>
                  <code>{{ names.png }}</code>
                </div>
              </div>
            </section>

            <section class="insp-section">
              <h3>下载</h3>
              <div class="export-actions">
                <button
                  type="button"
                  class="btn-ink wide"
                  :disabled="!hasArt || !previewOf(activeProduct.key)"
                  @click="emit('open-preview', activeProduct.key)"
                >
                  预览印刷稿
                </button>
                <button
                  type="button"
                  class="btn-primary wide"
                  :disabled="!hasArt || busyAny(activeProduct.key)"
                  @click="emit('download-pdf', activeProduct.key)"
                >
                  {{ isBusy(activeProduct.key, 'pdf') ? '正在生成 PDF…' : '下载 PDF 印刷稿' }}
                </button>
                <button
                  type="button"
                  class="btn-line wide"
                  :disabled="!hasArt || busyAny(activeProduct.key)"
                  @click="emit('download-png', activeProduct.key)"
                >
                  {{ isBusy(activeProduct.key, 'png') ? '正在生成 PNG…' : '下载 PNG 图片' }}
                </button>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.products-view {
  width: 100%;
}

.studio-shell {
  width: 100%;
  max-width: 1560px;
  margin: 0 auto;
  padding: 20px 28px 72px;
}

.empty-panel {
  max-width: 540px;
  margin: 60px auto;
  padding: 44px 32px;
  text-align: center;
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 4px;
}

.empty-no {
  display: inline-block;
  font-family: var(--serif);
  font-size: 13px;
  letter-spacing: 0.14em;
  color: var(--brick);
  border: 1px solid var(--brick-line);
  border-radius: 2px;
  padding: 2px 8px;
  margin-bottom: 14px;
}

.empty-panel h2 {
  font-size: 19px;
}

.empty-panel p {
  margin: 10px auto 22px;
  max-width: 32em;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--muted);
}

.empty-actions {
  display: flex;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
}

/* 顶部工具条 */
.studio-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 12px 16px;
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 4px;
}

.bar-left {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.bar-kicker {
  flex-shrink: 0;
  font-size: 11px;
  letter-spacing: 0.12em;
  color: var(--brick);
  border: 1px solid var(--brick-line);
  border-radius: 2px;
  padding: 3px 8px;
  background: var(--brick-tint);
}

.bar-title {
  display: flex;
  align-items: baseline;
  gap: 12px;
  flex-wrap: wrap;
  min-width: 0;
}

.bar-title h1 {
  font-size: 20px;
  letter-spacing: 0.01em;
  white-space: nowrap;
}

.bar-meta {
  font-size: 12px;
  color: var(--muted);
  line-height: 1.5;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bar-meta.warn-text {
  color: var(--brick);
}

.bar-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.btn-primary,
.btn-line,
.btn-ink {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 38px;
  padding: 0 15px;
  font-size: 13px;
  letter-spacing: 0.03em;
  border-radius: 3px;
  transition: all 0.16s ease;
  white-space: nowrap;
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
  background: transparent;
}

.btn-line:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
}

.btn-ink {
  background: var(--ink);
  color: var(--on-ink);
}

.btn-ink:hover:not(:disabled) {
  background: var(--indigo);
}

.btn-primary:disabled,
.btn-line:disabled,
.btn-ink:disabled {
  opacity: 0.42;
  box-shadow: none;
  transform: none;
}

/* 三栏工作台 */
.studio-grid {
  margin-top: 14px;
  display: grid;
  grid-template-columns: 236px minmax(0, 1fr) 328px;
  gap: 14px;
  align-items: start;
}

.studio-rail,
.studio-inspector {
  position: sticky;
  top: 78px;
  max-height: calc(100vh - 94px);
  overflow-y: auto;
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 4px;
}

.studio-rail {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.rail-block {
  min-width: 0;
}

.rail-title {
  font-family: var(--sans);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.12em;
  color: var(--muted);
  margin-bottom: 8px;
}

.style-list,
.prod-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.style-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 8px;
  text-align: left;
  border: 1px solid var(--line);
  border-radius: 3px;
  background: var(--paper);
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease;
  min-width: 0;
}

.style-item:hover:not(:disabled) {
  border-color: var(--line-strong);
}

.style-item.active {
  border-color: var(--brick);
  box-shadow: inset 3px 0 0 var(--brick);
  background: var(--surface);
}

.style-item.empty,
.style-item:disabled {
  opacity: 0.45;
}

.style-thumb {
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  border-radius: 2px;
  overflow: hidden;
  border: 1px solid var(--line);
  background: var(--paper-2);
}

.style-thumb img,
.style-thumb i {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.style-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.3;
}

.style-text strong {
  font-family: var(--serif);
  font-size: 13.5px;
  color: var(--ink);
}

.style-text em {
  font-style: normal;
  font-size: 11px;
  color: var(--muted);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.style-mark {
  position: absolute;
  right: 8px;
  top: 8px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--brick);
}

.prod-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 10px;
  text-align: left;
  border: 1px solid var(--line);
  border-radius: 3px;
  background: var(--paper);
  transition:
    border-color 0.16s ease,
    background 0.16s ease;
}

.prod-item:hover {
  border-color: var(--line-strong);
}

.prod-item.active {
  border-color: var(--brick);
  background: var(--surface);
  box-shadow: inset 3px 0 0 var(--brick);
}

.prod-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.3;
}

.prod-text strong {
  font-family: var(--serif);
  font-size: 13.5px;
  color: var(--ink);
}

.prod-text em {
  font-style: normal;
  font-size: 11px;
  color: var(--muted);
  margin-top: 2px;
  font-variant-numeric: tabular-nums;
}

.prod-swatch {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  border-radius: 2px;
  border: 1px solid var(--line);
  background: var(--paper-2);
}

.sw-postcard {
  background: linear-gradient(135deg, #efe2c6 0 55%, #b4472f 55% 100%);
}

.sw-tote {
  background: repeating-linear-gradient(45deg, #e6dcc6 0 4px, #d6c9ae 4px 8px);
}

.sw-magnet {
  background: radial-gradient(circle at 30% 30%, #f3ebd8, #c79743);
}

.rail-foot {
  border-top: 1px dashed var(--line);
  padding-top: 12px;
}

.rail-foot p {
  font-size: 11.5px;
  line-height: 1.75;
  color: var(--muted);
}

.rail-link {
  margin-top: 8px;
  font-size: 12px;
  color: var(--brick);
  text-decoration: underline;
  text-underline-offset: 3px;
  text-align: left;
}

/* 中间画布 */
.studio-stage {
  min-width: 0;
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 4px;
  overflow: hidden;
}

.stage-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--line);
  background: var(--paper-3);
}

.product-tabs {
  display: flex;
  gap: 4px;
  padding: 3px;
  background: var(--paper-2);
  border: 1px solid var(--line);
  border-radius: 3px;
}

.ptab {
  height: 30px;
  padding: 0 13px;
  font-size: 12.5px;
  color: var(--ink-2);
  border-radius: 2px;
  transition:
    background 0.16s ease,
    color 0.16s ease;
  white-space: nowrap;
}

.ptab:hover {
  color: var(--ink);
}

.ptab.active {
  background: var(--paper-3);
  color: var(--brick);
  font-weight: 600;
  box-shadow: 0 1px 3px var(--shadow);
}

.zoom-ctl {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--line-strong);
  border-radius: 3px;
  overflow: hidden;
  background: var(--paper-3);
  flex-shrink: 0;
}

.zoom-ctl button {
  height: 30px;
  min-width: 30px;
  padding: 0 7px;
  font-size: 14px;
  color: var(--ink-2);
  transition:
    background 0.14s ease,
    color 0.14s ease;
}

.zoom-ctl button:hover:not(:disabled) {
  background: var(--paper-2);
  color: var(--ink);
}

.zoom-ctl button:disabled {
  opacity: 0.35;
}

.zoom-ctl .zoom-val {
  min-width: 52px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  border-left: 1px solid var(--line);
  border-right: 1px solid var(--line);
}

.stage-frame {
  padding: 14px;
}

.stage-canvas {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 420px;
  max-height: 640px;
  padding: 26px;
  border: 1px solid var(--line);
  border-radius: 3px;
  background-color: var(--paper-2);
  background-image: radial-gradient(var(--dot-grid) 1px, transparent 1px);
  background-size: 18px 18px;
  overflow: auto;
}

.canvas-holder {
  position: relative;
  width: min(100%, 560px);
  transform-origin: center center;
  transition: transform 0.18s ease;
}

.mockup-box {
  border: 1px solid var(--line);
  border-radius: 4px;
  overflow: hidden;
  box-shadow: 0 18px 40px -22px var(--shadow-strong);
  background: var(--mockup-bg);
}

.media-mask {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: var(--surface-glass);
  border-radius: 4px;
  font-size: 12.5px;
  color: var(--ink-2);
  z-index: 4;
}

.ring {
  width: 24px;
  height: 24px;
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

.stage-foot {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-top: 10px;
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--muted);
}

.foot-tag {
  flex-shrink: 0;
  font-size: 10.5px;
  letter-spacing: 0.06em;
  color: var(--ink-2);
  border: 1px solid var(--line);
  border-radius: 2px;
  padding: 1px 6px;
  background: var(--paper);
}

.stage-empty {
  padding: 60px 24px;
  text-align: center;
}

.stage-empty h2 {
  font-size: 18px;
}

.stage-empty p {
  margin: 8px auto 18px;
  max-width: 30em;
  font-size: 13px;
  line-height: 1.8;
  color: var(--muted);
}

/* 右栏检查器 */
.studio-inspector {
  padding: 16px;
}

.insp-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}

.insp-kicker {
  display: block;
  font-size: 11px;
  letter-spacing: 0.12em;
  color: var(--muted);
  margin-bottom: 3px;
}

.insp-head h2 {
  font-size: 18px;
  letter-spacing: 0.02em;
}

.fmt-tag {
  font-size: 11px;
  color: var(--ink-2);
  border: 1px solid var(--line);
  background: var(--paper);
  padding: 3px 8px;
  border-radius: 2px;
  white-space: nowrap;
  margin-top: 2px;
  flex-shrink: 0;
}

.insp-desc {
  margin-top: 9px;
  font-size: 12.3px;
  line-height: 1.7;
  color: var(--muted);
}

.insp-section {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px dashed var(--line);
}

.insp-section h3 {
  font-family: var(--sans);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.1em;
  color: var(--ink-2);
  margin-bottom: 9px;
}

.spec-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1px;
  background: var(--line);
  border: 1px solid var(--line);
  border-radius: 3px;
  overflow: hidden;
}

.spec-grid > div {
  background: var(--paper);
  padding: 7px 10px;
  min-width: 0;
}

.spec-grid dt {
  font-size: 10px;
  letter-spacing: 0.08em;
  color: var(--muted);
}

.spec-grid dd {
  font-size: 12px;
  color: var(--ink);
  margin-top: 2px;
  font-variant-numeric: tabular-nums;
  line-height: 1.45;
  word-break: break-word;
}

.file-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.file-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 7px 9px;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 3px;
}

.file-kind {
  flex-shrink: 0;
  font-size: 10px;
  letter-spacing: 0.08em;
  color: var(--on-ink);
  background: var(--ink-2);
  border-radius: 2px;
  padding: 1px 5px;
  margin-top: 1px;
}

.file-row code {
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  font-size: 10.5px;
  line-height: 1.55;
  color: var(--ink-2);
  word-break: break-all;
}

.export-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.export-actions .wide {
  width: 100%;
  height: 38px;
  font-size: 12.5px;
}

/* 响应式 */
@media (max-width: 1240px) {
  .studio-grid {
    grid-template-columns: 212px minmax(0, 1fr) 300px;
  }
}

@media (max-width: 1080px) {
  .studio-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .studio-rail,
  .studio-inspector {
    position: static;
    max-height: none;
    overflow: visible;
  }

  .studio-rail {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 14px;
  }

  .rail-block {
    flex: 1 1 260px;
  }

  .style-list,
  .prod-list {
    flex-direction: row;
    overflow-x: auto;
    padding-bottom: 2px;
  }

  .style-item,
  .prod-item {
    flex: 0 0 auto;
    min-width: 150px;
  }

  .rail-foot {
    flex: 1 1 100%;
    border-top: 0;
    padding-top: 0;
  }
}

@media (max-width: 860px) {
  .studio-shell {
    padding: 12px 14px 96px;
  }

  .studio-bar {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
    padding: 12px;
  }

  .bar-left {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }

  .bar-title h1 {
    font-size: 18px;
  }

  .bar-meta {
    white-space: normal;
  }

  .bar-right {
    width: 100%;
  }

  .bar-right .btn-primary,
  .bar-right .btn-line {
    flex: 1;
    height: 38px;
  }

  .stage-canvas {
    min-height: 280px;
    padding: 14px;
  }

  .stage-toolbar {
    flex-wrap: wrap;
    padding: 8px 10px;
  }

  .ptab {
    padding: 0 10px;
    font-size: 12px;
  }

  .stage-foot {
    flex-direction: column;
    gap: 4px;
  }
}

/* ============ 江城印谱 · 产品样机页 ============ */
.studio-shell {
  padding-top: 20px;
}

.studio-bar {
  background:
    linear-gradient(180deg, rgba(255, 252, 244, 0.45), transparent 80%),
    var(--paper-3);
  border: 1px solid var(--line-strong);
  border-top: 3px solid var(--ink);
  border-radius: 0;
  box-shadow: 5px 5px 0 rgba(23, 38, 43, 0.055);
}

.bar-kicker {
  border: 1px solid var(--brick);
  border-radius: 0;
  background: var(--brick);
  color: var(--on-accent);
  font-family: var(--serif);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.14em;
  padding: 4px 9px;
}

.bar-title h1 {
  font-size: 22px;
  font-weight: 900;
  letter-spacing: 0.06em;
}

.bar-meta {
  font-family: var(--serif);
  letter-spacing: 0.03em;
}

.btn-primary,
.btn-line,
.btn-ink {
  border-radius: 0;
  font-family: var(--serif);
  font-weight: 700;
  letter-spacing: 0.05em;
  border: 1px solid var(--line-strong);
}

.btn-primary {
  border-color: var(--ink);
  box-shadow: 3px 3px 0 var(--ink);
  transition:
    transform 0.16s ease,
    box-shadow 0.16s ease,
    background 0.16s ease;
}

.btn-primary:hover:not(:disabled) {
  transform: translate(-1px, -1px);
  box-shadow: 4px 4px 0 var(--ink);
}

.btn-line {
  background: transparent;
}

.btn-line:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
  background: var(--brick-tint);
}

.btn-ink {
  background: var(--ink);
  color: var(--on-ink);
  border-color: var(--ink);
}

.btn-ink:hover:not(:disabled) {
  background: var(--indigo);
  border-color: var(--indigo);
}

.studio-rail,
.studio-inspector {
  background:
    linear-gradient(180deg, rgba(255, 252, 244, 0.35), transparent 140px),
    var(--paper-3);
  border: 1px solid var(--line-strong);
  border-top: 3px solid var(--ink);
  border-radius: 0;
  box-shadow: 5px 5px 0 rgba(23, 38, 43, 0.055);
}

.studio-inspector {
  border-top-color: var(--brick);
}

.rail-title {
  font-family: var(--serif);
  font-weight: 900;
  letter-spacing: 0.07em;
}

.style-item {
  border-radius: 0;
  border: 1px solid var(--line);
  background: var(--paper);
  box-shadow: 2px 2px 0 rgba(23, 38, 43, 0.06);
  transition:
    transform 0.16s ease,
    box-shadow 0.16s ease,
    border-color 0.16s ease;
}

.style-item:hover:not(:disabled) {
  border-color: var(--ink);
  transform: translate(-1px, -1px);
  box-shadow: 4px 4px 0 rgba(23, 38, 43, 0.14);
}

.style-item.active {
  border-color: var(--brick);
  background: var(--paper-3);
  box-shadow: 4px 4px 0 var(--brick);
  transform: translate(-1px, -1px);
}

.style-thumb {
  border-radius: 0;
  border: 1px solid var(--ink);
}

.prod-item {
  border-radius: 0;
  border: 1px solid var(--line);
  background: var(--paper);
}

.prod-item:hover {
  border-color: var(--ink);
}

.prod-item.active {
  border-color: var(--brick);
  background: var(--brick-tint);
  box-shadow: 2px 2px 0 var(--brick);
}

.prod-text strong {
  font-family: var(--serif);
  letter-spacing: 0.04em;
}

.stage-toolbar {
  border: 1px solid var(--line-strong);
  border-radius: 0;
  background: var(--paper-3);
}

.ptab {
  border-radius: 0;
  font-family: var(--serif);
  font-weight: 700;
  letter-spacing: 0.04em;
}

.ptab.active {
  background: var(--ink);
  color: var(--on-ink);
}

.zoom-ctl {
  border-radius: 0;
  border-color: var(--line-strong);
  background: var(--paper);
}

.stage-frame {
  border: 1px solid var(--line-strong);
  border-radius: 0;
  background:
    radial-gradient(circle at 50% 42%, rgba(255, 252, 244, 0.55), transparent 58%),
    repeating-linear-gradient(0deg, transparent 0 39px, rgba(23, 38, 43, 0.04) 39px 40px),
    repeating-linear-gradient(90deg, transparent 0 39px, rgba(23, 38, 43, 0.04) 39px 40px),
    var(--stage-bg);
  box-shadow: 5px 5px 0 rgba(23, 38, 43, 0.055);
}

.stage-foot {
  font-family: var(--serif);
  letter-spacing: 0.03em;
}

.foot-tag {
  border-radius: 0;
  font-family: var(--serif);
  letter-spacing: 0.1em;
}

.insp-kicker {
  font-family: var(--label);
  font-size: 9.5px;
  letter-spacing: 0.2em;
  color: var(--brick);
}

.insp-head h2 {
  font-size: 23px;
  font-weight: 900;
  letter-spacing: 0.06em;
}

.fmt-tag {
  border-radius: 0;
  border-color: var(--line-strong);
  font-family: var(--serif);
  letter-spacing: 0.06em;
}

.insp-desc {
  font-family: var(--serif);
}

.spec-grid {
  border-color: var(--line-strong);
  border-radius: 0;
}

.spec-grid > div {
  border-color: var(--line);
}

.spec-grid dt {
  font-family: var(--serif);
}

.spec-grid dd {
  font-family: var(--serif);
  font-weight: 700;
}

.file-row {
  border-radius: 0;
  border-color: var(--line);
  background: var(--paper);
}

.file-row code {
  font-family: 'Consolas', 'Courier New', monospace;
}

.file-kind {
  border-radius: 0;
  background: var(--ink);
  color: var(--on-ink);
  font-family: var(--label);
  letter-spacing: 0.06em;
}

.export-actions .wide {
  border-radius: 0;
}

@media (max-width: 720px) {
  .studio-shell {
    padding-top: 12px;
  }

  .bar-title h1 {
    font-size: 19px;
  }
}
</style>
