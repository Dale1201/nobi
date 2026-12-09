import { test, type ElectronApplication, type Locator, type Page } from '@playwright/test'

const appOf = new WeakMap<Page, ElectronApplication>()
const CLIPBOARD_KEYS = new Set(['meta+c', 'meta+v', 'meta+x'])
/** Lowercase, as Electron reports `MenuItem.role`. */
export const CLIPBOARD_ROLES = ['copy', 'cut', 'paste', 'pasteandmatchstyle']
const TAG_HINT =
  "the macOS clipboard is shared by every running test: tag this test { tag: '@clipboard' }"

export const tagged = (): boolean => {
  try {
    return test.info().tags.includes('@clipboard')
  } catch {
    return true
  }
}

/** One spelling for Electron accelerators and Playwright keys, such as `meta+shift+t`. */
export function combo(keys: string): string {
  const parts = keys.split(/\+(?!$)/)
  const raw = parts.pop()!.toLowerCase()
  const aliases: Record<string, string> = {
    left: 'arrowleft',
    right: 'arrowright',
    up: 'arrowup',
    down: 'arrowdown',
    esc: 'escape',
    return: 'enter',
    plus: '+'
  }
  const key = aliases[raw] ?? raw
  const names: Record<string, string> = {
    cmdorctrl: 'meta',
    commandorcontrol: 'meta',
    controlormeta: 'meta',
    cmd: 'meta',
    command: 'meta',
    meta: 'meta',
    ctrl: 'control',
    control: 'control',
    alt: 'alt',
    option: 'alt',
    shift: 'shift'
  }
  const mods = parts.map((p) => names[p.toLowerCase()] ?? p.toLowerCase()).sort()
  return [...mods, key].join('+')
}

/** Accelerators of the app's own menu items. Role items such as Undo also reach the page, so they're left out. */
function menuShortcuts(app: ElectronApplication): Promise<Record<string, string>> {
  return app.evaluate(({ Menu }) => {
    const out: Record<string, string> = {}
    const walk = (items: Electron.MenuItem[]): void => {
      for (const item of items) {
        if (item.accelerator && !item.role) out[String(item.accelerator)] = item.label
        if (item.submenu) walk(item.submenu.items)
      }
    }
    walk(Menu.getApplicationMenu()?.items ?? [])
    return out
  })
}

async function checkKey(page: Page, key: string): Promise<void> {
  const pressed = combo(key)
  if (CLIPBOARD_KEYS.has(pressed) && !tagged()) throw new Error(`${key}: ${TAG_HINT}.`)
  const app = appOf.get(page)
  if (!app || !/(meta|control|alt)\+/.test(pressed)) return
  for (const [accelerator, label] of Object.entries(await menuShortcuts(app))) {
    if (combo(accelerator) === pressed) {
      throw new Error(
        `${key} is the shortcut of the "${label}" menu item, and key presses never reach native menus: call menu(app, '${label}') from e2e/helpers.ts.`
      )
    }
  }
}

/** Fails a menu() call that would use the shared clipboard from an untagged test. */
export function checkMenuRole(label: string, role: string | undefined): void {
  if (role && CLIPBOARD_ROLES.includes(role.toLowerCase()) && !tagged())
    throw new Error(`menu "${label}": ${TAG_HINT}.`)
}

let locatorPatched = false

/** Makes this page's key presses fail when they can't do what the test means. */
export async function guard(app: ElectronApplication, page: Page): Promise<void> {
  appOf.set(page, app)
  const { keyboard } = page
  const press = keyboard.press.bind(keyboard)
  const down = keyboard.down.bind(keyboard)
  keyboard.press = async (key, options) => {
    await checkKey(page, key)
    return press(key, options)
  }
  keyboard.down = async (key) => {
    await checkKey(page, key)
    return down(key)
  }
  if (!locatorPatched) {
    locatorPatched = true
    const proto = Object.getPrototypeOf(page.locator('body')) as Locator
    const original = proto.press
    proto.press = async function (this: Locator, key, options) {
      await checkKey(this.page(), key)
      return original.call(this, key, options)
    }
  }
  if (!tagged()) {
    await app.evaluate(({ clipboard }) => {
      const uses: string[] = []
      ;(globalThis as { nbClipboardUses?: string[] }).nbClipboardUses = uses
      const target = clipboard as unknown as Record<string, unknown>
      for (const [name, fn] of Object.entries(target)) {
        if (typeof fn !== 'function') continue
        target[name] = (...args: unknown[]) => {
          uses.push(name)
          return (fn as (...a: unknown[]) => unknown).apply(clipboard, args)
        }
      }
    })
  }
}

/** Closes the app, then fails the test if it used the clipboard without the `@clipboard` tag. */
export async function closeGuarded(app: ElectronApplication): Promise<void> {
  const uses = await app
    .evaluate(() => (globalThis as { nbClipboardUses?: string[] }).nbClipboardUses ?? [])
    .catch(() => [])
  await app.close()
  if (uses.length && !tagged()) {
    throw new Error(`The app called clipboard.${uses[0]}(), and ${TAG_HINT}.`)
  }
}
