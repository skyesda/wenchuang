<script setup>
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { defaultSettings, maskKey, sanitizeSettings, servicePayload } from '../shared/settings.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  settings: { type: Object, default: () => defaultSettings() },
  health: { type: Object, default: () => ({ loading: true, configured: false, model: '' }) },
})
const emit = defineEmits(['close', 'save', 'notify'])

const draft = reactive(defaultSettings())
const showImageKey = ref(false)
const showChatKey = ref(false)
const imageModels = ref([])
const chatModels = ref([])
const imageTest = reactive({ busy: false, ok: false, text: '' })
const chatTest = reactive({ busy: false, ok: false, text: '' })
const saving = ref(false)

function resetDraft() {
  const clean = sanitizeSettings(props.settings)
  draft.image = { ...clean.image }
  draft.chat = { ...clean.chat }
  imageTest.ok = false
  imageTest.text = ''
  chatTest.ok = false
  chatTest.text = ''
}

watch(
  () => props.open,
  (open) => {
    if (open) resetDraft()
  },
  { immediate: true },
)

function clearImageTest() {
  if (imageTest.busy || chatTest.busy) return
  imageTest.ok = false
  imageTest.text = ''
  chatTest.ok = false
  chatTest.text = ''
}

async function readJson(res) {
  try {
    return await res.json()
  } catch {
    return null
  }
}

async function pullModels(kind) {
  const target = kind === 'image' ? imageModels : chatModels
  const test = kind === 'image' ? imageTest : chatTest
  test.busy = true
  test.ok = false
  test.text = ''
  try {
    const res = await fetch('/api/design/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ service: servicePayload(draft, kind) }),
    })
    const data = await readJson(res)
    if (!res.ok || !data?.models) throw new Error(data?.error || '连接失败')
    target.value = kind === 'image' ? data.image || data.models : data.chat || data.models
    const current = draft[kind].model
    const exists = data.models.includes(current)
    test.ok = true
    test.text = exists
      ? `连接正常 · 共 ${data.models.length} 个模型 · 当前模型可用`
      : `连接正常 · 共 ${data.models.length} 个模型 · 但列表中没有「${current}」，请重新选择`
    if (!exists && target.value.length) draft[kind].model = target.value[0]
  } catch (error) {
    test.ok = false
    test.text = error?.message || '连接失败，请检查服务地址与密钥'
  } finally {
    test.busy = false
  }
}

async function testChat() {
  chatTest.busy = true
  chatTest.ok = false
  chatTest.text = ''
  try {
    const res = await fetch('/api/design/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service: servicePayload(draft, 'chat'),
        messages: [
          { role: 'system', content: '你是连通性测试助手，只回复用户要求的词。' },
          { role: 'user', content: '只回复两个字：正常' },
        ],
      }),
    })
    const data = await readJson(res)
    if (!res.ok || !data?.content) throw new Error(data?.error || '连接失败')
    chatTest.ok = true
    chatTest.text = `连接正常 · ${data.model || draft.chat.model} 已回复`
  } catch (error) {
    chatTest.ok = false
    chatTest.text = error?.message || '连接失败，请检查服务地址、模型与密钥'
  } finally {
    chatTest.busy = false
  }
}

function restoreDefaults() {
  const base = defaultSettings()
  draft.image = { ...base.image }
  draft.chat = { ...base.chat }
  imageModels.value = []
  chatModels.value = []
  imageTest.ok = false
  imageTest.text = ''
  chatTest.ok = false
  chatTest.text = ''
  emit('notify', '已填入默认配置，点击「保存配置」后生效。')
}

function save() {
  if (saving.value) return
  saving.value = true
  const clean = sanitizeSettings(draft)
  emit('save', clean)
  window.setTimeout(() => {
    saving.value = false
  }, 200)
}

function onKeydown(event) {
  if (event.key === 'Escape' && props.open) emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <Transition name="cfg">
      <div v-if="open" class="cfg-mask" @click.self="emit('close')">
        <section class="cfg-panel" role="dialog" aria-modal="true" aria-label="服务配置">
          <header class="cfg-head">
            <div>
              <span class="cfg-kicker">右上角 · 自主配置</span>
              <h2>服务配置</h2>
            </div>
            <button type="button" class="cfg-close" aria-label="关闭配置" @click="emit('close')">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
              </svg>
            </button>
          </header>

          <div class="cfg-body">
            <p class="cfg-intro">
              两项配置都只保存在本机浏览器，不会写进代码或安装包。密钥留空时，使用服务端
              <code>.env.local</code> 中预先配置的密钥。
            </p>

            <!-- 生图服务 -->
            <section class="cfg-card">
              <div class="cfg-card-head">
                <div>
                  <h3>生图服务</h3>
                  <p>用于生成三套图案</p>
                </div>
                <span class="cfg-badge" :class="{ ok: health.configured, off: !health.loading && !health.configured }">
                  {{ health.loading ? '检查中…' : health.configured ? '服务可用' : '未配置' }}
                </span>
              </div>

              <label class="cfg-field">
                <span>服务地址</span>
                <input
                  v-model.trim="draft.image.baseUrl"
                  type="url"
                  spellcheck="false"
                  placeholder="https://example.com/v1"
                  autocomplete="off"
                  @input="clearImageTest"
                />
              </label>

              <label class="cfg-field">
                <span>生图模型</span>
                <input
                  v-model.trim="draft.image.model"
                  type="text"
                  list="cfg-image-models"
                  spellcheck="false"
                  placeholder="qwen-image-3.0-pro"
                  autocomplete="off"
                  @input="clearImageTest"
                />
                <datalist id="cfg-image-models">
                  <option v-for="m in imageModels" :key="m" :value="m"></option>
                </datalist>
              </label>

              <label class="cfg-field">
                <span>API Key <em>留空沿用服务端密钥</em></span>
                <span class="key-wrap">
                  <input
                    v-model.trim="draft.image.apiKey"
                    :type="showImageKey ? 'text' : 'password'"
                    spellcheck="false"
                    autocomplete="off"
                    :placeholder="health.configured ? '已配置服务端密钥（可留空）' : '粘贴你的生图服务 Key'"
                    @input="clearImageTest"
                  />
                  <button
                    v-if="draft.image.apiKey"
                    type="button"
                    class="key-eye"
                    :aria-label="showImageKey ? '隐藏密钥' : '显示密钥'"
                    @click="showImageKey = !showImageKey"
                  >
                    {{ showImageKey ? '隐藏' : '显示' }}
                  </button>
                </span>
                <small v-if="draft.image.apiKey">当前：{{ maskKey(draft.image.apiKey) }}</small>
              </label>

              <label class="cfg-field short">
                <span>单套超时（秒）<em>20–300</em></span>
                <input
                  v-model.number="draft.image.timeoutSec"
                  type="number"
                  min="20"
                  max="300"
                  step="10"
                  @input="clearImageTest"
                />
              </label>

              <div class="cfg-test">
                <button type="button" class="cfg-btn" :disabled="imageTest.busy" @click="pullModels('image')">
                  {{ imageTest.busy ? '正在连接…' : '测试连接并拉取模型' }}
                </button>
                <span v-if="imageTest.text" class="cfg-result" :class="{ ok: imageTest.ok, bad: !imageTest.ok }">{{
                  imageTest.text
                }}</span>
              </div>
            </section>

            <!-- 对话模型 -->
            <section class="cfg-card">
              <div class="cfg-card-head">
                <div>
                  <h3>对话大模型</h3>
                  <p>用于「AI 文案助手」起草标题与文案</p>
                </div>
                <span class="cfg-badge soft">可选</span>
              </div>

              <label class="cfg-field">
                <span>服务地址</span>
                <input
                  v-model.trim="draft.chat.baseUrl"
                  type="url"
                  spellcheck="false"
                  placeholder="https://example.com/v1"
                  autocomplete="off"
                  @input="clearImageTest"
                />
              </label>

              <label class="cfg-field">
                <span>对话模型</span>
                <input
                  v-model.trim="draft.chat.model"
                  type="text"
                  list="cfg-chat-models"
                  spellcheck="false"
                  placeholder="deepseek-v4.1-flash"
                  autocomplete="off"
                  @input="clearImageTest"
                />
                <datalist id="cfg-chat-models">
                  <option v-for="m in chatModels" :key="m" :value="m"></option>
                </datalist>
              </label>

              <label class="cfg-field">
                <span>API Key <em>留空沿用服务端密钥或生图 Key</em></span>
                <span class="key-wrap">
                  <input
                    v-model.trim="draft.chat.apiKey"
                    :type="showChatKey ? 'text' : 'password'"
                    spellcheck="false"
                    autocomplete="off"
                    placeholder="粘贴对话模型 Key（可留空）"
                    @input="clearImageTest"
                  />
                  <button
                    v-if="draft.chat.apiKey"
                    type="button"
                    class="key-eye"
                    :aria-label="showChatKey ? '隐藏密钥' : '显示密钥'"
                    @click="showChatKey = !showChatKey"
                  >
                    {{ showChatKey ? '隐藏' : '显示' }}
                  </button>
                </span>
                <small v-if="draft.chat.apiKey">当前：{{ maskKey(draft.chat.apiKey) }}</small>
              </label>

              <div class="cfg-field">
                <span class="temp-top">
                  <span>创意度</span>
                  <em>{{ Number(draft.chat.temperature).toFixed(1) }}</em>
                </span>
                <input
                  v-model.number="draft.chat.temperature"
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.1"
                  class="cfg-range"
                  @input="clearImageTest"
                />
                <div class="temp-scale" aria-hidden="true"><span>稳重</span><span>均衡</span><span>发散</span></div>
              </div>

              <div class="cfg-test">
                <button type="button" class="cfg-btn" :disabled="chatTest.busy" @click="pullModels('chat')">
                  拉取模型列表
                </button>
                <button type="button" class="cfg-btn primary" :disabled="chatTest.busy" @click="testChat">
                  {{ chatTest.busy ? '正在测试…' : '测试对话' }}
                </button>
              </div>
              <p v-if="chatTest.text" class="cfg-result block" :class="{ ok: chatTest.ok, bad: !chatTest.ok }">
                {{ chatTest.text }}
              </p>
            </section>
          </div>

          <footer class="cfg-foot">
            <button type="button" class="cfg-btn ghost" @click="restoreDefaults">恢复默认</button>
            <div class="cfg-foot-right">
              <button type="button" class="cfg-btn" @click="emit('close')">取消</button>
              <button type="button" class="cfg-btn primary" :disabled="saving" @click="save">保存配置</button>
            </div>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.cfg-mask {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: flex;
  justify-content: flex-end;
  background: var(--backdrop);
}

.cfg-panel {
  width: min(480px, 100%);
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--paper-3);
  border-left: 1px solid var(--line);
  box-shadow: -24px 0 60px var(--shadow-strong);
  color: var(--ink);
}

.cfg-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--line);
  background: var(--paper-3);
}

.cfg-kicker {
  display: block;
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--brick);
  margin-bottom: 3px;
}

.cfg-head h2 {
  font-size: 20px;
  letter-spacing: 0.03em;
}

.cfg-close {
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  transition:
    color 0.15s ease,
    border-color 0.15s ease;
}

.cfg-close:hover {
  color: var(--brick);
  border-color: var(--brick);
}

.cfg-body {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.cfg-intro {
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--muted);
}

.cfg-intro code {
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  font-size: 11.5px;
  padding: 1px 5px;
  border-radius: 3px;
  background: var(--code-bg);
  color: var(--ink-2);
}

.cfg-card {
  padding: 14px 14px 16px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cfg-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.cfg-card-head h3 {
  font-size: 15.5px;
  letter-spacing: 0.02em;
}

.cfg-card-head p {
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--muted);
}

.cfg-badge {
  flex-shrink: 0;
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--line);
  color: var(--muted);
  white-space: nowrap;
}

.cfg-badge.ok {
  color: var(--ok);
  border-color: var(--ok-border);
  background: var(--ok-bg);
}

.cfg-badge.off {
  color: var(--danger-ink);
  border-color: var(--danger-line);
  background: var(--danger-bg);
}

.cfg-badge.soft {
  color: var(--ink-2);
  background: var(--paper-2);
}

.cfg-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  color: var(--ink-2);
}

.cfg-field > span:first-child,
.temp-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-weight: 600;
  color: var(--ink);
}

.cfg-field em {
  font-style: normal;
  font-weight: 400;
  font-size: 11px;
  color: var(--muted);
}

.cfg-field input[type='url'],
.cfg-field input[type='text'],
.cfg-field input[type='password'],
.cfg-field input[type='number'] {
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--line-strong);
  border-radius: 5px;
  background: var(--paper-3);
  color: var(--ink);
  font-size: 12.5px;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.cfg-field input::placeholder {
  color: var(--placeholder);
}

.cfg-field input:focus {
  outline: none;
  border-color: var(--brick);
  background: var(--surface);
}

.cfg-field.short input {
  max-width: 140px;
}

.cfg-field small {
  font-size: 11px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.key-wrap {
  position: relative;
  display: block;
}

.key-wrap input {
  padding-right: 54px !important;
}

.key-eye {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  height: 26px;
  padding: 0 8px;
  border-radius: 4px;
  font-size: 11.5px;
  color: var(--brick);
  background: var(--brick-tint);
}

.key-eye:hover {
  background: var(--brick-soft);
}

.temp-top em {
  font-variant-numeric: tabular-nums;
}

.cfg-range {
  width: 100%;
  accent-color: var(--brick);
  height: 22px;
  cursor: pointer;
}

.temp-scale {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--muted);
}

.cfg-test {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.cfg-btn {
  height: 34px;
  padding: 0 13px;
  border: 1px solid var(--line-strong);
  border-radius: 5px;
  background: var(--paper-3);
  color: var(--ink);
  font-size: 12.5px;
  white-space: nowrap;
  transition:
    border-color 0.15s ease,
    color 0.15s ease,
    background-color 0.15s ease,
    opacity 0.15s ease;
}

.cfg-btn:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
}

.cfg-btn:disabled {
  opacity: 0.55;
}

.cfg-btn.primary {
  background: var(--brick);
  border-color: var(--brick);
  color: var(--on-accent);
  font-weight: 600;
}

.cfg-btn.primary:hover:not(:disabled) {
  background: var(--brick-hover);
  border-color: var(--brick-hover);
  color: var(--on-accent);
}

.cfg-btn.ghost {
  border-color: transparent;
  background: transparent;
  color: var(--muted);
  padding: 0 6px;
}

.cfg-btn.ghost:hover {
  color: var(--brick);
}

.cfg-result {
  font-size: 11.5px;
  line-height: 1.6;
  padding: 5px 9px;
  border-radius: 4px;
  flex: 1 1 100%;
}

.cfg-result.block {
  flex: none;
}

.cfg-result.ok {
  color: var(--ok);
  background: var(--ok-bg);
  border: 1px solid var(--ok-border);
}

.cfg-result.bad {
  color: var(--danger-ink);
  background: var(--danger-bg);
  border: 1px solid var(--danger-line);
}

.cfg-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 20px calc(14px + env(safe-area-inset-bottom));
  border-top: 1px solid var(--line);
  background: var(--paper-3);
}

.cfg-foot-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cfg-enter-active,
.cfg-leave-active {
  transition: opacity 0.2s ease;
}

.cfg-enter-active .cfg-panel,
.cfg-leave-active .cfg-panel {
  transition: transform 0.24s cubic-bezier(0.22, 0.8, 0.3, 1);
}

.cfg-enter-from,
.cfg-leave-to {
  opacity: 0;
}

.cfg-enter-from .cfg-panel,
.cfg-leave-to .cfg-panel {
  transform: translateX(36px);
}

@media (max-width: 520px) {
  .cfg-panel {
    width: 100%;
    border-left: 0;
  }

  .cfg-head {
    padding: 14px 16px 12px;
  }

  .cfg-body {
    padding: 12px 14px 16px;
  }

  .cfg-foot {
    padding-left: 14px;
    padding-right: 14px;
  }
}
</style>
