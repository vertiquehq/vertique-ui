import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { registerCalendar, type CalendarElement } from '@vertique/ui-time'
import { staged } from '../src/stage.js'

const meta = { title: 'Time/Calendar' } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

function example(props: Partial<CalendarElement>, width: number): Story {
  return {
    render: staged({
      events: ['vertique-date-change', 'vertique-range-start', 'vertique-range-change'],
      build(world, stage) {
        const panel = document.createElement('div')
        panel.style.maxWidth = width + 'px'
        panel.textContent = 'Loading calendar…'
        let active = true
        stage.onCleanup(() => { active = false })
        void registerCalendar().then(() => {
          if (!active) return
          panel.replaceChildren(Object.assign(document.createElement('vertique-calendar'), {
            context: { locale: world.locale }, today: '2027-01-15', ...props
          }))
        }).catch(() => { if (active) panel.textContent = 'Calendar could not load.' })
        return { stage: panel }
      }
    })
  }
}

export const Single = example({}, 320)
export const Limits = example({
  value: '2027-01-20', min: '2027-01-02', max: '2027-01-31',
  isDateDisallowed: day => day === '2027-01-06'
}, 320)
export const StartSelected = example({ mode: 'range', value: { start: '2027-01-31' } }, 320)
export const TwoMonths = example({
  mode: 'range', value: { start: '2027-01-31', end: '2027-02-02' },
  isDateDisallowed: day => day === '2027-02-01'
}, 760)
export const InvalidWeekday = example({ firstDayOfWeek: 9 }, 320)
