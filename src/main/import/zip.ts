import { createWriteStream } from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { Readable } from 'node:stream'
import yauzl, { type Entry, type ZipFile } from 'yauzl'
import type { ZipKind } from '../../shared/ipc'
import { ImportError } from './types'

export interface ExportEntry {
  path: string
  size: number
  read(): Promise<Buffer>
  copyTo(dest: string, signal?: AbortSignal): Promise<void>
}

export interface ExportArchive {
  entries: Map<string, ExportEntry>
  close(): void
}

export async function openExport(
  zips: string[],
  tempDir: string,
  signal?: AbortSignal
): Promise<ExportArchive> {
  const entries = new Map<string, ExportEntry>()
  const open: ZipFile[] = []
  let nested = 0
  const add = async (path: string): Promise<void> => {
    signal?.throwIfAborted()
    let zip: ZipFile
    try {
      zip = await yauzl.openPromise(path, { lazyEntries: true, autoClose: false })
    } catch {
      throw new ImportError("This file isn't a zip, or it's damaged.")
    }
    open.push(zip)
    for (const entry of await listEntries(zip)) {
      const name = entry.fileName
      if (name.endsWith('/') || name.startsWith('__MACOSX/') || /(^|\/)\.DS_Store$/.test(name)) {
        continue
      }
      // Only the export's own part zips sit at its root; a zip attached to a page stays a file.
      if (!name.includes('/') && /\.zip$/i.test(name)) {
        const copy = join(tempDir, `nested-${++nested}.zip`)
        await pipeline(await zip.openReadStreamPromise(entry), createWriteStream(copy), { signal })
        await add(copy)
        continue
      }
      entries.set(name, {
        path: name,
        size: entry.uncompressedSize,
        read: async () => readAll(await zip.openReadStreamPromise(entry)),
        copyTo: async (dest, signal) =>
          pipeline(await zip.openReadStreamPromise(entry), createWriteStream(dest), { signal })
      })
    }
  }
  try {
    for (const zip of zips) await add(zip)
  } catch (err) {
    for (const zip of open) zip.close()
    throw err
  }
  return { entries, close: () => open.forEach((zip) => zip.close()) }
}

function listEntries(zip: ZipFile): Promise<Entry[]> {
  return new Promise((resolve, reject) => {
    const out: Entry[] = []
    zip.on('entry', (entry: Entry) => {
      out.push(entry)
      zip.readEntry()
    })
    zip.once('end', () => resolve(out))
    zip.on('error', () => reject(new ImportError('This zip is damaged.')))
    zip.readEntry()
  })
}

async function readAll(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

export type ExportKind = ZipKind

const NOTION_PAGE = /(^|\/)[^/]* [0-9a-f]{32}\.(html|md)$/
const NOTION_PART = /(^|\/)[^/]*Export[^/]*\.zip$/i

export async function peekExport(path: string): Promise<ExportKind> {
  let zip: ZipFile
  try {
    zip = await yauzl.openPromise(path, { lazyEntries: true, autoClose: false })
  } catch {
    return 'other'
  }
  try {
    const names = (await listEntries(zip)).map((e) => e.fileName)
    if (names.some((n) => NOTION_PAGE.test(n) && n.endsWith('.html'))) return 'notion-html'
    if (names.some((n) => NOTION_PAGE.test(n))) return 'notion-markdown'
    if (names.some((n) => NOTION_PART.test(n))) return 'notion-html'
    return 'other'
  } catch {
    return 'other'
  } finally {
    zip.close()
  }
}
