// Shared, Lit-free helpers for the form and the display: the environment a render needs, label and
// widget resolution, and widget state. Keeping them here keeps every rule testable without a DOM.

import type { FormatMessage, UiContext } from '@vertique/ui-core'
import { humanize, localizedText, lookupHint, readHints, type FieldHint, type HintMap } from './form-hints.js'
import type { MessageEnv } from './form-messages.js'
import { readFieldModes, type ModeMap } from './form-modes.js'
import type { FieldRegistry, FieldState, FieldWidget, LabelResolver, WidgetFieldType } from './form-types.js'
import { compileSchema, type CompiledSchema, type SchemaNode } from './schema-compile.js'
import { readPointer, wildcardPointer } from './schema-values.js'
import { dateWidget, dateTimeWidget } from './date-widgets.js'
import { formsMessages } from './messages.js'

export interface FormEnv {
  readonly formatMessage: FormatMessage
  readonly context: UiContext | undefined
  readonly language: string
  readonly hints: HintMap
  readonly fields: FieldRegistry | undefined
  readonly labels: LabelResolver | undefined
  /** Host field modes. Empty when the host sets none. */
  readonly modes: ModeMap
  readonly format: (value: number) => string
  readonly messages: MessageEnv
}

/** What an application supplies around the schema: display hints, named widgets and business labels. */
export interface FormSource {
  readonly hints?: unknown
  readonly fields?: FieldRegistry | undefined
  readonly labels?: LabelResolver | undefined
  /** Host field modes keyed by JSON Pointer. */
  readonly fieldModes?: unknown
}

export function createEnv(formatMessage: FormatMessage, context: UiContext | undefined, source: FormSource = {}): FormEnv {
  const format = (value: number): string => (context ? context.locale.number(value) : String(value))
  return {
    formatMessage,
    context,
    language: context?.locale.language ?? 'en',
    hints: readHints(source.hints),
    fields: source.fields,
    labels: source.labels,
    modes: readFieldModes(source.fieldModes),
    format,
    messages: { formatMessage, format }
  }
}

/** Resolves a label: application label, then hint, then schema title, then a readable key. */
export function fieldLabel(
  env: FormEnv,
  pointer: string,
  key: string | undefined,
  node: SchemaNode,
  rowNumber?: number
): string {
  const business = businessLabel(env, pointer)
  if (business !== undefined) return business
  const hint = lookupHint(env.hints, pointer)
  const fromHint = localizedText(hint?.label, env.language)
  if (fromHint !== undefined) return fromHint
  if (node.meta.title !== undefined) return node.meta.title
  if (key !== undefined) return humanize(key)
  return env.formatMessage(formsMessages.item, { number: rowNumber ?? 1 })
}

export function fieldDescription(env: FormEnv, pointer: string, node: SchemaNode): string | undefined {
  const hint = lookupHint(env.hints, pointer)
  return localizedText(hint?.description, env.language) ?? node.meta.description
}

function businessLabel(env: FormEnv, pointer: string, value?: string | number | boolean): string | undefined {
  const provider = env.labels
  if (!provider || !env.context) return undefined
  try {
    const answer = provider(
      { pointer: wildcardPointer(pointer), ...(value === undefined ? {} : { value }) },
      env.context.locale
    )
    return typeof answer === 'string' && answer.length > 0 ? answer.slice(0, 200) : undefined
  } catch {
    return undefined
  }
}

/** Label for one enumeration value. Never invents a business meaning: falls back to the exact value. */
export function enumLabel(env: FormEnv, pointer: string, value: string | number | boolean): string {
  const business = businessLabel(env, pointer, value)
  if (business !== undefined) return business
  if (typeof value === 'boolean') return value ? env.formatMessage(formsMessages.yes) : env.formatMessage(formsMessages.no)
  if (typeof value === 'number') return env.format(value)
  return value
}

export function widgetType(node: SchemaNode): WidgetFieldType | undefined {
  switch (node.kind) {
    case 'string':
    case 'number':
    case 'integer':
    case 'boolean':
      return node.kind
    default:
      return undefined
  }
}

/** A compatible hint wins over string-format defaults. */
export function pickWidget(env: FormEnv, pointer: string, node: SchemaNode): { name: string; widget: FieldWidget } | undefined {
  const hint = lookupHint(env.hints, pointer)
  const name = hint?.widget
  const type = widgetType(node)
  if (!type) return undefined
  if (name) {
    const widget = env.fields?.get(name)
    if (widget?.types.includes(type)) return { name, widget }
  }
  if (node.kind !== 'string' || node.enumValues || name === 'textarea' || hint?.members.multiline === true) return undefined
  if (node.format === 'date') return { name: 'date', widget: dateWidget }
  if (node.format === 'date-time') return { name: 'date-time', widget: dateTimeWidget }
  return undefined
}

/** Dependencies a widget may read: the values at pointers named by hint members that end in `Path`. */
export function dependencyValues(
  hint: FieldHint | undefined,
  read: (pointer: string) => unknown
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!hint) return out
  for (const [member, pointer] of Object.entries(hint.members)) {
    if (!member.endsWith('Path') || typeof pointer !== 'string') continue
    const result = read(pointer)
    if (result !== undefined) out[member] = result
  }
  return out
}

export function dependencyReader(root: unknown): (pointer: string) => unknown {
  return pointer => {
    const found = readPointer(root, pointer)
    return found.found ? found.value : undefined
  }
}

export function hintMembers(hint: FieldHint | undefined): Readonly<Record<string, string | number | boolean>> {
  return hint?.members ?? {}
}

export function buildFieldState(
  env: FormEnv,
  init: {
    pointer: string
    label: string
    description?: string
    node: SchemaNode
    required: boolean
    display: boolean
    value: unknown
    disabled: boolean
    messages: readonly string[]
    ids: { input: string; description: string; error: string }
    root: unknown
  }
): FieldState | undefined {
  const type = widgetType(init.node)
  if (!type || init.node.kind === 'unsupported' || !env.context) return undefined
  const hint = lookupHint(env.hints, init.pointer)
  return {
    pointer: init.pointer,
    label: init.label,
    ...(init.description === undefined ? {} : { description: init.description }),
    type,
    ...(init.node.kind === 'string' && init.node.format ? { format: init.node.format } : {}),
    required: init.required,
    nullable: init.node.nullable,
    display: init.display,
    value: init.value,
    disabled: init.disabled,
    invalid: init.messages.length > 0,
    messages: init.messages,
    hint: hintMembers(hint),
    dependencies: dependencyValues(hint, dependencyReader(init.root)),
    locale: env.context.locale,
    ids: init.ids
  }
}

export interface OrderedProperty<T extends { key: string }> {
  readonly item: T
  readonly pointer: string
  readonly hint: FieldHint | undefined
}

/** Applies hint order (stable) and returns ungrouped fields first, then one block per hint group. */
export function arrangeProperties<T extends { key: string }>(
  env: FormEnv,
  items: readonly T[],
  pointerOf: (item: T) => string
): Array<{ group: string | undefined; entries: Array<OrderedProperty<T>> }> {
  const withHints = items.map((item, index) => {
    const pointer = pointerOf(item)
    return { item, pointer, hint: lookupHint(env.hints, pointer), index }
  })
  withHints.sort((a, b) => {
    const left = a.hint?.order ?? Number.POSITIVE_INFINITY
    const right = b.hint?.order ?? Number.POSITIVE_INFINITY
    if (left === right) return a.index - b.index
    return left < right ? -1 : 1
  })
  const blocks = new Map<string | undefined, Array<OrderedProperty<T>>>()
  blocks.set(undefined, [])
  for (const entry of withHints) {
    const group = entry.hint?.group
    const list = blocks.get(group)
    const value = { item: entry.item, pointer: entry.pointer, hint: entry.hint }
    if (list) list.push(value)
    else blocks.set(group, [value])
  }
  return [...blocks]
    .filter(([, entries]) => entries.length > 0)
    .map(([group, entries]) => ({ group, entries }))
}

const compiled = new WeakMap<object, CompiledSchema>()

/**
 * Compiles a schema document once per document object. The cache is keyed by object identity, never by
 * a document-supplied id or by content, so one context can never see another's compiled form.
 */
export function compileCached(schema: unknown): CompiledSchema {
  if (schema === null || typeof schema !== 'object') return compileSchema(schema)
  const hit = compiled.get(schema)
  if (hit) return hit
  const result = compileSchema(schema)
  compiled.set(schema, result)
  return result
}
