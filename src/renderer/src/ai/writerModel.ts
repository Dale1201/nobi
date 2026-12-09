import { SKILLS, type Skill, type SkillKind } from '@shared/ai'
import { filterEntries, type MenuEntry } from '../components/menu/model'
import type { Placement } from './pending'

export function skillsFor(selection: boolean): Skill[] {
  return SKILLS.filter((s) => s.selection === selection)
}

export function matchingSkills(skills: Skill[], query: string): Skill[] {
  const entries: MenuEntry[] = skills.map((s) => ({ kind: 'item', id: s.id, label: s.label }))
  const ids = new Set(filterEntries(entries, query).map((e) => (e.kind === 'item' ? e.id : '')))
  return skills.filter((s) => ids.has(s.id))
}

export function prefilledSkill(skills: Skill[], query: string): Skill | null {
  return (
    skills.find(
      (s) => s.prefill && query.startsWith(s.prefill) && query.length > s.prefill.length
    ) ?? null
  )
}

export function placementOf(kind: SkillKind): Placement | null {
  return kind === 'reply' ? null : kind
}

export function placementForText(selection: boolean): Placement {
  return selection ? 'edit' : 'insertAtCursor'
}

const TEXT_BLOCKS = new Set([
  'paragraph',
  'heading',
  'bulletListItem',
  'numberedListItem',
  'checkListItem',
  'toggleListItem',
  'quote'
])

type SpaceEvent = Pick<
  KeyboardEvent,
  'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'isComposing'
>

export function isPlainSpace(event: SpaceEvent): boolean {
  if (event.key !== ' ' || event.isComposing) return false
  return !(event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
}

export function opensOnSpace(
  event: SpaceEvent,
  block: { type: string; empty: boolean; selectionEmpty: boolean }
): boolean {
  return isPlainSpace(event) && block.selectionEmpty && block.empty && TEXT_BLOCKS.has(block.type)
}
