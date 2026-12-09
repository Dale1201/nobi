import { COLOR_NAMES, type BlockColors, type ColorName } from '../core/blocks'

const NAMES = new Set<string>(COLOR_NAMES)

export function notionColor(value: string | undefined): BlockColors {
  if (!value) return {}
  const background = value.endsWith('_background') || value.endsWith('_bg')
  const base = value.replace(/_(background|bg)$/, '')
  // Notion calls its green "teal" internally.
  const name = base === 'teal' ? 'green' : base
  if (!NAMES.has(name)) return {}
  return background ? { backgroundColor: name as ColorName } : { textColor: name as ColorName }
}

export function colorFromClasses(classes: string[], prefix: string): BlockColors {
  for (const c of classes) if (c.startsWith(prefix)) return notionColor(c.slice(prefix.length))
  return {}
}
