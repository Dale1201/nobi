import { nodeToBlock } from '@blocknote/core'
import type { AppEditor } from '../editor/schema'
import { NodeSelection, type EditorState } from 'prosemirror-state'
import { CURSOR, SELECTION_END, SELECTION_START } from '@shared/ai'
import type { Block } from '@shared/core/blocks'
import { blocksToMarkdown, type SerializeOptions } from '@shared/core/serialize'

const PLACEHOLDERS: Record<string, string> = {
  image: '[image]',
  video: '[video]',
  audio: '[audio]',
  file: '[file]',
  drawing: '[drawing]'
}

const marker = (markdown: string): Block => ({ type: 'raw', props: { markdown }, children: [] })

function withoutMedia(blocks: Block[]): Block[] {
  return blocks.map((block) => {
    const name = PLACEHOLDERS[block.type]
    if (name) return { ...marker(name), id: block.id } as Block
    return { ...block, children: withoutMedia(block.children) } as Block
  })
}

function wrapBlocks(blocks: Block[], ids: Set<string>): Block[] {
  const first = blocks.findIndex((b) => ids.has(b.id!))
  if (first === -1)
    return blocks.map((b) => ({ ...b, children: wrapBlocks(b.children, ids) }) as Block)
  let last = first
  while (last + 1 < blocks.length && ids.has(blocks[last + 1].id!)) last++
  return [
    ...blocks.slice(0, first),
    marker(SELECTION_START),
    ...blocks.slice(first, last + 1),
    marker(SELECTION_END),
    ...blocks.slice(last + 1)
  ]
}

export function nodeSelectedBlock(state: EditorState): string | null {
  const { selection } = state
  if (!(selection instanceof NodeSelection)) return null
  const parent = selection.$from.parent
  return parent.type.name === 'blockContainer' ? (parent.attrs.id as string) : null
}

function insertAfter(blocks: Block[], id: string, block: Block): Block[] {
  const i = blocks.findIndex((b) => b.id === id)
  if (i !== -1) return [...blocks.slice(0, i + 1), block, ...blocks.slice(i + 1)]
  return blocks.map((b) => ({ ...b, children: insertAfter(b.children, id, block) }) as Block)
}

export function pageMarkdown(
  editor: AppEditor,
  mark: { selectedBlocks: string[] } | { cursor: true } | { selection: true },
  pageTitle?: SerializeOptions['pageTitle']
): string {
  const state = editor.prosemirrorState
  const tr = state.tr
  const after = 'cursor' in mark ? nodeSelectedBlock(state) : null
  if ('selection' in mark) {
    tr.insertText(SELECTION_END, state.selection.to)
    tr.insertText(SELECTION_START, state.selection.from)
  } else if ('cursor' in mark && !after) {
    tr.insertText(CURSOR, state.selection.from)
  }
  let blocks: Block[] = []
  tr.doc.firstChild!.forEach((node) => {
    blocks.push(nodeToBlock(node, tr.doc) as unknown as Block)
  })
  if (after) blocks = insertAfter(blocks, after, marker(CURSOR))
  if ('selectedBlocks' in mark) blocks = wrapBlocks(blocks, new Set(mark.selectedBlocks))
  return blocksToMarkdown(withoutMedia(blocks), { pageTitle })
}
