import { flushSync } from 'react-dom'
import { useApp } from '../store'
import { selectBlocks } from '../editor/blockSelection'
import type { AppBlock, AppEditor } from '../editor/schema'

export interface DrawingSession {
  url: string
  apply(url: string): boolean
  close(): void
  remove(): void
}

const pageEditors = new Map<string, { editor: AppEditor; pageId: string }>()

export function registerDrawingEditor(
  editor: AppEditor,
  slot: { tabId: string; pageId: string }
): () => void {
  pageEditors.set(slot.tabId, { editor, pageId: slot.pageId })
  return () => {
    if (pageEditors.get(slot.tabId)?.editor === editor) pageEditors.delete(slot.tabId)
  }
}

function drawingsWithUrl(blocks: AppBlock[], url: string, out: AppBlock[] = []): AppBlock[] {
  for (const block of blocks) {
    if (block.type === 'drawing' && block.props.url === url) out.push(block)
    drawingsWithUrl(block.children, url, out)
  }
  return out
}

function hasBlock(block: AppBlock, id: string): boolean {
  return block.children.some((child) => child.id === id || hasBlock(child, id))
}

export function openDrawing(editor: AppEditor, blockId: string): void {
  const block = editor.getBlock(blockId)
  if (block?.type !== 'drawing') return
  let url = block.props.url
  const nth = drawingsWithUrl(editor.document, url).findIndex((b) => b.id === blockId)
  const index = editor.document.findIndex((b) => b.id === blockId || hasBlock(b, blockId))
  const slot = [...pageEditors].find(([, e]) => e.editor === editor)
  const pageEditor = (): AppEditor | null => {
    const entry = slot && pageEditors.get(slot[0])
    return entry && entry.pageId === slot[1].pageId ? entry.editor : null
  }
  const locate = (): { editor: AppEditor; id: string } | null => {
    const current = pageEditor()
    if (!current) return null
    if (current === editor) {
      return current.getBlock(blockId)?.type === 'drawing' ? { editor, id: blockId } : null
    }
    const same = url ? drawingsWithUrl(current.document, url) : []
    const found = same[nth] ?? same[0]
    return found ? { editor: current, id: found.id } : null
  }
  const session: DrawingSession = {
    url,
    apply: (next) => {
      const target = locate()
      const current = pageEditor()
      if (!target && !url && current && current !== editor) {
        const blocks = current.document
        const block = { type: 'drawing' as const, props: { url: next } }
        if (index >= 0 && index < blocks.length)
          current.insertBlocks([block], blocks[index], 'before')
        else current.insertBlocks([block], blocks[blocks.length - 1], 'after')
        url = next
        return true
      }
      if (!target) return false
      target.editor.updateBlock(target.id, { props: { url: next } })
      url = next
      return true
    },
    close: () => {
      const target = closeOverlay()
      if (!target) return
      if (url) selectBlocks(target.editor, [target.id])
      else target.editor.removeBlocks([target.id])
    },
    remove: () => {
      const target = closeOverlay()
      target?.editor.removeBlocks([target.id])
    }
  }
  const closeOverlay = (): { editor: AppEditor; id: string } | null => {
    flushSync(() => useApp.getState().setOverlay(null))
    const target = locate()
    target?.editor.focus()
    return target
  }
  useApp.getState().setOverlay({ kind: 'drawing', session })
}
