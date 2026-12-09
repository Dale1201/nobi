import { useApp, type TabTarget } from '../store'
import { pageIdForHref } from './tree'

const api = window.api

export interface LinkClick {
  button: number
  metaKey: boolean
  shiftKey: boolean
}

export function tabTarget(click: LinkClick): TabTarget {
  if (click.button !== 1 && !click.metaKey) return 'current'
  return click.shiftKey ? 'foreground' : 'background'
}

export function openHref(href: string, click?: LinkClick): void {
  const { tree, openPage } = useApp.getState()
  const pageId = pageIdForHref(tree, href)
  if (pageId) return openPage(pageId, { tab: click ? tabTarget(click) : 'current' })
  if (href.startsWith('/') && !href.startsWith('//')) {
    void api.invoke('attachment:open', { href })
    return
  }
  void api.invoke('shell:openExternal', { url: href })
}
