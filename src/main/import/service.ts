import type { ImportResult, ImportStatus } from '../../shared/types'
import type { Workspace } from '../workspace/workspace'
import type { WorkerCommand, WorkerInput, WorkerMessage } from './types'

export interface ImportWorker {
  on(event: 'message', listener: (message: WorkerMessage) => void): unknown
  on(event: 'error', listener: (err: Error) => void): unknown
  on(event: 'exit', listener: (code: number) => void): unknown
  postMessage(command: WorkerCommand): void
  terminate(): Promise<number>
}

interface Run {
  workspace: Workspace
  staging: Promise<string>
  worker: ImportWorker | null
  exited: Promise<void>
  landing: boolean
  settled: Promise<void>
  settle: () => void
}

export class ImportService {
  private current: Run | null = null
  private cleanup: Promise<void> | null = null

  constructor(
    private readonly startWorker: (input: WorkerInput) => ImportWorker,
    private readonly onStatus: (status: ImportStatus) => void,
    private readonly stopTimeoutMs = 10_000
  ) {}

  get running(): boolean {
    return this.current !== null
  }

  get cancellable(): boolean {
    return this.current !== null && !this.current.landing
  }

  async start(workspace: Workspace, zips: string[]): Promise<void> {
    while (this.cleanup) await this.cleanup
    if (this.current) throw new Error('An import is already running.')
    let settle!: () => void
    const settled = new Promise<void>((resolve) => (settle = resolve))
    const run: Run = {
      workspace,
      staging: workspace.createImportStaging(),
      worker: null,
      exited: Promise.resolve(),
      landing: false,
      settled,
      settle
    }
    this.current = run
    let staging: string
    try {
      staging = await run.staging
    } catch (err) {
      this.end(run)
      throw err
    }
    if (this.current !== run) return
    let worker: ImportWorker
    try {
      worker = this.startWorker({ zips, staging })
    } catch (err) {
      this.end(run)
      throw err
    }
    run.worker = worker
    run.exited = new Promise((resolve) => worker.on('exit', () => resolve()))
    this.onStatus({ state: 'running', progress: { phase: 'reading', done: 0, total: 0 } })
    worker.on('message', (message) => {
      if (this.current !== run || run.landing) return
      if (message.type === 'progress') {
        this.onStatus({ state: 'running', progress: message.progress })
      } else if (message.type === 'error') {
        this.end(run, { state: 'failed', message: message.message })
      } else {
        run.landing = true
        worker.postMessage({ type: 'stop' })
        this.onStatus({ state: 'running', progress: { phase: 'finishing', done: 0, total: 0 } })
        void workspace.landImport(message.manifest, staging).then(
          (result: ImportResult) =>
            this.end(run, { state: 'done', ...result }, () => Promise.resolve()),
          (err: unknown) => this.end(run, { state: 'failed', message: landingError(err) })
        )
      }
    })
    worker.on('error', (err) => {
      if (!run.landing)
        this.end(run, { state: 'failed', message: `The import failed: ${err.message}` })
    })
    worker.on('exit', () => {
      if (!run.landing)
        this.end(run, { state: 'failed', message: 'The import stopped unexpectedly.' })
    })
  }

  async cancel(): Promise<boolean> {
    const run = this.current
    if (!run || run.landing) return false
    this.end(run, { state: 'cancelled' })
    if (this.cleanup) await this.cleanup
    return true
  }

  async stop(): Promise<void> {
    const run = this.current
    if (run?.landing) await run.settled
    else if (run) await this.cancel()
    if (this.cleanup) await this.cleanup
  }

  private end(
    run: Run,
    status?: ImportStatus,
    teardown: () => Promise<void> = () => this.teardown(run)
  ): void {
    if (this.current !== run) return
    this.current = null
    run.settle()
    if (status) this.onStatus(status)
    const cleanup: Promise<void> = teardown()
      .catch(() => {})
      .finally(() => {
        if (this.cleanup === cleanup) this.cleanup = null
      })
    this.cleanup = cleanup
  }

  private async teardown(run: Run): Promise<void> {
    if (run.worker) await this.stopWorker(run.worker, run.exited)
    const staging = await run.staging.catch(() => null)
    if (staging) await run.workspace.discardImport(staging)
  }

  /** Terminating a worker mid-unzip aborts the whole app in Node's zlib, so it is a last resort. */
  private async stopWorker(worker: ImportWorker, exited: Promise<void>): Promise<void> {
    worker.postMessage({ type: 'stop' })
    let timer: NodeJS.Timeout | undefined
    const stuck = new Promise<'stuck'>((resolve) => {
      timer = setTimeout(() => resolve('stuck'), this.stopTimeoutMs)
    })
    if ((await Promise.race([exited, stuck])) === 'stuck') await worker.terminate()
    clearTimeout(timer)
  }
}

function landingError(err: unknown): string {
  const code = (err as NodeJS.ErrnoException)?.code
  if (code === 'ENOSPC') return 'Not enough disk space.'
  return `The import failed: ${err instanceof Error ? err.message : String(err)}`
}
