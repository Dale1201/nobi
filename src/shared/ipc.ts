import type { AiError, AiKeyResult, AiMode, AiModel, AiStart, AiStatus } from './ai'
import type { Block } from './core/blocks'
import type { McpStatus } from './mcp'
import type {
  HistoryVersion,
  ImportStatus,
  PageDoc,
  PageMetaPatch,
  PageNode,
  SearchHit,
  TrashItem,
  WorkspaceInfo,
  WriteResult
} from './types'
import type { WindowControls } from './window'

export type ThemePreference = 'system' | 'light' | 'dark'

export interface Settings {
  lastWorkspace?: string
  theme: ThemePreference
  sidebarWidth: number
  sidebarCollapsed: boolean
  expanded: Record<string, string[]>
  lastPage: Record<string, string>
  tabs: Record<string, SavedTabs>
  windowBounds?: { x: number; y: number; width: number; height: number }
  recent: Record<string, string[]>
  lastColor: { kind: 'text' | 'background'; color: string }
  ai: { enabled: boolean; model: AiModel }
  mcp: { enabled: boolean; port?: number }
}

export interface SavedTabs {
  tabs: { history: string[]; index: number }[]
  active: number
}

export const RECENT_LIMIT = 20

export interface TreeSnapshot {
  pages: PageNode[]
  favorites: string[]
}

export type MenuCommand =
  | 'new-page'
  | 'open-folder'
  | 'import-notion'
  | 'search'
  | 'settings'
  | 'toggle-sidebar'
  | 'toggle-theme'
  | 'back'
  | 'forward'
  | 'new-tab'
  | 'close-tab'
  | 'reopen-tab'
  | 'next-tab'
  | 'previous-tab'
  | 'find'
  | 'find-replace'
  | 'find-next'
  | 'find-previous'
  | `select-tab-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`

export type ZipKind = 'notion-html' | 'notion-markdown' | 'other'

export interface IpcContract {
  'workspace:current': [payload: void, result: WorkspaceInfo | null]
  'workspace:choose': [payload: void, result: WorkspaceInfo | null]
  'tree:get': [payload: void, result: TreeSnapshot]
  'page:read': [payload: { id: string }, result: PageDoc]
  'page:write': [
    payload: { id: string; blocks: Block[]; revision: number; force?: boolean },
    result: WriteResult
  ]
  'page:meta': [payload: { id: string; patch: PageMetaPatch }, result: void]
  'page:create': [
    payload: {
      parentId: string | null
      index?: number
      title?: string
      blocks?: Block[]
      link?: boolean
    },
    result: PageNode
  ]
  'page:rename': [payload: { id: string; title: string }, result: void]
  'page:move': [payload: { id: string; parentId: string | null; index: number }, result: void]
  'page:trash': [payload: { id: string }, result: void]
  'page:duplicate': [payload: { id: string }, result: PageNode]
  'page:reveal': [payload: { id: string }, result: void]
  'page:copyPath': [payload: { id: string }, result: void]
  'search:query': [payload: { query: string }, result: SearchHit[]]
  'page:backlinks': [payload: { id: string }, result: string[]]
  'trash:list': [payload: void, result: TrashItem[]]
  'trash:read': [payload: { entry: string }, result: PageDoc]
  'trash:restore': [payload: { entry: string }, result: string]
  'trash:delete': [payload: { entry: string }, result: void]
  'history:list': [payload: { id: string }, result: HistoryVersion[]]
  'history:read': [payload: { id: string; version: string }, result: PageDoc]
  'history:restore': [payload: { id: string; version: string }, result: void]
  'history:checkpoint': [payload: { id: string }, result: void]
  'history:draft': [payload: { id: string; blocks: Block[] }, result: void]
  'page:favorite': [payload: { id: string; favorite: boolean }, result: void]
  'attachment:save': [payload: { name: string; data: Uint8Array }, result: string]
  'attachment:chooseImage': [payload: void, result: string | null]
  'attachment:open': [payload: { href: string }, result: void]
  'drawing:read': [payload: { href: string }, result: string | null]
  'attachment:fetch': [payload: { url: string }, result: string]
  'import:choose': [payload: void, result: boolean]
  'import:start': [payload: { paths: string[] }, result: void]
  'import:cancel': [payload: void, result: void]
  'import:peek': [payload: { paths: string[] }, result: ZipKind[]]
  'notion:pages': [payload: { notionIds: string[] }, result: Record<string, string>]
  'settings:get': [payload: void, result: Settings]
  'settings:set': [payload: Partial<Settings>, result: Settings]
  'shell:openExternal': [payload: { url: string }, result: void]
  'clipboard:writeText': [payload: { text: string }, result: void]
  'app:flushed': [payload: { saved: boolean }, result: void]
  'window:close': [payload: void, result: void]
  'mcp:status': [payload: void, result: McpStatus]
  'mcp:setEnabled': [payload: { enabled: boolean }, result: McpStatus]
  'mcp:resetToken': [payload: void, result: McpStatus]
  'ai:status': [payload: void, result: AiStatus]
  'ai:setKey': [payload: { key: string }, result: AiKeyResult]
  'ai:clearKey': [payload: void, result: void]
  /** Starts streaming; the result arrives as ai:delta events, then ai:done or ai:error. */
  'ai:start': [payload: AiStart, result: void]
  'ai:cancel': [payload: { requestId: string }, result: void]
  'ai:end': [payload: { sessionId: string }, result: void]
}

export type IpcChannel = keyof IpcContract
export type IpcPayload<C extends IpcChannel> = IpcContract[C][0]
export type IpcResult<C extends IpcChannel> = IpcContract[C][1]

export interface IpcEvents {
  'tree:changed': TreeSnapshot
  'page:changed': { id: string; revision: number }
  'workspace:missing': void
  'menu:command': MenuCommand
  'app:flush': void
  'import:status': ImportStatus
  'window:fullscreen': boolean
  /** The whole result so far, not just the new part. */
  'ai:delta': { requestId: string; mode: AiMode; text: string }
  'ai:done': { requestId: string }
  'ai:error': { requestId: string } & AiError
}

export interface Api {
  invoke<C extends IpcChannel>(channel: C, payload: IpcPayload<C>): Promise<IpcResult<C>>
  on<E extends keyof IpcEvents>(event: E, listener: (data: IpcEvents[E]) => void): () => void
  pathForFile(file: File): string
  windowControls: WindowControls
}

export const ASSET_SCHEME = 'nbfile'
export const EXCALIDRAW_HOST = 'excalidraw'
