// 工作台撤销 / 重做历史栈：支持同一操作的短时间合并（滑块连续拖动只记一步）。
export function createHistory({ limit = 50, mergeWindow = 900 } = {}) {
  let entries = []
  let cursor = -1
  let lastKey = ''
  let lastTime = 0

  function reset(snapshot) {
    entries = snapshot === undefined ? [] : [snapshot]
    cursor = snapshot === undefined ? -1 : 0
    lastKey = ''
    lastTime = 0
  }

  function push(snapshot, { mergeKey = '', time = Date.now() } = {}) {
    if (snapshot === undefined) return
    if (
      mergeKey &&
      lastKey === mergeKey &&
      cursor === entries.length - 1 &&
      cursor >= 0 &&
      time - lastTime <= mergeWindow
    ) {
      entries[cursor] = snapshot
      lastTime = time
      return
    }
    entries = entries.slice(0, cursor + 1)
    entries.push(snapshot)
    if (entries.length > limit) entries.shift()
    cursor = entries.length - 1
    lastKey = mergeKey
    lastTime = time
  }

  function undo() {
    if (cursor <= 0) return null
    cursor -= 1
    lastKey = ''
    lastTime = 0
    return entries[cursor]
  }

  function redo() {
    if (cursor < 0 || cursor >= entries.length - 1) return null
    cursor += 1
    lastKey = ''
    lastTime = 0
    return entries[cursor]
  }

  return {
    reset,
    push,
    undo,
    redo,
    canUndo: () => cursor > 0,
    canRedo: () => cursor >= 0 && cursor < entries.length - 1,
    current: () => (cursor >= 0 ? entries[cursor] : null),
    size: () => entries.length,
    index: () => cursor,
  }
}
