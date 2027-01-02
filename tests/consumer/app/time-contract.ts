// Consumer surface. Compile against packed declarations with only ES2023 and DOM types.
import type { LocaleContext, Problem, UiContext } from '@vertique/ui-core'
import type {
  Bounds, Day, Field, Instant, Preset, RangeInput, Resolution, Selection, Standard, TimeOptions, TimeService
} from '@vertique/ui-time/range'
import type {
  FilterBinding, FilterControl, FilterController, FilterOptions, FilterValidator, JsonObject, SummaryEntry, ValueProblem
} from '@vertique/ui-forms'

declare const context: UiContext
declare const legacyLocale: Omit<LocaleContext, 'formatLocale'>
declare const service: TimeService
declare const weekStart: (locale: LocaleContext, override?: number) => number

const nativeOptions: TimeOptions = {}
const options: TimeOptions = { fallback: async (): Promise<unknown> => ({}) }
const civil: boolean = service.civilAvailable
const locale: LocaleContext = service.withLocale(legacyLocale)
const formatLocale: string = locale.formatLocale ?? locale.language
const firstDayOfWeek: number = weekStart(locale)
const sunday: number = weekStart(locale, 7)
const day: Day = '2027-01-02'
const now: Instant = '2027-01-02T12:00:00.123456Z'
const wall: string | undefined = service.wallTime(now, locale.timeZone)
const instant: Instant | undefined = service.toInstant(day + 'T12:00', locale.timeZone)

const field: Field = { key: 'created', label: 'Created', from: 'createdFrom', before: 'createdBefore' }
const preset: Standard = '24h'
const extras: readonly Preset[] = [{ key: '30d', label: 'Last 30 days', minutes: 43200 }]
const selections: readonly Selection[] = [
  { field: field.key, preset },
  { field: field.key, preset: 'any' },
  { field: field.key, preset: 'extra', key: extras[0].key },
  { field: field.key, preset: 'custom', bounds: { from: now } }
]
const input: RangeInput = {
  selection: selections[0], now, timeZone: locale.timeZone, firstDayOfWeek, extras, fixedBounds: { before: now }
}
const result: Resolution = service.resolveRange(input)
if (result.ok) {
  const range: Bounds = result.range
  const constrained: boolean = result.constrained
  // @ts-expect-error A resolved range is immutable.
  range.from = now
} else {
  const reason: 'configuration' | 'format' | 'order' | 'overflow' | 'empty' = result.error
}

// @ts-expect-error Custom requires bounds.
const noBounds: Selection = { field: field.key, preset: 'custom' }
// @ts-expect-error Extra requires a host key.
const noKey: Selection = { field: field.key, preset: 'extra' }
// @ts-expect-error A host key alone is not a standard preset.
const unknownPreset: Selection = { field: field.key, preset: '30d' }
// @ts-expect-error Bounds carry wire instants.
const badInstant: Selection = { field: field.key, preset: 'custom', bounds: { from: 123 } }
// @ts-expect-error Hosts supply an asynchronous loader.
const syncOptions: TimeOptions = { fallback: () => ({}) }
// @ts-expect-error Week overrides are ISO weekday numbers.
weekStart(locale, 'Sunday')

declare const filters: FilterController
declare const values: Readonly<JsonObject>
declare const problem: Problem
const control: FilterControl = {
  id: 'list-created', label: field.label, parameters: [field.from, field.before],
  pointers: ['/createdFrom', '/createdBefore'], focus: () => document.getElementById('list-created')?.focus()
}
const validator: FilterValidator = (candidate: Readonly<JsonObject>): readonly ValueProblem[] =>
  candidate.createdFrom === '' ? [{ pointer: '/createdFrom', type: 'required' }] : []
const controls: readonly FilterControl[] = [control]
const filterOptions: FilterOptions = { context, schema: { type: 'object' }, controls, validators: [validator] }
const valid: boolean = filters.validate(values)
const validControl: boolean = filters.validate(values, control.id)
filters.clear()
filters.applyIssues(problem)
const binding: FilterBinding = filters.bindings(control.id)
const ids: { input: string, description: string, error: string } = binding.ids
const invalid: boolean = binding.invalid
const messages: readonly string[] = binding.messages
const issues: readonly { parameter: string, message: string }[] = binding.issues
const summary: readonly SummaryEntry[] = filters.summary()
const entries: readonly { controlId?: string, message: string }[] = summary
filters.focusFirstInvalid()

// @ts-expect-error A control needs a focus callback.
const noFocus: FilterControl = { id: 'a', label: 'A', parameters: ['a'], pointers: ['/a'] }
// @ts-expect-error Parameters must be an array of names.
const badControl: FilterControl = { ...control, parameters: 'createdFrom' }
// @ts-expect-error A binding must provide a local error id.
const badIds: FilterBinding = { ...binding, ids: { input: 'a', description: 'b' } }
// @ts-expect-error Picker issues must identify the offending parameter.
const badIssue: FilterBinding = { ...binding, issues: [{ message: 'Required' }] }
// @ts-expect-error Feedback belongs to the controller.
binding.messages.push('Required')
// @ts-expect-error Scoped validation takes a control id.
filters.validate(values, control)
// @ts-expect-error Validators return synchronous local problems.
const asyncValidator: FilterValidator = async () => []
