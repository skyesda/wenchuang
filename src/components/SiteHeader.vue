<script setup>
defineProps({
  view: { type: String, default: 'create' },
  health: { type: Object, default: () => ({ loading: true, configured: false, model: '' }) },
  hasProject: { type: Boolean, default: false },
  projectTitle: { type: String, default: '' },
  theme: { type: String, default: 'light' },
})
const emit = defineEmits(['navigate', 'toggle-theme', 'open-settings'])

const items = [
  { key: 'create', no: '01', label: '选主题', sub: '选老街与细节' },
  { key: 'patterns', no: '02', label: '设计工作台', sub: '生成与调整图案' },
  { key: 'products', no: '03', label: '产品样机', sub: '预览三款产品' },
  { key: 'delivery', no: '04', label: '交付文件', sub: '检查与下载' },
]

function go(key) {
  emit('navigate', key)
}

function toggleTheme() {
  emit('toggle-theme')
}
</script>

<template>
  <header class="site-header">
    <div class="header-inner">
      <button class="brand" type="button" aria-label="街巷纹样 首页" @click="go('create')">
        <span class="brand-mark" aria-hidden="true">
          <b>街</b>
          <i>巷</i>
        </span>
        <span class="brand-text">
          <strong>街巷纹样</strong>
          <em>老街文创图案设计助手</em>
        </span>
      </button>

      <nav class="desktop-nav" aria-label="设计流程">
        <button
          v-for="item in items"
          :key="item.key"
          type="button"
          class="nav-item"
          :class="{ active: view === item.key }"
          :disabled="!hasProject && (item.key === 'products' || item.key === 'delivery')"
          :aria-current="view === item.key ? 'page' : undefined"
          @click="go(item.key)"
        >
          <span class="nav-no">{{ item.no }}</span>
          <span class="nav-label">{{ item.label }}</span>
        </button>
      </nav>

      <div class="header-right">
        <span v-if="projectTitle" class="project-chip" :title="`当前方案：《${projectTitle}》`">
          <i aria-hidden="true"></i>
          <span>《{{ projectTitle }}》</span>
        </span>
        <span
          class="service-state"
          :class="{ ok: health.configured, off: !health.loading && !health.configured }"
          role="status"
        >
          <i aria-hidden="true"></i>
          <template v-if="health.loading">检查中…</template>
          <template v-else-if="health.configured">已就绪</template>
          <template v-else>暂不可用</template>
        </span>
        <button
          type="button"
          class="settings-btn"
          aria-label="打开服务配置"
          title="配置生图服务与对话模型"
          @click="emit('open-settings')"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3.2" />
            <path
              d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.7 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.7a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.7a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.3 9c.16.62.7 1.04 1.34 1.03H21a2 2 0 1 1 0 4h-.09A1.7 1.7 0 0 0 19.4 15Z"
            />
          </svg>
          <span class="st-label">配置</span>
        </button>
        <button
          type="button"
          class="theme-toggle"
          role="switch"
          :aria-checked="theme === 'dark'"
          :aria-label="theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'"
          :title="theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'"
          @click="toggleTheme"
        >
          <span class="tt-icon" aria-hidden="true">
            <svg
              v-if="theme === 'dark'"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
            >
              <circle cx="12" cy="12" r="4.2" />
              <path
                d="M12 2.6v2.4M12 19v2.4M2.6 12H5M19 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7"
              />
            </svg>
            <svg
              v-else
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M20.4 14.2A8.4 8.4 0 1 1 9.8 3.6a6.8 6.8 0 0 0 10.6 10.6Z" />
            </svg>
          </span>
          <span class="tt-label">{{ theme === 'dark' ? '浅色' : '深色' }}</span>
        </button>
      </div>
    </div>
  </header>

  <!-- 手机端底部导航放在 header 之外：header 的 backdrop-filter 会让内部 fixed 定位相对 header 计算 -->
  <nav class="mobile-nav" aria-label="设计流程（手机）">
    <button
      v-for="item in items"
      :key="item.key"
      type="button"
      class="m-item"
      :class="{ active: view === item.key }"
      :disabled="!hasProject && (item.key === 'products' || item.key === 'delivery')"
      @click="go(item.key)"
    >
      <span class="m-no">{{ item.no }}</span>
      <span>{{ item.label }}</span>
    </button>
  </nav>
</template>

<style scoped>
.site-header {
  position: sticky;
  top: 0;
  z-index: 60;
  background: var(--header-bg);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--line);
  transition:
    background-color 0.22s ease,
    border-color 0.22s ease;
}

.header-inner {
  max-width: 1560px;
  margin: 0 auto;
  padding: 0 24px;
  height: 62px;
  display: flex;
  align-items: center;
  gap: 22px;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  text-align: left;
  color: var(--ink);
}

.brand-mark {
  display: inline-flex;
  color: var(--brick);
}

.brand-text {
  display: inline-flex;
  flex-direction: column;
  line-height: 1.12;
}

.brand-text strong {
  font-family: var(--serif);
  font-size: 18px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--ink);
}

.brand-text em {
  margin-top: 2px;
  font-style: normal;
  font-size: 11px;
  color: var(--muted);
  letter-spacing: 0.04em;
}

.desktop-nav {
  display: flex;
  align-items: stretch;
  align-self: stretch;
  gap: 2px;
  margin-left: 6px;
  padding: 0 4px;
}

.nav-item {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 0 14px;
  font-size: 13.5px;
  color: var(--ink-2);
  transition:
    color 0.16s ease,
    background 0.16s ease;
  white-space: nowrap;
  border-radius: 4px 4px 0 0;
}

.nav-no {
  font-family: var(--serif);
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  letter-spacing: 0.04em;
  transition: color 0.16s ease;
}

.nav-item::after {
  content: '';
  position: absolute;
  left: 14px;
  right: 14px;
  bottom: 0;
  height: 2px;
  background: var(--brick);
  transform: scaleX(0);
  transform-origin: left center;
  transition: transform 0.2s ease;
}

.nav-item:hover:not(:disabled) {
  color: var(--ink);
  background: var(--brick-tint);
}

.nav-item.active {
  color: var(--ink);
  font-weight: 600;
}

.nav-item.active .nav-no {
  color: var(--brick);
}

.nav-item.active::after {
  transform: scaleX(1);
}

.nav-item:disabled {
  opacity: 0.38;
}

.header-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 14px;
  flex-shrink: 0;
}

.project-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--paper-3);
  font-size: 12px;
  color: var(--ink-2);
  max-width: 190px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.project-chip i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--brick);
  flex-shrink: 0;
}

.service-state {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
  flex-shrink: 0;
}

.service-state i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ochre);
}

.service-state.ok i {
  background: var(--ok-dot);
}

.service-state.off {
  color: var(--brick);
}

.service-state.off i {
  background: var(--brick);
}

.settings-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  background: var(--paper-3);
  color: var(--ink-2);
  font-size: 12px;
  line-height: 1;
  white-space: nowrap;
  flex-shrink: 0;
  transition:
    color 0.16s ease,
    border-color 0.16s ease,
    background-color 0.16s ease;
}

.settings-btn:hover {
  border-color: var(--brick);
  color: var(--brick);
}

.settings-btn:active {
  transform: translateY(1px);
}

.theme-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  background: var(--paper-3);
  color: var(--ink-2);
  font-size: 12px;
  line-height: 1;
  white-space: nowrap;
  flex-shrink: 0;
  transition:
    color 0.16s ease,
    border-color 0.16s ease,
    background-color 0.16s ease;
}

.theme-toggle:hover {
  border-color: var(--brick);
  color: var(--brick);
}

.theme-toggle:active {
  transform: translateY(1px);
}

.tt-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--brick);
}

.mobile-nav {
  display: none;
  border-top: 1px solid var(--line);
}

@media (max-width: 1080px) {
  .project-chip {
    display: none;
  }
}

@media (max-width: 860px) {
  .header-inner {
    height: 54px;
    padding: 0 14px;
    gap: 10px;
  }

  .brand {
    gap: 8px;
    min-width: 0;
  }

  .brand-text strong {
    font-size: 17px;
  }

  .brand-text em {
    display: none;
  }

  .desktop-nav {
    display: none;
  }

  .header-right {
    gap: 8px;
  }

  .service-state {
    font-size: 11px;
    gap: 5px;
  }

  .theme-toggle,
  .settings-btn {
    height: 30px;
    padding: 0 9px;
    gap: 5px;
    font-size: 11px;
  }

  .settings-btn .st-label {
    display: none;
  }

  .mobile-nav {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 70;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    background: var(--paper-3);
    border-top: 1px solid var(--line);
    padding-bottom: env(safe-area-inset-bottom);
    transition:
      background-color 0.22s ease,
      border-color 0.22s ease;
  }

  .m-item {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    height: 52px;
    font-size: 12px;
    color: var(--muted);
    border-top: 2px solid transparent;
  }

  .m-no {
    font-family: var(--serif);
    font-size: 9.5px;
    letter-spacing: 0.06em;
    opacity: 0.7;
  }

  .m-item.active {
    color: var(--brick);
    border-top-color: var(--brick);
    font-weight: 600;
  }

  .m-item:disabled {
    opacity: 0.38;
  }
}

@media (max-width: 380px) {
  .theme-toggle .tt-label {
    display: none;
  }

  .service-state {
    display: none;
  }

  .service-state {
    font-size: 10.5px;
  }
}

/* ============ 江城印谱 · 报头式页头 ============ */
.site-header {
  background:
    linear-gradient(180deg, rgba(255, 252, 244, 0.55), transparent 70%),
    var(--header-bg);
  border-bottom: 1px solid var(--line-strong);
  box-shadow:
    0 1px 0 var(--paper-3),
    0 3px 0 -1px var(--line);
}

.site-header::before {
  content: '';
  display: block;
  height: 3px;
  background: var(--ink);
  opacity: 0.88;
}

.header-inner {
  height: 70px;
  gap: 26px;
  padding: 0 28px;
}

.brand {
  gap: 12px;
  align-items: center;
}

.brand-mark {
  position: relative;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  align-items: center;
  justify-items: center;
  padding: 4px;
  background: var(--brick);
  color: var(--on-accent);
  font-family: var(--serif);
  font-size: 15px;
  font-weight: 900;
  line-height: 1;
  border-radius: 2px;
  box-shadow:
    inset 0 0 0 1.5px rgba(255, 250, 240, 0.78),
    inset 0 0 0 3px var(--brick),
    3px 3px 0 rgba(23, 38, 43, 0.2);
  transform: rotate(-1.5deg);
}

.brand-mark b,
.brand-mark i {
  font-style: normal;
  font-weight: 900;
  opacity: 0.94;
}

.brand-mark i {
  opacity: 0.82;
  transform: translateY(2px);
}

.brand-text strong {
  font-size: 21px;
  letter-spacing: 0.12em;
  font-weight: 900;
}

.brand-text em {
  position: relative;
  margin-top: 3px;
  font-family: var(--serif);
  font-size: 10.5px;
  letter-spacing: 0.16em;
  color: var(--muted);
}

.brand-text em::before {
  content: 'EST. 2026 · 江城';
  margin-right: 8px;
  padding-right: 8px;
  border-right: 1px solid var(--line-strong);
  font-family: var(--label);
  font-size: 8.5px;
  letter-spacing: 0.14em;
  color: var(--brick);
}

.desktop-nav {
  gap: 0;
  margin-left: 4px;
  padding: 0;
  border-left: 1px solid var(--line);
}

.nav-item {
  gap: 7px;
  padding: 0 17px;
  font-family: var(--serif);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.04em;
  border-radius: 0;
  border-right: 1px solid var(--line);
}

.nav-item::after {
  left: 0;
  right: 0;
  height: 3px;
  background: var(--brick);
}

.nav-no {
  font-family: var(--label);
  font-size: 9.5px;
  font-weight: 400;
  letter-spacing: 0.08em;
  padding: 1px 4px;
  border: 1px solid var(--line-strong);
  color: var(--muted);
  line-height: 1.2;
}

.nav-item:hover:not(:disabled) {
  background: var(--brick-tint);
}

.nav-item.active {
  background: var(--paper-3);
}

.nav-item.active .nav-no {
  border-color: var(--brick);
  background: var(--brick);
  color: var(--on-accent);
}

.header-right {
  gap: 10px;
}

.project-chip {
  border-radius: 2px;
  border-color: var(--line-strong);
  background: transparent;
  font-family: var(--serif);
  letter-spacing: 0.02em;
  padding: 5px 9px;
}

.project-chip i {
  border-radius: 0;
  width: 7px;
  height: 7px;
  transform: rotate(45deg);
}

.service-state {
  height: 32px;
  gap: 6px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 2px;
  background: var(--paper-3);
  font-family: var(--serif);
  font-size: 11.5px;
  letter-spacing: 0.04em;
}

.service-state i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
}

.settings-btn,
.theme-toggle {
  height: 32px;
  padding: 0 11px;
  border-radius: 2px;
  border-color: var(--line-strong);
  background: transparent;
  font-family: var(--serif);
  letter-spacing: 0.04em;
  transition:
    background 0.16s ease,
    color 0.16s ease,
    border-color 0.16s ease,
    transform 0.16s ease;
}

.settings-btn:hover,
.theme-toggle:hover {
  background: var(--brick);
  border-color: var(--brick);
  color: var(--on-accent);
}

.settings-btn:hover :deep(svg),
.theme-toggle:hover .tt-icon {
  color: var(--on-accent);
}

.tt-icon {
  color: var(--brick);
}

@media (max-width: 1180px) {
  .header-inner {
    gap: 16px;
    padding: 0 20px;
  }

  .nav-item {
    padding: 0 12px;
    font-size: 13px;
  }
}

@media (max-width: 1080px) {
  .project-chip {
    display: none;
  }
}

@media (max-width: 860px) {
  .header-inner {
    height: 56px;
    padding: 0 14px;
    gap: 10px;
  }

  .brand-mark {
    width: 32px;
    height: 32px;
    font-size: 12px;
    padding: 3px;
  }

  .brand-text strong {
    font-size: 17px;
    letter-spacing: 0.08em;
  }

  .brand-text em {
    display: none;
  }

  .desktop-nav {
    display: none;
  }

  .header-right {
    gap: 7px;
  }

  .service-state {
    height: 30px;
    padding: 0 8px;
    font-size: 11px;
  }

  .theme-toggle,
  .settings-btn {
    height: 30px;
    padding: 0 9px;
    gap: 5px;
    font-size: 11px;
  }

  .settings-btn .st-label {
    display: none;
  }

  .mobile-nav {
    background: var(--paper-3);
    border-top: 2px solid var(--ink);
    box-shadow: 0 -1px 0 var(--line);
  }

  .m-item {
    font-family: var(--serif);
    font-size: 12px;
    letter-spacing: 0.03em;
  }

  .m-item.active {
    background: var(--brick-tint);
    color: var(--brick);
    border-top-color: var(--brick);
  }
}

@media (max-width: 380px) {
  .theme-toggle .tt-label {
    display: none;
  }

  .service-state {
    display: none;
  }
}
</style>
