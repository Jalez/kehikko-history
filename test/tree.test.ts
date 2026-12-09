import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describeFile } from '../git/describe.ts'
import { moduleOf } from '../git/module-of.ts'
import { stageAll, staged } from '../git/repo.ts'
import { spawnGit } from '../git/run.ts'

/**
 * On the tree of spaces a module's files are in each space's `modules/<m>/`, at any depth. A path names its module
 * the same way at Root, at depth 1 and at depth 3, and a derived folder is left out wherever a space keeps it.
 */

describe('the module a file belongs to', () => {
  test('is read the same at Root, depth 1 and depth 3, and as before in a flat folder', () => {
    expect(moduleOf('modules/notes/notes.json')).toBe('notes')
    expect(moduleOf('spaces/auth/modules/notes/notes.json')).toBe('notes')
    expect(moduleOf('spaces/auth/spaces/login/spaces/form/modules/notes/notes.json')).toBe('notes')
    expect(moduleOf('notes/notes.json')).toBe('notes')
    expect(moduleOf('project.json')).toBe('')
    expect(moduleOf('spaces/auth/stray.json')).toBe('')
  })

  test('labels a commit line with the module, never with the tree’s own folders', () => {
    const file = { path: 'spaces/auth/spaces/login/modules/notes/notes.json', status: 'A' as const, before: null, after: '{"notes":[]}' }
    const said = describeFile(file, '/p')
    expect(said.startsWith('notes: ')).toBe(true)
  })
})

const dir = mkdtempSync(join(tmpdir(), 'kehikko-history-tree-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('stageAll on the tree', () => {
  test('leaves a derived folder out in every space, Root included, and keeps the rest', async () => {
    expect((await spawnGit(['init', '-q', '--initial-branch=main'], { cwd: dir })).ok).toBe(true)
    const put = (...parts: string[]) => {
      mkdirSync(join(dir, ...parts.slice(0, -1)), { recursive: true })
      writeFileSync(join(dir, ...parts), '{}\n')
    }
    put('rebuilt', 'data.json')
    put('modules', 'rebuilt', 'data.json')
    put('modules', 'authored', 'data.json')
    put('spaces', 'auth', 'modules', 'rebuilt', 'data.json')
    put('spaces', 'auth', 'spaces', 'login', 'spaces', 'form', 'modules', 'rebuilt', 'data.json')
    put('spaces', 'auth', 'spaces', 'login', 'spaces', 'form', 'modules', 'authored', 'data.json')
    expect((await stageAll(dir, spawnGit, ['rebuilt'])).ok).toBe(true)
    expect((await staged(dir, spawnGit)).map((one) => one.path).sort()).toEqual([
      'modules/authored/data.json',
      'spaces/auth/spaces/login/spaces/form/modules/authored/data.json',
    ])
  })
})
