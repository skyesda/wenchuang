import { PDFDocument } from 'pdf-lib'
import {
  IMAGE_MODEL,
  PRODUCTS,
  STYLES,
  designHasChanges,
  designSignature,
  outputNames,
  productMetrics,
} from '../shared/studio.js'
import { buildPrintPdf, buildPrintPng } from './export.js'
import { ensureFonts, loadImage, renderProductCanvas } from './renderer.js'

const PT_PER_MM = 72 / 25.4
const BOX_TOLERANCE = 0.2
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function errorText(error) {
  return error?.message || String(error || '未知错误')
}

function near(a, b) {
  return Math.abs(a - b) <= BOX_TOLERANCE
}

function roundMm(value) {
  return (value / PT_PER_MM).toFixed(1).replace(/\.0$/, '')
}

function formatDateTime(value) {
  const date = new Date(value || Date.now())
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function parsePng(bytes) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  if (!bytes || bytes.length < 33) return { valid: false }
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) return { valid: false }
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = view.getUint32(16)
  const height = view.getUint32(20)
  let offset = 33
  let phys = null
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset)
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7])
    if (type === 'pHYs' && length >= 9 && offset + 21 <= bytes.length) {
      phys = {
        ppmX: view.getUint32(offset + 8),
        ppmY: view.getUint32(offset + 12),
        unit: bytes[offset + 16],
      }
      break
    }
    if (type === 'IEND') break
    offset += 12 + length
  }
  return { valid: true, width, height, phys }
}

export function projectSignature(project) {
  return STYLES.map((style) => {
    const set = project?.sets?.find((item) => item.key === style.key)
    if (!set?.artwork) return `${style.key}:-`
    const tail = set.artwork.slice(-32)
    const design = designSignature(style.key, set.design)
    return `${style.key}:${set.generatedAt || ''}:${set.artwork.length}:${tail}:${design}`
  }).join('|')
}

export async function runPreflight(project, onProgress) {
  const info = project?.info || {}
  const metaInfo = { key: info.key || '老街', en: info.en || '', line: info.line || '一条老街，三套新纹样' }
  const sets = (project?.sets || []).filter((set) => set?.artwork)
  const total = sets.length * PRODUCTS.length
  let done = 0
  const rows = []
  const notify = (label, percent) => {
    if (!onProgress) return
    onProgress({ done, total, label, percent: Math.max(0, Math.min(100, percent)) })
  }

  for (const style of STYLES) {
    const set = sets.find((item) => item.key === style.key)
    if (!set) continue
    let artwork
    try {
      artwork = await loadImage(set.artwork)
      await ensureFonts()
    } catch (error) {
      rows.push({
        key: style.key,
        styleKey: style.key,
        styleCn: style.cn,
        productKey: '',
        productName: '',
        pdfName: '',
        pngName: '',
        pass: false,
        checks: [
          {
            key: 'render',
            label: '稿面渲染像素',
            pass: false,
            detail: `图案原图加载失败：${errorText(error)}`,
          },
        ],
      })
      continue
    }

    for (const product of PRODUCTS) {
      const metrics = productMetrics(product)
      const names = outputNames(info, style.key, product.key)
      notify(
        `正在核对 ${style.no} ${style.cn} · ${product.name}（${done + 1} / ${total}）…`,
        Math.round((done / total) * 100),
      )
      await sleep(24)

      const checks = []

      // 1. 稿面实际渲染像素
      try {
        const canvas = renderProductCanvas({
          artwork,
          info: metaInfo,
          styleKey: style.key,
          productKey: product.key,
          design: set.design,
          scale: product.dpi / 25.4,
        })
        const width = canvas.width
        const height = canvas.height
        canvas.width = 0
        canvas.height = 0
        const pass = width === metrics.pxW && height === metrics.pxH
        checks.push({
          key: 'render',
          label: '稿面渲染像素',
          pass,
          detail: pass
            ? `实测 ${width}×${height}px，与 ${metrics.printW}×${metrics.printH}mm @ ${product.dpi}dpi 一致`
            : `实测 ${width}×${height}px，要求 ${metrics.pxW}×${metrics.pxH}px`,
        })
      } catch (error) {
        checks.push({
          key: 'render',
          label: '稿面渲染像素',
          pass: false,
          detail: `渲染失败：${errorText(error)}`,
        })
      }

      // 2 & 3. 解析实际导出的 PDF：页面框与 AI 标识元数据
      let pdfBoxCheck = {
        key: 'pdfBox',
        label: 'PDF 页面出血成品框',
        pass: false,
        detail: 'PDF 生成失败，未能解析页面框',
      }
      let pdfAiCheck = {
        key: 'pdfAi',
        label: 'PDF AI 标识元数据',
        pass: false,
        detail: 'PDF 生成失败，未能读取元数据',
      }
      try {
        const pdfBlob = await buildPrintPdf({
          artwork,
          info,
          styleKey: style.key,
          productKey: product.key,
          design: set.design,
        })
        const pdfBytes = new Uint8Array(await pdfBlob.arrayBuffer())
        const pdf = await PDFDocument.load(pdfBytes)
        const page = pdf.getPage(0)
        const media = page.getMediaBox()
        const bleedBox = page.getBleedBox()
        const trimBox = page.getTrimBox()
        const boxPass =
          near(media.width, (metrics.printW + product.slug * 2) * PT_PER_MM) &&
          near(media.height, (metrics.printH + product.slug * 2) * PT_PER_MM) &&
          near(bleedBox.x, product.slug * PT_PER_MM) &&
          near(bleedBox.y, product.slug * PT_PER_MM) &&
          near(bleedBox.width, metrics.printW * PT_PER_MM) &&
          near(bleedBox.height, metrics.printH * PT_PER_MM) &&
          near(trimBox.x, (product.slug + product.bleed) * PT_PER_MM) &&
          near(trimBox.y, (product.slug + product.bleed) * PT_PER_MM) &&
          near(trimBox.width, product.trim.w * PT_PER_MM) &&
          near(trimBox.height, product.trim.h * PT_PER_MM)
        pdfBoxCheck = {
          key: 'pdfBox',
          label: 'PDF 页面出血成品框',
          pass: boxPass,
          detail: boxPass
            ? `MediaBox ${roundMm(media.width)}×${roundMm(media.height)}mm（两侧各 ${product.slug}mm 版尾）；BleedBox ${roundMm(bleedBox.width)}×${roundMm(bleedBox.height)}mm；TrimBox ${roundMm(trimBox.width)}×${roundMm(trimBox.height)}mm`
            : `框值不符：MediaBox ${roundMm(media.width)}×${roundMm(media.height)}mm；BleedBox ${roundMm(bleedBox.width)}×${roundMm(bleedBox.height)}mm；TrimBox ${roundMm(trimBox.width)}×${roundMm(trimBox.height)}mm`,
        }
        const subject = pdf.getSubject() || ''
        const keywords = Array.isArray(pdf.getKeywords()) ? pdf.getKeywords().join(' ') : pdf.getKeywords() || ''
        const aiPass = /AI-generated/i.test(subject) && /AI-generated/i.test(keywords)
        pdfAiCheck = {
          key: 'pdfAi',
          label: 'PDF AI 标识元数据',
          pass: aiPass,
          detail: aiPass ? 'Subject 与 Keywords 均含 AI-generated 标识' : '元数据缺少 AI-generated 标识',
        }
      } catch (error) {
        pdfBoxCheck.detail = `PDF 解析失败：${errorText(error)}`
        pdfAiCheck.detail = `PDF 解析失败：${errorText(error)}`
      }
      checks.push(pdfBoxCheck, pdfAiCheck)

      // 4 & 5. 解析实际导出的 PNG：像素尺寸与 300dpi 分辨率标记
      let pngSizeCheck = {
        key: 'pngSize',
        label: 'PNG 像素尺寸',
        pass: false,
        detail: 'PNG 生成失败，未能读取图像头',
      }
      let pngDpiCheck = {
        key: 'pngDpi',
        label: 'PNG 300dpi 分辨率标记',
        pass: false,
        detail: 'PNG 生成失败，未能读取 pHYs 块',
      }
      try {
        const pngBlob = await buildPrintPng({
          artwork,
          info,
          styleKey: style.key,
          productKey: product.key,
          design: set.design,
        })
        const pngBytes = new Uint8Array(await pngBlob.arrayBuffer())
        const png = parsePng(pngBytes)
        if (!png.valid) throw new Error('PNG 文件头无效')
        const sizePass = png.width === metrics.pxW && png.height === metrics.pxH
        pngSizeCheck = {
          key: 'pngSize',
          label: 'PNG 像素尺寸',
          pass: sizePass,
          detail: sizePass
            ? `实测 ${png.width}×${png.height}px`
            : `实测 ${png.width}×${png.height}px，要求 ${metrics.pxW}×${metrics.pxH}px`,
        }
        const expectPpm = Math.round(product.dpi / 0.0254)
        const dpiPass =
          Boolean(png.phys) && png.phys.unit === 1 && png.phys.ppmX === expectPpm && png.phys.ppmY === expectPpm
        pngDpiCheck = {
          key: 'pngDpi',
          label: 'PNG 300dpi 分辨率标记',
          pass: dpiPass,
          detail: dpiPass
            ? `pHYs ${png.phys.ppmX}×${png.phys.ppmY} 像素/米（${product.dpi}dpi）`
            : png.phys
              ? `pHYs ${png.phys.ppmX}×${png.phys.ppmY}，单位 ${png.phys.unit}，不符合 ${product.dpi}dpi`
              : '缺少 pHYs 分辨率块',
        }
      } catch (error) {
        pngSizeCheck.detail = `PNG 解析失败：${errorText(error)}`
        pngDpiCheck.detail = `PNG 解析失败：${errorText(error)}`
      }
      checks.push(pngSizeCheck, pngDpiCheck)

      const row = {
        key: `${style.key}:${product.key}`,
        styleKey: style.key,
        styleCn: style.cn,
        productKey: product.key,
        productName: product.name,
        pdfName: names.pdf,
        pngName: names.png,
        pass: checks.every((check) => check.pass),
        checks,
      }
      rows.push(row)
      done += 1
      notify(`已核对 ${style.no} ${style.cn} · ${product.name}（${done} / ${total}）`, Math.round((done / total) * 100))
    }
  }

  const passedCount = rows.filter((row) => row.pass).length
  const report = {
    generatedAt: new Date().toISOString(),
    model: sets.find((set) => set.model)?.model || IMAGE_MODEL,
    passed: rows.length > 0 && passedCount === rows.length,
    passedCount,
    total: rows.length,
    rows,
  }
  notify(report.passed ? '印前预检完成：全部通过' : '印前预检完成：存在未通过项', 100)
  return report
}

export function buildPreflightText(report, project) {
  const info = project?.info || {}
  const lines = []
  const push = (text = '') => lines.push(text)
  const rule = '='.repeat(60)
  const passedCount = report?.passedCount ?? 0
  const total = report?.total ?? 0
  const failures = total - passedCount

  push(rule)
  push(`《${info.key || '老街'}》老街文创图案 · 印前预检单`)
  push('街巷纹样 · 老街文创图案设计助手（发单方：江岸区墨以文化）')
  push(rule)
  push('')
  push(`检查时间：${formatDateTime(report?.generatedAt)}`)
  push(`主题名称：${info.key || '—'}`)
  push(
    `检查范围：${total} 份印刷稿（${
      report?.rows
        ?.map((row) => row.styleCn)
        .filter((v, i, a) => a.indexOf(v) === i)
        .join(' / ') || '—'
    } × ${PRODUCTS.map((p) => p.name).join(' / ')}）`,
  )
  push(`图案模型：${report?.model || IMAGE_MODEL}`)
  const customized = (project?.sets || []).some((set) => set?.artwork && designHasChanges(set.key, set.design))
  push(
    `版式配色：${customized ? '按工作台自定义配置校验（配色 / 画框 / 纸纹 / 文案 / 印章）' : '按三套风格默认配置校验'}`,
  )
  if (report?.passed) {
    push(`预检结论：全部通过（${passedCount} / ${total}），可按 100% 实际尺寸直接打样`)
  } else {
    push(`预检结论：存在 ${failures} 份未通过（${passedCount} / ${total} 通过），请重新生成对应套系后再次预检`)
  }
  push('')
  push('一、检查项说明')
  push('1. 稿面渲染像素：按 300dpi 实际渲染出血稿，核对画布宽高与印刷尺寸换算值一致。')
  push(
    '2. PDF 页面出血成品框：解析实际导出的 PDF 页面，核对 MediaBox（含两侧版尾）、BleedBox（出血尺寸）、TrimBox（成品尺寸）的位置与宽高。',
  )
  push('3. PDF AI 标识元数据：核对 PDF 元数据 Subject 与 Keywords 均含 AI-generated 标识。')
  push('4. PNG 像素尺寸：解析实际导出的 PNG 图像头，核对宽高等于印刷尺寸的 300dpi 像素值。')
  push('5. PNG 300dpi 分辨率标记：解析 PNG 的 pHYs 块，核对为 11811 像素/米（300dpi）。')
  push('')
  push('二、逐份检查结果')
  for (const row of report?.rows || []) {
    push(`[${row.pass ? '通过' : '未通过'}] ${row.styleCn} · ${row.productName}`)
    if (row.pdfName) push(`    PDF：${row.pdfName}`)
    if (row.pngName) push(`    PNG：${row.pngName}`)
    for (const check of row.checks) {
      push(`    ${check.pass ? '✓' : '✗'} ${check.label}：${check.detail}`)
    }
    push('')
  }
  push('三、打样说明')
  push('1. PDF 请按 100% 实际尺寸输出，不要勾选“适合页面”；裁切线仅位于版尾，裁切后不留在成品上。')
  push('2. PNG 已写入 300dpi 分辨率信息，可直接打样或交印厂按出血线裁切。')
  push('3. 文件为 RGB 模式，送 CMYK 印刷前请印厂按纸张与设备打样确认颜色。')
  push(
    '4. 预检结论与当前图案版本及版式配置绑定；任一图案重新生成、恢复旧版，或修改配色 / 画框 / 纸纹 / 文案 / 印章后预检自动失效，需重新运行。',
  )
  push('')
  push(`导出时间：${formatDateTime(new Date())}`)
  push(rule)
  return lines.join('\r\n')
}
