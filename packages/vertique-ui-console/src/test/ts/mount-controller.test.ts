import { describe, expect, it } from 'vitest'
import type { UiContext, ViewDescriptor } from '@vertique/ui-core'
import { MountController, type MountStatus } from '../../main/ts/mount-controller.js'

interface Box { removed: boolean; id: number }

function setup() {
  const statuses: MountStatus[] = []
  const boxes: Box[] = []
  const attached: Box[] = []
  const controller = new MountController({
    createContainer: () => { const box = { removed: false, id: boxes.length }; boxes.push(box); return box as unknown as HTMLElement },
    attach: (c) => { attached.push(c as unknown as Box) },
    detach: (c) => { (c as unknown as Box).removed = true },
    onStatus: (s) => { statuses.push(s) }
  })
  const context = {} as UiContext
  return { controller, statuses, boxes, attached, context }
}

const view = (mount: ViewDescriptor['mount'], id = 'v'): ViewDescriptor => ({ id, label: id, requires: [], mount })

describe('MountController', () => {
  it('mounts synchronously and tears down exactly once on unmount', () => {
    const { controller, statuses, boxes, context } = setup()
    let torn = 0
    let received: AbortSignal | undefined
    controller.mount(view((_c, _ctx, signal) => { received = signal; return () => { torn += 1 } }), context)
    expect(statuses).toEqual(['loading', 'ready'])
    expect(controller.view?.id).toBe('v')
    controller.unmount()
    controller.unmount()
    expect(torn).toBe(1)
    expect(received?.aborted).toBe(true)
    expect(boxes[0]?.removed).toBe(true)
    expect(statuses.at(-1)).toBe('idle')
  })

  it('replaces a view: previous teardown runs before the next mount', () => {
    const { controller, context } = setup()
    const log: string[] = []
    controller.mount(view(() => { log.push('mount a'); return () => log.push('teardown a') }, 'a'), context)
    controller.mount(view(() => { log.push('mount b'); return () => log.push('teardown b') }, 'b'), context)
    expect(log).toEqual(['mount a', 'teardown a', 'mount b'])
  })

  it('reports a synchronous failure and leaves nothing mounted', () => {
    const { controller, statuses, boxes, context } = setup()
    controller.mount(view(() => { throw new Error('boom') }), context)
    expect(statuses.at(-1)).toBe('failed')
    expect(controller.view).toBeUndefined()
    expect(boxes[0]?.removed).toBe(true)
  })

  it('reports an async rejection', async () => {
    const { controller, statuses, context } = setup()
    controller.mount(view(() => Promise.reject(new Error('nope'))), context)
    expect(statuses).toEqual(['loading'])
    await Promise.resolve()
    await Promise.resolve()
    expect(statuses.at(-1)).toBe('failed')
  })

  it('discards a late async mount that was replaced and tears it down at once', async () => {
    const { controller, statuses, context } = setup()
    let release: (teardown: () => void) => void = () => undefined
    let tornA = 0
    controller.mount(view(() => new Promise<() => void>((resolve) => { release = resolve }), 'a'), context)
    controller.mount(view(() => () => undefined, 'b'), context)
    release(() => { tornA += 1 })
    await Promise.resolve()
    expect(tornA).toBe(1)
    expect(controller.view?.id).toBe('b')
    expect(statuses.filter((s) => s === 'ready')).toHaveLength(1)
  })

  it('discards a late async mount after unmount', async () => {
    const { controller, statuses, context } = setup()
    let release: (teardown: () => void) => void = () => undefined
    let torn = 0
    controller.mount(view(() => new Promise<() => void>((resolve) => { release = resolve })), context)
    controller.unmount()
    release(() => { torn += 1 })
    await Promise.resolve()
    expect(torn).toBe(1)
    expect(statuses).not.toContain('ready')
  })

  it('ignores a late rejection from a replaced mount', async () => {
    const { controller, statuses, context } = setup()
    let fail: (reason: unknown) => void = () => undefined
    controller.mount(view(() => new Promise<() => void>((_resolve, reject) => { fail = reject }), 'a'), context)
    controller.mount(view(() => () => undefined, 'b'), context)
    fail(new Error('late'))
    await Promise.resolve()
    expect(statuses).not.toContain('failed')
    expect(controller.view?.id).toBe('b')
  })

  it('unmounts when the parent signal aborts and refuses an already aborted parent', () => {
    const { controller, statuses, context } = setup()
    let torn = 0
    const parent = new AbortController()
    controller.mount(view(() => () => { torn += 1 }), context, parent.signal)
    parent.abort()
    expect(torn).toBe(1)
    expect(controller.view).toBeUndefined()
    controller.mount(view(() => () => undefined), context, parent.signal)
    expect(controller.view).toBeUndefined()
    expect(statuses.at(-1)).toBe('idle')
  })

  it('stops listening to the parent after unmount', () => {
    const { controller, context } = setup()
    let torn = 0
    const parent = new AbortController()
    controller.mount(view(() => () => { torn += 1 }), context, parent.signal)
    controller.unmount()
    parent.abort()
    expect(torn).toBe(1)
  })

  it('survives a throwing teardown and still removes the container', () => {
    const { controller, boxes, context } = setup()
    controller.mount(view(() => () => { throw new Error('bad teardown') }), context)
    expect(() => controller.unmount()).not.toThrow()
    expect(boxes[0]?.removed).toBe(true)
  })

  it('tolerates a mount that returns nothing', () => {
    const { controller, statuses, context } = setup()
    controller.mount(view((() => undefined) as unknown as ViewDescriptor['mount']), context)
    expect(statuses.at(-1)).toBe('ready')
    expect(() => controller.unmount()).not.toThrow()
  })
})
