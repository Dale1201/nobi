import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

const BUILT = ['out/main/index.js', 'out/preload/index.cjs', 'out/renderer/index.html']

async function newestIn(dir: string): Promise<number> {
  let newest = 0
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue
    newest = Math.max(newest, (await stat(join(entry.parentPath, entry.name))).mtimeMs)
  }
  return newest
}

export default async function globalSetup(): Promise<void> {
  // CI builds out/ from this checkout, and a downloaded artifact's mtimes say nothing.
  if (process.env.GITHUB_ACTIONS) return
  const built = await Promise.all(
    BUILT.map((f) =>
      stat(f).then(
        (s) => s.mtimeMs,
        () => 0
      )
    )
  )
  const changed = await newestIn('src')
  if (Math.min(...built) < changed) {
    throw new Error('out/ is older than src/: run `pnpm exec electron-vite build` first.')
  }
}
