import '@blocknote/core/fonts/inter.css'
import '@blocknote/mantine/style.css'
import 'katex/dist/katex.min.css'
import './editor.css'

import { en } from '@blocknote/core/locales'
import { syntaxHighlighter } from '@blocknote/code-block'
import { BlockNoteView } from '@blocknote/mantine'
import {
  BasicTextStyleButton,
  DeleteLinkButton,
  FormattingToolbar,
  FormattingToolbarController,
  getFormattingToolbarItems,
  LinkToolbar,
  LinkToolbarController,
  SideMenuController,
  SuggestionMenuController,
  useBlockNoteEditor,
  useComponentsContext,
  useCreateBlockNote,
  useDictionary,
  useEditorDOMElement,
  type LinkToolbarProps
} from '@blocknote/react'
import { locales as multiColumnLocales, multiColumnDropCursor } from '@blocknote/xl-multi-column'
import { createContext, useContext, useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import type { Block } from '@shared/core/blocks'
import { AskAiButton, WriterKeys } from '../ai/entryPoints'
import { useAiAccess } from '../ai/useAiAccess'
import { aiPending, hasPending } from '../ai/pending'
import { WriterHost } from '../ai/Writer'
import { closeWriter, openWriter } from '../ai/writerRegistry'
import { registerDrawingEditor } from '../drawing/session'
import { errorReason, useApp } from '../store'
import { readNotionClipboard, type NotionClipboard } from '@shared/notion/paste'
import {
  ATTACH_FILES_EVENT,
  insertAtCursor,
  insertPasted,
  insertPlainText,
  pasteAsText
} from './attachFiles'
import { AppColorStyleButton } from './ColorButton'
import { ColorPickContext, type PickedColor } from './colors'
import { AppCreateLinkButton, AppEditLinkButton } from './LinkButtons'
import { isValidLink, linkHrefFromEvent } from './links'
import { blockSelection } from './blockSelection'
import { BlockSelectionKeys } from './BlockSelectionKeys'
import { listMarkers } from './listMarkersPlugin'
import { markdownShortcuts, tildeStrike } from './markdownShortcuts'
import { notionKeys } from './notionKeys'
import { find } from './find/findPlugin'
import type { WebImage } from './notionPaste'
import {
  PageLinkContext,
  schema,
  type AppSchema,
  type AppBlock,
  type AppEditor,
  type AppPartialBlock,
  type PageLinkContextValue
} from './schema'
import { AppSideMenu } from './menus/AppSideMenu'
import { PagePicker } from './menus/PagePicker'
import { BlockMenuHost } from './menus/BlockMenu'
import { SlashMenu } from './menus/SlashMenu'
import { TurnIntoButton } from './menus/TurnIntoButton'
import { querySlashItems, type SlashItem } from './slashItems'
import { opensAtWordStart, usePickerItems } from './usePickerItems'
import type { LinkClick } from '../lib/navigation'

export type EditorProps = {
  initialBlocks: AppPartialBlock[]
  theme: 'light' | 'dark'
  onChange(blocks: AppBlock[]): void
  uploadFile(file: File): Promise<string>
  resolveFileUrl(url: string): Promise<string>
  createSubPage(): Promise<string>
  createLinkedPage?(title: string): Promise<string>
  openLink(href: string, click?: LinkClick): void
  pageLink: PageLinkContextValue
  contentRef?: Ref<EditorContent>
  pageId?: string
  drawingSlot?: { tabId: string; pageId: string }
  editable?: boolean
  acceptsFiles?: boolean
  active?: boolean
  title?: string
  lastColor?: PickedColor
  onPickColor?(picked: PickedColor): void
  pasteNotion?(clipboard: NotionClipboard): Promise<{ blocks: Block[]; images: WebImage[] }>
}

const DEFAULT_COLOR: PickedColor = { kind: 'background', color: 'yellow' }

export interface EditorContent {
  editor: AppEditor
  replace(blocks: AppPartialBlock[]): void
  focusEnd(): void
}

const OpenLinkContext = createContext<(href: string, click?: LinkClick) => void>(() => {})

const TOOLBAR_KEYS = [
  'tableCellMergeButton',
  'fileCaptionButton',
  'replaceFileButton',
  'fileRenameButton',
  'fileDeleteButton',
  'fileDownloadButton',
  'filePreviewButton'
]

function AppFormattingToolbar(): React.JSX.Element {
  const defaults = new Map(getFormattingToolbarItems().map((item) => [String(item.key), item]))
  return (
    <FormattingToolbar>
      <AskAiButton key="askAi" />
      <TurnIntoButton key="turnInto" />
      {TOOLBAR_KEYS.map((key) => defaults.get(key))}
      <AppCreateLinkButton key="createLinkButton" />
      <BasicTextStyleButton basicTextStyle="bold" key="bold" />
      <BasicTextStyleButton basicTextStyle="italic" key="italic" />
      <BasicTextStyleButton basicTextStyle="underline" key="underline" />
      <BasicTextStyleButton basicTextStyle="strike" key="strike" />
      <BasicTextStyleButton basicTextStyle="code" key="code" />
      <AppColorStyleButton key="colorStyleButton" />
    </FormattingToolbar>
  )
}

// Notion writes shortcuts as "⌘B"; BlockNote's "Mod+B" would show as "⌘+B".
const shortcut = (tip: string, keys: string): { tooltip: string; secondary_tooltip: string } => ({
  tooltip: tip,
  secondary_tooltip: keys
})

// The default "Open" button calls window.open on the URL resolved against the page URL,
// and the default edit form prefixes https:// to hrefs outside a fixed protocol list.
function AppLinkToolbar(props: LinkToolbarProps): React.JSX.Element {
  const Components = useComponentsContext()!
  const dict = useDictionary()
  const openLink = useContext(OpenLinkContext)
  return (
    <LinkToolbar {...props}>
      <AppEditLinkButton
        url={props.url}
        text={props.text}
        range={props.range}
        setToolbarOpen={props.setToolbarOpen}
        setToolbarPositionFrozen={props.setToolbarPositionFrozen}
      />
      <Components.LinkToolbar.Button
        className="bn-button"
        mainTooltip={dict.link_toolbar.open.tooltip}
        label={dict.link_toolbar.open.tooltip}
        isSelected={false}
        onClick={() => openLink(props.url)}
        icon={<span aria-hidden>↗</span>}
      />
      <DeleteLinkButton range={props.range} setToolbarOpen={props.setToolbarOpen} />
    </LinkToolbar>
  )
}

function HighlightShortcut({ color }: { color: PickedColor }): null {
  const editor = useBlockNoteEditor<
    AppSchema['blockSchema'],
    AppSchema['inlineContentSchema'],
    AppSchema['styleSchema']
  >()
  const dom = useEditorDOMElement()
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!editor.isEditable || event.key.toLowerCase() !== 'h') return
      if (!event.metaKey || !event.shiftKey || event.ctrlKey || event.altKey) return
      event.preventDefault()
      if (event.repeat) return
      const style =
        color.kind === 'text' ? { textColor: color.color } : { backgroundColor: color.color }
      const active = editor.getActiveStyles()
      const current = color.kind === 'text' ? active.textColor : active.backgroundColor
      if (current === color.color) editor.removeStyles(style)
      else editor.addStyles(style)
    }
    dom?.addEventListener('keydown', onKeyDown)
    return () => dom?.removeEventListener('keydown', onKeyDown)
  }, [editor, dom, color])
  return null
}

// Mount with `key={pageId}`: the editor is created once from initialBlocks.
export function Editor(props: EditorProps): React.JSX.Element {
  const editor = useCreateBlockNote({
    schema,
    initialContent: props.initialBlocks.length ? props.initialBlocks : undefined,
    dictionary: {
      ...en,
      multi_column: multiColumnLocales.en,
      toggle_blocks: {
        ...en.toggle_blocks,
        add_block_button: 'Empty toggle. Click or drop blocks inside.'
      },
      placeholders: { ...en.placeholders, default: 'Press ‘/’ for commands…' },
      formatting_toolbar: {
        ...en.formatting_toolbar,
        bold: shortcut('Bold', 'ModB'),
        italic: shortcut('Italic', 'ModI'),
        underline: shortcut('Underline', 'ModU'),
        strike: shortcut('Strike', 'Mod⇧S'),
        code: shortcut('Code', 'ModE'),
        link: shortcut('Create link', 'ModK')
      }
    },
    dropCursor: multiColumnDropCursor,
    extensions: [
      syntaxHighlighter,
      listMarkers,
      blockSelection,
      markdownShortcuts,
      tildeStrike,
      notionKeys,
      aiPending,
      find
    ],
    uploadFile: (file) => props.uploadFile(file),
    resolveFileUrl: (url) => props.resolveFileUrl(url),
    pasteHandler: ({ event, editor, defaultPasteHandler }) => {
      const notion = event.clipboardData && readNotionClipboard(event.clipboardData)
      if (!notion || !props.pasteNotion) return defaultPasteHandler()
      const text = event.clipboardData.getData('text/plain')
      if (pasteAsText(editor, text)) return true
      const closed = (): boolean => {
        if (!editor.headless) return false
        useApp
          .getState()
          .showMessage('The page was left before the paste from Notion finished. Paste it again.')
        return true
      }
      const insertText = (): void => insertPlainText(editor, text)
      const fail = (err: unknown): void => {
        if (closed()) return
        useApp.getState().showMessage(`Couldn't paste from Notion: ${errorReason(err)}`)
        insertText()
      }
      props.pasteNotion(notion).then(({ blocks, images }) => {
        if (closed()) return
        if (blocks.length === 0) return insertText()
        try {
          insertPasted(editor, blocks)
        } catch (err) {
          return fail(err)
        }
        for (const image of images) {
          void image.download().then((update) => {
            if (editor.headless || !editor.getBlock(image.id)) return
            editor.updateBlock(image.id, update as unknown as AppPartialBlock)
          })
        }
      }, fail)
      return true
    },
    links: {
      isValidLink,
      onClick: (event) => {
        const href = linkHrefFromEvent(event)
        if (!href) return false
        event.preventDefault()
        if (event.metaKey) return false
        props.openLink(href, event)
        return true
      }
    }
  })

  const pickerItems = usePickerItems(editor, props.createLinkedPage)
  const { shown: aiShown, online: aiOnline } = useAiAccess()

  const replacing = useRef(false)
  useImperativeHandle(
    props.contentRef,
    () => ({
      editor,
      replace: (blocks) => {
        closeWriter(editor)
        replacing.current = true
        try {
          editor.transact((tr) => {
            tr.setMeta('addToHistory', false)
            editor.replaceBlocks(editor.document, blocks)
          })
        } finally {
          replacing.current = false
        }
      },
      focusEnd: () => {
        const last = editor.document[editor.document.length - 1]
        const blank =
          last.type === 'paragraph' && last.content.length === 0 && last.children.length === 0
        const target = blank ? last : editor.insertBlocks([{ type: 'paragraph' }], last, 'after')[0]
        editor.setTextCursorPosition(target, 'end')
        editor.focus()
      }
    }),
    [editor]
  )

  // The editor's link handler only sees left clicks; a middle click opens the link in a new tab.
  const { openLink } = props
  useEffect(() => {
    const dom = editor.domElement
    if (!dom) return
    const onDown = (e: MouseEvent): void => {
      if (e.button === 1 && linkHrefFromEvent(e)) e.preventDefault()
    }
    const onAux = (e: MouseEvent): void => {
      const href = e.button === 1 ? linkHrefFromEvent(e) : null
      if (!href) return
      e.preventDefault()
      openLink(href, e)
    }
    // ProseMirror leaves Shift-clicks to the browser, so the editor's link handler never sees them.
    const onClick = (e: MouseEvent): void => {
      const href = e.button === 0 && e.metaKey ? linkHrefFromEvent(e) : null
      if (!href) return
      e.preventDefault()
      openLink(href, e)
    }
    dom.addEventListener('mousedown', onDown)
    dom.addEventListener('auxclick', onAux)
    dom.addEventListener('click', onClick)
    return () => {
      dom.removeEventListener('mousedown', onDown)
      dom.removeEventListener('auxclick', onAux)
      dom.removeEventListener('click', onClick)
    }
  }, [editor, openLink])

  const { uploadFile, editable, acceptsFiles } = props
  const slotTab = props.drawingSlot?.tabId
  const slotPage = props.drawingSlot?.pageId
  useEffect(
    () =>
      editable === false || !slotTab || !slotPage
        ? undefined
        : registerDrawingEditor(editor, { tabId: slotTab, pageId: slotPage }),
    [editor, editable, slotTab, slotPage]
  )

  useEffect(() => {
    if (editable === false || acceptsFiles === false) return
    const attach = (event: Event): void => {
      const files = (event as CustomEvent<File[]>).detail
      void Promise.all(
        files.map(async (file): Promise<Block> => ({
          type: 'file',
          props: { url: await uploadFile(file), name: file.name },
          children: []
        }))
      )
        .then((blocks) => insertAtCursor(editor, blocks))
        .catch((e) => useApp.getState().showMessage(`Couldn't attach the file: ${errorReason(e)}`))
    }
    window.addEventListener(ATTACH_FILES_EVENT, attach)
    return () => window.removeEventListener(ATTACH_FILES_EVENT, attach)
  }, [editor, uploadFile, editable, acceptsFiles])

  return (
    <PageLinkContext.Provider value={props.pageLink}>
      <OpenLinkContext.Provider value={props.openLink}>
        <ColorPickContext.Provider value={props.onPickColor ?? (() => {})}>
          <BlockNoteView
            editor={editor}
            theme={props.theme}
            editable={props.editable !== false}
            className={props.editable !== false ? 'nb-writer-host' : undefined}
            slashMenu={false}
            formattingToolbar={false}
            linkToolbar={false}
            sideMenu={false}
            onChange={(ed) => replacing.current || hasPending(ed) || props.onChange(ed.document)}
          >
            <BlockMenuHost pageId={props.pageId}>
              {props.editable !== false && (
                <>
                  <SuggestionMenuController
                    triggerCharacter="@"
                    shouldOpen={opensAtWordStart}
                    getItems={pickerItems}
                    suggestionMenuComponent={PagePicker}
                    onItemClick={(item) => item.onItemClick()}
                  />
                  <SuggestionMenuController
                    triggerCharacter="[["
                    getItems={pickerItems}
                    suggestionMenuComponent={PagePicker}
                    onItemClick={(item) => item.onItemClick()}
                  />
                </>
              )}
              <SuggestionMenuController
                triggerCharacter="/"
                getItems={(query: string): Promise<SlashItem[]> =>
                  querySlashItems(
                    editor,
                    {
                      createSubPage: props.createSubPage,
                      askAi: aiShown ? () => openWriter(editor) : undefined,
                      askAiOffline: !aiOnline
                    },
                    query
                  )
                }
                suggestionMenuComponent={SlashMenu}
              />
              <SideMenuController sideMenu={AppSideMenu} />
              <FormattingToolbarController formattingToolbar={AppFormattingToolbar} />
              <LinkToolbarController linkToolbar={AppLinkToolbar} />
              <HighlightShortcut color={props.lastColor ?? DEFAULT_COLOR} />
              <BlockSelectionKeys />
              {props.editable !== false && (
                <>
                  <WriterKeys />
                  <WriterHost title={props.title ?? ''} active={props.active !== false} />
                </>
              )}
            </BlockMenuHost>
          </BlockNoteView>
        </ColorPickContext.Provider>
      </OpenLinkContext.Provider>
    </PageLinkContext.Provider>
  )
}
