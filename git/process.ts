import { spawn } from 'node:child_process'

/**
 * The arguments every call is prefixed with.
 *
 * `--no-pager` because a pager attached to a pipe is a hang waiting for a
 * terminal that is not there. `-c core.hooksPath=` for the reason in the essay
 * in run.ts. `-c` pairs are given as two arguments rather than one string so there
 * is nothing to quote.
 */
export const PREFIX = ['--no-pager', '-c', 'core.hooksPath=']

export function startGit(args: string[], cwd: string, network: boolean) {
  return spawn('git', [...PREFIX, ...args], {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    /*
     * A network call gets a session of its own, and that is a third
     * defence against a prompt rather than tidiness. `ssh` does not read
     * a passphrase from stdin — it opens `/dev/tty` directly, which is
     * the controlling terminal of the process's SESSION. A dev server
     * started from a terminal has one, and an `ssh` two processes below
     * it would find it and ask there, in a window nobody is looking at,
     * while the pane waits. `detached: true` starts git in a new session
     * with no controlling terminal, so there is nothing to open.
     *
     * It also makes git the leader of a process group, which is what
     * lets the timeout kill git AND the `ssh` or `git-remote-https` it
     * started, by signalling the group rather than the one pid.
     */
    detached: network,
    /*
     * A deliberately narrow environment.
     *
     * `GIT_CONFIG_NOSYSTEM` and an empty `HOME` would go too far — this
     * module WANTS the person's `user.name` and `user.email`, so that a
     * commit it makes is theirs rather than anonymous. What is stripped is
     * the set of variables that make git do something other than what the
     * arguments say: an editor it would open and wait on, a pager, a
     * credential helper, and the `GIT_DIR`/`GIT_WORK_TREE` pair that would
     * silently redirect every call in this module at a different repository.
     */
    env: strippedEnv(),
  })
}

/** The variables that would make git do something other than what the arguments say. */
const STRIP = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_EDITOR',
  'GIT_SEQUENCE_EDITOR',
  'GIT_PAGER',
  'GIT_EXTERNAL_DIFF',
  'GIT_SSH',
  'GIT_SSH_COMMAND',
  'GIT_ASKPASS',
  'SSH_ASKPASS',
  'GIT_CONFIG',
  'GIT_CONFIG_GLOBAL',
  'GIT_CONFIG_SYSTEM',
  'GIT_ALLOW_PROTOCOL',
  /*
   * The three below are `-c` spelled as an environment variable, and they were
   * missing from this list while every other way of setting config was on it.
   *
   * `git -c key=value` is limited to three keys by `VETTED_C`, because config
   * is where the dangerous settings live: `core.sshCommand` and
   * `credential.helper` name a program to run, `core.hooksPath` names a
   * directory of them, `protocol.ext.allow` opens a transport that executes a
   * command out of a URL. That allowlist was doing its job on the command line
   * and nothing was doing it here — git reads `GIT_CONFIG_PARAMETERS`, and the
   * `GIT_CONFIG_COUNT` / `GIT_CONFIG_KEY_<n>` / `GIT_CONFIG_VALUE_<n>` trio,
   * with exactly the force of `-c`, and neither was stripped.
   *
   * It is a smaller hole than the argument checks guard, and worth saying why
   * rather than overstating it: nothing on the wire reaches this environment,
   * so setting one of these means already being inside the process that spawns
   * git. But this list exists precisely because a module should not inherit
   * whatever it happens to be launched with, and it named `GIT_CONFIG_GLOBAL`
   * on that reasoning already. Leaving the equivalent unstripped made the
   * allowlist above true of one spelling and not the other.
   *
   * The numbered form is a family rather than a name — `GIT_CONFIG_KEY_0`,
   * `_1`, and so on — so `strippedEnv` drops it by PREFIX. A fixed list would
   * have covered as many as somebody remembered to write down.
   */
  'GIT_CONFIG_PARAMETERS',
  'GIT_CONFIG_COUNT',
]

/** Stripped by prefix, because these are numbered without limit. See `STRIP`. */
const STRIP_PREFIXES = ['GIT_CONFIG_KEY_', 'GIT_CONFIG_VALUE_']

/**
 * The environment git runs in, and the four things in it that stop a prompt.
 *
 * ## A prompt is the worst failure available to a network call
 *
 * `git push` over HTTPS with no cached credential asks for a username on the
 * terminal. Over SSH with a passphrase-protected key, `ssh` asks for the
 * passphrase. On a host it has not seen, `ssh` asks whether to trust it. Every
 * one of those is a process stopped, waiting for a keypress, on a terminal that
 * this module does not have — and behind it an HTTP request from the page that
 * will not be answered until the timeout kills the wait. Sixty seconds of a
 * pane saying "pushing", and then a sentence about a timeout, is exactly the
 * wrong report for "you have not told git your password".
 *
 * So every way git and ssh have of asking is turned off, and the call FAILS,
 * at once, with git's own sentence — `could not read Username: terminal prompts
 * disabled`, `Permission denied (publickey)`, `Host key verification failed` —
 * which `remote.ts` then puts one line of advice in front of: do it once in a
 * terminal, where it can ask, and the credential helper will remember.
 *
 * - `GIT_TERMINAL_PROMPT=0`: git's own prompts, for HTTP credentials.
 * - `GIT_ASKPASS` and `SSH_ASKPASS` stripped, `SSH_ASKPASS_REQUIRE=never`: the
 *   graphical fallbacks. A dialog would not hang the terminal, but it would
 *   appear somewhere on the screen with no connection to the pane that caused
 *   it, and the pane would wait on it just the same. `core.askPass` in
 *   somebody's config is the one route left, and it is theirs to have set.
 * - `GIT_SSH_COMMAND=ssh -o BatchMode=yes`: ssh's prompts. `BatchMode` makes
 *   every question a refusal — no passphrase, no host-key yes/no — and leaves
 *   `~/.ssh/config`, which is where a person's keys and hosts actually live,
 *   fully in force. A `core.sshCommand` in git config is overridden by this,
 *   and that is a real trade stated plainly: a wrapper somebody configured
 *   there does not run from this pane, because this pane cannot know whether
 *   the wrapper asks.
 *
 * The credential helper itself is untouched. `osxkeychain`, `manager`, `store`
 * — whatever answers without asking, still answers, which is why a push from
 * here works at all on a machine where a push from a terminal has worked once.
 * `test/run.test.ts` proves the HTTP half against a loopback server that asks
 * for a password: git gives up in well under a second and says why.
 */
export function strippedEnv(from: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...from }
  for (const name of STRIP) delete env[name]
  for (const name of Object.keys(env)) {
    if (STRIP_PREFIXES.some((prefix) => name.startsWith(prefix))) delete env[name]
  }
  env.GIT_TERMINAL_PROMPT = '0'
  env.GIT_OPTIONAL_LOCKS = '0'
  env.SSH_ASKPASS_REQUIRE = 'never'
  env.GIT_SSH_COMMAND = 'ssh -o BatchMode=yes'
  return env
}
