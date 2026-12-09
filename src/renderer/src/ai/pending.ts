import { blockToNode, createExtension } from '@blocknote/core'
import type { AppEditor } from '../editor/schema'
import { Fragment, type Node, type ResolvedPos } from 'prosemirror-model'
import { Plugin, PluginKey, type EditorState, type Transaction } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { closeContainers, markdownToBlocks } from '@shared/core/parse'
import type { Block } from '@shared/core/blocks'

export type Placement = 'edit' | 'insertBelow' | 'insertAtCursor' | 'editPage'

interface Range {
  from: number
  to: number
}

export interface Pending {
  inline: Range | null
  blocks: Range | null
  keep: Range | null
  insertAt: number
  rendered: boolean
  isInline: boolean
  addedSize: number
}

const key = new PluginKey<Pending | null>('nbAiPending')

export function pendingOf(state: EditorState): Pending | null {
  return key.getState(state) ?? null
}

export function hasPending(editor: AppEditor): boolean {
  return pendingOf(editor.prosemirrorState) !== null
}

function containerDepth($pos: ResolvedPos): number {
  for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type.name === 'blockContainer') return d
  return -1
}

// A column holds blocks directly, without a block group.
const holdsBlocks = (node: Node): boolean =>
  node.type.name === 'blockGroup' || node.type.name === 'column'

function touchedBlocks($from: ResolvedPos, $to: ResolvedPos): Range {
  const range = $from.blockRange($to, holdsBlocks)
  if (range) return { from: range.start, to: range.end }
  const d = containerDepth($from)
  return { from: $from.before(d), to: $from.after(d) }
}

function keptChildren(doc: Node, blocks: Range, to: number): Range | null {
  const last = doc.resolve(blocks.to).nodeBefore
  if (last?.type.name !== 'blockContainer' || last.childCount < 2) return null
  const from = blocks.to - last.nodeSize + 1 + last.firstChild!.nodeSize
  return to <= from ? { from, to: blocks.to - 1 } : null
}

function blockRange(doc: Node, ids: string[]): Range | null {
  let from = -1
  let to = -1
  doc.descendants((node, pos) => {
    if (node.type.name !== 'blockContainer') return true
    if (ids.includes(node.attrs.id)) {
      if (from === -1) from = pos
      to = pos + node.nodeSize
      return false
    }
    return true
  })
  return from === -1 ? null : { from, to }
}

export function placementRanges(
  doc: Node,
  selection: Range,
  placement: Placement,
  selectedBlocks: string[] = []
): Omit<Pending, 'rendered' | 'isInline' | 'addedSize'> {
  if (placement === 'editPage') {
    const end = 1 + doc.firstChild!.content.size
    return { inline: null, blocks: { from: 1, to: end }, keep: null, insertAt: end }
  }
  const $from = doc.resolve(selection.from)
  const $to = doc.resolve(selection.to)
  const empty = selection.from === selection.to
  const picked = selectedBlocks.length ? blockRange(doc, selectedBlocks) : null
  const touched = picked ?? touchedBlocks($from, $to)
  if (placement === 'insertBelow') {
    return { inline: null, blocks: null, keep: null, insertAt: touched.to }
  }
  if (placement === 'insertAtCursor') {
    const d = containerDepth($from)
    const container = $from.node(d)
    const cursorBlock = { from: $from.before(d), to: $from.after(d) }
    const content = container.firstChild!
    const blank =
      container.childCount === 1 && content.type.name === 'paragraph' && content.content.size === 0
    return {
      inline: null,
      blocks: blank ? cursorBlock : null,
      keep: null,
      insertAt: cursorBlock.to
    }
  }
  const inline =
    !picked && !empty && $from.parent === $to.parent && $from.parent.isTextblock
      ? { from: $from.pos, to: $to.pos }
      : null
  const keep = picked ? null : keptChildren(doc, touched, selection.to)
  return { inline, blocks: touched, keep, insertAt: touched.to }
}

export function beginPending(
  editor: AppEditor,
  placement: Placement,
  selectedBlocks: string[] = []
): void {
  const state = editor.prosemirrorState
  const selection = uiKey.getState(state)?.highlight ?? state.selection
  const pending: Pending = {
    ...placementRanges(
      state.doc,
      { from: selection.from, to: selection.to },
      placement,
      selectedBlocks
    ),
    rendered: false,
    isInline: false,
    addedSize: 0
  }
  editor.transact((tr) => {
    tr.setMeta('addToHistory', false)
    tr.setMeta(key, pending)
  })
}

function inlineFragment(editor: AppEditor, blocks: Block[]): Fragment {
  const content = blocks[0]?.type === 'paragraph' ? blocks[0].content : []
  const paragraph = blockToNode({ type: 'paragraph', content } as never, editor.pmSchema)
  return paragraph.firstChild!.content
}

function blockFragment(editor: AppEditor, blocks: Block[]): Fragment {
  return Fragment.from(blocks.map((block) => blockToNode(block as never, editor.pmSchema)))
}

const MEDIA = new Set(['image', 'video', 'audio', 'file', 'drawing'])
const WRAPPING_FENCE = /^```(?:markdown|md)\n([\s\S]*?)\n?```\s*$/
const CODE_FENCE = /^```[^\n]*\n([\s\S]*?)\n?```\s*$/

export function resultBlocks(markdown: string): Block[] {
  const fenced = WRAPPING_FENCE.exec(markdown.trim())
  const strip = (blocks: Block[]): Block[] =>
    blocks
      .filter((b) => !MEDIA.has(b.type))
      .map((b) => ({ ...b, children: strip(b.children) }) as Block)
  return strip(markdownToBlocks(fenced ? fenced[1] : markdown))
}

function codeFragment(editor: AppEditor, markdown: string): Fragment {
  const text = CODE_FENCE.exec(markdown.trim())?.[1] ?? markdown.replace(/\n$/, '')
  return text ? Fragment.from(editor.pmSchema.text(text)) : Fragment.empty
}

function settled(markdown: string): string {
  return closeContainers(
    markdown.replace(/(^|\n)<details[^\n]*>(\n[^\n]*)?$/, '$1').replace(/(^|\n)<[^\n]*$/, '$1')
  )
}

function fitsInline(blocks: Block[]): boolean {
  if (blocks.length === 0) return true
  return blocks.length === 1 && blocks[0].type === 'paragraph' && blocks[0].children.length === 0
}

export function renderPending(editor: AppEditor, markdown: string, partial = false): boolean {
  const state = editor.prosemirrorState
  const pending = pendingOf(state)
  if (!pending) return false
  const code =
    pending.inline !== null && state.doc.resolve(pending.inline.from).parent.type.spec.code
  const text = partial && !code ? settled(markdown) : markdown
  if (partial && !text.trim()) return false
  const blocks = code ? [] : resultBlocks(text)
  const isInline = pending.inline !== null && (code || fitsInline(blocks))
  const fragment = code
    ? codeFragment(editor, markdown)
    : isInline
      ? inlineFragment(editor, blocks)
      : blockFragment(editor, blocks)
  const at = isInline ? pending.inline!.to : pending.insertAt
  const { added } = pendingRanges(pending)
  const $at = state.tr.delete(added.from, added.to).doc.resolve(at)
  if (fragment.size && !$at.parent.canReplace($at.index(), $at.index(), fragment)) {
    throw new RangeError(`This result cannot go in a ${$at.parent.type.name}.`)
  }
  // Small steps rather than a whole-document swap, so the undo history before the Writer survives.
  editor.transact((tr) => {
    tr.setMeta('addToHistory', false)
    tr.delete(added.from, added.to)
    if (fragment.size) tr.insert(at, fragment)
    tr.setMeta(key, { ...pending, rendered: true, isInline, addedSize: fragment.size })
  })
  return true
}

export function pendingRanges(pending: Pending): { removed: Range | null; added: Range } {
  const removed = pending.isInline ? pending.inline : pending.blocks
  const at = pending.isInline ? pending.inline!.to : pending.insertAt
  return { removed, added: { from: at, to: at + pending.addedSize } }
}

function restore(editor: AppEditor, pending: Pending): void {
  const { added } = pendingRanges(pending)
  editor.transact((tr) => {
    tr.setMeta('addToHistory', false)
    tr.delete(added.from, added.to)
    tr.setMeta(key, { ...pending, addedSize: 0 })
  })
  editor.transact((tr) => {
    tr.setMeta('addToHistory', false)
    tr.setMeta(key, null)
  })
}

export function undoPending(editor: AppEditor): void {
  const pending = pendingOf(editor.prosemirrorState)
  if (pending) restore(editor, pending)
}

export function acceptPending(editor: AppEditor): void {
  const pending = pendingOf(editor.prosemirrorState)
  if (!pending) return
  if (!pending.rendered) return undoPending(editor)
  const { removed, added } = pendingRanges(pending)
  const content = editor.prosemirrorState.doc.slice(added.from, added.to).content
  restore(editor, pending)
  editor.transact((tr) => {
    let fill = content
    if (removed && !pending.isInline && pending.keep) {
      fill = withChildren(fill, tr.doc.nodeAt(pending.keep.from)!)
    }
    // A replaced page body must keep at least one block.
    const body = tr.doc.firstChild!
    if (fill.size === 0 && removed?.from === 1 && removed.to === 1 + body.content.size) {
      fill = Fragment.from(blockToNode({ type: 'paragraph' }, editor.pmSchema))
    }
    if (removed) tr.replaceWith(removed.from, removed.to, fill)
    else if (fill.size) tr.insert(pending.insertAt, fill)
  })
}

function withChildren(blocks: Fragment, group: Node): Fragment {
  const last = blocks.lastChild
  if (!last) return group.content
  const own = last.childCount > 1 ? last.lastChild! : null
  const children = own ? own.copy(own.content.append(group.content)) : group
  return blocks.replaceChild(
    blocks.childCount - 1,
    last.copy(Fragment.from([last.firstChild!, children]))
  )
}

function decorations(state: EditorState): DecorationSet | null {
  const pending = pendingOf(state)
  if (!pending?.rendered) return null
  const { removed, added } = pendingRanges(pending)
  const out: Decoration[] = []
  const mark = (range: Range, kind: 'removed' | 'added'): void => {
    if (range.from === range.to) return
    if (pending.isInline) {
      out.push(Decoration.inline(range.from, range.to, { class: `nb-ai-${kind}` }))
      return
    }
    state.doc.nodesBetween(range.from, range.to, (node, pos) => {
      if (holdsBlocks(node)) return true
      if (pos >= range.from && pos + node.nodeSize <= range.to) {
        out.push(Decoration.node(pos, pos + node.nodeSize, { class: `nb-ai-${kind}-block` }))
        return false
      }
      return node.type.name === 'blockContainer' || node.type.name === 'columnList'
    })
  }
  const kept = !pending.isInline && pending.keep
  if (removed) mark(kept ? { from: removed.from, to: kept.from } : removed, 'removed')
  mark(added, 'added')
  return DecorationSet.create(state.doc, out)
}

function mapPending(pending: Pending, mapping: Transaction['mapping']): Pending {
  const range = (r: Range | null): Range | null => {
    if (!r) return null
    const from = mapping.map(r.from, 1)
    return { from, to: Math.max(from, mapping.map(r.to, -1)) }
  }
  const at = pending.isInline ? pending.inline!.to : pending.insertAt
  const addedFrom = mapping.map(at, -1)
  const addedTo = mapping.map(at + pending.addedSize, -1)
  return {
    ...pending,
    inline: range(pending.inline),
    blocks: range(pending.blocks),
    keep: range(pending.keep),
    insertAt: mapping.map(pending.insertAt, -1),
    addedSize: addedTo - addedFrom
  }
}

interface WriterUi {
  highlight: Range | null
  available: boolean
}

const uiKey = new PluginKey<WriterUi>('nbAiWriterUi')

function setUi(editor: AppEditor, patch: Partial<WriterUi>): void {
  const current = uiKey.getState(editor.prosemirrorState)
  if (!current) return
  editor.transact((tr) => {
    tr.setMeta('addToHistory', false)
    tr.setMeta(uiKey, { ...current, ...patch })
  })
}

export function setHighlight(editor: AppEditor, range: Range | null): void {
  setUi(editor, { highlight: range })
}

export function setAiAvailable(editor: AppEditor, available: boolean): void {
  if (uiKey.getState(editor.prosemirrorState)?.available !== available) setUi(editor, { available })
}

export const aiPending = createExtension({
  key: 'nbAiPending',
  prosemirrorPlugins: [
    new Plugin<Pending | null>({
      key,
      state: {
        init: () => null,
        apply: (tr, value) => {
          const next = tr.getMeta(key) as Pending | null | undefined
          if (next !== undefined) return next
          return value && tr.docChanged ? mapPending(value, tr.mapping) : value
        }
      },
      props: {
        decorations,
        editable: (state) => pendingOf(state) === null
      }
    }),
    new Plugin<WriterUi>({
      key: uiKey,
      state: {
        init: () => ({ highlight: null, available: false }),
        apply: (tr, value) => {
          const next = (tr.getMeta(uiKey) as WriterUi | undefined) ?? value
          if (!next.highlight || !tr.docChanged) return next
          const from = tr.mapping.map(next.highlight.from, 1)
          const to = tr.mapping.map(next.highlight.to, -1)
          return { ...next, highlight: from < to ? { from, to } : null }
        }
      },
      props: {
        decorations: (state) => {
          const highlight = uiKey.getState(state)?.highlight
          if (!highlight || pendingOf(state)?.rendered) return null
          return DecorationSet.create(state.doc, [
            Decoration.inline(highlight.from, highlight.to, { class: 'nb-ai-selected' })
          ])
        },
        attributes: (state): Record<string, string> =>
          uiKey.getState(state)?.available ? { class: 'nb-ai-available' } : {}
      }
    })
  ]
})
