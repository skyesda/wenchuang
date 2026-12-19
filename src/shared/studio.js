export const IMAGE_MODEL = 'qwen-image-3.0-pro'
export const IMAGE_ENDPOINT = '/api/design/image'

export const PRESET_THEMES = [
  {
    key: '黎黄陂路',
    slug: 'lihuangpi',
    en: 'LIHUANGPI ROAD',
    region: '武汉 · 江岸',
    era: '1900 年代起',
    line: '梧桐树影，红砖慢生活',
    subject:
      '黎黄陂路老街街角：二至三层的红砖老洋房沿街排开，拱券门窗、红瓦坡屋顶与老虎窗，街边高大梧桐树影、旧式铸铁路灯、一辆自行车与街角咖啡座',
    tileMotifs: '梧桐叶、红砖拱券、咖啡杯、自行车轮、旧式街灯、老街路牌',
    posterSubject: '梧桐树荫下的一排红砖老洋房、拱券窗、街角路灯与一辆自行车',
    noteHint: '红砖洋房、拱券门窗、梧桐树影、街角咖啡座',
    points: ['红砖清水墙', '拱券门窗', '红瓦坡屋顶', '梧桐树影'],
    references: [
      {
        org: '武汉市江岸区人民政府',
        title: '官方网站 · 区情与历史文化街区公开信息',
        url: 'https://www.jiangan.gov.cn/',
      },
      {
        org: '武汉市人民政府',
        title: '官方网站 · 城市概况与历史建筑公开信息',
        url: 'https://www.wuhan.gov.cn/',
      },
    ],
  },
  {
    key: '巴公房子',
    slug: 'bagong',
    en: 'BAGONG HOUSE',
    region: '武汉 · 江岸 · 黎黄陂路',
    era: '1910 年建成',
    line: '红砖转角，百年砖木楼',
    subject:
      '巴公房子标志性的街角立面：地上三层红砖清水墙、白色水平线脚、连续拱券门窗与立柱、露台曲栏、红瓦坡屋顶，沿街展开的锐角三角形转角与尖角三楼轮廓，保留古典复兴式砖木楼原有比例与细部',
    tileMotifs: '红砖回纹、三角形转角、拱券窗、露台曲栏、檐口线脚、梧桐叶',
    posterSubject:
      '巴公房子地上三层的红砖转角立面：沿街展开的锐角三角形转角、连续拱券窗、白色水平线脚、露台曲栏与街角梧桐，屋顶为低缓红瓦坡屋顶；建筑必须保持三层，不添加穹顶、高塔或多余楼层',
    noteHint: '红砖清水墙、白色线脚、连续拱券、三角形转角、露台曲栏',
    points: ['红砖清水墙', '白色水平线脚', '连续拱券窗', '三层三角转角'],
    references: [
      {
        org: '武汉市江岸区人民政府',
        title: '官方网站 · 区情与历史文化街区公开信息',
        url: 'https://www.jiangan.gov.cn/',
      },
      {
        org: '武汉市人民政府',
        title: '官方网站 · 城市概况与历史建筑公开信息',
        url: 'https://www.wuhan.gov.cn/',
      },
    ],
  },
  {
    key: '大智门火车站',
    slug: 'dazhimen',
    en: 'DAZHIMEN STATION',
    region: '武汉 · 江岸 · 京汉大道',
    era: '1903 年建成',
    line: '四堡对称，百年站房',
    subject:
      '大智门火车站法式历史站房：对称的四堡式立面，中央半圆形大拱窗，拱窗左右两侧各有两座塔堡，钟楼与坡屋顶，清水砖墙与石材线脚，建筑端庄对称、比例准确，保留原有立面结构',
    tileMotifs: '半圆拱窗、四堡塔楼、铁轨枕木、老时钟、火车轮、梧桐叶',
    posterSubject: '大智门火车站对称的四堡式站房、中央半圆大拱窗与钟楼，远处一列蒸汽火车剪影',
    noteHint: '四堡对称立面、中央半圆拱窗、钟楼坡屋顶、清水砖墙',
    points: ['四堡对称立面', '中央半圆拱窗', '钟楼坡屋顶', '清水砖墙石线脚'],
    references: [
      {
        org: '武汉市江岸区人民政府',
        title: '官方网站 · 区情与历史文化街区公开信息',
        url: 'https://www.jiangan.gov.cn/',
      },
      {
        org: '武汉市人民政府',
        title: '官方网站 · 城市概况与历史建筑公开信息',
        url: 'https://www.wuhan.gov.cn/',
      },
    ],
  },
]

export const STYLES = [
  {
    key: 'woodcut',
    no: '01',
    cn: '木刻街角',
    en: 'WOODCUT CORNER',
    desc: '建筑主画面',
    summary: '复古木刻版画，刀痕清晰，把街角建筑收进方形画面。',
    palette: { bg: '#F3EBD8', ink: '#20323C', accent: '#B4472F', soft: '#C79743', cream: '#FBF5E7' },
  },
  {
    key: 'tile',
    no: '02',
    cn: '花砖纹样',
    en: 'TILE PATTERN',
    desc: '满版花砖纹样',
    summary: '连续花砖铺满整幅，适合帆布袋和大面积印花。',
    palette: { bg: '#2B3F36', ink: '#F4EAD4', accent: '#DCA547', soft: '#C66B4D', cream: '#F7EEDB' },
  },
  {
    key: 'poster',
    no: '03',
    cn: '招贴剪影',
    en: 'POSTER SILHOUETTE',
    desc: '复古城市招贴',
    summary: '几何色块与剪纸轮廓，远看醒目、近看有老城温度。',
    palette: { bg: '#EFE2C6', ink: '#1F3540', accent: '#CB5438', soft: '#D6A13F', cream: '#FBF4E2' },
  },
]

export const STYLE_KEYS = STYLES.map((style) => style.key)
export const STYLE_BY_KEY = Object.fromEntries(STYLES.map((style) => [style.key, style]))

export const PRODUCTS = [
  {
    key: 'postcard',
    no: 'A',
    name: '明信片',
    en: 'POSTCARD',
    trim: { w: 148, h: 100 },
    bleed: 3,
    safe: 5,
    slug: 6,
    dpi: 300,
    material: '单面印刷 · 350g 特种纸',
    desc: '350g 特种纸 · 单面印刷 · 满版印刷',
  },
  {
    key: 'tote',
    no: 'B',
    name: '帆布袋',
    en: 'CANVAS TOTE',
    trim: { w: 300, h: 340 },
    bleed: 5,
    safe: 15,
    slug: 6,
    dpi: 300,
    material: '12oz 本白帆布 · 正面满版印花',
    desc: '12oz 本白帆布 · 正面满版印花',
  },
  {
    key: 'magnet',
    no: 'C',
    name: '冰箱贴',
    en: 'FRIDGE MAGNET',
    trim: { w: 80, h: 60 },
    bleed: 3,
    safe: 4,
    slug: 6,
    dpi: 300,
    material: 'PVC 软磁 · 单面印刷 · 圆角模切',
    desc: 'PVC 软磁 · 单面印刷 · 圆角模切',
  },
]

export const PRODUCT_BY_KEY = Object.fromEntries(PRODUCTS.map((product) => [product.key, product]))

export const PALETTE_FIELDS = [
  { key: 'bg', label: '底色', hint: '画面的底色' },
  { key: 'ink', label: '主色', hint: '标题、正文与线条' },
  { key: 'accent', label: '强调色', hint: '印章、英文名与底块' },
  { key: 'soft', label: '辅助色', hint: '次要装饰与过渡色' },
  { key: 'cream', label: '留白', hint: '卡纸、反白文字与高光' },
]

export const PALETTE_PRESETS = [
  {
    key: 'paper',
    name: '纸本原色',
    palette: { bg: '#F3EBD8', ink: '#20323C', accent: '#B4472F', soft: '#C79743', cream: '#FBF5E7' },
  },
  {
    key: 'brick',
    name: '红砖旧梦',
    palette: { bg: '#F0E3CE', ink: '#2A2622', accent: '#A63B27', soft: '#C99A4C', cream: '#FBF3E2' },
  },
  {
    key: 'indigo',
    name: '靛青夜色',
    palette: { bg: '#233742', ink: '#F1E8D6', accent: '#D2704A', soft: '#D3A552', cream: '#FAF4E6' },
  },
  {
    key: 'moss',
    name: '苔绿花砖',
    palette: { bg: '#2C4037', ink: '#F4EAD4', accent: '#DCA547', soft: '#C66B4D', cream: '#F7EEDB' },
  },
  {
    key: 'sand',
    name: '暖砂招贴',
    palette: { bg: '#EFE2C6', ink: '#1F3540', accent: '#CB5438', soft: '#D6A13F', cream: '#FBF4E2' },
  },
  {
    key: 'celadon',
    name: '青瓷雨',
    palette: { bg: '#E7EDE9', ink: '#1F3A38', accent: '#A8462F', soft: '#7E9B93', cream: '#F8FBF7' },
  },
  {
    key: 'postal',
    name: '邮政绿',
    palette: { bg: '#1F3B32', ink: '#F2E8D2', accent: '#D9A441', soft: '#C86B4B', cream: '#F8F0DE' },
  },
  {
    key: 'hankou',
    name: '夜汉口',
    palette: { bg: '#16242E', ink: '#EFE5D0', accent: '#E0765C', soft: '#D8B06A', cream: '#FBF4E4' },
  },
  {
    key: 'rubbing',
    name: '赭石拓片',
    palette: { bg: '#E9D9BF', ink: '#2A211B', accent: '#8C3B25', soft: '#B58A4B', cream: '#F8F0DF' },
  },
]

export const DESIGN_FRAMES = [
  { key: 'offset', label: '错位底块', hint: '右下垫一块错位的强调色，层次最足' },
  { key: 'border', label: '双线画框', hint: '米白卡纸配双线画框，适合留白' },
  { key: 'plain', label: '净版画芯', hint: '只留一圈细墨线，最克制' },
]

export const TEXTURE_RANGE = { min: 0, max: 2, step: 0.1 }

// 构图微调：以 100×100 的正方形构图坐标记录各文字元素与印章的位置、缩放、角度与图层层级
export const LAYOUT_DEFAULTS = {
  title: { x: 50, y: 78, scale: 1, z: 3 },
  en: { x: 50, y: 86, scale: 1, z: 2 },
  subtitle: { x: 50, y: 92, scale: 1, z: 1 },
  seal: { x: 88, y: 12, scale: 1, rotate: 0, z: 4 },
}

// 画质修正：对比度、饱和度与柔化（去噪点），默认值为原图直出
export const FIX_DEFAULTS = { contrast: 1, saturate: 1, smooth: 0 }
export const FIX_RANGE = {
  contrast: { min: 0.85, max: 1.25 },
  saturate: { min: 0.7, max: 1.35 },
  smooth: { min: 0, max: 1 },
}

export const LAYOUT_FIELDS = [
  { key: 'title', label: '主标题' },
  { key: 'en', label: '英文名' },
  { key: 'subtitle', label: '副标题' },
  { key: 'seal', label: '印章' },
]

export function defaultLayout() {
  return Object.fromEntries(LAYOUT_FIELDS.map(({ key }) => [key, { ...LAYOUT_DEFAULTS[key] }]))
}

export function defaultFix() {
  return { ...FIX_DEFAULTS }
}

export function defaultDesign(styleKey) {
  const style = STYLE_BY_KEY[styleKey] || STYLES[0]
  return {
    palette: { ...style.palette },
    title: '',
    en: '',
    subtitle: '',
    seal: '墨',
    frame: 'offset',
    texture: 1,
    stampOn: true,
    promptNote: '',
    layout: defaultLayout(),
    fix: defaultFix(),
  }
}

function cleanField(raw, max = 24) {
  return String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>"`\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function sanitizeHex(raw, fallback) {
  const text = String(raw || '').trim()
  if (/^#[0-9a-fA-F]{6}$/.test(text)) return text.toUpperCase()
  if (/^#[0-9a-fA-F]{3}$/.test(text)) {
    return `#${text[1]}${text[1]}${text[2]}${text[2]}${text[3]}${text[3]}`.toUpperCase()
  }
  return fallback
}

export function sanitizeDesign(styleKey, design) {
  const style = STYLE_BY_KEY[styleKey] || STYLES[0]
  const base = defaultDesign(styleKey)
  const src = design && typeof design === 'object' ? design : {}
  const palette = {}
  for (const field of PALETTE_FIELDS) {
    palette[field.key] = sanitizeHex(src.palette?.[field.key], style.palette[field.key])
  }
  const frame = DESIGN_FRAMES.some((item) => item.key === src.frame) ? src.frame : base.frame
  const rawTexture = Number(src.texture)
  const texture = Number.isFinite(rawTexture)
    ? Math.min(TEXTURE_RANGE.max, Math.max(TEXTURE_RANGE.min, Math.round(rawTexture * 10) / 10))
    : base.texture
  return {
    palette,
    title: cleanField(src.title, 12),
    en: cleanField(src.en, 26).toUpperCase(),
    subtitle: cleanField(src.subtitle, 26),
    seal: cleanField(src.seal, 2) || base.seal,
    frame,
    texture,
    stampOn: src.stampOn !== false,
    promptNote: cleanField(src.promptNote, 60),
    layout: sanitizeLayout(src.layout),
    fix: sanitizeFix(src.fix),
  }
}

export function sanitizeFix(fix) {
  const src = fix && typeof fix === 'object' ? fix : {}
  const out = {}
  for (const key of Object.keys(FIX_DEFAULTS)) {
    const { min, max } = FIX_RANGE[key]
    const num = Number(src[key])
    out[key] = Number.isFinite(num) ? Math.round(Math.min(max, Math.max(min, num)) * 100) / 100 : FIX_DEFAULTS[key]
  }
  return out
}

export function fixHasChanges(fix) {
  return JSON.stringify(sanitizeFix(fix)) !== JSON.stringify(FIX_DEFAULTS)
}

export function fixFilter(fix) {
  const clean = sanitizeFix(fix)
  const parts = []
  if (clean.contrast !== FIX_DEFAULTS.contrast) parts.push(`contrast(${clean.contrast})`)
  if (clean.saturate !== FIX_DEFAULTS.saturate) parts.push(`saturate(${clean.saturate})`)
  if (clean.smooth > 0) parts.push(`blur(${(clean.smooth * 0.6).toFixed(2)}px)`)
  return parts.length ? parts.join(' ') : 'none'
}

export function fixSummary(fix) {
  const clean = sanitizeFix(fix)
  return [
    `对比度 ${Math.round(clean.contrast * 100)}%`,
    `饱和度 ${Math.round(clean.saturate * 100)}%`,
    `柔化 ${Math.round(clean.smooth * 100)}%`,
  ].join(' / ')
}

function clampNumber(raw, min, max, fallback) {
  const num = Number(raw)
  if (!Number.isFinite(num)) return fallback
  return Math.round(Math.min(max, Math.max(min, num)) * 10) / 10
}

export function sanitizeLayout(layout) {
  const base = defaultLayout()
  const src = layout && typeof layout === 'object' ? layout : {}
  const out = {}
  for (const { key } of LAYOUT_FIELDS) {
    const item = src[key] && typeof src[key] === 'object' ? src[key] : {}
    const def = base[key]
    const zRaw = Number(item.z)
    const z = Number.isFinite(zRaw) ? Math.min(10, Math.max(1, Math.round(zRaw))) : def.z
    out[key] = {
      x: clampNumber(item.x, 6, 94, def.x),
      y: clampNumber(item.y, 6, 94, def.y),
      scale: clampNumber(item.scale, 0.6, 1.8, def.scale),
      z,
    }
    if (key === 'seal') out[key].rotate = clampNumber(item.rotate, -45, 45, 0)
  }
  return out
}

// 局部布局补丁按元素深合并，避免只传单个字段时把同元素其余属性或其它元素重置为默认
export function mergeLayoutPatch(baseLayout, patchLayout) {
  const base = sanitizeLayout(baseLayout)
  if (!patchLayout || typeof patchLayout !== 'object') return base
  const merged = {}
  for (const { key } of LAYOUT_FIELDS) {
    const item = patchLayout[key] && typeof patchLayout[key] === 'object' ? patchLayout[key] : {}
    merged[key] = { ...base[key], ...item }
  }
  return sanitizeLayout(merged)
}

export function layoutHasChanges(layout) {
  return JSON.stringify(sanitizeLayout(layout)) !== JSON.stringify(sanitizeLayout(defaultLayout()))
}

export function layoutSummary(layout) {
  const clean = sanitizeLayout(layout)
  const short = (value) => Math.round(value * 10) / 10
  return LAYOUT_FIELDS.map(({ key, label }) => {
    const item = clean[key]
    const parts = [`X ${short(item.x)}`, `Y ${short(item.y)}`, `缩放 ${Math.round(item.scale * 100)}%`]
    if (item.z !== LAYOUT_DEFAULTS[key].z) parts.push(`图层 ${item.z}`)
    if (key === 'seal' && item.rotate) parts.push(`旋转 ${item.rotate}°`)
    return `${label}（${parts.join(' / ')}）`
  }).join('、')
}

export function designSignature(styleKey, design) {
  return JSON.stringify(sanitizeDesign(styleKey, design))
}

export function designHasChanges(styleKey, design) {
  return designSignature(styleKey, design) !== designSignature(styleKey, defaultDesign(styleKey))
}

export function designMeta(info, design) {
  const base = typeof info === 'string' ? resolveTheme(info) : info || {}
  return {
    key: design?.title || base.key || '老街',
    en: design?.en || base.en || '',
    line: design?.subtitle || base.line || '',
  }
}

export function frameLabel(key) {
  return DESIGN_FRAMES.find((item) => item.key === key)?.label || key
}

export function productMetrics(product) {
  const printW = product.trim.w + product.bleed * 2
  const printH = product.trim.h + product.bleed * 2
  const pxW = Math.round((printW / 25.4) * product.dpi)
  const pxH = Math.round((printH / 25.4) * product.dpi)
  return { printW, printH, pxW, pxH }
}

export function sanitizeTheme(raw) {
  return String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>"`\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20)
}

export function sanitizeNote(raw) {
  return String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>"`\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
}

export function resolveTheme(raw) {
  const theme = sanitizeTheme(raw)
  const preset = PRESET_THEMES.find((item) => item.key === theme || item.slug === theme)
  if (preset) return { ...preset, isPreset: true }
  const key = theme || '老街'
  return {
    key,
    slug: 'custom',
    en: '',
    region: '自定义主题',
    era: '用户输入',
    line: '一条老街，三套新纹样',
    subject: `以「${key}」的老街风貌与街巷建筑为主题，选取其最有代表性的街角、立面、门窗与街边生活细节`,
    tileMotifs: `「${key}」的老街窗格、檐口、砖墙、树影、街灯等街巷元素`,
    posterSubject: `「${key}」的街景轮廓、街角建筑剪影与街边树影`,
    noteHint: '',
    points: [],
    references: [],
    isPreset: false,
  }
}

export function buildImagePrompt({ theme, styleKey, note = '', adjust = '' }) {
  const info = typeof theme === 'string' ? resolveTheme(theme) : theme
  const cleanNote = sanitizeNote(note)
  const cleanAdjust = cleanField(adjust, 60)
  const noteClause = cleanNote ? `原貌要点（必须遵守，不得增删建筑结构）：${cleanNote}。` : ''
  const adjustClause = cleanAdjust ? `画面微调（在不违背原貌与上述风格的前提下优先满足）：${cleanAdjust}。` : ''
  const historyClause = '若涉及真实历史建筑，必须以真实原貌为准，不虚构结构、不改变层数、轮廓与主要细部。'
  const banText =
    '画面中不得出现任何文字、字母、数字、印章、签名、水印或标志；不要照片写实，不要 3D 渲染，不要人物面部。高精度矢量插画感，适合直接用于文创印刷。'

  if (styleKey === 'tile') {
    return (
      `为一套武汉老街文创图案创作方形满版装饰纹样，主题「${info.key}」。` +
      `纹样母题：${info.tileMotifs}。` +
      '风格：复古花砖与织物印花设计，几何化、平面化的连续纹样，中心对称，母题反复排列并铺满整个正方形画面，节奏均匀，细节丰富但轮廓清楚。' +
      '配色：暖米白底，橄榄绿、砖红、赭黄、深青四至五色套印，丝网印刷质感，颜色沉稳不老气。' +
      noteClause +
      adjustClause +
      historyClause +
      '画面中不得出现任何文字、字母、数字、印章、签名、水印或标志；不要照片写实，不要 3D 渲染，不要人物。高精度矢量插画感，适合帆布袋与花砖印刷。'
    )
  }
  if (styleKey === 'poster') {
    return (
      `为一套武汉老街文创图案创作方形复古旅游招贴插画，主题「${info.key}」。` +
      `画面主体：${info.posterSubject}。` +
      '风格：中世纪现代主义丝网印刷招贴，几何色块与剪纸式轮廓，构图简洁有力，层次分明，带有轻微纸张颗粒和套印错位质感。' +
      '配色：深靛青或墨绿作大面积底色，砖红、暖沙、赭黄与米白点缀，色块干净，对比鲜明。' +
      noteClause +
      adjustClause +
      historyClause +
      banText
    )
  }
  return (
    `为一套武汉老街文创图案创作方形主视觉，主题「${info.key}」。` +
    `画面主体：${info.subject}。` +
    '风格：复古木刻版画结合三色丝网印刷，暖米白纸底，砖红、靛青、赭黄三色套印，刀刻线条清晰，带有轻微手工套印质感。' +
    '构图：主体居中，平面装饰构图，四周留出均匀的暖米白纸边，边缘干净，层次分明。' +
    noteClause +
    adjustClause +
    historyClause +
    banText
  )
}

export function buildCopy(info, styleKey) {
  const key = info?.key || '老街'
  const line = info?.line || '一条老街，三套新纹样'
  if (styleKey === 'tile') {
    return {
      idea: `取${info.tileMotifs}化作满版花砖，把建筑细部拆成可以无限延展的几何节奏。印在帆布袋上，像一块会走路的旧花砖；缩成冰箱贴，又是一枚醒目的纹样徽章。`,
      keywords: ['满版连续', '织物友好', '花砖节奏'],
    }
  }
  if (styleKey === 'poster') {
    return {
      idea: `用大色块和剪纸轮廓，把${info.posterSubject}压缩成一眼认出的城市符号。深靛底色压住砖红与赭黄，远看有招贴的冲击力，近看仍留着老街的温度。`,
      keywords: ['几何色块', '远距识别', '城市符号'],
    }
  }
  return {
    idea: `把「${key}」最耐看的街角收进一方木刻——${line}。三色套印的刀痕留住老建筑的筋骨与树影，既能撑起明信片的主画面，也经得起帆布袋的大幅印花。`,
    keywords: ['刀刻套印', '街角主视觉', '三色克制'],
  }
}

export function outputNames(info, styleKey, productKey) {
  const slug = info?.slug && info.slug !== 'custom' ? info.slug : 'laojie'
  return {
    base: `${slug}_${styleKey}`,
    pattern: `${slug}_${styleKey}_pattern_2048.jpg`,
    pdf: `${slug}_${styleKey}_${productKey}_300dpi_bleed.pdf`,
    png: `${slug}_${styleKey}_${productKey}_300dpi_bleed.png`,
  }
}
