import type { Block, Inline } from '../core/blocks'

export const ISSUE_KINDS = {
  skipped: 'Blocks skipped',
  unknown: 'Blocks kept as plain text',
  outsideLink: 'Links to pages outside the export',
  missingFile: 'Files missing from the export',
  download: "External images that couldn't be downloaded",
  table: 'Table formatting not kept',
  failedPage: "Pages that couldn't be converted"
} as const

export type IssueKind = keyof typeof ISSUE_KINDS

export interface Issue {
  kind: IssueKind
  detail: string
}

export interface MapContext {
  link(href: string, pageId?: string): string
  file(src: string): string
  issue(kind: IssueKind, detail: string): void
}

export type NotionIcon = { emoji: string } | { src: string }

export interface MappedPage {
  title: string
  icon?: NotionIcon
  cover?: string
  properties: { name: string; value: Inline[] }[]
  blocks: Block[]
}
