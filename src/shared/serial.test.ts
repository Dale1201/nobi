import { describe, expect, it } from 'vitest'
import { Serial } from './serial'

describe('Serial', () => {
  it('runs tasks one at a time, in order, past a failure', async () => {
    const serial = new Serial()
    const log: string[] = []
    let release!: () => void
    const first = serial.run(() =>
      new Promise<void>((resolve) => (release = resolve)).then(() => void log.push('a'))
    )
    const second = serial.run(async () => {
      log.push('b')
      throw new Error('b failed')
    })
    const third = serial.run(async () => log.push('c'))
    expect(serial.busy).toBe(true)
    await Promise.resolve()
    expect(log).toEqual([])
    release()
    await first
    await expect(second).rejects.toThrow('b failed')
    await third
    expect(log).toEqual(['a', 'b', 'c'])
    expect(serial.busy).toBe(false)
  })
})
