import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { registerTimeRangePicker, type TimeRangePickerElement } from '@vertique/ui-time'
import { staged } from '../src/stage.js'

const meta = { title: 'Time/Range picker' } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
const created = { key: 'created', label: 'Created', from: 'createdFrom', before: 'createdBefore' }
const completed = { key: 'completed', label: 'Completed', from: 'completedFrom', before: 'completedBefore' }
const bounds = { from: '2027-01-02T03:00:00Z', before: '2027-01-09T15:00:00Z' }
const selection = { field: 'created', preset: 'custom', bounds } as const

function example(props: Partial<TimeRangePickerElement>): Story {
  return {
    render: staged({
      events: ['vertique-time-range-change', 'vertique-time-zone-change'],
      build(world) {
        registerTimeRangePicker()
        const picker = document.createElement('vertique-time-range-picker')
        Object.assign(picker, {
          context: world.session(), fields: [created], now: () => '2027-01-16T12:00:00Z', ...props
        })
        picker.addEventListener('vertique-time-range-change', event => Object.assign(picker, event.detail))
        picker.addEventListener('vertique-time-zone-change', event => void world.locale.update(event.detail))
        return { stage: picker }
      }
    })
  }
}

export const Relative = example({})
export const Custom = example({ selection })
export const OpenStart = example({ selection: { ...selection, bounds: { before: bounds.before } } })
export const Restricted = example({ selection, fixedBounds: { created: { before: '2027-01-06T00:00:00Z' } } })
export const Invalid = example({ fields: [] })
export const ServerErrors = example({ selection, issues: [
  { parameter: created.from, message: 'Select a later start.' },
  { parameter: created.before, message: 'Select an earlier end.' }
] })
export const MultipleFields = example({
  fields: [created, completed], anyTime: true, defaultPreset: 'any',
  presets: ['24h', '7d', { key: '30d', minutes: 43200, label: 'Last 30 days' }, 'custom']
})
