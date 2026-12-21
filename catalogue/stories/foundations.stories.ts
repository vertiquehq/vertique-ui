import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { expect } from 'storybook/test'
import { html, render, svg } from 'lit'
import { contrast, icon, iconNames } from '@vertique/ui-design'
import { registerTable } from '@vertique/ui-table'
import { staged } from '../src/stage.js'
import type { World } from '../src/stage.js'
import { labelled, mount, settle } from '../src/mount.js'
import { COLOR_TOKENS, CONTRAST_PAIRS, readTokens } from '@vertique/ui-testing/palette'

const meta = {
  title: 'Foundations/Tokens, themes and icons',
  parameters: {
    docs: {
      description: {
        component: 'Every element reads `--vq-*` tokens it declares for itself as `var(--vq-theme-*, <default>)`. A host overrides a token by setting `--vq-theme-*` on any ancestor, as a `light-dark()` pair. Mode follows `color-scheme`. Use the toolbar to switch mode, theme, direction, language and time zone: nothing remounts.'
      }
    }
  }
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

function probe(world: World): HTMLElement {
  registerTable()
  return mount('vertique-table', { context: world.session('manager'), caption: 'Probe', columns: [{ id: 'a', label: 'Token probe' }], rows: [{ id: '1', a: 'Reads the same tokens as every element' }] })
}

/** The colour tokens as a mounted element resolves them now, with measured contrast. */
export const TokenValues: Story = {
  render: staged({
    build(world, stage) {
      const element = probe(world)
      const panel = document.createElement('div')
      const draw = (): void => {
        if (!element.isConnected) return
        const stageElement = element.closest('.vqs')
        const dark = stageElement?.getAttribute('data-theme') === 'dark'
          || (stageElement?.getAttribute('data-theme') === null && matchMedia('(prefers-color-scheme: dark)').matches)
        const readings = new Map(readTokens(element, dark).map(reading => [reading.name, reading]))
        render(html`
          <h3>Colour tokens</h3>
          <div class="vqs-swatches">
            ${COLOR_TOKENS.map(name => {
              const reading = readings.get(name)
              return html`<div>${svg`<svg width="36" height="36" aria-hidden="true"><rect width="36" height="36" fill="${reading?.resolved ?? 'none'}" stroke="currentColor"></rect></svg>`}<code>--vq-${name}<br>${reading?.resolved ?? reading?.declared ?? '…'}</code></div>`
            })}
          </div>
          <h3>Contrast</h3>
          <table>
            <caption class="vqs-muted">Measured on the values above</caption>
            <thead><tr><th scope="col">Use</th><th scope="col">Pair</th><th scope="col">Ratio</th><th scope="col">Need</th></tr></thead>
            <tbody>
              ${CONTRAST_PAIRS.map(pair => {
                const fg = readings.get(pair.fg)?.resolved
                const bg = readings.get(pair.bg)?.resolved
                const measured = fg && bg ? contrast(fg, bg) : undefined
                return html`<tr data-pass=${measured !== undefined && measured >= pair.need ? 'yes' : 'no'}><td>${pair.use}</td><td>${pair.fg} on ${pair.bg}</td><td>${measured?.toFixed(2) ?? 'n/a'}</td><td>${pair.need}:1</td></tr>`
              })}
            </tbody>
          </table>`, panel)
      }
      queueMicrotask(() => {
        draw()
        // The readings follow the toolbar: redraw when the stage's mode or theme attribute changes.
        const observer = new MutationObserver(draw)
        const host = element.closest('.vqs')
        if (host) observer.observe(host, { attributes: true, attributeFilter: ['data-theme', 'data-brand'] })
        stage.onCleanup(() => observer.disconnect())
      })
      return { stage: [labelled('A mounted element: the source of the readings', element), panel], note: 'Values are read from the element itself, so a theme or a --vq-theme-* override shows up here. Switch the toolbar mode or theme and the readings follow.' }
    }
  }),
  play: async ({ canvasElement }) => {
    await settle(canvasElement)
    await expect(canvasElement.querySelectorAll('tr[data-pass]').length).toBe(CONTRAST_PAIRS.length)
    await expect(canvasElement.querySelectorAll('tr[data-pass=no]').length).toBe(0)
  }
}

/** The same element in the default theme and the Ember override, in both modes. Ember sets only `--vq-theme-*` tokens. */
export const ThemesSideBySide: Story = {
  parameters: { a11y: { config: { rules: [{ id: 'page-has-heading-one', enabled: false }, { id: 'landmark-one-main', enabled: false }, { id: 'landmark-unique', enabled: false }] } } },
  render: staged({
    layout: 'columns',
    build(world) {
      const cells = (['vertique', 'ember'] as const).flatMap(brand => (['light', 'dark'] as const).map(mode => {
        const cell = document.createElement('div')
        cell.className = 'vq-design vqs-cell'
        cell.dataset['brand'] = brand
        cell.dataset['theme'] = mode
        cell.setAttribute('role', 'group')
        cell.setAttribute('aria-label', `${brand} ${mode}`)
        cell.append(probe(world))
        return cell
      }))
      return { stage: cells, note: 'Each cell is a container with the vq-design class, a brand attribute and a data-theme. No component changed.' }
    }
  })
}

/** Every icon the packages draw. They are decorative: give the control a visible label or an accessible name. */
export const Icons: Story = {
  render: () => {
    const wrapper = document.createElement('div')
    wrapper.className = 'vq-design vqs-host'
    render(html`
      <ul class="vqs-icons">
        ${iconNames.map(name => html`<li><span>${icon(name)}</span><code>${name}</code></li>`)}
      </ul>`, wrapper)
    return wrapper
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll('.vqs-icons li').length).toBe(iconNames.length)
  }
}

/** The optional host stylesheet: `@vertique/ui-design/theme.css` styles any container with the `vq-design` class. */
export const HostStylesheet: Story = {
  render: () => html`
    <main class="vqs-host">
      <h1>Host content in two modes</h1>
      <p>Import <code>@vertique/ui-design/theme.css</code> and put <code>vq-design</code> on a container. Native controls inside read the resolved tokens.</p>
      ${['light', 'dark'].map(mode => html`
        <section class="vq-design vq-host-example" data-theme=${mode}>
          <h2>${mode === 'light' ? 'Light' : 'Dark'} workspace</h2>
          <p>Refund approval</p>
          <p><code>r-1001</code></p>
        </section>`)}
    </main>`,
  play: async ({ canvasElement }) => {
    const [light, dark] = canvasElement.querySelectorAll('.vq-host-example')
    await expect(getComputedStyle(light as Element).backgroundColor).not.toEqual(getComputedStyle(dark as Element).backgroundColor)
    await expect(getComputedStyle(light as Element).color).not.toEqual(getComputedStyle(dark as Element).color)
  }
}
