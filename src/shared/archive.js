const DB_NAME = 'old-street-design'
const DB_VERSION = 1
const MAX_RECORDS = 6
const STORE_PROJECTS = 'projects'
const STORE_INDEX = 'index'

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前浏览器不支持本机存档'))
      return
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(STORE_INDEX)) {
        db.createObjectStore(STORE_INDEX, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('本机存档打开失败'))
  })
}

function makeThumb(dataUrl) {
  return new Promise((resolve) => {
    if (!dataUrl) {
      resolve('')
      return
    }
    const image = new Image()
    image.onload = () => {
      try {
        const size = 160
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        const sw = image.naturalWidth || image.width || 1
        const sh = image.naturalHeight || image.height || 1
        const side = Math.min(sw, sh)
        const sx = (sw - side) / 2
        const sy = (sh - side) / 2
        ctx.drawImage(image, sx, sy, side, side, 0, 0, size, size)
        const url = canvas.toDataURL('image/jpeg', 0.72)
        canvas.width = 0
        canvas.height = 0
        resolve(url)
      } catch {
        resolve('')
      }
    }
    image.onerror = () => resolve('')
    image.src = dataUrl
  })
}

function sortBySavedAt(list) {
  return list.slice().sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')))
}

export async function listProjects() {
  const db = await openDb()
  try {
    const list = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_INDEX, 'readonly')
      const request = tx.objectStore(STORE_INDEX).getAll()
      request.onsuccess = () => resolve(request.result || [])
      request.onerror = () => reject(request.error || new Error('读取存档列表失败'))
    })
    return sortBySavedAt(list)
  } finally {
    db.close()
  }
}

export async function loadProject(id) {
  if (!id) return null
  const db = await openDb()
  try {
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly')
      const request = tx.objectStore(STORE_PROJECTS).get(id)
      request.onsuccess = () => resolve(request.result || null)
      request.onerror = () => reject(request.error || new Error('读取存档失败'))
    })
    return record?.project || null
  } finally {
    db.close()
  }
}

const THUMB_CACHE = new Map()

function thumbKeyOf(dataUrl) {
  const text = String(dataUrl || '')
  return `${text.length}:${text.slice(0, 80)}:${text.slice(-80)}`
}

async function thumbOf(dataUrl) {
  if (!dataUrl) return ''
  const key = thumbKeyOf(dataUrl)
  if (THUMB_CACHE.has(key)) return THUMB_CACHE.get(key)
  const thumb = await makeThumb(dataUrl)
  if (thumb) {
    if (THUMB_CACHE.size >= 12) THUMB_CACHE.delete(THUMB_CACHE.keys().next().value)
    THUMB_CACHE.set(key, thumb)
  }
  return thumb
}

export async function saveProject(project) {
  const sets = project?.sets || []
  const readySets = sets.filter((set) => set?.artwork)
  if (!readySets.length) return null
  const id = project.archiveId || `arc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
  const savedAt = new Date().toISOString()
  const snapshot = JSON.parse(JSON.stringify({ ...project, archiveId: id, savedAt }))
  const key = thumbKeyOf(readySets[0].artwork)
  const cachedThumb = THUMB_CACHE.get(key) || ''
  const entry = {
    id,
    savedAt,
    theme: project.info?.key || '老街',
    note: project.note || '',
    readyCount: readySets.length,
    totalCount: sets.length || 0,
    thumb: cachedThumb,
  }
  const db = await openDb()
  try {
    // 方案本体先落盘，缩略图随后补写，保证短时间刷新/关闭时修改不丢失
    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_PROJECTS, STORE_INDEX], 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error || new Error('存档写入失败'))
      tx.onabort = () => reject(tx.error || new Error('存档写入被中止'))
      const projectStore = tx.objectStore(STORE_PROJECTS)
      const indexStore = tx.objectStore(STORE_INDEX)
      const prevReq = indexStore.get(id)
      prevReq.onsuccess = () => {
        const prev = prevReq.result
        if (!entry.thumb && prev?.thumb) entry.thumb = prev.thumb
        projectStore.put({ id, savedAt, project: snapshot })
        indexStore.put(entry)
        // 只保留最近 MAX_RECORDS 个方案
        const listReq = indexStore.getAll()
        listReq.onsuccess = () => {
          const list = listReq.result || []
          if (list.length <= MAX_RECORDS) return
          for (const item of sortBySavedAt(list).slice(MAX_RECORDS)) {
            if (item.id === id) continue
            projectStore.delete(item.id)
            indexStore.delete(item.id)
          }
        }
      }
    })
    if (!entry.thumb) {
      const thumb = await thumbOf(readySets[0].artwork)
      if (thumb) {
        entry.thumb = thumb
        try {
          await new Promise((resolve) => {
            const tx = db.transaction(STORE_INDEX, 'readwrite')
            const store = tx.objectStore(STORE_INDEX)
            const req = store.get(id)
            req.onsuccess = () => {
              const current = req.result
              if (current) {
                current.thumb = thumb
                store.put(current)
              }
            }
            tx.oncomplete = () => resolve()
            tx.onerror = () => resolve()
            tx.onabort = () => resolve()
          })
        } catch {
          /* 缩略图补写失败不影响方案本体 */
        }
      }
    }
    return entry
  } finally {
    db.close()
  }
}

export async function deleteProject(id) {
  if (!id) return
  const db = await openDb()
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_PROJECTS, STORE_INDEX], 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error || new Error('删除存档失败'))
      tx.onabort = () => reject(tx.error || new Error('删除存档被中止'))
      tx.objectStore(STORE_PROJECTS).delete(id)
      tx.objectStore(STORE_INDEX).delete(id)
    })
  } finally {
    db.close()
  }
}

export { MAX_RECORDS }
