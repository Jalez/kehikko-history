import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'

import * as ask from './ask.ts'
import type { Both, Said, Standing } from './ask.ts'

function useResume(projectPath: string | null, setStanding: Dispatch<SetStateAction<Standing | null>>) {
  /**
   * Resume committing to a `.kehikot` repository that ALREADY EXISTS — and
   * nothing else.
   *
   * `asked: false`. This effect runs on every project change, which is exactly
   * why it must not be able to create anything: a page load is not consent, and
   * this effect used to be what ran `git init` in two of the user's projects
   * without anybody asking for it. What it does now is start the watcher for a
   * folder somebody has already pressed Start on once, which is a decision that
   * has been made and does not want re-asking on every load.
   *
   * A refusal is not painted from here either. The history read carries the same
   * situation in `at` and `said`, and `History` draws it in place, next to the
   * button that would act on it — rather than as a red box at the top of a pane
   * about something the reader has not been told the shape of yet.
   */
  useEffect(() => {
    if (!projectPath) return
    let alive = true
    void ask
      .start(projectPath, false)
      .then((started) => {
        if (!alive) return
        setStanding(started.standing)
      })
      .catch(() => {
        /* The history read will say what it can see. A failed start is not a
           reason to blank the pane — the project's own history is still
           readable, and is the more useful half of the two when this one is
           broken. */
      })
    return () => {
      alive = false
    }
  }, [projectPath])
}

function useLiveHistories(projectPath: string | null) {
  const [both, setBoth] = useState<Both | null>(null)
  /* The project `both` was read for: another one is a switch still being read (protocol 2.84.0). */
  const [bothFor, setBothFor] = useState<string | null | undefined>(undefined)
  const [standing, setStanding] = useState<Standing | null>(null)
  const [again, setAgain] = useState(0)

  useResume(projectPath, setStanding)

  /*
   * Both histories, read again whenever the server says they changed.
   *
   * The commits this module makes happen in the SERVER process, on a file watcher the page never
   * sees, and a terminal's checkout or an edit in the working tree happens outside both. A page that
   * read once would show a history that stopped growing the moment it loaded, so the server tells it:
   * one held stream (`ask.changes`), whose first event is also the first read, and which is closed
   * while the page is hidden. Nothing here asks on a clock.
   */
  useEffect(() => {
    let alive = true
    const look = () =>
      void ask
        .histories(projectPath)
        .then((answer) => {
          if (!alive) return
          setBoth(answer)
          setBothFor(projectPath)
          setStanding(answer.standing)
        })
        .catch(() => {
          /* Loopback to our own origin, so a failure is this app's own server being gone. `ask`
             has already said so to `useServerStanding`, which drives the page cover; the
             stream reopening — or Try again — asks again. */
        })
    const stop = ask.changes(projectPath, look)
    return () => {
      alive = false
      stop()
    }
  }, [projectPath, again])

  return { both, bothFor, standing, setBoth, setStanding, retry: () => setAgain((n) => n + 1) }
}

export function useHistories(projectPath: string | null) {
  const { both, bothFor, standing, setBoth, setStanding, retry } = useLiveHistories(projectPath)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  const [trouble, setTrouble] = useState<string | null>(null)
  const [wouldLose, setWouldLose] = useState<string[]>([])

  /** Every press, through one place, so the answer is reported the same way each time. */
  const act = useCallback(
    async (run: (path: string) => Promise<Said>) => {
      if (!projectPath) return
      setBusy(true)
      setSaid(null)
      setTrouble(null)
      setWouldLose([])
      try {
        const answer = await run(projectPath)
        if (answer.ok) {
          setSaid(answer.said)
        } else {
          setTrouble(answer.error)
          setWouldLose(answer.wouldLose ?? [])
        }
        /* Re-read straight away rather than waiting for the stream's news: a
           press that worked and a pane that still shows the old state for a
           moment reads as a press that did nothing. */
        const again = await ask.histories(projectPath)
        setBoth(again)
        setStanding(again.standing)
      } finally {
        setBusy(false)
      }
    },
    [projectPath, setBoth, setStanding],
  )

  return {
    both, bothFor, standing, busy, said, trouble, wouldLose, act,
    retry,
    dismissSuccess: () => setSaid(null),
    dismissFailure: () => {
      setTrouble(null)
      setWouldLose([])
    },
  }
}
