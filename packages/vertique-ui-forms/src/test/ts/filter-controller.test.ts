import { afterEach, expect, it, vi } from 'vitest'
import { createEnglishLocale, createTransport, createUiContext, type FieldIssue, type Problem, type UiContext } from '@vertique/ui-core'
import * as forms from '@vertique/ui-forms'
import type { FilterControl, FilterController, FilterOptions, FilterValidator } from '@vertique/ui-forms'

type Factory = (options: FilterOptions) => FilterController

function factory(): Factory {
  const entry = Reflect.get(forms, 'createFilterController')
  expect(entry, 'createFilterController').toBeTypeOf('function')
  return entry as Factory
}

const cleanup: Array<() => void> = []
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose()
})

// Mark every translation so even a generic fallback has to use the host catalogue.
function hostContext(): UiContext {
  const english = createEnglishLocale()
  let language = 'en'
  const listeners = new Set<() => void>()
  const context = createUiContext({
    capabilities: [],
    request: async () => { throw new Error('Unexpected request') },
    locale: {
      ...english,
      get language() { return language },
      formatMessage: (message, values) => language + ' ' + english.formatMessage(message, values),
      subscribe(listener) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      async update({ languages }) {
        language = languages?.[0] ?? language
        for (const notify of listeners) notify()
      }
    }
  })
  cleanup.push(() => {
    context.dispose()
    listeners.clear()
    english.dispose()
  })
  return context
}

function field(id: string, parameters: string[], pointers: string[], focus = vi.fn()): FilterControl {
  return { id, label: id, parameters, pointers, focus }
}

const required = 'en This value is required.'
const invalidFormat = 'en The value is not in the expected format.'
const choice = 'en Choose one of the listed values.'
const text = () => ({ type: 'string' })
const schema = {
  type: 'object',
  properties: { selection: text(), from: text(), before: text() },
  required: ['selection']
}

function rejection(...errors: FieldIssue[]): Problem {
  return { status: 400, errors }
}

const stateError = rejection({ parameter: 'state', type: 'required' })

it('Composite exit', () => {
  const create = factory()
  const values = Object.freeze({ from: '2027-01-03', before: '2027-01-01' })
  const focusRange = vi.fn()
  const focusState = vi.fn()
  const dispatch = vi.fn()
  const bounds = vi.fn<FilterValidator>(candidate =>
    String(candidate.from) >= String(candidate.before) ? [{ pointer: '/before', type: 'format' }] : [])
  const controller = create({
    context: hostContext(), schema, validators: [bounds],
    controls: [
      field('bar-range', ['from', 'before'], ['/from', '/before'], focusRange),
      field('bar-state', ['state'], ['/selection'], focusState)
    ]
  })
  const ids = controller.bindings('bar-range').ids
  expect(new Set([...Object.values(ids), ...Object.values(controller.bindings('bar-state').ids)]).size).toBe(6)

  function leaveRange(next: string) {
    if (!['from', 'before', 'popover'].includes(next)) return controller.validate(values, 'bar-range')
  }
  function apply() {
    controller.clear()
    if (controller.validate(values)) dispatch(values)
    else controller.focusFirstInvalid()
  }

  controller.clear() // typing
  leaveRange('before')
  leaveRange('popover')
  leaveRange('from')
  expect(bounds).not.toHaveBeenCalled()
  expect(controller.summary()).toEqual([])
  expect(leaveRange('state')).toBe(false)
  expect(bounds).toHaveBeenCalledTimes(1)
  expect(controller.bindings('bar-range').messages).toEqual([invalidFormat])
  expect(controller.bindings('bar-state').invalid).toBe(false)
  expect(controller.summary().map(entry => entry.controlId)).toEqual(['bar-range'])
  expect(focusRange).not.toHaveBeenCalled()
  expect(focusState).not.toHaveBeenCalled()

  apply()
  expect(bounds).toHaveBeenCalledTimes(2)
  expect(dispatch).not.toHaveBeenCalled()
  expect(controller.bindings('bar-state').messages).toEqual([required])
  expect(controller.bindings('bar-range').messages).toEqual([invalidFormat])
  expect(focusRange).toHaveBeenCalledTimes(1)
  expect(focusState).not.toHaveBeenCalled()

  expect(controller.validate({ ...values, before: '2027-01-04' }, 'bar-range')).toBe(true)
  expect(controller.bindings('bar-range').invalid).toBe(false)
  expect(controller.bindings('bar-state').messages).toEqual([required])
  controller.focusFirstInvalid()
  expect(focusState).toHaveBeenCalledTimes(1)
  controller.clear()
  expect(controller.summary()).toEqual([])
  expect(controller.bindings('bar-state')).toMatchObject({ invalid: false, messages: [], issues: [] })
  expect(controller.bindings('bar-range').ids).toEqual(ids)
  expect(focusRange).toHaveBeenCalledTimes(1)
  expect(focusState).toHaveBeenCalledTimes(1)
  expect(() => controller.bindings('missing')).toThrow()
  expect(() => controller.validate(values, 'missing')).toThrow()
})

it('Trusted rules', async () => {
  const create = factory()
  const context = hostContext()
  const controls = ['requestId', 'destinationType', 'resourceType', 'selection', 'patternOnly']
    .map(name => field('bar-' + name, [name], ['/' + name]))
  const options: FilterOptions = {
    context, controls,
    schema: {
      ...schema,
      properties: {
        ...schema.properties, requestId: text(), destinationType: text(), resourceType: text(), resourceId: text(),
        patternOnly: { type: 'string', pattern: '^will-never-match$' }
      }
    },
    validators: [
      values => String(values.requestId).includes('\n') ? [{ pointer: '/requestId', type: 'format' }] : [],
      values => values.destinationType !== 'queue' ? [{ pointer: '/destinationType', type: 'enum' }] : [],
      values => values.resourceId && !values.resourceType ? [{ pointer: '/resourceType', type: 'required' }] : []
    ]
  }
  const controller = create(options)
  const bad = { requestId: 'abc\n123', destinationType: 'bad!', resourceId: '123', patternOnly: 'allowed' }
  expect(controller.validate(bad)).toBe(false)
  expect(controller.bindings('bar-requestId').messages).toEqual([invalidFormat])
  expect(controller.bindings('bar-destinationType').messages).toEqual([choice])
  expect(controller.bindings('bar-resourceType').messages).toEqual([required])
  expect(controller.bindings('bar-selection').messages).toEqual([required])
  expect(controller.bindings('bar-patternOnly').invalid).toBe(false)
  expect(controller.summary()).toHaveLength(4)
  await context.locale.update({ languages: ['fi'] })
  expect(controller.bindings('bar-resourceType').messages).toEqual(['fi This value is required.'])
  expect(controller.summary().every(entry => entry.message.includes('fi '))).toBe(true)
  const valid = { ...bad, selection: 'open', requestId: 'abc', destinationType: 'queue', resourceType: 'order' }
  expect(controller.validate(valid)).toBe(true)
  expect(controller.summary()).toEqual([])

  for (const failure of [
    { schema: { $ref: 'https://example.invalid/never-load' } },
    { validators: [() => { throw new Error('private failure') }] }
  ]) {
    const broken = create({ ...options, ...failure })
    expect(broken.validate(valid, 'bar-requestId')).toBe(true)
    expect(broken.summary()).toEqual([])
    expect(broken.validate(valid)).toBe(false)
    expect(broken.summary()).toContainEqual({ message: expect.stringMatching(/^fi .+/) })
    expect(JSON.stringify(broken.summary())).not.toMatch(/private failure|never-load/)
  }
})

function stateList() {
  const states = { type: 'array', items: text(), uniqueItems: true }
  return factory()({
    context: hostContext(), controls: [field('bar-states', ['states'], ['/states'])],
    schema: { type: 'object', properties: { states } }
  })
}

it.each([2, 200, 201])('Rejects duplicate states in a list of %i items', length => {
  const controller = stateList()
  const states = Array.from({ length }, (_, index) => String(index))
  states[length - 1] = states[0]
  expect(controller.validate({ states })).toBe(false)
  expect(controller.summary()).toEqual([expect.objectContaining({ message: expect.stringMatching(/^en .+/) })])
})

it('Rejects sparse state lists with a localized summary', () => {
  const controller = stateList()
  expect(controller.validate({ states: ['open'] })).toBe(true)
  expect(controller.validate({ states: new Array<string>(1) })).toBe(false)
  expect(controller.summary()).toEqual([{ message: expect.stringMatching(/^en .+/) }])
})

it('Enforces the generated form row limit even for distinct states', () => {
  const controller = stateList()
  const states = Array.from({ length: forms.LIMITS.arrayItems }, (_, index) => String(index))
  expect(controller.validate({ states })).toBe(true)
  expect(controller.validate({ states: [...states, 'extra'] })).toBe(false)
  expect(controller.summary()).toEqual([{ message: expect.stringMatching(/^en .+/) }])
})

it.each([
  ['undeclared root properties', { selection: 'open', PRIVATE: 'secret' }],
  ['undeclared nested properties', { selection: 'open', range: { from: 'today', PRIVATE: 'secret' } }],
  ['a malformed nested value', { selection: 'open', range: { from: 123 } }]
] as const)('Rejects %s with a localized summary', async (_, values) => {
  const context = hostContext()
  const range = { type: 'object', properties: { from: text() }, additionalProperties: false }
  const controller = factory()({
    context, controls: [field('bar-state', ['state'], ['/selection'])],
    schema: { ...schema, properties: { ...schema.properties, range }, additionalProperties: false }
  })
  expect(controller.validate({ selection: 'open', range: { from: 'today' } })).toBe(true)
  expect(controller.validate(values)).toBe(false)
  expect(controller.summary()).toEqual([{ message: expect.stringMatching(/^en .+/) }])
  await context.locale.update({ languages: ['fi'] })
  expect(controller.summary()).toEqual([{ message: expect.stringMatching(/^fi .+/) }])
  expect(JSON.stringify(controller.summary())).not.toMatch(/PRIVATE|secret/)
})

function locations() {
  return [
    field('bar-range', ['from', 'before'], ['/from', '/before']),
    field('bar-request', ['requestId', 'traceId'], ['/requestId']),
    field('bar-state', ['state', 'states'], ['/selection']),
    field('bar-body', [], ['/state'])
  ]
}

it('Distinct locations', async () => {
  const create = factory()
  const controls = locations()
  const context = hostContext()
  const options = { context, controls, schema }
  const controller = create(options)
  for (const duplicate of [
    field('bar-state', [], ['/other']),
    field('bar-other', ['states'], []),
    field('bar-other', [], ['/state']),
    field('bad id', [], ['/other'])
  ]) {
    expect(() => create({ ...options, controls: [...controls, duplicate] })).toThrow()
  }
  controller.applyIssues(rejection(
    { parameter: 'states', type: 'enum', location: 'query' },
    { parameter: 'state', type: 'enum' },
    { pointer: '/state', type: 'required', location: 'body' },
    { parameter: 'traceId', type: 'format' },
    { parameter: 'requestId', type: 'required', location: 'query' },
    { parameter: 'from', type: 'format', location: 'query' },
    { parameter: 'before', type: 'format' },
    { parameter: 'before', type: 'format' }
  ))
  function check(id: string, messages: string[], issues: [string, string][]) {
    const binding = controller.bindings(id)
    expect(binding.invalid).toBe(true)
    expect([...binding.messages].sort()).toEqual(messages.sort())
    expect(binding.issues).toHaveLength(issues.length)
    for (const [parameter, message] of issues) expect(binding.issues).toContainEqual({ parameter, message })
    const links = controller.summary().filter(entry => entry.controlId === id)
    expect(links).toHaveLength(messages.length)
    for (const message of messages) expect(links.some(link => link.message.includes(message))).toBe(true)
  }
  check('bar-range', [invalidFormat], [['from', invalidFormat], ['before', invalidFormat]])
  check('bar-request', [required, invalidFormat], [['requestId', required], ['traceId', invalidFormat]])
  check('bar-state', [choice], [['state', choice], ['states', choice]])
  expect(controller.bindings('bar-body').messages).toEqual([required])
  expect(controller.summary()).toHaveLength(5)
  expect(controller.summary()).toContainEqual({ controlId: 'bar-body', message: expect.stringContaining(required) })
  for (const control of controls) expect(control.focus).not.toHaveBeenCalled()
  controller.focusFirstInvalid()
  expect(controls[0].focus).toHaveBeenCalledTimes(1)
  for (const control of controls.slice(1)) expect(control.focus).not.toHaveBeenCalled()
  await context.locale.update({ languages: ['sv'] })
  expect(controller.bindings('bar-range').issues.map(issue => issue.message)).toEqual([
    'sv The value is not in the expected format.', 'sv The value is not in the expected format.'
  ])
  controller.applyIssues(rejection({ pointer: '/state', type: 'enum' }))
  expect(controller.bindings('bar-body').messages).toEqual(['sv Choose one of the listed values.'])
  expect(controller.bindings('bar-range')).toMatchObject({ invalid: false, messages: [], issues: [] })
  expect(controller.summary()).toHaveLength(1)
  controller.clear()
  expect(controller.bindings('bar-body').invalid).toBe(false)
  expect(controller.summary()).toEqual([])
})

it('Unknown shapes', async () => {
  const create = factory()
  const controls = locations()
  const context = hostContext()
  const controller = create({ context, schema, controls })
  const privateArgs = { value: 'PRIVATE', detail: 'PRIVATE', format: 'PRIVATE' }
  const unknown = [
    {}, { parameter: 'PRIVATE' }, { parameter: 'cursor' }, { pointer: '' }, { pointer: '/PRIVATE' },
    { parameter: 'state', pointer: '/state' }, { parameter: 'state', pointer: '', location: 'query' },
    { parameter: 'state', location: 'body' }, { pointer: '/state', location: 'query' },
    { parameter: 'state', location: 'header' }, { parameter: '/state' }, { parameter: 'State' },
    { parameter: ' state' }, { parameter: '__proto__' }, { parameter: 'constructor' }, { parameter: 'toString' }
  ]
  const transport = createTransport(async () => ({
    status: 400, contentType: 'application/problem+json', text: JSON.stringify({ detail: 'PRIVATE state required' })
  }))
  const plain = await transport.read({ method: 'GET', operation: 'list', path: '/items' })
  if (plain.kind !== 'problem') throw new Error('Expected a decoded problem')
  const cases: Problem[] = [
    plain.problem, rejection(), rejection(Object.create({ parameter: 'state' })),
    ...unknown.map(issue => rejection({ ...issue, type: 'PrivateType', args: privateArgs }))
  ]
  await context.locale.update({ languages: ['de'] })
  for (const problem of cases) {
    controller.applyIssues(stateError)
    controller.applyIssues(problem)
    expect(controller.summary(), JSON.stringify(problem)).toEqual([{ message: expect.stringMatching(/^de .+/) }])
    expect(JSON.stringify(controller.summary())).not.toMatch(/private|cursor|__proto__|constructor|toString/i)
    for (const control of controls) {
      expect(controller.bindings(control.id)).toMatchObject({ invalid: false, messages: [], issues: [] })
      expect(control.focus).not.toHaveBeenCalled()
    }
  }
  controller.applyIssues(rejection(
    { parameter: 'state', type: 'PrivateType', args: privateArgs },
    { parameter: 'before', type: 'minimum', args: { value: '8723619', inclusive: true } },
    { parameter: 'PRIVATE', type: 'required', args: privateArgs }
  ))
  expect(controller.bindings('bar-state').messages).toEqual(['de This value is not valid.'])
  expect(controller.bindings('bar-range').invalid).toBe(true)
  expect(controller.summary().filter(entry => !entry.controlId)).toHaveLength(1)
  const output = [controller.summary(), ...controls.map(control => controller.bindings(control.id))]
  expect(JSON.stringify(output)).not.toMatch(/private|8723619/i)
})

type Page = { rows: string[], cursor?: string }
type Listing = { selection: string, from: number, revision: number }

// The host owns the applied listing and the editable draft. A returned answer callback
// lets a test deliver each read exactly when it chooses, even after supersession.
function mount(create: Factory) {
  const focus = vi.fn()
  function bind() {
    return create({
      context: hostContext(), schema,
      controls: [field('bar-state', ['state', 'states'], ['/selection'], focus)]
    })
  }
  let controller = bind()
  let draft = 'open'
  let revision = 0
  let listing: Listing
  let pending: object | undefined
  let page: Page = { rows: [] }
  let previous = false
  let failure: string | undefined
  let now = 100
  const values = () => draft ? { selection: draft } : {}

  function read(cursor?: string) {
    const token = pending = {}
    const feedback = listing.revision === revision ? revision : undefined
    failure = undefined
    return {
      query: { selection: listing.selection, from: listing.from, cursor },
      answer(result: Page | Problem) {
        if (token !== pending) return
        pending = undefined
        if ('status' in result) {
          if (feedback === revision) controller.applyIssues(result)
          else failure = 'Could not load results.'
          return
        }
        page = cursor ? { ...result, rows: [...page.rows, ...result.rows] } : result
        previous = false
      }
    }
  }
  function reset() {
    pending = undefined
    revision++
    controller.clear()
    draft = 'open'
    page = { rows: [] }
    previous = false
    failure = undefined
  }
  return {
    get draft() { return draft },
    get binding() { return controller.bindings('bar-state') },
    get listing() { return { ...page, previous, loading: !!pending, failure } },
    focus,
    edit(value: string) {
      draft = value
      revision++
      controller.clear()
    },
    blur() { return controller.validate(values(), 'bar-state') },
    apply(pickerValid = true) {
      controller.clear()
      if (!controller.validate(values()) || !pickerValid) {
        revision++
        controller.focusFirstInvalid()
        return
      }
      listing = { selection: draft, from: now - 60, revision }
      page = { rows: [] }
      previous = false
      return read()
    },
    reset,
    replaceContext() {
      reset()
      controller = bind()
    },
    next() {
      if (page.cursor && !pending && !previous) return read(page.cursor)
    },
    retry() {
      if (failure) return read(page.cursor)
    },
    advance(minutes: number) { now += minutes },
    refresh() {
      listing = { ...listing, from: now - 60 }
      previous = page.rows.length > 0
      page = { rows: page.rows }
      return read()
    }
  }
}

it('Late answer', () => {
  const create = factory()
  for (const change of ['revert', 'reset', 'context', 'resubmit', 'failed apply']) {
    const bar = mount(create)
    const old = bar.apply()!
    if (change === 'revert') {
      bar.edit('op')
      bar.edit('open')
    }
    if (change === 'reset') bar.reset()
    if (change === 'context') bar.replaceContext()
    if (change === 'failed apply') expect(bar.apply(false)).toBeUndefined()
    const current = change === 'resubmit' ? bar.apply()! : undefined
    expect(bar.draft).toBe('open')
    old.answer(stateError)
    expect(bar.binding.invalid, change).toBe(false)
    expect(bar.focus).not.toHaveBeenCalled()
    expect(bar.listing.rows).toEqual([])
    expect(bar.listing.loading, change).toBe(!!current)
    expect(bar.listing.failure).toBe(change === 'revert' || change === 'failed apply' ? 'Could not load results.' : undefined)
    const fresh = current ?? bar.apply()!
    expect(fresh.query).toEqual(old.query)
    fresh.answer(stateError)
    expect(bar.binding.messages).toEqual([required])
    expect(bar.focus).not.toHaveBeenCalled()
    expect(bar.listing.loading).toBe(false)
    bar.edit('closed')
    expect(bar.binding).toMatchObject({ invalid: false, messages: [], issues: [] })
  }
})

it('Edit during loading', () => {
  const create = factory()
  const initial = { rows: ['first'], cursor: 'next' }
  const loaded = { rows: ['new'], cursor: 'more' }
  const bad = rejection({ parameter: 'state', type: 'enum' })
  for (const first of [true, false]) {
    for (const success of [true, false]) {
      const bar = mount(create)
      bar.apply()!.answer(initial)
      if (first) bar.edit('closed')
      const request = first ? bar.apply()! : bar.next()!
      const before = first ? { rows: [], cursor: undefined } : initial
      expect(request.query).toEqual({ selection: first ? 'closed' : 'open', from: 40, cursor: before.cursor })
      expect(bar.listing).toEqual({ ...before, loading: true, previous: false, failure: undefined })

      bar.edit('')
      expect(bar.blur()).toBe(false)
      expect(bar.binding.messages).toEqual([required])
      expect(bar.listing.loading).toBe(true)
      request.answer(success ? loaded : bad)
      expect(bar.listing.loading).toBe(false)
      expect(bar.binding.messages).toEqual([required])
      if (success) {
        expect(bar.listing.rows).toEqual([...before.rows, 'new'])
        expect(bar.listing.cursor).toBe('more')
        expect(bar.listing.failure).toBeUndefined()
      } else {
        expect(bar.listing).toEqual({ ...before, loading: false, previous: false, failure: 'Could not load results.' })
        const retry = bar.retry()!
        expect(retry.query).toEqual(request.query)
        retry.answer(bad)
        expect(bar.listing.failure).toBe('Could not load results.')
      }
      expect(bar.draft).toBe('')
      expect(bar.binding.messages).toEqual([required])
      expect(bar.focus).not.toHaveBeenCalled()
    }

    for (const obsolete of [loaded, bad]) {
      const bar = mount(create)
      bar.apply()!.answer(initial)
      const old = first ? bar.apply()! : bar.next()!
      bar.edit('closed')
      const newer = bar.apply()!
      old.answer(obsolete)
      expect(bar.listing).toEqual({ rows: [], loading: true, previous: false, failure: undefined })
      expect(bar.binding.invalid).toBe(false)
      newer.answer({ rows: ['current'] })
      expect(bar.listing.rows).toEqual(['current'])
      expect(bar.listing.loading).toBe(false)
      expect(bar.focus).not.toHaveBeenCalled()
    }
  }

  const bar = mount(create)
  bar.apply()!.answer(initial)
  bar.advance(15)
  const refresh = bar.refresh()
  expect(refresh.query).toEqual({ selection: 'open', from: 55, cursor: undefined })
  expect(bar.listing).toEqual({ rows: ['first'], previous: true, loading: true, failure: undefined })
  expect(bar.next()).toBeUndefined()
  bar.edit('part')
  refresh.answer(bad)
  expect(bar.listing).toEqual({ rows: ['first'], previous: true, loading: false, failure: 'Could not load results.' })
  expect(bar.next()).toBeUndefined()
  bar.advance(15)
  const retry = bar.retry()!
  expect(retry.query).toEqual(refresh.query)
  retry.answer(loaded)
  expect(bar.listing).toEqual({ ...loaded, previous: false, loading: false, failure: undefined })
  const next = bar.next()!
  expect(next.query).toEqual({ selection: 'open', from: 55, cursor: 'more' })
  next.answer(bad)
  expect(bar.listing.failure).toBe('Could not load results.')
  expect(bar.binding.invalid).toBe(false)
  expect(bar.draft).toBe('part')
  expect(bar.focus).not.toHaveBeenCalled()
})
