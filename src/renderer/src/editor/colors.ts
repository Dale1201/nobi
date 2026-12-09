import { createContext } from 'react'

export type ColorKind = 'text' | 'background'
export type PickedColor = { kind: ColorKind; color: string }

export const ColorPickContext = createContext<(picked: PickedColor) => void>(() => {})
