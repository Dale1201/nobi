export class Serial {
  private tail: Promise<unknown> = Promise.resolve()
  private queued = 0

  get busy(): boolean {
    return this.queued > 0
  }

  run<T>(task: () => Promise<T>): Promise<T> {
    this.queued++
    const next = this.tail.then(task, task).finally(() => this.queued--)
    this.tail = next.catch(() => {})
    return next
  }
}
