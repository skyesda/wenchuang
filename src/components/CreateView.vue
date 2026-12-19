<script setup>
import { computed, ref, watch } from 'vue'
import { PRESET_THEMES, sanitizeNote, sanitizeTheme } from '../shared/studio.js'

const props = defineProps({
  health: { type: Object, default: () => ({ loading: true, configured: false, model: '' }) },
  loading: { type: Boolean, default: false },
  initialTheme: { type: String, default: '' },
  initialNote: { type: String, default: '' },
  archive: {
    type: Object,
    default: () => ({ items: [], loading: false, available: true, busyId: '' }),
  },
})
const emit = defineEmits(['generate', 'go-patterns', 'open-archive', 'delete-archive'])

const theme = ref(props.initialTheme || '')
const note = ref(props.initialNote || '')

watch(
  () => props.initialTheme,
  (value) => {
    if (value && !props.loading) theme.value = value
  },
)
watch(
  () => props.initialNote,
  (value) => {
    if (value && !props.loading) note.value = value
  },
)

const activePreset = computed(() => PRESET_THEMES.find((item) => item.key === theme.value.trim()))
const noteHint = computed(() => activePreset.value?.noteHint || '如：红砖清水墙、拱券门窗、坡屋顶、街边梧桐')
const trimmedTheme = computed(() => sanitizeTheme(theme.value))
const trimmedNote = computed(() => sanitizeNote(note.value))
const canSubmit = computed(() => !props.loading && Boolean(trimmedTheme.value) && props.health.configured)
const noteCount = computed(() => Array.from(trimmedNote.value).length)
const serviceReady = computed(() => !props.health.loading && props.health.configured)

function pickPreset(item) {
  if (props.loading) return
  if (theme.value === item.key) return
  theme.value = item.key
  note.value = ''
}

function clearTheme() {
  if (props.loading) return
  theme.value = ''
  note.value = ''
}

function addPoint(point) {
  if (props.loading) return
  const current = sanitizeNote(note.value)
  if (current.includes(point)) return
  note.value = sanitizeNote(current ? `${current}、${point}` : point)
}

function formatSavedAt(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  const now = new Date()
  const sameDay =
    date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  return sameDay ? `今天 ${time}` : `${date.getMonth() + 1}月${date.getDate()}日 ${time}`
}

function submit() {
  if (!canSubmit.value) return
  emit('generate', { theme: trimmedTheme.value, note: trimmedNote.value })
}
</script>

<template>
  <section class="create-view">
    <header class="create-hero">
      <div class="hero-text">
        <span class="hero-kicker"><i aria-hidden="true"></i>江城 · 江岸｜老街纹样采集与印制计划</span>
        <h1><span>选一条老街，</span><em>生成三套文创图案</em></h1>
        <p class="lead">
          选老街或老建筑，一键生成木刻、花砖、招贴三套视觉系统；可继续调整文案、配色与元素位置，直接下载带出血的印刷稿。
        </p>
      </div>
      <div class="hero-specimens" aria-hidden="true">
        <div class="specimen sp-wood">
          <span>01</span>
          <b>木刻街角</b>
          <i>WOODCUT</i>
        </div>
        <div class="specimen sp-tile">
          <span>02</span>
          <b>花砖纹样</b>
          <i>TILE</i>
        </div>
        <div class="specimen sp-poster">
          <span>03</span>
          <b>招贴剪影</b>
          <i>POSTER</i>
        </div>
      </div>
    </header>

    <div class="create-grid">
      <div class="create-main">
        <!-- 主题画廊 -->
        <section class="block">
          <div class="block-head">
            <h2>常用老街主题</h2>
            <span>也可在右侧输入其他名称</span>
          </div>
          <div class="theme-cards">
            <button
              v-for="(item, index) in PRESET_THEMES"
              :key="item.key"
              type="button"
              class="theme-card"
              :class="{ active: theme.trim() === item.key }"
              :disabled="loading"
              @click="pickPreset(item)"
            >
              <span class="tc-art" :class="`art-${item.slug}`" aria-hidden="true">
                <i class="tc-sky"></i>
                <i class="tc-sun"></i>
                <i class="tc-roof"></i>
                <i class="tc-block"></i>
                <i class="tc-tree"></i>
                <i class="tc-base"></i>
                <em class="tc-tag">{{ item.region }}</em>
                <span class="tc-index">0{{ index + 1 }}</span>
              </span>
              <span class="tc-body">
                <span class="tc-top">
                  <strong>{{ item.key }}</strong>
                  <em>{{ item.era }}</em>
                </span>
                <span class="tc-line">{{ item.line }}</span>
                <span class="tc-points">
                  <i v-for="point in item.points" :key="point">{{ point }}</i>
                </span>
                <span class="tc-pick">{{ theme.trim() === item.key ? '已选用 · 可补充细节' : '选用此主题 →' }}</span>
              </span>
            </button>
          </div>
        </section>

        <!-- 已保存方案 -->
        <section class="block archive">
          <div class="block-head">
            <h2>已保存方案</h2>
            <span>本机自动保存</span>
          </div>
          <p v-if="!archive.available" class="archive-state warn">
            当前浏览器无法保存方案，不影响生成、检查和下载；关闭页面后本次方案不会保留。
          </p>
          <p v-else-if="archive.loading && !archive.items.length" class="archive-state">正在读取已保存方案…</p>
          <p v-else-if="!archive.items.length" class="archive-state">
            还没有保存的方案。生成图案后会自动保存在这里，下次打开即可继续。
          </p>
          <ul v-else class="archive-list">
            <li v-for="item in archive.items" :key="item.id" class="archive-item">
              <div class="arc-thumb">
                <img v-if="item.thumb" :src="item.thumb" :alt="`${item.theme} 方案缩略图`" />
              </div>
              <div class="arc-body">
                <h3>《{{ item.theme }}》</h3>
                <p>{{ item.readyCount }} / 3 套就绪 · 保存于 {{ formatSavedAt(item.savedAt) }}</p>
                <p v-if="item.note" class="arc-note">建筑细节：{{ item.note }}</p>
              </div>
              <div class="arc-actions">
                <button
                  type="button"
                  class="arc-btn primary"
                  :disabled="loading || archive.busyId === item.id"
                  @click="emit('open-archive', item.id)"
                >
                  打开
                </button>
                <button
                  type="button"
                  class="arc-btn"
                  :disabled="loading || archive.busyId === item.id"
                  @click="emit('delete-archive', item.id)"
                >
                  删除
                </button>
              </div>
            </li>
          </ul>
        </section>
      </div>

      <!-- 右侧创建面板 -->
      <aside class="create-panel">
        <form class="work-form" aria-label="生成三套图案" @submit.prevent="submit">
          <div class="panel-head">
            <div>
              <span class="panel-kicker">生成设置</span>
              <h2>开始生成</h2>
            </div>
          </div>

          <div class="field">
            <div class="field-top">
              <label for="theme-input">老街 / 建筑主题</label>
              <span class="count">{{ theme.length }}/20</span>
            </div>
            <div class="theme-row">
              <input
                id="theme-input"
                v-model="theme"
                type="text"
                maxlength="20"
                placeholder="例如：黎黄陂路、巴公房子、大智门火车站"
                autocomplete="off"
                :disabled="loading"
              />
              <button v-if="theme" type="button" class="clear-btn" :disabled="loading" @click="clearTheme">清空</button>
            </div>
            <p v-if="activePreset" class="preset-meta">
              {{ activePreset.region }} · {{ activePreset.era }} · {{ activePreset.line }}
            </p>
          </div>

          <div class="field">
            <div class="field-top">
              <label for="note-input">建筑细节 <em>选填</em></label>
              <span class="count">{{ noteCount }}/100</span>
            </div>
            <textarea
              id="note-input"
              v-model="note"
              rows="3"
              maxlength="100"
              :placeholder="noteHint"
              :disabled="loading"
            ></textarea>
            <p class="hint">生成时尽量保留这些细节。</p>
            <div v-if="activePreset?.points?.length" class="point-row">
              <span>常用建筑细节</span>
              <button
                v-for="point in activePreset.points"
                :key="point"
                type="button"
                class="point-chip"
                :disabled="loading"
                @click="addPoint(point)"
              >
                + {{ point }}
              </button>
            </div>
          </div>

          <p v-if="!health.loading && !health.configured" class="notice warn" role="alert">
            图片生成服务暂不可用，请稍后重试或联系管理员。
          </p>
          <p v-else-if="serviceReady && trimmedTheme && !loading" class="notice">依次生成三套图案，请保持页面打开。</p>

          <button type="submit" class="submit-btn" :disabled="!canSubmit">
            <span v-if="loading" class="spinner" aria-hidden="true"></span>
            {{ loading ? '正在生成三套图案…' : trimmedTheme ? `为《${trimmedTheme}》生成三套图案` : '生成三套图案' }}
          </button>
          <button v-if="initialTheme" type="button" class="back-link" :disabled="loading" @click="emit('go-patterns')">
            回到当前方案
          </button>
        </form>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.create-view {
  width: 100%;
  max-width: 1440px;
  margin: 0 auto;
  padding: 26px 28px 84px;
}

/* 顶部标题区 */
.create-hero {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 32px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--line-strong);
}

.hero-text {
  min-width: 0;
}

.hero-text h1 {
  font-size: clamp(24px, 2.5vw, 32px);
  letter-spacing: 0.01em;
  line-height: 1.3;
}

.lead {
  margin-top: 10px;
  max-width: 46em;
  font-size: 13.5px;
  line-height: 1.85;
  color: var(--ink-2);
}

/* 两栏：画廊 + 创建面板 */
.create-grid {
  margin-top: 18px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 386px;
  gap: 18px;
  align-items: start;
}

.create-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.block {
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 16px;
}

.block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.block-head h2 {
  font-size: 17px;
  letter-spacing: 0.02em;
}

.block-head span {
  font-size: 12px;
  color: var(--muted);
}

/* 主题卡片 */
.theme-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.theme-card {
  display: flex;
  flex-direction: column;
  text-align: left;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 4px;
  overflow: hidden;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.16s ease;
  min-width: 0;
}

.theme-card:hover:not(:disabled) {
  border-color: var(--line-strong);
  transform: translateY(-1px);
}

.theme-card.active {
  border-color: var(--brick);
  box-shadow:
    0 0 0 1px var(--brick),
    0 14px 28px -20px var(--brick-line);
}

.theme-card:disabled {
  opacity: 0.55;
}

.tc-art {
  position: relative;
  display: block;
  height: 112px;
  overflow: hidden;
  background: #e9dfc9;
  border-bottom: 1px solid var(--line);
}

.tc-art i {
  position: absolute;
  display: block;
}

.tc-sun {
  right: 14%;
  top: 14px;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: rgba(180, 71, 47, 0.28);
}

.tc-block {
  left: 10%;
  right: 10%;
  bottom: 18px;
  height: 56px;
  border-radius: 2px 2px 0 0;
}

.tc-base {
  left: 0;
  right: 0;
  bottom: 0;
  height: 18px;
  background: rgba(32, 50, 60, 0.35);
}

/* 黎黄陂路：红砖洋房 + 拱窗 */
.art-lihuangpi {
  background: linear-gradient(180deg, #f1e6cf 0%, #eadcc0 100%);
}

.art-lihuangpi .tc-block {
  background-color: #b9553c;
  background-image:
    radial-gradient(circle at 30% 62%, #f6ecd7 0 7px, rgba(32, 50, 60, 0.85) 7px 9px, transparent 9px),
    radial-gradient(circle at 70% 62%, #f6ecd7 0 7px, rgba(32, 50, 60, 0.85) 7px 9px, transparent 9px),
    repeating-linear-gradient(0deg, rgba(255, 245, 228, 0.16) 0 1px, transparent 1px 8px),
    repeating-linear-gradient(90deg, rgba(60, 24, 16, 0.14) 0 1px, transparent 1px 12px);
}

.art-lihuangpi .tc-sun {
  background: rgba(214, 161, 63, 0.5);
}

/* 巴公房子：三角形转角 */
.art-bagong {
  background: linear-gradient(180deg, #efe2c6 0%, #e6d6b6 100%);
}

.art-bagong .tc-block {
  left: 18%;
  right: 18%;
  height: 62px;
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
  background-color: #a8402c;
  background-image:
    repeating-linear-gradient(0deg, rgba(255, 245, 228, 0.16) 0 1px, transparent 1px 8px),
    linear-gradient(180deg, rgba(255, 245, 228, 0.22) 0 6px, transparent 6px);
}

.art-bagong .tc-sun {
  left: 12%;
  right: auto;
  background: rgba(36, 62, 75, 0.18);
}

/* 大智门火车站：对称四堡 + 钟楼 */
.art-dazhimen {
  background: linear-gradient(180deg, #ece4d2 0%, #e2d8c0 100%);
}

.art-dazhimen .tc-block {
  background: linear-gradient(
    90deg,
    #9a4b35 0 18%,
    transparent 18% 22%,
    #b55a40 22% 40%,
    transparent 40% 60%,
    #b55a40 60% 78%,
    transparent 78% 82%,
    #9a4b35 82% 100%
  );
  -webkit-mask: linear-gradient(180deg, transparent 0 28%, #000 28% 100%);
  mask: linear-gradient(180deg, transparent 0 28%, #000 28% 100%);
}

.art-dazhimen .tc-sun {
  left: calc(50% - 15px);
  right: auto;
  top: 10px;
  border-radius: 3px 3px 0 0;
  background: #8f4531;
}

.tc-tag {
  position: absolute;
  left: 8px;
  top: 8px;
  font-style: normal;
  font-size: 10px;
  letter-spacing: 0.06em;
  color: var(--ink-2);
  background: var(--surface-glass);
  border: 1px solid var(--line);
  border-radius: 2px;
  padding: 1px 6px;
}

.tc-body {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 11px 12px 12px;
  min-width: 0;
  flex: 1;
}

.tc-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.tc-top strong {
  font-family: var(--serif);
  font-size: 15.5px;
  color: var(--ink);
  letter-spacing: 0.02em;
}

.tc-top em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--muted);
  white-space: nowrap;
}

.tc-line {
  font-size: 12px;
  line-height: 1.6;
  color: var(--ink-2);
}

.tc-points {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}

.tc-points i {
  font-style: normal;
  font-size: 10.5px;
  color: var(--muted);
  border: 1px dashed var(--line-strong);
  border-radius: 2px;
  padding: 1px 5px;
  line-height: 1.5;
}

.tc-pick {
  margin-top: auto;
  padding-top: 6px;
  font-size: 11.5px;
  color: var(--brick);
  letter-spacing: 0.02em;
}

.theme-card.active .tc-pick {
  font-weight: 600;
}

/* 本机存档 */
.archive-state {
  padding: 13px 15px;
  font-size: 12.6px;
  line-height: 1.8;
  color: var(--muted);
  border: 1px dashed var(--line-strong);
  border-radius: 4px;
  background: var(--paper);
}

.archive-state.warn {
  color: var(--danger-ink);
  border-color: var(--brick-line);
  background: var(--brick-tint);
}

.archive-list {
  list-style: none;
  display: grid;
  gap: 8px;
}

.archive-item {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 9px 11px;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 3px;
}

.arc-thumb {
  width: 52px;
  height: 52px;
  border-radius: 2px;
  overflow: hidden;
  background: var(--paper-2);
  border: 1px solid var(--line);
}

.arc-thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.arc-body {
  min-width: 0;
}

.arc-body h3 {
  font-size: 14.5px;
  letter-spacing: 0.01em;
}

.arc-body p {
  margin-top: 3px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
}

.arc-body .arc-note {
  color: var(--ink-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.arc-actions {
  display: flex;
  gap: 7px;
}

.arc-btn {
  height: 32px;
  padding: 0 13px;
  font-size: 12.5px;
  color: var(--ink-2);
  border: 1px solid var(--line-strong);
  border-radius: 3px;
  background: transparent;
  transition:
    border-color 0.16s ease,
    color 0.16s ease,
    background 0.16s ease;
}

.arc-btn:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
}

.arc-btn.primary {
  background: var(--brick);
  border-color: var(--brick);
  color: var(--on-accent);
}

.arc-btn.primary:hover:not(:disabled) {
  background: var(--brick-hover);
  border-color: var(--brick-hover);
  color: var(--on-accent);
}

.arc-btn:disabled {
  opacity: 0.5;
}

/* 右侧创建面板 */
.create-panel {
  position: sticky;
  top: 78px;
}

.work-form {
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 18px 18px 16px;
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line);
}

.panel-kicker {
  display: block;
  font-size: 11px;
  letter-spacing: 0.12em;
  color: var(--muted);
  margin-bottom: 2px;
}

.work-form h2 {
  font-size: 18px;
  letter-spacing: 0.02em;
}

.field {
  margin-top: 16px;
}

.field-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 7px;
}

.field-top label {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink);
}

.field-top label em {
  font-style: normal;
  font-weight: 400;
  font-size: 11.5px;
  color: var(--muted);
  margin-left: 3px;
}

.count {
  font-size: 11.5px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.theme-row {
  position: relative;
}

.theme-row input {
  width: 100%;
  height: 42px;
  padding: 0 52px 0 12px;
  background: var(--surface);
  border: 1px solid var(--line-strong);
  border-radius: 4px;
  font-size: 14px;
  color: var(--ink);
  transition: border-color 0.16s ease;
}

.theme-row input::placeholder,
.work-form textarea::placeholder {
  color: var(--placeholder);
}

.theme-row input:focus,
.work-form textarea:focus {
  outline: none;
  border-color: var(--brick);
}

.clear-btn {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 12px;
  color: var(--muted);
  padding: 4px 2px;
}

.clear-btn:hover:not(:disabled) {
  color: var(--brick);
}

.preset-meta {
  margin-top: 7px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--muted);
}

.work-form textarea {
  width: 100%;
  min-height: 86px;
  padding: 9px 12px;
  background: var(--surface);
  border: 1px solid var(--line-strong);
  border-radius: 4px;
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--ink);
  transition: border-color 0.16s ease;
}

.hint {
  margin-top: 7px;
  font-size: 11.8px;
  line-height: 1.75;
  color: var(--muted);
}

.point-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
}

.point-row > span {
  width: 100%;
  font-size: 11.5px;
  color: var(--muted);
}

.point-chip {
  padding: 3px 9px;
  font-size: 12px;
  color: var(--ink-2);
  border: 1px dashed var(--line-strong);
  border-radius: 3px;
  transition:
    border-color 0.16s ease,
    color 0.16s ease,
    background 0.16s ease;
}

.point-chip:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
  background: var(--brick-tint);
}

.notice {
  margin-top: 14px;
  padding: 9px 12px;
  font-size: 12.3px;
  line-height: 1.75;
  color: var(--ink-2);
  background: var(--indigo-bg);
  border-left: 2px solid var(--indigo);
  border-radius: 0 3px 3px 0;
}

.notice.warn {
  color: var(--danger-ink);
  background: var(--danger-bg);
  border-left-color: var(--brick);
}

.submit-btn {
  margin-top: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  width: 100%;
  height: 46px;
  background: var(--brick);
  color: var(--on-accent);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.03em;
  border-radius: 4px;
  transition: background 0.16s ease;
  padding: 0 12px;
}

.submit-btn:hover:not(:disabled) {
  background: var(--brick-hover);
}

.submit-btn:disabled {
  opacity: 0.5;
}

.spinner {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid currentColor;
  border-top-color: transparent;
  opacity: 0.85;
  animation: spin 0.8s linear infinite;
  flex-shrink: 0;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.back-link {
  display: block;
  width: 100%;
  margin-top: 11px;
  text-align: center;
  font-size: 12.5px;
  color: var(--ink-2);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.back-link:hover:not(:disabled) {
  color: var(--brick);
}

/* 响应式 */
@media (max-width: 1180px) {
  .create-grid {
    grid-template-columns: minmax(0, 1fr) 352px;
  }
}

@media (max-width: 1020px) {
  .create-hero {
    flex-direction: column;
    align-items: stretch;
    gap: 16px;
  }

  .create-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .create-panel {
    position: static;
    order: -1;
  }

  .theme-cards {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 860px) {
  .create-view {
    padding: 16px 14px 96px;
  }

  .hero-text h1 {
    font-size: 22px;
  }

  .theme-cards {
    grid-template-columns: minmax(0, 1fr);
  }

  .theme-card {
    flex-direction: row;
  }

  .tc-art {
    width: 118px;
    height: auto;
    flex-shrink: 0;
    border-bottom: 0;
    border-right: 1px solid var(--line);
  }

  .archive-item {
    grid-template-columns: 46px minmax(0, 1fr);
    gap: 9px 11px;
  }

  .arc-thumb {
    width: 46px;
    height: 46px;
  }

  .arc-actions {
    grid-column: 1 / -1;
  }

  .arc-btn {
    flex: 1;
  }

  .work-form {
    padding: 15px 14px 14px;
  }
}

/* ============ 江城印谱 · 选主题页 ============ */
.create-view {
  max-width: 1480px;
  padding: 0 28px 92px;
}

.create-hero {
  position: relative;
  align-items: flex-end;
  gap: 36px;
  padding: 32px 0 24px;
  border-bottom: 2px solid var(--ink);
  box-shadow: 0 3px 0 -2px var(--line-strong);
}

.hero-kicker {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  font-family: var(--serif);
  font-size: 11.5px;
  letter-spacing: 0.18em;
  color: var(--ink-2);
  margin-bottom: 15px;
}

.hero-kicker i {
  width: 16px;
  height: 16px;
  background: var(--brick);
  box-shadow: inset 0 0 0 2px var(--paper-3);
  transform: rotate(45deg);
  flex-shrink: 0;
}

.hero-text h1 {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: clamp(32px, 3.9vw, 54px);
  font-weight: 900;
  line-height: 1.1;
  letter-spacing: 0.015em;
}

.hero-text h1 em {
  font-style: normal;
  color: var(--brick);
  position: relative;
  width: fit-content;
  padding-right: 8px;
}

.hero-text h1 em::after {
  content: '';
  position: absolute;
  left: 3px;
  right: 0;
  bottom: 6px;
  height: 7px;
  background: var(--brick-soft);
  z-index: -1;
  transform: skewX(-16deg);
}

.lead {
  margin-top: 15px;
  max-width: 40em;
  font-family: var(--serif);
  font-size: 13.5px;
  line-height: 1.9;
  color: var(--ink-2);
}

.hero-specimens {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  flex-shrink: 0;
  padding: 0 4px 4px 0;
}

.specimen {
  position: relative;
  width: 88px;
  height: 122px;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  padding: 9px 8px 10px;
  border: 1px solid var(--ink);
  box-shadow: 3px 3px 0 rgba(23, 38, 43, 0.16);
  overflow: hidden;
  background-color: var(--paper-3);
}

.specimen > span {
  position: absolute;
  top: 7px;
  left: 8px;
  font-family: var(--label);
  font-size: 9px;
  letter-spacing: 0.12em;
  opacity: 0.72;
}

.specimen b,
.specimen i {
  position: relative;
  z-index: 1;
  align-self: flex-start;
  font-style: normal;
  line-height: 1.4;
}

.specimen b {
  font-family: var(--serif);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.08em;
  padding: 1px 4px;
  background: rgba(248, 241, 227, 0.92);
  color: var(--ink);
}

.specimen i {
  margin-top: 2px;
  font-family: var(--label);
  font-size: 7.5px;
  letter-spacing: 0.16em;
  padding: 0 4px;
  background: rgba(248, 241, 227, 0.92);
  color: var(--ink-2);
}

.sp-wood {
  transform: rotate(-2.2deg);
  background:
    linear-gradient(105deg, transparent 0 53%, rgba(178, 58, 36, 0.86) 53% 69%, transparent 69%),
    repeating-linear-gradient(0deg, transparent 0 7px, rgba(23, 38, 43, 0.16) 7px 8px),
    #f1e7d1;
}

.sp-tile {
  transform: translateY(-6px);
  background:
    radial-gradient(circle at 50% 42%, #dca547 0 5px, transparent 6px),
    repeating-conic-gradient(from 45deg at 50% 50%, rgba(244, 234, 212, 0.22) 0 25%, transparent 0 50%) 0 0 / 24px 24px,
    #2b3f36;
}

.sp-tile b,
.sp-tile i {
  background: rgba(20, 33, 28, 0.82);
  color: #f4ead4;
}

.sp-poster {
  transform: rotate(2deg);
  background:
    linear-gradient(180deg, transparent 0 60%, #1f3540 60% 76%, transparent 76%),
    radial-gradient(circle at 68% 34%, #cb5438 0 18px, transparent 19px),
    #efe2c6;
}

.create-grid {
  margin-top: 24px;
  grid-template-columns: minmax(0, 1fr) 400px;
  gap: 22px;
}

.block {
  position: relative;
  background: var(--paper-3);
  border: 1px solid var(--line-strong);
  border-top: 3px solid var(--ink);
  border-radius: 0;
  padding: 18px 18px 20px;
  box-shadow: 6px 6px 0 rgba(23, 38, 43, 0.06);
}

.block-head {
  align-items: center;
  padding-bottom: 11px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--line);
}

.block-head h2 {
  position: relative;
  padding-left: 12px;
  font-size: 18px;
  font-weight: 900;
  letter-spacing: 0.07em;
}

.block-head h2::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  width: 4px;
  height: 17px;
  background: var(--brick);
  transform: translateY(-50%);
}

.block-head span {
  font-family: var(--serif);
  font-size: 11.5px;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.theme-cards {
  gap: 14px;
}

.theme-card {
  position: relative;
  border: 1px solid var(--line-strong);
  border-radius: 0;
  background: var(--paper);
  box-shadow: 2px 2px 0 rgba(23, 38, 43, 0.08);
  transition:
    transform 0.18s ease,
    box-shadow 0.18s ease,
    border-color 0.18s ease;
}

.theme-card:hover:not(:disabled) {
  transform: translate(-2px, -2px);
  border-color: var(--ink);
  box-shadow: 5px 5px 0 rgba(23, 38, 43, 0.16);
}

.theme-card.active {
  border-color: var(--brick);
  box-shadow: 5px 5px 0 var(--brick);
  transform: translate(-2px, -2px);
}

.tc-art {
  height: 142px;
  border-bottom: 1px solid var(--ink);
  background-color: #e8dcc4;
}

.tc-art::before {
  content: '';
  position: absolute;
  inset: 8px;
  border: 1px solid rgba(23, 38, 43, 0.24);
  z-index: 4;
  pointer-events: none;
}

.tc-art::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
  background: radial-gradient(rgba(23, 38, 43, 0.18) 0.5px, transparent 0.7px);
  background-size: 4px 4px;
  opacity: 0.38;
  mix-blend-mode: multiply;
}

.tc-sky {
  inset: 0;
  z-index: 0;
  background: linear-gradient(180deg, var(--sky-top, #f2e6ce), transparent 72%);
}

.tc-sun {
  z-index: 1;
}

.tc-roof {
  display: none;
  z-index: 2;
}

.tc-block {
  z-index: 2;
}

.tc-tree {
  display: none;
  z-index: 3;
}

.tc-base {
  z-index: 4;
  height: 18px;
  background: linear-gradient(180deg, #756a58, #4b463b);
}

.art-lihuangpi {
  --sky-top: #f4e7cc;
  background: linear-gradient(180deg, #f2e5cb 0%, #e8d7b8 62%, #d8c5a4 100%);
}

.art-lihuangpi .tc-sun {
  right: 12%;
  top: 16px;
  width: 26px;
  height: 26px;
  background: rgba(210, 152, 58, 0.58);
  box-shadow: 0 0 0 5px rgba(210, 152, 58, 0.12);
}

.art-lihuangpi .tc-roof {
  display: block;
  left: 11%;
  right: 11%;
  bottom: 74px;
  height: 27px;
  background: linear-gradient(180deg, #8f3d29, #6d2b1c);
  clip-path: polygon(7% 100%, 50% 0, 93% 100%);
}

.art-lihuangpi .tc-block {
  left: 10%;
  right: 10%;
  bottom: 18px;
  height: 56px;
}

.art-lihuangpi .tc-tree {
  display: block;
  right: 3%;
  bottom: 18px;
  width: 42px;
  height: 58px;
  background:
    radial-gradient(circle at 34% 36%, #89935f 0 20%, transparent 21%),
    radial-gradient(circle at 66% 30%, #6d7d51 0 24%, transparent 25%),
    radial-gradient(circle at 50% 58%, #506243 0 34%, transparent 35%);
}

.tc-tree::after {
  content: '';
  position: absolute;
  left: 46%;
  bottom: 0;
  width: 3px;
  height: 26px;
  background: #5c4630;
}

.art-bagong {
  --sky-top: #f2e4c7;
  background: linear-gradient(180deg, #efe2c6 0%, #e4d4b4 100%);
}

.art-bagong .tc-sun {
  left: auto;
  right: 11%;
  top: 15px;
  background: rgba(31, 61, 73, 0.16);
}

.art-bagong .tc-block {
  left: 20%;
  right: 20%;
  bottom: 18px;
  height: 64px;
}

.art-bagong .tc-tree {
  display: block;
  left: 2%;
  bottom: 18px;
  width: 38px;
  height: 50px;
  background:
    radial-gradient(circle at 40% 34%, #88925d 0 22%, transparent 23%),
    radial-gradient(circle at 50% 58%, #536545 0 36%, transparent 37%);
}

.art-dazhimen {
  --sky-top: #eee5d1;
  background: linear-gradient(180deg, #ede4d0 0%, #e0d5bc 100%);
}

.art-dazhimen .tc-sun {
  display: none;
}

.art-dazhimen .tc-block {
  bottom: 18px;
  height: 62px;
}

.art-dazhimen .tc-roof {
  display: block;
  left: calc(50% - 13px);
  bottom: 74px;
  width: 26px;
  height: 24px;
  background: linear-gradient(180deg, #a04d34, #813a26);
  clip-path: polygon(50% 0, 100% 42%, 100% 100%, 0 100%, 0 42%);
}

.art-dazhimen .tc-tree {
  display: block;
  right: 4%;
  bottom: 18px;
  width: 30px;
  height: 40px;
  background:
    radial-gradient(circle at 42% 34%, #8b9460 0 24%, transparent 25%),
    radial-gradient(circle at 52% 58%, #556747 0 38%, transparent 39%);
}

.tc-tag {
  top: 12px;
  left: 12px;
  z-index: 5;
  font-family: var(--serif);
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--ink);
  background: rgba(250, 243, 229, 0.93);
  border: 1px solid var(--ink);
  border-radius: 0;
  padding: 2px 6px;
  line-height: 1.45;
}

.tc-index {
  position: absolute;
  right: 12px;
  top: 9px;
  z-index: 5;
  font-family: var(--label);
  font-style: italic;
  font-size: 25px;
  line-height: 1;
  color: var(--ink);
  opacity: 0.56;
  letter-spacing: -0.02em;
}

.tc-body {
  padding: 13px 14px 14px;
  gap: 6px;
}

.tc-top strong {
  font-size: 18px;
  font-weight: 900;
  letter-spacing: 0.04em;
}

.tc-top em {
  font-family: var(--label);
  font-size: 10px;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.tc-line {
  font-family: var(--serif);
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--ink-2);
}

.tc-points {
  gap: 5px;
}

.tc-points i {
  border: 1px solid var(--line-strong);
  border-radius: 0;
  background: rgba(255, 251, 242, 0.45);
  padding: 1px 6px;
  font-size: 10px;
  color: var(--ink-2);
}

.tc-pick {
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px dashed var(--line);
  font-family: var(--serif);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--brick);
}

.archive-state {
  border-radius: 0;
  background:
    repeating-linear-gradient(135deg, transparent 0 9px, rgba(23, 38, 43, 0.025) 9px 10px),
    var(--paper);
}

.archive-item {
  border-radius: 0;
  border-color: var(--line-strong);
  background: var(--paper);
  box-shadow: 2px 2px 0 rgba(23, 38, 43, 0.06);
}

.arc-thumb {
  border-radius: 0;
  border-color: var(--line-strong);
  box-shadow: 2px 2px 0 rgba(23, 38, 43, 0.12);
  background: var(--paper-2);
}

.arc-btn {
  border-radius: 0;
  font-family: var(--serif);
  letter-spacing: 0.04em;
  border-color: var(--line-strong);
}

.arc-btn.primary {
  border-color: var(--brick);
  box-shadow: 2px 2px 0 rgba(23, 38, 43, 0.18);
}

.create-panel {
  top: 96px;
}

.work-form {
  position: relative;
  padding: 22px 20px 20px;
  background:
    linear-gradient(180deg, rgba(178, 58, 36, 0.035), transparent 120px),
    var(--paper-3);
  border: 1px solid var(--ink);
  border-top: 4px solid var(--brick);
  border-radius: 0;
  box-shadow:
    7px 7px 0 var(--paper-2),
    7px 7px 0 1px var(--line-strong);
}

.work-form::before,
.work-form::after {
  content: '';
  position: absolute;
  width: 9px;
  height: 9px;
  border: 1px solid var(--ink);
  background: var(--paper-3);
  pointer-events: none;
}

.work-form::before {
  right: -5px;
  bottom: -5px;
}

.work-form::after {
  left: -5px;
  top: 12px;
  border-color: var(--brick);
}

.panel-head {
  padding-bottom: 13px;
  border-bottom: 1px solid var(--ink);
}

.panel-kicker {
  font-family: var(--label);
  font-size: 9.5px;
  letter-spacing: 0.22em;
  color: var(--brick);
  margin-bottom: 4px;
}

.work-form h2 {
  font-size: 23px;
  font-weight: 900;
  letter-spacing: 0.06em;
}

.field {
  margin-top: 18px;
}

.field-top label {
  font-family: var(--serif);
  font-size: 13.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.field-top label em {
  font-family: var(--sans);
  font-size: 11px;
  color: var(--muted);
}

.count {
  font-family: var(--label);
  font-size: 11px;
  letter-spacing: 0.04em;
}

.theme-row input,
.work-form textarea {
  border-radius: 0;
  border: 1px solid var(--line-strong);
  border-left: 3px solid var(--ink);
  background: rgba(255, 251, 242, 0.72);
  font-family: var(--serif);
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    background 0.16s ease;
}

.theme-row input {
  height: 44px;
  font-size: 14.5px;
}

.work-form textarea {
  font-size: 13.5px;
  padding: 10px 12px;
}

.theme-row input:focus,
.work-form textarea:focus {
  border-color: var(--brick);
  border-left-color: var(--brick);
  background: var(--surface);
  box-shadow: 3px 3px 0 var(--brick-soft);
}

.preset-meta,
.hint {
  font-family: var(--serif);
  color: var(--muted);
}

.point-chip {
  border-radius: 0;
  border: 1px solid var(--line-strong);
  background: transparent;
  font-family: var(--serif);
  font-size: 11.5px;
  padding: 3px 8px;
}

.notice {
  border-radius: 0;
  border-left: 3px solid var(--indigo);
  font-family: var(--serif);
}

.submit-btn {
  position: relative;
  height: 52px;
  margin-top: 18px;
  border-radius: 0;
  border: 1px solid var(--ink);
  background: var(--brick);
  color: var(--on-accent);
  font-family: var(--serif);
  font-size: 15px;
  font-weight: 900;
  letter-spacing: 0.08em;
  box-shadow: 4px 4px 0 var(--ink);
  transition:
    transform 0.16s ease,
    box-shadow 0.16s ease,
    background 0.16s ease;
}

.submit-btn::after {
  content: '→';
  font-family: var(--label);
  font-size: 16px;
  font-weight: 400;
  margin-left: 2px;
}

.submit-btn:hover:not(:disabled) {
  background: var(--brick-hover);
  transform: translate(-1px, -1px);
  box-shadow: 5px 5px 0 var(--ink);
}

.submit-btn:active:not(:disabled) {
  transform: translate(2px, 2px);
  box-shadow: 2px 2px 0 var(--ink);
}

.back-link {
  font-family: var(--serif);
  letter-spacing: 0.04em;
}

@media (max-width: 1180px) {
  .create-grid {
    grid-template-columns: minmax(0, 1fr) 360px;
  }

  .hero-specimens {
    display: none;
  }
}

@media (max-width: 1020px) {
  .create-hero {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }

  .create-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .create-panel {
    position: static;
    order: -1;
  }
}

@media (max-width: 860px) {
  .create-view {
    padding: 0 14px 96px;
  }

  .create-hero {
    padding: 22px 0 18px;
  }

  .hero-text h1 {
    font-size: 28px;
  }

  .lead {
    font-size: 12.5px;
  }

  .theme-cards {
    grid-template-columns: minmax(0, 1fr);
  }

  .theme-card {
    flex-direction: row;
  }

  .tc-art {
    width: 128px;
    height: auto;
    min-height: 140px;
    flex-shrink: 0;
    border-bottom: 0;
    border-right: 1px solid var(--ink);
  }

  .archive-item {
    grid-template-columns: 46px minmax(0, 1fr);
    gap: 9px 11px;
  }

  .arc-thumb {
    width: 46px;
    height: 46px;
  }

  .arc-actions {
    grid-column: 1 / -1;
  }

  .arc-btn {
    flex: 1;
  }

  .work-form {
    padding: 18px 15px 16px;
  }
}
</style>
