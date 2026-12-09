import type { Block, PageLinkBlock } from './blocks'
import { pageLinkHref } from './links'

function linkBlock(id: string): PageLinkBlock {
  return { type: 'pageLink', props: { href: pageLinkHref(id) }, children: [] }
}

function isLinkTo(block: Block, id: string): boolean {
  return block.type === 'pageLink' && block.props.href === pageLinkHref(id)
}

function isEmptyParagraph(block: Block): boolean {
  return block.type === 'paragraph' && block.content.length === 0 && block.children.length === 0
}

export function linksToSubPage(blocks: Block[], id: string): boolean {
  return blocks.some((b) => isLinkTo(b, id) || linksToSubPage(b.children, id))
}

export function appendSubPageLink(blocks: Block[], id: string): Block[] | null {
  if (linksToSubPage(blocks, id)) return null
  let end = blocks.length
  while (end > 0 && isEmptyParagraph(blocks[end - 1])) end--
  return [...blocks.slice(0, end), linkBlock(id), ...blocks.slice(end)]
}

export function insertSubPageLinkAfter(blocks: Block[], after: string, id: string): Block[] | null {
  if (linksToSubPage(blocks, id)) return null
  if (!linksToSubPage(blocks, after)) return appendSubPageLink(blocks, id)
  let placed = false
  const place = (list: Block[]): Block[] =>
    list.flatMap((b): Block[] => {
      if (placed) return [b]
      if (isLinkTo(b, after)) {
        placed = true
        return [b, linkBlock(id)]
      }
      return [{ ...b, children: place(b.children) } as Block]
    })
  return place(blocks)
}

export interface LinkPlace {
  path: number[]
  within: string[]
}

export function subPageLinkPlace(blocks: Block[], id: string): LinkPlace | null {
  for (const [i, b] of blocks.entries()) {
    if (isLinkTo(b, id)) return { path: [i], within: [] }
    const inner = subPageLinkPlace(b.children, id)
    if (inner) return { path: [i, ...inner.path], within: [b.type, ...inner.within] }
  }
  return null
}

export function insertSubPageLinkAt(blocks: Block[], id: string, at: LinkPlace): Block[] | null {
  if (linksToSubPage(blocks, id)) return null
  const insert = (list: Block[], depth: number): Block[] | null => {
    const i = at.path[depth]
    if (depth === at.path.length - 1) {
      return i <= list.length ? [...list.slice(0, i), linkBlock(id), ...list.slice(i)] : null
    }
    const holder = list[i]
    const children = holder?.type === at.within[depth] ? insert(holder.children, depth + 1) : null
    return children ? list.map((b, j) => (j === i ? ({ ...b, children } as Block) : b)) : null
  }
  return insert(blocks, 0) ?? appendSubPageLink(blocks, id)
}

export function removeSubPageLinks(blocks: Block[], id: string): Block[] | null {
  if (!linksToSubPage(blocks, id)) return null
  const strip = (list: Block[]): Block[] =>
    list
      .filter((b) => !isLinkTo(b, id))
      .map((b): Block => {
        const children = strip(b.children)
        // A column must keep a block, or the editor can't show it.
        if (b.type === 'column' && children.length === 0) {
          return { ...b, children: [{ type: 'paragraph', props: {}, content: [], children: [] }] }
        }
        return { ...b, children } as Block
      })
  return strip(blocks)
}
