import { afterEach, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

import { stopAll, TICK_MS, ticking, watching } from '../git/committer.ts'

/**
 * An idle folder costs no wakes: the 500 ms loop runs only while something heard by the watcher is pending, and
 * sleeps again once it is committed (before 1.9.3 it ticked for the life of the process, ~120 wakes a minute).
 */

const made: string[] = []
afterEach(() => {
  stopAll()
  while (made.length) rmSync(made.pop()!, { recursive: true, force: true })
})

function project(): string {
  const path = realpathSync(mkdtempSync(join(tmpdir(), 'history-asleep-')))
  made.push(path)
  mkdirSync(join(path, '.kehikot', 'notes'), { recursive: true })
  const kehikot = join(path, '.kehikot')
  spawnSync('git', ['init', '-q'], { cwd: kehikot })
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'start'], { cwd: kehikot })
  return path
}

const QUIET = 100

async function until(what: () => boolean, ms = 5000): Promise<boolean> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (what()) return true
    await Bun.sleep(25)
  }
  return what()
}

describe('the loop sleeps while nothing is pending', () => {
  test('awake for the pass at start, asleep after it, awake again for a write, asleep once it is committed', async () => {
    const at = project()
    expect((await watching(at, undefined, false, QUIET, 10 * QUIET)).ok).toBe(true)
    expect(ticking(at)).toBe(true)
    expect(await until(() => ticking(at) === false)).toBe(true)

    /* Still asleep a while later: no clock runs with nothing heard. */
    await Bun.sleep(4 * TICK_MS)
    expect(ticking(at)).toBe(false)

    writeFileSync(join(at, '.kehikot', 'notes', 'a.json'), '{"a":1}\n')
    expect(await until(() => ticking(at) === true)).toBe(true)
    expect(await until(() => ticking(at) === false)).toBe(true)
    const log = spawnSync('git', ['log', '--format=%s', '-n', '1'], { cwd: join(at, '.kehikot') }).stdout.toString()
    expect(log.trim()).not.toBe('start')
  }, 20_000)
})
