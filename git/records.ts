/** One addressable thing inside a JSON document. */
export interface Record_ {
  /** `checklists/a49506e4/items/988e46b4`. Stable across versions, which is what makes a diff possible. */
  key: string
  /** The container key it sits directly in: `items`, `notes`, `questions`, `ticks`. */
  noun: string
  /** The last path segment, which is the id where there is one. */
  id: string
  /** Its own scalar fields, with nested containers removed. What "edited" is decided on. */
  own: string
  /** The words a person would recognise it by, if it has any. */
  label: string | null
  /** Where it is about — a file, a passage, a target — if it says. */
  where: string | null
}

/**
 * Fields a record's words might be under, best first.
 *
 * A list rather than a guess, and the order is the order of specificity: `text`
 * and `question` are what a thing SAYS, `name` and `title` are what it is
 * CALLED, and `body` and `quoted` are long-form and come last because they are
 * usually a paragraph where the others are a line.
 */
const LABEL_FIELDS = ['text', 'question', 'name', 'title', 'label', 'summary', 'body', 'quoted', 'message']

/**
 * Fields that say what a record is ABOUT.
 *
 * `path` and `file` are the common ones; `anchor` and `section` are how a module
 * points into a document; `ref` and `epic` are how a target is spelled. Nested
 * once, because a module may keep its location under `passage`.
 */
const WHERE_FIELDS = ['path', 'file', 'filename', 'anchor', 'section', 'ref', 'target', 'epic']
const WHERE_NESTS = ['passage', 'target', 'at', 'location']

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function firstString(node: Record<string, unknown>, fields: string[]): string | null {
  for (const field of fields) {
    const value = node[field]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return null
}

function labelOf(node: Record<string, unknown>): string | null {
  return firstString(node, LABEL_FIELDS)
}

function whereOf(node: Record<string, unknown>): string | null {
  const direct = firstString(node, WHERE_FIELDS)
  if (direct) return direct
  for (const nest of WHERE_NESTS) {
    const inner = node[nest]
    if (isObject(inner)) {
      const found = firstString(inner, WHERE_FIELDS)
      if (found) return found
    }
  }
  return null
}

/**
 * A record's own value, with nested record containers removed.
 *
 * This is what decides "edited": a checklist whose `name` changed is edited, and
 * a checklist that merely gained an item is not — the item is its own record and
 * will be reported on its own. Removing the containers before comparing is what
 * separates those two, and doing it here rather than at compare time means the
 * string is computed once per record rather than once per pair.
 *
 * Keys are sorted, because two JSON writers that disagree about key order would
 * otherwise produce a document where everything looks edited.
 */
function ownValue(node: unknown): string {
  if (!isObject(node)) return stable(node)
  const own: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node)) {
    if (holdsRecords(value)) continue
    own[key] = value
  }
  return stable(own)
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (isObject(value)) {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** Does this value look like a container of records rather than a plain field? */
function holdsRecords(value: unknown): boolean {
  if (Array.isArray(value)) return value.some((entry) => isObject(entry))
  if (isObject(value)) return Object.values(value).some((entry) => isObject(entry))
  return false
}

/**
 * How deep to walk. A bound rather than an opinion: a JSON file that arrived on
 * disk cannot be trusted not to be a thousand levels of nesting, and a walk that
 * recursed to the bottom of one would take the whole process down with it.
 */
const MAX_DEPTH = 12

/** How many records to collect from one file, so a large store cannot become an unbounded walk. */
const MAX_RECORDS = 20_000

class RecordWalker {
  readonly found = new Map<string, Record_>()

  /**
   * `named` says whether this node's KEYS are field names or ids, and it is the
   * one piece of bookkeeping that makes a tick describable.
   *
   * A tick is stored three levels down: `ticks/<list>/<target>/<item>`. The two
   * levels in between are grouping — their keys are a checklist id and a target
   * string, neither of which is a noun for anything. Adopting a key as the noun
   * at every level would call a tick a `gh#105`, and there is no sentence that
   * can be built out of that.
   *
   * The signal is whether the node those keys belong to is itself a record. A
   * real record — a checklist, a note — has fields of its own, so its keys are
   * field names and `items` really is the noun for what is under it. A grouping
   * level has no fields of its own at all; it is nothing but a map from ids to
   * more structure, so its keys are ids and the noun stays whatever it was above.
   * The root counts as named, because a document's top-level keys are always
   * field names.
   *
   * Arrays are exempt: an array is always reached through a field name, so
   * `questions` is the noun whether or not the node holding it is a record.
   */
  walk(node: unknown, path: string, noun: string, depth: number, named: boolean): void {
    if (depth > MAX_DEPTH || this.found.size >= MAX_RECORDS) return

    if (Array.isArray(node)) {
      node.forEach((entry, index) => {
        if (!isObject(entry)) return
        const id = typeof entry.id === 'string' && entry.id ? entry.id : String(index)
        this.take(entry, `${path}/${id}`, noun, id, depth)
      })
      return
    }

    if (!isObject(node)) return

    for (const [key, value] of Object.entries(node)) {
      if (Array.isArray(value)) {
        this.walk(value, `${path}${path ? '/' : ''}${key}`, key, depth + 1, true)
        continue
      }
      if (!isObject(value)) continue
      /*
       * An object is a MAP of records when its values are objects, and a plain
       * field when they are not. `{ "a49506e4": { … } }` is the first;
       * `{ "start": 1024, "end": 1180 }` is the second and is left alone as part
       * of whatever holds it.
       */
      if (holdsRecords(value)) {
        for (const [id, entry] of Object.entries(value)) {
          if (!isObject(entry)) continue
          this.take(entry, `${path}${path ? '/' : ''}${key}/${id}`, named ? key : noun, id, depth)
        }
      }
    }
  }

  /**
   * Register this node as a record, then keep walking through it.
   *
   * Registered only when it has fields of its own. A node that is nothing but a
   * map of ids to more structure is scaffolding rather than a thing that
   * changed: reporting it would mean a tick showing up as an edit to a checklist
   * id, described with whatever label that id happens to borrow — which is
   * exactly the confidently wrong message this file exists to avoid. It is still
   * walked through, because what is underneath it is real.
   *
   * The cost is that a record whose every field is a container, and which
   * therefore has nothing of its own, is invisible — its contents are reported
   * instead. That is the right way round: the contents are what a person
   * recognises.
   */
  private take(node: Record<string, unknown>, key: string, noun: string, id: string, depth: number): void {
    if (this.found.size >= MAX_RECORDS) return
    const own = ownValue(node)
    const isRecord = own !== '{}'
    if (isRecord) {
      this.found.set(key, { key, noun, id, own, label: labelOf(node), where: whereOf(node) })
    }
    this.walk(node, key, noun, depth + 1, isRecord)
  }
}

/**
 * Every record in a document, keyed by its path.
 *
 * The walk descends through containers of records only. A field that happens to
 * be an object — `passage`, `options`, a settings blob — is not a container,
 * because none of its values are objects with a shape of their own, so the walk
 * stops there and the whole thing counts as part of its parent's own value.
 */
export function records(document: unknown): Map<string, Record_> {
  const walker = new RecordWalker()
  walker.walk(document, '', '', 0, true)
  return walker.found
}
