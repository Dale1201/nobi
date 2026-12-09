import type { Block } from '../../shared/core/blocks'
import type { IssueKind } from '../../shared/notion/types'
import type { ImportProgress } from '../../shared/types'

export const STAGED_FILE_PREFIX = 'nobi-import:file/'

export interface StagedPage {
  id: string
  notionId?: string
  parentId: string | null
  title: string
  icon?: string
  cover?: string
  blocks: Block[]
}

export interface StagedFile {
  key: string
  name: string
  path?: string
  url?: string
}

export interface StagedIssue {
  kind: IssueKind
  detail: string
  pageId: string
}

export interface ImportManifest {
  pages: StagedPage[]
  files: StagedFile[]
  issues: StagedIssue[]
  sources: string[]
  startedAt: number
}

export type WorkerMessage =
  | { type: 'progress'; progress: ImportProgress }
  | { type: 'done'; manifest: ImportManifest }
  | { type: 'error'; message: string }

export type WorkerCommand = { type: 'stop' }

export interface WorkerInput {
  zips: string[]
  staging: string
}

export class ImportError extends Error {}
