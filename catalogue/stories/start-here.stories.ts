import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { expect, userEvent } from 'storybook/test'
import { html, render } from 'lit'
import { ENTRIES, SNIPPETS, packageOf } from '../src/entries.js'

const meta = {
  title: 'Start here/Install',
  parameters: {
    docs: {
      description: {
        component: 'Install paths for the two kinds of host, and the entries you can combine. Importing a package registers nothing: each element has an explicit `register…()` function.'
      }
    }
  }
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

/** Switch between npm and Java instructions with the keyboard (arrow keys move between tabs). */
export const InstallPicker: Story = {
  render: () => {
    const stage = document.createElement('div')
    stage.className = 'vqs-docs'
    let selected = 0
    const draw = (): void => {
      const move = (event: KeyboardEvent): void => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
        selected = (selected + (event.key === 'ArrowRight' ? 1 : SNIPPETS.length - 1)) % SNIPPETS.length
        draw()
        stage.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus()
      }
      render(html`
        <div role="tablist" aria-label="Host type" @keydown=${move}>
          ${SNIPPETS.map((snippet, index) => html`<button role="tab" id="tab-${snippet.id}" aria-selected=${index === selected} aria-controls="panel-${snippet.id}" tabindex=${index === selected ? 0 : -1} @click=${() => { selected = index; draw() }}>${snippet.title}</button>`)}
        </div>
        ${SNIPPETS.map((snippet, index) => html`
          <div role="tabpanel" id="panel-${snippet.id}" aria-labelledby="tab-${snippet.id}" ?hidden=${index !== selected}>
            ${snippet.steps.map(step => html`<h3>${step.heading}</h3><pre><code>${step.code}</code></pre>${step.note ? html`<p>${step.note}</p>` : ''}`)}
          </div>`)}`, stage)
    }
    draw()
    return stage
  },
  play: async ({ canvasElement }) => {
    const tabs = [...canvasElement.querySelectorAll<HTMLElement>('[role=tab]')]
    await expect(tabs[0]?.getAttribute('aria-selected')).toBe('true')
    tabs[0]?.focus()
    await userEvent.keyboard('{ArrowRight}')
    await expect(canvasElement.querySelector('[role=tab][aria-selected=true]')?.id).toBe('tab-java')
    await expect(canvasElement.querySelector('#panel-npm')?.hasAttribute('hidden')).toBe(true)
  }
}

/** Every public entry, grouped by package, with the register function a host calls. */
export const AssemblyTable: Story = {
  render: () => {
    const stage = document.createElement('div')
    stage.className = 'vqs-docs'
    const packages = [...new Set(ENTRIES.map(entry => packageOf(entry.specifier)))]
    render(html`
      <table>
        <caption>Public entries</caption>
        <thead><tr><th scope="col">Package</th><th scope="col">Entry</th><th scope="col">Registers</th><th scope="col">What it gives you</th></tr></thead>
        <tbody>
          ${packages.flatMap(pkg => ENTRIES.filter(entry => packageOf(entry.specifier) === pkg).map(entry => html`
            <tr>
              <th scope="row"><code>${pkg}</code></th>
              <td><code>${entry.specifier}</code></td>
              <td>${entry.register ? html`<code>${entry.register}()</code> → <code>&lt;${entry.element}&gt;</code>` : 'nothing'}</td>
              <td>${entry.summary}</td>
            </tr>`))}
        </tbody>
      </table>`, stage)
    return stage
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll('tbody tr').length).toBe(ENTRIES.length)
  }
}
