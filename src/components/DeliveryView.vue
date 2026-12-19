<script setup>
import { computed } from 'vue'
import { PRODUCTS, STYLES, outputNames, productMetrics } from '../shared/studio.js'

const props = defineProps({
  project: { type: Object, default: null },
  packaging: {
    type: Object,
    default: () => ({ active: false, percent: 0, label: '', done: 0, total: 0 }),
  },
  exporting: { type: String, default: '' },
  preflight: {
    type: Object,
    default: () => ({
      running: false,
      percent: 0,
      label: '',
      done: 0,
      total: 0,
      report: null,
      stale: false,
    }),
  },
})
const emit = defineEmits([
  'download-package',
  'download-csv',
  'download-notes',
  'run-preflight',
  'download-preflight',
  'go-products',
  'go-patterns',
  'go-create',
])

const info = computed(() => props.project?.info || {})
const sets = computed(() => props.project?.sets || [])
const doneSets = computed(() =>
  STYLES.map((style) => sets.value.find((set) => set.key === style.key)).filter((set) => set?.artwork),
)
const readyCount = computed(() => doneSets.value.length)
const allDone = computed(() => readyCount.value === 3)

const pdfFiles = computed(() => {
  const list = []
  for (const style of STYLES) {
    const set = sets.value.find((item) => item.key === style.key)
    if (!set?.artwork) continue
    for (const product of PRODUCTS) {
      const names = outputNames(info.value, style.key, product.key)
      list.push({
        key: `${style.key}:${product.key}`,
        style,
        product,
        pdf: names.pdf,
        png: names.png,
        pattern: names.pattern,
        size: `${productMetrics(product).pxW}×${productMetrics(product).pxH}px`,
      })
    }
  }
  return list
})

const patternFiles = computed(() =>
  STYLES.map((style) => {
    const set = sets.value.find((item) => item.key === style.key)
    if (!set?.artwork) return null
    return { style, name: outputNames(info.value, style.key, 'postcard').pattern }
  }).filter(Boolean),
)

const isZipBusy = computed(() => props.packaging.active)
const pfReport = computed(() => props.preflight?.report || null)
const pfStale = computed(() => Boolean(pfReport.value) && Boolean(props.preflight?.stale))
const pfBusy = computed(() => Boolean(props.preflight?.running) || isZipBusy.value)
const pfStatus = computed(() => {
  const pf = props.preflight || {}
  const report = pf.report
  if (pf.running) return { tone: 'busy', text: `正在检查 · ${pf.percent || 0}%` }
  if (report && pf.stale) return { tone: 'bad', text: '需重新检查' }
  if (report) {
    return report.passed
      ? { tone: 'ok', text: `全部通过 · ${report.passedCount}/${report.total}` }
      : { tone: 'bad', text: `有未通过项 · ${report.passedCount}/${report.total}` }
  }
  return { tone: 'idle', text: '尚未检查' }
})

function formatPreflightTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function csvBusy() {
  return props.exporting === 'csv'
}

function notesBusy() {
  return props.exporting === 'notes'
}
</script>

<template>
  <section class="delivery-view">
    <div v-if="!project" class="empty-panel">
      <h2>还没有可交付的文件</h2>
      <p>先选主题并生成图案，再把印刷稿、图案原图、来源表和设计说明一起打包下载。</p>
      <button type="button" class="btn-primary" @click="emit('go-create')">去选主题</button>
    </div>

    <template v-else>
      <header class="page-head">
        <div>
          <h1>交付文件与下载</h1>
          <p class="head-sub">《{{ info.key }}》 · 已完成 {{ readyCount }} / 3 套 · AI 生成图案</p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn-line" @click="emit('go-patterns')">回设计工作台</button>
          <button type="button" class="btn-line" @click="emit('go-products')">回产品样机</button>
        </div>
      </header>

      <section class="handoff">
        <div class="handoff-copy">
          <p class="handoff-kicker">整套文件包（ZIP）</p>
          <h2>9 份印刷 PDF · 3 张图案原图 · 来源表 · 设计说明 · 检查单</h2>
          <p class="handoff-text">三套风格 × 三款产品，已完成印前检查后打包会附带检查单。</p>
          <div v-if="!allDone" class="handoff-warn">目前只有 {{ readyCount }} / 3 套图案完成，请先补齐再打包。</div>
          <div v-if="allDone && pfStale" class="handoff-warn">图案改过了，请重新检查后再打包。</div>
          <div v-else-if="allDone && !pfReport" class="handoff-warn info">还没做印前检查，直接打包不会附检查单。</div>

          <div v-if="packaging.active" class="pack-progress" role="status" aria-live="polite">
            <div class="pp-top">
              <span>{{ packaging.label || '正在打包…' }}</span>
              <strong>{{ packaging.percent }}%</strong>
            </div>
            <div class="pp-track"><i :style="{ width: `${packaging.percent}%` }"></i></div>
          </div>

          <div class="handoff-actions">
            <button type="button" class="zip-btn" :disabled="!allDone || isZipBusy" @click="emit('download-package')">
              <svg width="17" height="17" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M8 2v8m0 0L4.8 6.8M8 10l3.2-3.2M2.5 12.5h11"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              <span>{{ isZipBusy ? `正在打包 ${packaging.percent}%` : '打包下载整套文件' }}</span>
            </button>
            <button type="button" class="ghost-btn" :disabled="csvBusy()" @click="emit('download-csv')">
              {{ csvBusy() ? '正在导出…' : '单独下载素材来源表' }}
            </button>
            <button type="button" class="ghost-btn" :disabled="notesBusy()" @click="emit('download-notes')">
              {{ notesBusy() ? '正在导出…' : '单独下载设计说明' }}
            </button>
          </div>
        </div>
        <div class="handoff-side" aria-hidden="true">
          <dl>
            <div>
              <dt>项目主题</dt>
              <dd>{{ info.key }}</dd>
            </div>
            <div>
              <dt>图案风格</dt>
              <dd>木刻 / 花砖 / 招贴</dd>
            </div>
            <div>
              <dt>三款产品</dt>
              <dd>明信片 / 帆布袋 / 冰箱贴</dd>
            </div>
            <div>
              <dt>清晰度</dt>
              <dd>300dpi</dd>
            </div>
            <div>
              <dt>生成方式</dt>
              <dd>AI 生成</dd>
            </div>
            <div>
              <dt>印前检查</dt>
              <dd>{{ pfStatus.text }}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section class="deliver-block preflight-block">
        <div class="db-head pf-head">
          <div>
            <h2>印前检查</h2>
            <p>检查 9 份 PDF 与对应 PNG 的清晰度、尺寸、留边和「AI 生成」标识，并生成检查单。</p>
          </div>
          <div class="pf-actions">
            <button type="button" class="btn-primary" :disabled="!allDone || pfBusy" @click="emit('run-preflight')">
              {{ preflight?.running ? `正在检查 ${preflight.percent || 0}%` : '开始检查' }}
            </button>
            <button
              type="button"
              class="btn-line"
              :disabled="pfBusy || !pfReport || pfStale"
              @click="emit('download-preflight')"
            >
              下载检查单
            </button>
          </div>
        </div>

        <div v-if="!allDone" class="pf-note">
          三套图案都完成后，才能检查全部 9 份稿件；当前已完成 {{ readyCount }} / 3 套。
        </div>

        <div v-else-if="preflight?.running" class="pf-running" role="status" aria-live="polite">
          <div class="pp-top">
            <span>{{ preflight.label || '正在准备检查…' }}</span>
            <strong>{{ preflight.percent || 0 }}%</strong>
          </div>
          <div class="pp-track"><i :style="{ width: `${preflight.percent || 0}%` }"></i></div>
          <p class="pf-run-hint">正在逐份检查，请保持页面在前台。</p>
        </div>

        <div v-else-if="!pfReport" class="pf-idle">
          <strong>还没有做印前检查</strong>
          <span>点击「开始检查」核对 9 份 PDF 和 9 份 PNG，通过后可下载检查单。</span>
        </div>

        <template v-else>
          <div class="pf-summary" :class="{ bad: pfStale || !pfReport.passed, stale: pfStale }">
            <div class="pf-summary-main">
              <strong v-if="pfStale">图案改过了，之前的检查结果已失效</strong>
              <strong v-else-if="pfReport.passed"
                >全部通过 · {{ pfReport.passedCount }} / {{ pfReport.total }} 份文件可按原尺寸直接打样</strong
              >
              <strong v-else>有未通过项 · {{ pfReport.passedCount }} / {{ pfReport.total }} 份通过</strong>
              <span v-if="pfStale">图案已修改，请重新检查。</span>
              <span v-else-if="pfReport.passed"
                >检查时间 {{ formatPreflightTime(pfReport.generatedAt) }} · 打印请选择「实际大小」</span
              >
              <span v-else>请查看未通过项，重新生成后再检查。</span>
            </div>
          </div>

          <div class="pf-table-wrap">
            <table class="pf-table">
              <thead>
                <tr>
                  <th>稿件</th>
                  <th>画面清晰度</th>
                  <th>PDF 尺寸与留边</th>
                  <th>PDF 的 AI 标识</th>
                  <th>PNG 尺寸</th>
                  <th>PNG 清晰度标记</th>
                  <th>结果</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in pfReport.rows" :key="row.key" :class="{ fail: !row.pass, dim: pfStale }">
                  <td class="pf-file">
                    <strong>{{ row.styleCn }} · {{ row.productName }}</strong>
                  </td>
                  <td v-for="check in row.checks" :key="check.key" :class="check.pass ? 'pf-ok' : 'pf-bad'">
                    <strong>{{ check.pass ? '通过' : '未通过' }}</strong>
                  </td>
                  <td class="pf-result" :class="row.pass ? 'ok' : 'bad'">{{ row.pass ? '通过' : '未通过' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="table-foot">说明：检查基于当前图案实际导出的文件，改动图案后需重新检查。</p>
        </template>
      </section>

      <section class="deliver-block">
        <div class="db-head">
          <div>
            <h2>文件清单</h2>
            <p>共 {{ pdfFiles.length }} 份 PDF 与 {{ patternFiles.length }} 张图案原图。</p>
          </div>
        </div>

        <div v-if="!pdfFiles.length" class="db-empty">还没有生成图案，请先回设计工作台生成。</div>

        <div v-else class="file-groups">
          <div v-for="style in STYLES" :key="style.key" class="file-group">
            <template v-if="sets.find((s) => s.key === style.key)?.artwork">
              <div class="fg-head">
                <div class="fg-title">
                  <img :src="sets.find((s) => s.key === style.key).artwork" :alt="`${style.cn}图案缩略图`" />
                  <div>
                    <h3>{{ style.cn }}</h3>
                    <span>{{ style.desc }}</span>
                  </div>
                </div>
                <span class="fg-tag">AI 生成</span>
              </div>
              <ul class="file-list">
                <li v-for="product in PRODUCTS" :key="product.key">
                  <span class="fl-prod">{{ product.name }}</span>
                  <div class="fl-names">
                    <code>{{ outputNames(info, style.key, product.key).pdf }}</code>
                    <em>PDF · 成品 {{ product.trim.w }}×{{ product.trim.h }}mm · 留边 {{ product.bleed }}mm</em>
                  </div>
                </li>
                <li class="fl-extra">
                  <span class="fl-prod">图案原图</span>
                  <div class="fl-names">
                    <code>{{ outputNames(info, style.key, 'postcard').pattern }}</code>
                    <em>JPG · 2048×2048px · 带「AI 生成」角标</em>
                  </div>
                </li>
              </ul>
            </template>
          </div>
        </div>
      </section>

      <p class="deliver-note">产品规格、素材来源表与完整设计说明已随整套文件包导出，可在上方单独下载。</p>
    </template>
  </section>
</template>

<style scoped>
.delivery-view {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: 40px 32px 84px;
}

.deliver-note {
  margin-top: 8px;
  padding: 14px 16px;
  border: 1px dashed var(--line-strong);
  border-radius: 6px;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--muted);
}

.empty-panel {
  max-width: 520px;
  margin: 60px auto;
  padding: 48px 32px;
  text-align: center;
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 4px;
}

.empty-panel h2 {
  font-size: 19px;
}

.empty-panel p {
  margin: 10px 0 22px;
  font-size: 13.5px;
  color: var(--muted);
  line-height: 1.8;
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  padding-bottom: 22px;
  border-bottom: 1px solid var(--line-strong);
}

.page-head h1 {
  font-size: clamp(24px, 2.6vw, 32px);
  letter-spacing: 0.01em;
}

.head-sub {
  margin-top: 8px;
  font-size: 12.5px;
  color: var(--muted);
  line-height: 1.7;
}

.head-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  flex-shrink: 0;
}

.btn-primary,
.btn-line {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 40px;
  padding: 0 16px;
  font-size: 13px;
  letter-spacing: 0.04em;
  border-radius: 3px;
  transition: all 0.16s ease;
  white-space: nowrap;
}

.btn-primary {
  background: var(--brick);
  color: var(--on-accent);
  font-weight: 600;
}

.btn-line {
  border: 1px solid var(--line-strong);
  color: var(--ink);
}

.btn-line:hover {
  border-color: var(--brick);
  color: var(--brick);
}

.handoff {
  margin-top: 24px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px;
  gap: 0;
  background: linear-gradient(135deg, var(--handoff-start), var(--handoff-end));
  color: var(--handoff-soft);
  border-radius: 4px;
  overflow: hidden;
}

.handoff-copy {
  padding: 28px 30px 28px;
}

.handoff-kicker {
  font-size: 12px;
  letter-spacing: 0.06em;
  color: var(--handoff-kicker);
}

.handoff-copy h2 {
  margin-top: 7px;
  font-size: clamp(20px, 2.1vw, 26px);
  color: var(--handoff-text);
  letter-spacing: 0.02em;
  line-height: 1.35;
}

.handoff-text {
  margin-top: 11px;
  font-size: 12.8px;
  line-height: 1.85;
  color: var(--handoff-muted);
  max-width: 58em;
}

.handoff-text code {
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  font-size: 11.5px;
  background: var(--handoff-code-bg);
  padding: 1px 5px;
  border-radius: 2px;
  color: var(--handoff-code-text);
}

.handoff-warn {
  margin-top: 14px;
  padding: 9px 12px;
  border-radius: 2px;
  font-size: 12.2px;
  line-height: 1.7;
}

.handoff-warn {
  background: var(--handoff-warn-bg);
  border-left: 3px solid var(--handoff-warn-border);
  color: var(--handoff-warn-text);
}

.pack-progress {
  margin-top: 16px;
}

.pp-top {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--handoff-soft);
  margin-bottom: 7px;
}

.pp-top strong {
  font-variant-numeric: tabular-nums;
}

.pp-track {
  height: 5px;
  border-radius: 3px;
  background: var(--handoff-line);
  overflow: hidden;
}

.pp-track i {
  display: block;
  height: 100%;
  background: var(--handoff-kicker);
  transition: width 0.3s ease;
}

.handoff-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 20px;
}

.zip-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  height: 46px;
  padding: 0 20px;
  background: var(--handoff-btn-bg);
  color: var(--handoff-btn-text);
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.04em;
  border-radius: 3px;
  transition: all 0.16s ease;
  white-space: nowrap;
}

.zip-btn:hover:not(:disabled) {
  background: var(--handoff-btn-hover);
}

.zip-btn:disabled {
  opacity: 0.45;
  transform: none;
}

.ghost-btn {
  height: 40px;
  padding: 0 14px;
  font-size: 12.5px;
  color: var(--handoff-soft);
  border: 1px solid var(--handoff-ghost-border);
  border-radius: 3px;
  background: transparent;
  transition: all 0.16s ease;
  white-space: nowrap;
}

.ghost-btn:hover:not(:disabled) {
  border-color: var(--handoff-btn-bg);
  color: var(--handoff-ghost-hover);
}

.ghost-btn:disabled {
  opacity: 0.5;
}

.handoff-side {
  padding: 28px 24px;
  background: var(--handoff-side-bg);
  border-left: 1px solid var(--handoff-line);
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 16px;
}

.handoff-side dl {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.handoff-side dl > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.handoff-side dt {
  font-size: 10.5px;
  letter-spacing: 0.12em;
  color: var(--handoff-faint);
}

.handoff-side dd {
  font-size: 12.5px;
  color: var(--handoff-soft);
  line-height: 1.5;
}

/* deliver blocks */
.deliver-block {
  margin-top: 34px;
}

.db-head {
  margin-bottom: 16px;
}

.db-head h2 {
  font-size: 19px;
  letter-spacing: 0.02em;
}

.db-head p {
  margin-top: 5px;
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--muted);
  max-width: 62em;
}

.db-empty {
  padding: 26px;
  text-align: center;
  background: var(--paper-3);
  border: 1px dashed var(--line-strong);
  border-radius: 4px;
  font-size: 13px;
  color: var(--muted);
}

.file-groups {
  display: grid;
  grid-template-columns: 1fr;
  gap: 14px;
}

.file-group {
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 4px;
  overflow: hidden;
}

.fg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line);
  background: var(--paper-2);
}

.fg-title {
  display: flex;
  align-items: center;
  gap: 12px;
}

.fg-title img {
  width: 42px;
  height: 42px;
  object-fit: cover;
  border-radius: 2px;
  border: 1px solid var(--line);
  display: block;
}

.fg-title h3 {
  font-size: 15.5px;
  letter-spacing: 0.03em;
}

.fg-title span {
  font-size: 11.5px;
  color: var(--muted);
}

.fg-tag {
  font-size: 10.5px;
  letter-spacing: 0.06em;
  color: var(--ink-2);
  border: 1px solid var(--line);
  padding: 2px 7px;
  border-radius: 2px;
  white-space: nowrap;
}

.file-list {
  list-style: none;
  padding: 4px 16px 8px;
}

.file-list li {
  display: grid;
  grid-template-columns: 132px 1fr;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px dashed var(--line);
  align-items: baseline;
}

.file-list li:last-child {
  border-bottom: 0;
}

.fl-prod {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
}

.fl-names {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.fl-names code {
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  font-size: 11.5px;
  color: var(--ink-2);
  word-break: break-all;
  line-height: 1.55;
}

.fl-names em {
  font-style: normal;
  font-size: 11.5px;
  color: var(--muted);
  line-height: 1.55;
}

.fl-extra {
  background: var(--fl-extra-bg);
  margin: 0 -16px;
  padding-left: 16px !important;
  padding-right: 16px !important;
  border-radius: 0 0 3px 3px;
}

.deliver-note {
  margin-top: 14px;
}

@media (max-width: 1020px) {
  .handoff {
    grid-template-columns: 1fr;
  }

  .handoff-side {
    border-left: 0;
    border-top: 1px solid var(--handoff-line);
  }

  .handoff-side dl {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 10px 18px;
  }
}

@media (max-width: 860px) {
  .delivery-view {
    padding: 26px 18px 96px;
  }

  .page-head {
    flex-direction: column;
    align-items: stretch;
    gap: 14px;
  }

  .head-actions .btn-line {
    flex: 1;
  }

  .handoff-copy {
    padding: 20px 18px;
  }

  .handoff-side {
    padding: 18px;
  }

  .handoff-actions {
    flex-direction: column;
    align-items: stretch;
  }

  .zip-btn,
  .ghost-btn {
    width: 100%;
  }

  .fg-head {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }

  .file-list {
    padding: 2px 14px 6px;
  }

  .file-list li {
    grid-template-columns: 1fr;
    gap: 4px;
  }

  .fl-extra {
    margin: 0 -14px;
    padding-left: 14px !important;
    padding-right: 14px !important;
  }
}
.handoff-warn.info {
  background: var(--handoff-info-bg);
  border-left-color: var(--handoff-info-border);
  color: var(--handoff-info-text);
}

.pf-head {
  align-items: flex-start;
  gap: 18px;
}

.pf-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  flex-shrink: 0;
}

.pf-actions .btn-primary:disabled,
.pf-actions .btn-line:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.pf-note,
.pf-idle {
  margin-top: 16px;
  padding: 14px 16px;
  font-size: 12.6px;
  line-height: 1.8;
  color: var(--muted);
  border: 1px dashed var(--line-strong);
  border-radius: 4px;
  background: var(--paper-3);
}

.pf-idle {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.pf-idle strong {
  font-size: 13.5px;
  color: var(--ink-2);
}

.pf-idle code {
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  font-size: 11.5px;
  padding: 1px 5px;
  border-radius: 2px;
  background: var(--code-bg);
}

.pf-running {
  margin-top: 18px;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--paper-3);
}

.pf-run-hint {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--muted);
}

.pf-summary {
  margin-top: 16px;
  padding: 13px 16px;
  border-left: 3px solid var(--ok-border);
  border-radius: 0 4px 4px 0;
  background: var(--ok-bg);
}

.pf-summary.bad {
  border-left-color: var(--brick);
  background: var(--danger-bg);
}

.pf-summary.stale {
  border-left-color: var(--warn);
  background: var(--warn-bg);
}

.pf-summary-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.pf-summary-main strong {
  font-size: 14px;
  color: var(--ink);
  letter-spacing: 0.01em;
}

.pf-summary.bad .pf-summary-main strong {
  color: var(--danger-ink);
}

.pf-summary-main span {
  font-size: 12.2px;
  line-height: 1.75;
  color: var(--ink-2);
}

.pf-table-wrap {
  margin-top: 16px;
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--surface);
}

.pf-table {
  width: 100%;
  min-width: 1080px;
  border-collapse: collapse;
  font-size: 12px;
  line-height: 1.65;
}

.pf-table th {
  text-align: left;
  font-weight: 600;
  color: var(--ink-2);
  padding: 10px 12px;
  border-bottom: 1px solid var(--line-strong);
  background: var(--paper-3);
  white-space: nowrap;
}

.pf-table td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
  vertical-align: top;
}

.pf-table tbody tr:last-child td {
  border-bottom: none;
}

.pf-table tr.fail td {
  background: var(--table-row-fail);
}

.pf-table tr.dim td {
  opacity: 0.55;
}

.pf-file strong {
  display: block;
  font-size: 12.6px;
  color: var(--ink);
}

.pf-file em {
  display: block;
  margin-top: 3px;
  font-style: normal;
  font-size: 11px;
  color: var(--muted);
  word-break: break-all;
}

.pf-table td.pf-ok strong {
  color: var(--ok);
}

.pf-table td.pf-bad strong {
  color: var(--danger);
}

.pf-table td em {
  display: block;
  margin-top: 2px;
  font-style: normal;
  font-size: 11px;
  color: var(--muted);
}

.pf-result {
  white-space: nowrap;
  font-weight: 600;
}

.pf-result.ok {
  color: var(--ok);
}

.pf-result.bad {
  color: var(--danger);
}

.table-foot {
  margin-top: 10px;
  font-size: 11.5px;
  line-height: 1.75;
  color: var(--muted);
}

.table-foot code {
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  font-size: 11.5px;
  padding: 1px 5px;
  border-radius: 2px;
  background: var(--code-bg);
}

@media (max-width: 860px) {
  .pf-head {
    flex-direction: column;
  }

  .pf-actions {
    width: 100%;
  }

  .pf-actions .btn-primary,
  .pf-actions .btn-line {
    flex: 1;
  }
}

/* ============ 江城印谱 · 交付文件页 ============ */
.page-head {
  padding-bottom: 18px;
  border-bottom: 2px solid var(--ink);
  box-shadow: 0 3px 0 -2px var(--line-strong);
}

.page-head h1 {
  font-size: clamp(28px, 3vw, 38px);
  font-weight: 900;
  letter-spacing: 0.04em;
}

.head-sub {
  font-family: var(--serif);
  letter-spacing: 0.03em;
}

.page-head .btn-line,
.pf-actions .btn-line,
.pf-actions .btn-primary,
.db-head .btn-line {
  border-radius: 0;
  font-family: var(--serif);
  font-weight: 700;
  letter-spacing: 0.05em;
}

.page-head .btn-line:hover:not(:disabled),
.pf-actions .btn-line:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
  background: var(--brick-tint);
}

.pf-actions .btn-primary {
  border: 1px solid var(--ink);
  box-shadow: 3px 3px 0 var(--ink);
  transition:
    transform 0.16s ease,
    box-shadow 0.16s ease,
    background 0.16s ease;
}

.pf-actions .btn-primary:hover:not(:disabled) {
  transform: translate(-1px, -1px);
  box-shadow: 4px 4px 0 var(--ink);
}

.handoff {
  border-radius: 0;
  border: 1px solid var(--ink);
  border-top: 4px solid var(--handoff-kicker);
  box-shadow: 7px 7px 0 rgba(23, 38, 43, 0.14);
}

.handoff-kicker {
  font-family: var(--label);
  letter-spacing: 0.18em;
}

.handoff h2 {
  font-weight: 900;
  letter-spacing: 0.03em;
}

.handoff-side {
  border-left: 1px solid var(--handoff-line);
}

.zip-btn {
  border-radius: 0;
  font-family: var(--serif);
  font-weight: 700;
  letter-spacing: 0.04em;
  box-shadow: 3px 3px 0 rgba(0, 0, 0, 0.34);
}

.ghost-btn {
  border-radius: 0;
  font-family: var(--serif);
  letter-spacing: 0.04em;
}

.deliver-block {
  border-radius: 0;
  border: 1px solid var(--line-strong);
  border-top: 3px solid var(--ink);
  background: var(--paper-3);
  box-shadow: 5px 5px 0 rgba(23, 38, 43, 0.055);
}

.deliver-block h2 {
  font-family: var(--serif);
  font-weight: 900;
  letter-spacing: 0.06em;
}

.pf-summary {
  border-radius: 0;
}

.pf-table-wrap {
  border-radius: 0;
  border-color: var(--line-strong);
}

.pf-table th {
  font-family: var(--serif);
  letter-spacing: 0.04em;
}

.pf-table td {
  font-family: var(--serif);
}

.pf-file strong {
  font-weight: 700;
}

.fl-prod {
  font-family: var(--serif);
  font-weight: 700;
}

.fg-title h3 {
  font-weight: 900;
  letter-spacing: 0.05em;
}

.fg-title img {
  border-radius: 0;
  border: 1px solid var(--ink);
}

.fg-tag {
  border-radius: 0;
  font-family: var(--serif);
  letter-spacing: 0.08em;
}

.file-list {
  border-radius: 0;
  border-color: var(--line);
}

.file-list li {
  border-color: var(--line);
}

.deliver-note {
  border-radius: 0;
  font-family: var(--serif);
}

@media (max-width: 860px) {
  .delivery-view {
    padding: 26px 16px 92px;
  }

  .page-head {
    flex-direction: column;
    align-items: flex-start;
    gap: 14px;
  }

  .handoff-side {
    border-left: 0;
    border-top: 1px solid var(--handoff-line);
  }
}
</style>
