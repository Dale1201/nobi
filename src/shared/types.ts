import type { Block } from './core/blocks'
import type { PageMeta } from './core/page'

export interface WorkspaceInfo {
  root: string
  name: string
}

export interface PageNode {
  id: string
  title: string
  icon?: string
  path: string
  children: PageNode[]
}

export interface PageDoc {
  id: string
  title: string
  path: string
  meta: PageMeta
  blocks: Block[]
  revision: number
  frontmatterError?: boolean
}

export type WriteResult =
  { ok: true; revision: number } | { ok: false; reason: 'conflict' | 'gone' }

export interface FileChange {
  kind: 'add' | 'addDir' | 'change' | 'unlink' | 'unlinkDir'
  path: string
}

export interface TrashItem {
  entry: string
  pageId: string
  title: string
  icon?: string
  parentTitle: string | null
  deletedAt: string
  pageCount: number
  pageIds: string[]
}

export interface PageMetaPatch {
  icon?: string | null
  cover?: string | null
  coverPosition?: number | null
  fullWidth?: boolean
}

export type TextRange = [number, number]

export interface SearchHit {
  id: string
  titleRanges: TextRange[]
  snippet: { text: string; ranges: TextRange[] } | null
}

export interface HistoryVersion {
  id: string
  at: string
}

export interface ImportProgress {
  phase: 'reading' | 'converting' | 'copying' | 'finishing'
  done: number
  total: number
}

export type ImportStatus =
  | { state: 'running'; progress: ImportProgress }
  | { state: 'done'; rootId: string; reportId: string; pages: number; issues: number }
  | { state: 'cancelled' }
  | { state: 'failed'; message: string }

export interface ImportResult {
  rootId: string
  reportId: string
  pages: number
  issues: number
}
