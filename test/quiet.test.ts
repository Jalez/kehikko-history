import { afterEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { noise, stopAll, watching } from '../git/committer.ts'
import { spawnGit, vetted, type GitRunner } from '../git/run.ts'

/**
 * No change, no write. A work machine's antivirus scans every file that changes, so a save that
 * changed nothing, a temporary file, an editor's swap file or an ignored path must not become a
 * `git add`, a commit or a new object in `.git`.
 */

const made: string[] = []
afterEach(() => {
  stopAll()
  while (made.length) rmSync(made.pop()!, { recursive: true, force: true })
})

function scratch(): { project: string; data: string } {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'history-quiet-')))
  made.push(project)
  const data = join(project, '.kehikot')
  mkdirSync(join(data, 'notes'), { recursive: true })
  writeFileSync(join(data, 'notes', 'notes.json'), '{"notes":[]}')
  writeFileSync(join(data, '.gitignore'), 'cache/\n')
  spawnSync('git', ['init', '-q'], { cwd: data })
  /* An identity of the repository's own: a CI machine has none, and a commit without one is refused. */
  spawnSync('git', ['config', 'user.name', 't'], { cwd: data })
  spawnSync('git', ['config', 'user.email', 't@t'], { cwd: data })
  return { project, data }
}

/** The real git, with every subcommand it was asked for written down. */
function recording(): { git: GitRunner; asked: string[] } {
  const asked: string[] = []
  const git: GitRunner = (args, options) => {
    asked.push(args.find((arg) => !arg.startsWith('-')) ?? '')
    return spawnGit(args, options)
  }
  return { git, asked }
}

const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const head = (data: string) => spawnSync('git', ['rev-parse', 'HEAD'], { cwd: data, encoding: 'utf8' }).stdout.trim()

describe('what counts as a change', () => {
  test('git machinery, temporary files and editor swap files are noise', () => {
    for (const name of [
      '.git', '.git/index', 'notes/.git/HEAD', 'notes/notes.json.tmp', 'notes/notes.json.tmp-123',
      'notes/notes.json.4711.tmp', 'notes/.notes.json.swp', 'notes/notes.json~', 'notes/4913', 'notes/.#notes.json',
      'notes/#notes.json#', '.DS_Store',
    ]) {
      expect(noise(name)).toBe(true)
    }
    for (const name of ['notes/notes.json', 'slides/deck.md', 'paper/template.tex', 'gitnotes/a.json', 'notes/tmp.json']) {
      expect(noise(name)).toBe(false)
    }
  })

  test('git gc runs only as git gc --auto', () => {
    expect(vetted(['gc', '--auto', '--quiet']).ok).toBe(true)
    expect(vetted(['gc']).ok).toBe(false)
    expect(vetted(['gc', '--auto', '--prune=now']).ok).toBe(false)
  })
})

describe('no change, no write', () => {
  test('the same bytes again, a temporary file and an ignored path stage nothing and commit nothing', async () => {
    const { project, data } = scratch()
    const { git, asked } = recording()
    expect((await watching(project, git, false, 100, 400)).ok).toBe(true)
    /* The startup pass commits what is there, and tidies once. */
    await settle(1500)
    const first = head(data)
    expect(first).toMatch(/^[0-9a-f]{40}$/)
    expect(asked.filter((one) => one === 'commit')).toHaveLength(1)
    expect(asked.filter((one) => one === 'gc')).toHaveLength(1)
    const index = statSync(join(data, '.git', 'index')).mtimeMs
    asked.length = 0

    writeFileSync(join(data, 'notes', 'notes.json'), '{"notes":[]}')
    /* An atomic save of the same text: a temporary file, renamed over the real one. */
    writeFileSync(join(data, 'notes', 'notes.json.tmp'), '{"notes":[]}')
    renameSync(join(data, 'notes', 'notes.json.tmp'), join(data, 'notes', 'notes.json'))
    mkdirSync(join(data, 'cache'), { recursive: true })
    writeFileSync(join(data, 'cache', 'built.bin'), 'rebuilt')
    await settle(1500)

    expect(head(data)).toBe(first)
    expect(asked).not.toContain('add')
    expect(asked).not.toContain('commit')
    expect(statSync(join(data, '.git', 'index')).mtimeMs).toBe(index)
  })

  test('a real change is still committed, and gc does not run again the same day', async () => {
    const { project, data } = scratch()
    const { git, asked } = recording()
    expect((await watching(project, git, false, 100, 400)).ok).toBe(true)
    await settle(1500)
    const first = head(data)
    asked.length = 0

    writeFileSync(join(data, 'notes', 'notes.json'), '{"notes":[{"id":"a"}]}')
    await settle(1500)

    expect(head(data)).not.toBe(first)
    expect(asked).toContain('commit')
    expect(asked).not.toContain('gc')
  })
})
