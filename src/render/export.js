import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import JSZip from 'jszip'
import {
  IMAGE_MODEL,
  PRESET_THEMES,
  PRODUCTS,
  PRODUCT_BY_KEY,
  STYLES,
  STYLE_BY_KEY,
  buildCopy,
  designHasChanges,
  designMeta,
  fixHasChanges,
  fixSummary,
  frameLabel,
  layoutHasChanges,
  layoutSummary,
  outputNames,
  productMetrics,
  resolveTheme,
  sanitizeDesign,
} from '../shared/studio.js'
import { SANS, ensureFonts, loadImage, renderProductCanvas } from './renderer.js'

export { PRESET_THEMES }

export function canvasToBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('画布导出失败'))
      },
      type,
      quality,
    )
  })
}

export function canvasToDataUrl(canvas, type = 'image/jpeg', quality = 0.9) {
  return canvas.toDataURL(type, quality)
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

export function injectPngDpi(pngBytes, dpi = 300) {
  const bytes = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes)
  // PNG 签名 8 字节 + IHDR 块 25 字节 = 33 字节；在其后、IDAT 前插入 pHYs
  const insertAt = 33
  const ppm = Math.round(dpi / 0.0254)
  const chunk = new Uint8Array(21)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, 9)
  chunk.set([0x70, 0x48, 0x59, 0x73], 4) // pHYs
  view.setUint32(8, ppm)
  view.setUint32(12, ppm)
  chunk[16] = 1
  view.setUint32(17, crc32(chunk.subarray(4, 17)))
  return concatBytes([bytes.subarray(0, insertAt), chunk, bytes.subarray(insertAt)])
}

function releaseCanvas(canvas) {
  canvas.width = 0
  canvas.height = 0
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function slugOf(info) {
  return info?.slug && info.slug !== 'custom' ? info.slug : 'laojie'
}

function metaInfo(info) {
  if (typeof info === 'string') {
    const resolved = resolveTheme(info)
    return { key: resolved.key, en: resolved.en, line: resolved.line }
  }
  return {
    key: info?.key || '老街',
    en: info?.en || resolveTheme(info?.key || '老街').en,
    line: info?.line || resolveTheme(info?.key || '老街').line,
  }
}

export async function buildPrintPng({ artwork, info, styleKey, productKey, design }) {
  const product = PRODUCT_BY_KEY[productKey] || PRODUCT_BY_KEY.postcard
  const canvas = renderProductCanvas({
    artwork,
    info: metaInfo(info),
    styleKey,
    productKey,
    design,
    scale: product.dpi / 25.4,
  })
  try {
    const blob = await canvasToBlob(canvas, 'image/png')
    const buffer = new Uint8Array(await blob.arrayBuffer())
    const withDpi = injectPngDpi(buffer, product.dpi)
    return new Blob([withDpi], { type: 'image/png' })
  } finally {
    releaseCanvas(canvas)
  }
}

function dataUrlToBytes(dataUrl) {
  const base64 = dataUrl.split(',')[1] || ''
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export async function buildPrintPdf({ artwork, info, styleKey, productKey, design }) {
  const product = PRODUCT_BY_KEY[productKey] || PRODUCT_BY_KEY.postcard
  const style = STYLE_BY_KEY[styleKey] || STYLE_BY_KEY.woodcut
  const meta = metaInfo(info)
  const metrics = productMetrics(product)
  const canvas = renderProductCanvas({
    artwork,
    info: meta,
    styleKey,
    productKey,
    design,
    scale: product.dpi / 25.4,
  })
  let jpegDataUrl
  try {
    jpegDataUrl = canvas.toDataURL('image/jpeg', 0.94)
  } finally {
    releaseCanvas(canvas)
  }

  const pdf = await PDFDocument.create()
  pdf.setTitle(`Old Street Pattern - ${slugOf(info)} - ${style.en} - ${product.en}`)
  pdf.setSubject(
    `AI-generated artwork. ${product.en}: trim ${product.trim.w}x${product.trim.h}mm, bleed ${product.bleed}mm, safe ${product.safe}mm, print ${metrics.printW}x${metrics.printH}mm, ${product.dpi}dpi.`,
  )
  pdf.setAuthor('Moyi Culture / Old Street Pattern Design Assistant')
  pdf.setKeywords(['AI-generated', 'old street', 'cultural creative', 'print-ready', product.en])
  pdf.setCreator('Old Street Pattern Design Assistant')
  pdf.setProducer('pdf-lib')
  pdf.setLanguage('zh-CN')
  const now = new Date()
  pdf.setCreationDate(now)
  pdf.setModificationDate(now)

  const mm = 72 / 25.4
  const slugPt = product.slug * mm
  const printWpt = metrics.printW * mm
  const printHpt = metrics.printH * mm
  const bleedPt = product.bleed * mm
  const trimWpt = product.trim.w * mm
  const trimHpt = product.trim.h * mm
  const pageW = printWpt + slugPt * 2
  const pageH = printHpt + slugPt * 2

  const page = pdf.addPage([pageW, pageH])
  const image = await pdf.embedJpg(dataUrlToBytes(jpegDataUrl))
  page.drawImage(image, { x: slugPt, y: slugPt, width: printWpt, height: printHpt })

  page.setMediaBox(0, 0, pageW, pageH)
  page.setCropBox(0, 0, pageW, pageH)
  page.setBleedBox(slugPt, slugPt, printWpt, printHpt)
  page.setTrimBox(slugPt + bleedPt, slugPt + bleedPt, trimWpt, trimHpt)

  // 裁切线只画在出血以外的版尾：与成品裁切线对齐，但不压到画面
  const markColor = rgb(0.12, 0.16, 0.18)
  const markWidth = 0.3
  const trimLeft = slugPt + bleedPt
  const trimRight = pageW - slugPt - bleedPt
  const trimBottom = slugPt + bleedPt
  const trimTop = pageH - slugPt - bleedPt
  const marks = [
    [0, trimBottom, slugPt * 0.86, trimBottom],
    [0, trimTop, slugPt * 0.86, trimTop],
    [pageW - slugPt * 0.86, trimBottom, pageW, trimBottom],
    [pageW - slugPt * 0.86, trimTop, pageW, trimTop],
    [trimLeft, 0, trimLeft, slugPt * 0.86],
    [trimRight, 0, trimRight, slugPt * 0.86],
    [trimLeft, pageH - slugPt * 0.86, trimLeft, pageH],
    [trimRight, pageH - slugPt * 0.86, trimRight, pageH],
  ]
  for (const [x1, y1, x2, y2] of marks) {
    page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: markWidth, color: markColor })
  }

  // 版尾英文 AI 标识与规格（仅 ASCII，确保标准字体可编码）
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const slugText = `AI-GENERATED ARTWORK  |  ${product.en}  |  TRIM ${product.trim.w}x${product.trim.h}mm  |  BLEED ${product.bleed}mm  |  ${product.dpi}DPI  |  MOYI CULTURE`
  const fontSize = productKey === 'magnet' ? 3.9 : 4.4
  page.drawText(slugText, {
    x: slugPt,
    y: slugPt * 0.34,
    size: fontSize,
    font,
    color: rgb(0.2, 0.25, 0.26),
  })

  const bytes = await pdf.save()
  return new Blob([bytes], { type: 'application/pdf' })
}

export function makePreviewUrl({ artwork, info, styleKey, productKey, mode = 'mockup', design }) {
  const product = PRODUCT_BY_KEY[productKey] || PRODUCT_BY_KEY.postcard
  const metrics = productMetrics(product)
  const targetWidth = mode === 'flat' ? 1280 : 900
  const scale = targetWidth / metrics.printW
  const canvas = renderProductCanvas({
    artwork,
    info: metaInfo(info),
    styleKey,
    productKey,
    design,
    scale,
  })
  try {
    return canvas.toDataURL('image/jpeg', 0.88)
  } finally {
    releaseCanvas(canvas)
  }
}

export async function buildPatternBlob({ set, info }) {
  const artwork = await loadImage(set.artwork)
  await ensureFonts()
  const size = 2048
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(artwork, 0, 0, size, size)

  const style = STYLE_BY_KEY[set.key] || STYLE_BY_KEY.woodcut
  const resolved = sanitizeDesign(set.key, set.design)
  const key = designMeta(info, resolved).key || '老街'
  const label = `AI 生成 · 墨以街巷纹样 · 《${key}》${style.cn}`
  const fontSize = 40
  ctx.font = `600 ${fontSize}px ${SANS}`
  const textWidth = ctx.measureText(label).width
  const padX = 30
  const boxW = textWidth + padX * 2
  const boxH = 76
  const bx = 44
  const by = size - 44 - boxH
  ctx.save()
  ctx.fillStyle = 'rgba(24, 31, 33, 0.82)'
  ctx.beginPath()
  ctx.roundRect(bx, by, boxW, boxH, 6)
  ctx.fill()
  ctx.fillStyle = '#f8f2e4'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, bx + padX, by + boxH / 2 + 2)
  ctx.restore()

  try {
    return await canvasToBlob(canvas, 'image/jpeg', 0.95)
  } finally {
    releaseCanvas(canvas)
  }
}

export function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 8000)
}

export async function downloadPatternOriginal({ set, info }) {
  const blob = await buildPatternBlob({ set, info })
  triggerDownload(blob, outputNames(info, set.key, 'postcard').pattern)
}

export async function downloadProductPdf({ set, info, productKey }) {
  const artwork = await loadImage(set.artwork)
  await ensureFonts()
  const blob = await buildPrintPdf({ artwork, info, styleKey: set.key, productKey, design: set.design })
  triggerDownload(blob, outputNames(info, set.key, productKey).pdf)
}

export async function downloadProductPng({ set, info, productKey }) {
  const artwork = await loadImage(set.artwork)
  await ensureFonts()
  const blob = await buildPrintPng({ artwork, info, styleKey: set.key, productKey, design: set.design })
  triggerDownload(blob, outputNames(info, set.key, productKey).png)
}

export function sourceRows(project) {
  const info = project?.info || {}
  const sets = project?.sets || []
  const rows = []
  const today = formatDate(new Date())
  const firstDate = formatDate(sets.find((set) => set?.generatedAt)?.generatedAt || project?.createdAt || new Date())
  const add = (name, type, source, license, date, usage, note) => {
    rows.push({
      no: `S${String(rows.length + 1).padStart(2, '0')}`,
      name,
      type,
      source,
      license,
      date: date || today,
      usage,
      note: note || '',
    })
  }

  add(
    '图片生成模型 qwen-image-3.0-pro',
    'AI 模型服务',
    'SAIG 开放平台（https://llm.markyin.com/saig/）· 通义千问图片生成模型',
    '平台服务协议授权使用；API Key 仅保存在服务端 .env.local 或用户本机配置，由本地代理转发',
    firstDate,
    '纹样与街景主视觉生成',
    '浏览器不直接持有密钥，前端代码、构建产物与交付包均不含 Key',
  )

  add(
    `用户选定主题：${info.key || '老街'}`,
    '用户输入',
    info.isPreset ? '用户在常用主题中点选（江岸老街 / 历史建筑）' : '用户自行输入的主题名称',
    '由用户提供并对主题使用负责',
    firstDate,
    `作为《${info.key || '老街'}》系列名称、提示词主体与文案依据`,
    info.isPreset
      ? '建筑背景仅以公开政务资料文字核对，未下载或使用任何图片'
      : '自定义主题未引用特定建筑资料，正式商用前建议复核',
  )

  for (const style of STYLES) {
    const set = sets.find((item) => item.key === style.key)
    if (!set?.artwork) continue
    add(
      `${info.key || '老街'} · ${style.no} ${style.cn}图案原图`,
      'AI 生成图案',
      `AI 生成（${set.model || IMAGE_MODEL}）· 本次实时生成`,
      'AI 生成内容，由本项目委托方用于文创打样、展示与销售；不含任何第三方图片、图库照片或网络素材',
      formatDate(set.generatedAt || project?.createdAt || new Date()),
      `《${info.key || '老街'}》${style.cn}主视觉，套用于明信片、帆布袋、冰箱贴三款产品`,
      `完整提示词：${set.prompt || '（见生成记录）'}`,
    )
    if (designHasChanges(style.key, set.design)) {
      const resolved = sanitizeDesign(style.key, set.design)
      add(
        `${info.key || '老街'} · ${style.cn}版式与配色自定义`,
        '用户自定义（程序自绘）',
        '用户在工作台属性面板中调整，本工具按配置重新栅格化排版',
        '原创自绘，版权归项目方所有',
        today,
        `${style.cn}稿面的配色、版式画框、纸纹、标题文案与印章设置`,
        `配色 ${Object.values(resolved.palette).join(' / ')}；画框 ${frameLabel(resolved.frame)}；纸纹 ${resolved.texture.toFixed(1)}；${resolved.title ? `自定义标题「${resolved.title}」；` : ''}${resolved.stampOn ? `印章「${resolved.seal}」` : '印章关闭'}；AI 标识保留`,
      )
    }
  }

  add(
    '版式、边饰、“墨”字印章、裁切标记',
    '程序自绘',
    '本工具 Canvas / PDF 程序自绘（墨以文化 · 街巷纹样）',
    '原创自绘，版权归项目方所有；未使用现成模板、图库或网络图片',
    today,
    '三款产品稿面的排版、边饰、印章、AI 标识与版尾裁切标记',
    '所有画面 100% 由程序绘制；稿面均含“AI 生成”字样',
  )

  add(
    '产品样机（明信片 / 帆布袋 / 冰箱贴）',
    '程序自绘',
    '本工具 CSS 自绘样机（墨以文化 · 街巷纹样）',
    '原创自绘，仅作效果示意，非实拍',
    today,
    '产品样机页展示与界面预览',
    '纸张纹理、帆布织纹、磁贴反光等均为程序质感，实物以打样为准',
  )

  add(
    '中文字体 Noto Serif SC / Noto Sans SC 等系统字体',
    '系统字体',
    '本机操作系统已安装字体，运行时调用系统字体栈栅格化输出',
    'Noto 系列为 SIL Open Font License 1.1；仅栅格化输出为图片，不打包、不分发字体文件',
    today,
    '稿面中文标题、正文与标识排版',
    '交付包内只包含图片与 PDF，不含任何字体文件',
  )

  if (project?.note) {
    add(
      `用户提供的原貌要点：${project.note}`,
      '用户输入',
      '委托方填写并确认',
      '由用户提供并对内容真实性负责',
      today,
      '写入提示词，约束历史建筑年代、层数、立面与细部',
      '仅作文字约束，未使用任何参考图片进行图生图',
    )
  }

  for (const ref of info.references || []) {
    add(
      `背景参考 · ${ref.org}（${ref.title}）`,
      '公开资料（仅文字参考）',
      `${ref.org} ${ref.url}`,
      '政府公开信息，仅作年代与建筑原貌的文字核对；未下载、未复制、未使用其中任何图片',
      today,
      '核对主题的年代、建筑特征与历史表述',
      '正式发售前建议由文史顾问对照建筑原貌复核',
    )
  }

  return rows
}

function csvCell(value) {
  const text = String(value ?? '')
  return `"${text.replace(/"/g, '""')}"`
}

export function buildSourceCsv(project) {
  const header = ['编号', '素材名称', '类型', '来源或作者', '授权许可', '获取/生成日期', '用途与对应稿件', '备注']
  const lines = [header.map(csvCell).join(',')]
  for (const row of sourceRows(project)) {
    lines.push(
      [row.no, row.name, row.type, row.source, row.license, row.date, row.usage, row.note].map(csvCell).join(','),
    )
  }
  return `\ufeff${lines.join('\r\n')}\r\n`
}

export function downloadSourceCsv(project) {
  const blob = new Blob([buildSourceCsv(project)], { type: 'text/csv;charset=utf-8' })
  triggerDownload(blob, `${slugOf(project?.info)}_素材来源表.csv`)
}

export function buildDesignNotes(project) {
  const info = project?.info || {}
  const sets = project?.sets || []
  const lines = []
  const push = (text = '') => lines.push(text)
  const rule = '='.repeat(60)

  push(rule)
  push(`《${info.key || '老街'}》老街文创图案 · 设计说明与交付清单`)
  push('街巷纹样 · 老街文创图案设计助手（发单方：江岸区墨以文化）')
  push(rule)
  push('')
  push('一、主题信息')
  push(`主题名称：${info.key || '—'}`)
  push(`英文名：${info.en || '—'}`)
  push(`地域/年代：${info.region || '—'} · ${info.era || '—'}`)
  push(`一句话故事：${info.line || '—'}`)
  if (project?.note) push(`用户原貌要点：${project.note}`)
  push('生成方式：实时调用图片模型逐套生成，三张图案均为本次请求结果')
  push(`模型：${IMAGE_MODEL}`)
  push(`创建时间：${formatDateTime(project?.createdAt)}`)
  push('')
  push('二、交付清单')
  for (const style of STYLES) {
    const set = sets.find((item) => item.key === style.key)
    push(`[${style.no}] ${style.cn}（${style.en}）${set?.artwork ? '' : '  —— 未完成'}`)
    if (!set?.artwork) {
      push('    图案尚未生成完成，请回到图案方案页完成后再导出。')
      continue
    }
    push(`    图案原图：${outputNames(info, style.key, 'postcard').pattern}（2048×2048px，JPG，含 AI 标识）`)
    for (const product of PRODUCTS) {
      const metrics = productMetrics(product)
      push(
        `    ${product.no} ${product.name}：${outputNames(info, style.key, product.key).pdf}  /  ${outputNames(info, style.key, product.key).png}`,
      )
      push(
        `      成品 ${product.trim.w}×${product.trim.h}mm，出血 ${product.bleed}mm，安全 ${product.safe}mm，印刷 ${metrics.printW}×${metrics.printH}mm（${metrics.pxW}×${metrics.pxH}px @ ${product.dpi}dpi）`,
      )
    }
    push('')
  }
  push('整套交付包另含：03_素材来源表.csv、04_设计说明.txt；运行印前预检后追加 05_印前预检单.txt。')
  push('三、设计概念与三套故事')
  push(
    `围绕“${info.key || '老街'}”的街巷气质，用三种印刷语言处理同一主题：木刻套印负责建筑主视觉，满版花砖负责织物延展，复古招贴负责远距离识别。三套共用方形画芯，便于在明信片、帆布袋、冰箱贴之间自由套用。`,
  )
  for (const style of STYLES) {
    const set = sets.find((item) => item.key === style.key)
    const copy = buildCopy(info, style.key)
    push('')
    push(`【${style.no} ${style.cn} / ${style.en}】${style.desc}`)
    const resolved = sanitizeDesign(style.key, set?.design)
    push(`设计想法：${set?.idea || copy.idea}`)
    push(`关键词：${(set?.keywords || copy.keywords).join(' / ')}`)
    push(
      `主色：底色 ${resolved.palette.bg} · 墨色 ${resolved.palette.ink} · 主强调 ${resolved.palette.accent} · 辅强调 ${resolved.palette.soft} · 纸白 ${resolved.palette.cream}`,
    )
    push(
      `版式与工艺：画框 ${frameLabel(resolved.frame)} · 纸纹强度 ${resolved.texture.toFixed(1)} · ${resolved.stampOn ? `印章「${resolved.seal}」` : '不加印章'}${resolved.title ? ` · 标题「${resolved.title}」` : ''}${resolved.subtitle ? ` · 副标题「${resolved.subtitle}」` : ''}${resolved.en ? ` · 英文名 ${resolved.en}` : ''}`,
    )
    if (layoutHasChanges(resolved.layout)) {
      push(`元素位置：${layoutSummary(resolved.layout)}`)
    }
    if (fixHasChanges(resolved.fix)) {
      push(`画质修正：${fixSummary(resolved.fix)}`)
    }
    if (designHasChanges(style.key, set?.design)) {
      push('自定义说明：以上配色、版式、元素位置与文案已按用户在工作台的调整重新栅格化；稿面“AI 生成”标识始终保留。')
    }
    if (resolved.promptNote) push(`生成微调：${resolved.promptNote}`)
    push(`生成时间：${formatDateTime(set?.generatedAt)}`)
    if (set?.prompt) {
      push('提示词：')
      push(set.prompt)
    }
  }
  push('')
  push('四、AI 生成标识与合规说明')
  push(
    '1. 全流程标注“AI 生成”：本说明、素材来源表、界面说明、图案原图角标、三款产品稿面、PDF 元数据与版尾均写明 AI 生成，不冒充手绘或实拍。',
  )
  push(
    '2. 画面清晰、无水印：提示词明确禁止文字、字母、数字、印章、签名、水印与标志；三套图案为 2048×2048px，满足三款产品 300dpi 出血稿需要。',
  )
  push(
    '3. 素材只用自有或 AI 生成内容：三套图案由图片生成模型实时生成；版式、边饰、“墨”字印章、裁切标记与产品样机均由本工具程序自绘，不含任何网络图片、图库照片或现成模板。',
  )
  push(
    '4. 尊重历史建筑原貌：按公开政务资料的年代与立面特征进行文字约束，不虚构结构、不扭曲轮廓；未使用真实照片图生图。正式发售前建议文史顾问对照原貌复核。',
  )
  push(
    '5. 密钥安全：模型服务密钥仅保存在服务端 .env.local（已加入 .gitignore）或用户本机浏览器配置中，由本地代理转发；页面代码、构建产物与交付包均不含密钥。',
  )
  push('')
  push('五、尺寸、出血与印刷说明')
  push('所有印刷稿均为 300dpi、RGB 模式，成品尺寸、出血、安全边距如下：')
  for (const product of PRODUCTS) {
    const metrics = productMetrics(product)
    push(
      `- ${product.no} ${product.name}（${product.en}）：成品 ${product.trim.w}×${product.trim.h}mm；四边出血 ${product.bleed}mm；安全边距 ${product.safe}mm；印刷尺寸 ${metrics.printW}×${metrics.printH}mm；${metrics.pxW}×${metrics.pxH}px；PDF 版尾 ${product.slug}mm 并带裁切线。`,
    )
  }
  push('PDF 已写入 MediaBox、BleedBox、TrimBox、CropBox；裁切线只在出血以外的版尾，裁切后不留在成品上。')
  push('PNG 为出血尺寸，写入 300dpi 分辨率信息（pHYs 11811 像素/米），不含裁切线，适合直接打样或交印厂按出血线裁切。')
  push('')
  push('六、打样与印刷建议')
  push('1. 输出为 RGB / 300dpi，送印前请印厂按纸张与设备转 CMYK 并打样确认颜色。')
  push('2. PDF 请按 100% 实际尺寸输出，不要勾选“适合页面”；版尾裁切线仅用于裁切定位。')
  push(
    '3. 帆布袋建议 12oz 本白帆布与水性环保浆料，深色块控制浆料厚度；明信片建议 350g 特种纸；冰箱贴为 PVC 软磁、圆角模切。',
  )
  push('4. 样机为程序自绘示意，非实拍；纸张纹理、帆布织纹与磁贴反光以实际材质为准。')
  push('')
  push('七、印前预检说明')
  push(
    '在交付页点击“运行印前预检”，工具会对当前方案实际导出的 9 份 PDF 与 9 份 PNG 逐份生成并解析核对，同时生成可下载的预检单：',
  )
  push('1. 稿面渲染像素：按 300dpi 实际渲染成品出血稿，核对画布宽高与印刷尺寸换算一致。')
  push(
    '2. PDF 页面出血成品框：解析实际导出的 PDF 页面，核对 MediaBox（含两侧版尾）、BleedBox（出血尺寸）与 TrimBox（成品尺寸）的位置与宽高。',
  )
  push('3. PDF AI 标识元数据：核对 PDF 元数据 Subject 与 Keywords 均含 AI-generated 标识。')
  push('4. PNG 像素尺寸：解析 PNG 图像头，核对宽高等于印刷尺寸的 300dpi 像素值。')
  push('5. PNG 300dpi 分辨率标记：解析 pHYs 块，核对为 11811 像素/米（300dpi）。')
  push(
    '预检通过后，预检单可单独下载，并随整套交付包写入 05_印前预检单.txt；若任一图案重新生成或恢复旧版，预检结论自动失效，需重新运行。',
  )
  push('')
  if ((info.references || []).length) {
    push('八、主题背景参考（公开政务网站，仅作文字核对，未使用其中图片）')
    for (const ref of info.references) {
      push(`- ${ref.org}（${ref.title}）：${ref.url}`)
    }
    push('')
  }
  push('九、使用说明')
  push(
    '本工具由 Vue 3 + Vite 构建界面，并由同源 Node 服务提供模型代理，支持电脑端与手机端使用。输入任意老街或建筑主题即可生成三套图案，可在设计工作台中直接拖动、缩放、改字并调整配色与版式，自动套用到明信片、帆布袋、冰箱贴；运行印前检查后导出印刷 PDF、出血 PNG、素材来源表、设计说明与整套交付包。完成的方案会自动保存在本机浏览器（最多 6 个），刷新或重开页面可在“选主题”页的“已保存方案”中打开或删除；生图服务与对话模型参数可在页面右上角“配置”中自行设置。',
  )
  push('')
  push(`导出时间：${formatDateTime(new Date())}`)
  push(rule)
  return lines.join('\r\n')
}

export function downloadDesignNotes(project) {
  const blob = new Blob([`\ufeff${buildDesignNotes(project)}`], { type: 'text/plain;charset=utf-8' })
  triggerDownload(blob, `${slugOf(project?.info)}_设计说明.txt`)
}

export async function downloadFullPackage(project, onProgress, options = {}) {
  const info = project?.info || {}
  const sets = (project?.sets || []).filter((set) => set?.artwork)
  const preflightText = typeof options?.preflightText === 'string' ? options.preflightText : ''
  const total = sets.length * (PRODUCTS.length + 1) + 2 + (preflightText ? 1 : 0)
  let done = 0
  const report = (label) => {
    done += 1
    if (onProgress) onProgress({ done, total, label, percent: Math.round((done / total) * 100) })
  }
  if (onProgress) onProgress({ done: 0, total, label: '正在整理文件…', percent: 0 })

  const zip = new JSZip()
  const pdfFolder = zip.folder('01_印刷稿_PDF')
  const patternFolder = zip.folder('02_图案原图_带AI标识')

  for (const style of STYLES) {
    const set = sets.find((item) => item.key === style.key)
    if (!set) continue
    const artwork = await loadImage(set.artwork)
    await ensureFonts()
    for (const product of PRODUCTS) {
      const label = `正在准备 ${style.cn} · ${product.name} 印刷稿`
      if (onProgress) onProgress({ done, total, label, percent: Math.round((done / total) * 100) })
      await new Promise((resolve) => window.setTimeout(resolve, 24))
      const pdfBlob = await buildPrintPdf({
        artwork,
        info: metaInfo(info),
        styleKey: style.key,
        productKey: product.key,
        design: set.design,
      })
      pdfFolder.file(outputNames(info, style.key, product.key).pdf, pdfBlob)
      report(label)
    }
    const patternBlob = await buildPatternBlob({ set, info })
    patternFolder.file(outputNames(info, style.key, 'postcard').pattern, patternBlob)
    report(`正在准备 ${style.cn} 图案原图`)
    await new Promise((resolve) => window.setTimeout(resolve, 24))
  }

  if (onProgress) {
    onProgress({
      done,
      total,
      label: preflightText ? '正在整理来源表、设计说明与检查单…' : '正在整理来源表与设计说明…',
      percent: Math.round((done / total) * 100),
    })
  }
  await new Promise((resolve) => window.setTimeout(resolve, 24))
  zip.file('03_素材来源表.csv', `\ufeff${buildSourceCsv({ ...project, sets })}`)
  report('正在整理来源表')
  zip.file('04_设计说明.txt', `\ufeff${buildDesignNotes({ ...project, sets })}`)
  report('正在整理设计说明')
  if (preflightText) {
    zip.file('05_印前预检单.txt', `\ufeff${preflightText}`)
    report('正在整理检查单')
  }

  if (onProgress) onProgress({ done: total, total, label: '正在压缩文件（文件较大，请稍候）…', percent: 99 })
  await new Promise((resolve) => window.setTimeout(resolve, 30))
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE', streamFiles: false }, () => {
    if (onProgress) {
      onProgress({
        done: total,
        total,
        label: '正在压缩文件（文件较大，请稍候）…',
        percent: 99,
      })
    }
  })
  triggerDownload(blob, `${slugOf(info)}_老街文创交付包.zip`)
}
