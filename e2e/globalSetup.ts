import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchElectron } from './launch'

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
  if (!process.env.GITHUB_ACTIONS) await checkBuilt()
  await warmUp()
}

// A cold macOS runner spends ~12s on the first Electron launch, which would come out of a test's timeout.
async function warmUp(): Promise<void> {
  const userData = await mkdtemp(join(tmpdir(), 'nobi-warmup-'))
  const app = await launchElectron({
    args: ['out/main/index.js'],
    env: { NOBI_USER_DATA: userData, NODE_ENV: 'test', NOBI_MCP_PORT: '0' },
    timeout: 120_000
  })
  try {
    await (await app.firstWindow()).waitForLoadState('domcontentloaded')
  } finally {
    await app.close()
    await rm(userData, { recursive: true, force: true })
  }
}

async function checkBuilt(): Promise<void> {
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
