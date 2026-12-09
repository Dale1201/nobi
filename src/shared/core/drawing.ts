import { decodeHref } from './paths'

export const DRAWING_SUFFIX = '.excalidraw.svg'

export function isDrawingHref(href: string): boolean {
  return decodeHref(href).toLowerCase().endsWith(DRAWING_SUFFIX)
}

export function drawingFileName(href: string): string {
  const file = decodeHref(href).split('/').pop() ?? ''
  const stem = file.slice(0, -DRAWING_SUFFIX.length).replace(/ \(\d+\)$/, '')
  return (isDrawingHref(href) && stem ? stem : 'Drawing') + DRAWING_SUFFIX
}
