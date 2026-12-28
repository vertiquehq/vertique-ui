export { deepAll, labelled, mount } from '@vertique/ui-testing/dom'

/** Resolves after the stage's elements have loaded and rendered. Stories use it in play functions. */
export async function settle(root: ParentNode, ms = 400): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, ms))
  await Promise.all([...root.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>('*')].map(element => element.updateComplete))
}
