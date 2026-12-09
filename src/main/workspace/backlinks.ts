import type { Block } from '../../shared/core/blocks'
import { parsePage } from '../../shared/core/page'
import { pageLinkTargets } from '../../shared/core/pageLinks'
import { isExternalHref, resolveHref } from '../../shared/core/paths'

interface Entry {
  text: string
  targets: Map<string, boolean>
}

export class LinkGraph {
  private entries = new Map<string, Entry>()

  note(path: string, text: string, fileBlocks: Block[]): void {
    this.entries.set(path, { text, targets: resolveTargets(path, fileBlocks) })
  }

  targetsOf(path: string, text: string): Map<string, boolean> {
    const cached = this.entries.get(path)
    if (cached?.text === text) return cached.targets
    const blocks = /\.md\b/i.test(text) ? parsePage(text).blocks : []
    this.note(path, text, blocks)
    return this.entries.get(path)!.targets
  }
}

function resolveTargets(path: string, blocks: Block[]): Map<string, boolean> {
  const out = new Map<string, boolean>()
  for (const [href, onlyBlocks] of pageLinkTargets(blocks)) {
    if (isExternalHref(href)) continue
    const target = resolveHref(path, href)
    if (!/\.md$/i.test(target)) continue
    out.set(target, (out.get(target) ?? true) && onlyBlocks)
  }
  return out
}
