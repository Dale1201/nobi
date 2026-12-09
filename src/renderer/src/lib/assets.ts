import { ASSET_SCHEME } from '@shared/ipc'

export function resolveAssetUrl(href: string): string {
  if (href.startsWith('/') && !href.startsWith('//')) return `${ASSET_SCHEME}://workspace${href}`
  return href
}
