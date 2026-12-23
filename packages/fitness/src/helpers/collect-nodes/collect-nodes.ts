// Every node of a parsed file, shared by the fitness functions that scan source with the TypeScript
// compiler API (maintainability/modularity/workspace-architecture)
import { type Node, forEachChild } from 'typescript'

/**
 * Every node of a tree, the root first, in source order (one accumulator: spreading a bundled
 * file's millions of nodes overflows the call stack).
 *
 * @param root - The tree's root.
 * @returns Its nodes.
 */
export const collectNodes = (root: Node): Array<Node> => {
  const nodes: Array<Node> = []

  const visit = (node: Node): void => {
    nodes.push(node)
    forEachChild(node, visit)
  }

  visit(root)

  return nodes
}
