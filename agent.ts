import type { Reading } from './git/repo.ts'
import { ID, VERSION } from './manifest.ts'

export function initialize() {
  return {
    protocolVersion: '2025-06-18',
    capabilities: { tools: {} },
    serverInfo: { name: ID, version: VERSION },
    instructions:
      'Two histories per project, kept apart. The project’s own git repository holds the work. The .kehikot folder '
      + 'where four modules keep their data MAY be a separate repository — it is one when the project ignores that '
      + 'folder or has no repository at all, and it is deliberately not one when the project’s own repository '
      + 'already tracks it, because two repositories over the same files is a state git only half tolerates. This '
      + 'module never starts one without a person pressing for it, and never commits into a repository it did not '
      + 'make without a person pressing for that either. Where it does commit, commits are automatic and debounced; '
      + '`record` is how you make one deliberately, with a message you chose. Nothing here moves HEAD: switching '
      + 'branches under a running agent is a bad afternoon, so it stays a press a person makes.',
  }
}

const PROJECT_PROPERTY = {
  project: {
    type: 'string',
    description:
      'The absolute path of the project folder whose history you mean, e.g. "/Users/you/Projects/thing". This is the '
      + 'same path the host shows for the open project. Every call needs it: there are two histories per project and '
      + 'neither exists without one.',
  },
} as const

const WHICH_PROPERTY = {
  which: {
    type: 'string',
    enum: ['project', 'kehikot'],
    description:
      'Which history. "project" is the project’s own git repository — the work. "kehikot" is the .kehikot folder '
      + 'where other modules keep their data, which is a separate repository '
      + 'that this module made and commits to. They are not the same history and a change in one is invisible in the '
      + 'other.',
  },
} as const

// Recording always targets module data, so it has no repository selector.
function recordTool() {
  return {
    name: 'record',
    description:
      'Commit the .kehikot folder now — where other modules keep this '
      + 'project’s material — under a message you choose. Use this when you have just finished a piece of work in '
      + 'that data, because you know what you did and the automatic message only knows what the JSON looks like '
      + 'now. Commits happen by themselves about half a minute after any change, so nothing is lost if you do not call '
      + 'this; what you get by calling it is a line in the log saying what the work WAS. It commits ONLY to a '
      + 'repository inside that folder, and it will never start one: if the project’s own repository is the one '
      + 'keeping that folder, this refuses and says so, because a commit into somebody’s own history is a press '
      + 'they make on the pane rather than something a tool does in their name.',
    inputSchema: {
      type: 'object',
      properties: {
        ...PROJECT_PROPERTY,
        message: {
          type: 'string',
          description:
            'What you did, as a commit message. One line is usually right. Write it for somebody who has lost '
            + 'something and is scanning a log to find the commit from before they lost it.',
        },
      },
      required: ['project', 'message'],
    },
  }
}

/**
 * The four tools, and the two that are deliberately absent.
 *
 * ## What is not here: anything that moves HEAD
 *
 * There is no `checkout` tool and no `branch` tool. That is not an oversight and
 * it is the most considered omission in this module.
 *
 * Checking out a different branch changes every file in the working tree. An
 * agent doing that while another agent — or a person — is mid-edit in the same
 * project is a genuinely bad afternoon: files change underneath an editor that
 * has them open, a half-written change is either lost or committed to the wrong
 * branch, and the symptom arrives minutes later as something that makes no
 * sense. A tool description saying "be careful" does not prevent it; not having
 * the tool does.
 *
 * So moving HEAD stays a press a person makes on the page, where they can see
 * what is uncommitted before they make it, and where the module refuses outright
 * if anything is. An agent that wants a branch switched can say so to the person
 * whose afternoon it is.
 *
 * ## What IS here: recording, and reading
 *
 * `record` is the tool this module exists to offer an agent. An agent that has
 * just finished a piece of work knows what it did, in words, better than any
 * diff of the resulting JSON ever will — so it can commit with a message it
 * chose, instead of letting the automatic describer say "notes: 3 added".
 */
export function tools() {
  return [
    {
      name: 'history',
      description:
        'One of the project’s two histories: its recent commits, its branches, where HEAD is, and anything not yet '
        + 'committed. Read this before assuming anything about the state of a repository — in particular before '
        + 'suggesting somebody move around in one, because uncommitted work is the thing that makes moving dangerous '
        + 'and it is listed here by name.',
      inputSchema: {
        type: 'object',
        properties: { ...PROJECT_PROPERTY, ...WHICH_PROPERTY },
        required: ['project', 'which'],
      },
    },
    recordTool(),
    {
      name: 'show_commit',
      description:
        'One commit in full: its message, its author, and which files it touched. Use it to find out what a commit in '
        + 'the list actually contains before suggesting anybody restore from it.',
      inputSchema: {
        type: 'object',
        properties: {
          ...PROJECT_PROPERTY,
          ...WHICH_PROPERTY,
          commit: { type: 'string', description: 'The object name as `history` printed it, or "HEAD".' },
        },
        required: ['project', 'which', 'commit'],
      },
    },
    {
      name: 'restore_file',
      description:
        'Bring one file back as it was at an older commit. It lands as an uncommitted change in the working tree — '
        + 'nothing is committed and nothing else is touched — so it can be looked at before it is kept. It is refused '
        + 'if that file has uncommitted changes, because writing over those would destroy work git has no copy of; '
        + 'the refusal says so, and `overwrite` is how you say you meant it.',
      inputSchema: {
        type: 'object',
        properties: {
          ...PROJECT_PROPERTY,
          ...WHICH_PROPERTY,
          commit: { type: 'string', description: 'The commit to take the file from, as `history` printed it.' },
          path: { type: 'string', description: 'The path of the file, relative to the root of that repository.' },
          overwrite: {
            type: 'boolean',
            description:
              'Go ahead even though that file has uncommitted changes, which will be destroyed. Leave it out the '
              + 'first time: the refusal tells you what would be lost, and that is the sentence to act on.',
          },
        },
        required: ['project', 'which', 'commit', 'path'],
      },
    },
  ].map((tool) => ({ ...tool, annotations: ANNOTATIONS[tool.name as keyof typeof ANNOTATIONS] }))
}

/**
 * What each tool says it does, in MCP's own words (`toolEffect` reads them). `history` and
 * `show_commit` only read. `record` adds a commit and removes nothing: git keeps what it was
 * made over. `restore_file` writes an older version of a file into the working tree, which is
 * the one thing here that can overwrite (it refuses over uncommitted changes unless told).
 * Nothing in this door touches anything outside the project's folder.
 */
const ANNOTATIONS = {
  history: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  show_commit: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  record: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  restore_file: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
} as const

/** One reading as text an agent can act on. */
export function readingText(reading: Reading): string {
  if (!reading.present) return reading.absent ?? 'There is no repository there.'
  const lines: string[] = []
  lines.push(`${reading.which === 'project' ? 'The project’s own repository' : 'The .kehikot data repository'} at ${reading.root}`)
  lines.push(
    reading.head.detached
      ? `HEAD is detached at ${reading.head.sha?.slice(0, 8) ?? '?'} — it is not on a branch.`
      : reading.head.branch
        ? `On branch ${reading.head.branch}${reading.head.sha ? ` at ${reading.head.sha.slice(0, 8)}` : ''}.`
        : 'No commits yet.',
  )
  if (reading.dirty.length) {
    lines.push('', `Not committed (${reading.dirty.length}):`)
    for (const entry of reading.dirty.slice(0, 40)) {
      lines.push(`  ${entry.code} ${entry.kind}  ${entry.from ? `${entry.from} -> ` : ''}${entry.path}`)
    }
    if (reading.dirty.length > 40) lines.push(`  …and ${reading.dirty.length - 40} more`)
  } else {
    lines.push('Nothing uncommitted.')
  }
  if (reading.branches.length) {
    lines.push('', `Branches: ${reading.branches.map((b) => (b.current ? `${b.name} (here)` : b.name)).join(', ')}`)
  }
  /* The remote, in the same terms the page's push and pull controls use, and
     with the same honesty about which number is current: `ahead` is local
     knowledge, `behind` is as old as the last fetch. */
  const remote = reading.remote
  if (remote && remote.remotes.length) {
    if (remote.branch && remote.upstream) {
      lines.push(
        `${remote.branch} tracks ${remote.upstream}: ${remote.ahead} ahead${remote.pushTo && remote.pushTo !== remote.upstream ? ` of ${remote.pushTo}` : ''}, `
          + `${remote.behind} behind${remote.gone ? ' (the upstream branch is gone from the remote)' : ''}`
          + (remote.fetchedAt ? ` — behind as of the last fetch, ${remote.fetchedAt}.` : ' — never fetched, so behind is unknown.'),
      )
    } else if (remote.branch) {
      lines.push(`${remote.branch} has no upstream. Remotes: ${remote.remotes.join(', ')}.`)
    }
  } else if (reading.present) {
    lines.push('No remote.')
  }
  if (reading.commits.length) {
    lines.push('', 'Commits, newest first:')
    for (const one of reading.commits) lines.push(`  ${one.short}  ${one.at.slice(0, 16).replace('T', ' ')}  ${one.who}  ${one.subject}`)
  }
  if (reading.trouble) lines.push('', `git said: ${reading.trouble}`)
  return lines.join('\n')
}
