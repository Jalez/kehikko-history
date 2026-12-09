import { TREE_MODULES, TREE_SPACES, spaceOfKehikotPath } from 'kehikot-module-protocol'

/**
 * The module folder a file under `.kehikot/` belongs to, from its path relative to `.kehikot/`, or `''` for a file
 * of no module (`project.json`). On the tree of spaces that is the protocol's reading of the path
 * (`spaceOfKehikotPath`: `spaces/<a>/…/modules/<m>/…` and Root's `modules/<m>/…` are both `<m>`), the same at every
 * depth; a flat `.kehikot/<m>/…` from before a project moved is its first segment. The one place this module turns a
 * path into a module's name: the commit messages of both histories read it.
 */
export function moduleOf(path: string): string {
  const tree = spaceOfKehikotPath(path)
  if (tree) return tree.module
  const first = path.split('/')[0]
  return first && first !== path && first !== TREE_MODULES && first !== TREE_SPACES ? first : ''
}
