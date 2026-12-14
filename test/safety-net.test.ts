import { afterEach, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, watch, writeFileSync, type FSWatcher } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

import { lookNow, stopAll, TICK_MS, ticking, watchWith, watching } from '../git/committer.ts'

/**
 * The watcher is how a change is learned; it is never the only way (1.9.4). The safety net (`SAFETY_EVERY_MS`,
 * here run at once with `lookNow`) asks git whether the folder has changes, and attaches the watcher again when
 * the folder it sat on was deleted and made again.
 */

const made: string[] = []
afterEach(() => {
  watchWith(null)
  stopAll()
  while (made.length) rmSync(made.pop()!, { recursive: true, force: true })
})

function repo(kehikot: string): void {
  spawnSync('git', ['init', '-q'], { cwd: kehikot })
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'start'], { cwd: kehikot })
}

function project(): string {
  const path = realpathSync(mkdtempSync(join(tmpdir(), 'history-safety-')))
  made.push(path)
  mkdirSync(join(path, '.kehikot', 'notes'), { recursive: true })
  repo(join(path, '.kehikot'))
  return path
}

const subject = (at: string): string =>
  spawnSync('git', ['log', '--format=%s', '-n', '1'], { cwd: join(at, '.kehikot') }).stdout.toString().trim()

async function until(what: () => boolean, ms = 5000): Promise<boolean> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (what()) return true
    await Bun.sleep(25)
  }
  return what()
}

const QUIET = 100

describe('the safety net', () => {
  test('a write the watcher never hears is still committed', async () => {
    /* A watcher that hears nothing: every event lost. */
    watchWith(() => ({ close() {}, on() {} }) as unknown as FSWatcher)
    const at = project()
    expect((await watching(at, undefined, false, QUIET, 10 * QUIET)).ok).toBe(true)
    expect(await until(() => ticking(at) === false)).toBe(true)

    writeFileSync(join(at, '.kehikot', 'notes', 'lost.json'), '{"lost":true}\n')
    await Bun.sleep(4 * TICK_MS)
    /* Nothing heard it, and nothing is committed yet. */
    expect(ticking(at)).toBe(false)
    expect(subject(at)).toBe('start')

    await lookNow(at)
    expect(ticking(at)).toBe(true)
    expect(await until(() => ticking(at) === false)).toBe(true)
    expect(subject(at)).not.toBe('start')
  }, 20_000)

  test('a data folder deleted and made again is watched again', async () => {
    let attached = 0
    watchWith((folder, heard) => {
      attached += 1
      return watch(folder, { recursive: true, persistent: false }, (_event, name) => heard(typeof name === 'string' ? name : null))
    })
    const at = project()
    expect((await watching(at, undefined, false, QUIET, 10 * QUIET)).ok).toBe(true)
    expect(attached).toBe(1)
    expect(await until(() => ticking(at) === false)).toBe(true)

    const kehikot = join(at, '.kehikot')
    rmSync(kehikot, { recursive: true, force: true })
    mkdirSync(join(kehikot, 'notes'), { recursive: true })
    repo(kehikot)
    await lookNow(at)
    expect(attached).toBe(2)
    expect(await until(() => ticking(at) === false)).toBe(true)

    /* The new watcher hears a write by itself, with no safety net asked. */
    writeFileSync(join(kehikot, 'notes', 'after.json'), '{"after":true}\n')
    expect(await until(() => ticking(at) === true)).toBe(true)
  }, 20_000)
})
