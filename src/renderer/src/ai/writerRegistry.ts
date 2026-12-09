import type { AppEditor } from '../editor/schema'

interface WriterControls {
  open: () => void
  close: () => void
}

const writers = new WeakMap<AppEditor, WriterControls>()

export function registerWriter(editor: AppEditor, controls: WriterControls): () => void {
  writers.set(editor, controls)
  return () => {
    if (writers.get(editor) === controls) writers.delete(editor)
  }
}

export function openWriter(editor: AppEditor): void {
  writers.get(editor)?.open()
}

export function closeWriter(editor: AppEditor): void {
  writers.get(editor)?.close()
}
