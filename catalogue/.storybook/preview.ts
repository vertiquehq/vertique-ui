import type { Preview } from '@storybook/web-components-vite'
import '@vertique/ui-design/theme.css'
import '../src/stage.css'
import { LANGUAGES, TIME_ZONES } from '../src/locale.js'

const items = <T extends { value: string; title: string }>(list: readonly T[]) => list.map(({ value, title }) => ({ value, title }))

const preview: Preview = {
  initialGlobals: { theme: 'light', brand: 'vertique', direction: 'auto', language: 'en', timeZone: 'UTC' },
  globalTypes: {
    theme: {
      description: 'Colour scheme',
      toolbar: { title: 'Mode', icon: 'sun', dynamicTitle: true, items: items([{ value: 'light', title: 'Light' }, { value: 'dark', title: 'Dark' }, { value: 'system', title: 'System' }]) }
    },
    brand: {
      description: 'Host token override',
      toolbar: { title: 'Theme', icon: 'paintbrush', dynamicTitle: true, items: items([{ value: 'vertique', title: 'Vertique (default)' }, { value: 'ember', title: 'Ember (--vq-theme-* override)' }]) }
    },
    direction: {
      description: 'Text direction',
      toolbar: { title: 'Direction', icon: 'transfer', dynamicTitle: true, items: items([{ value: 'auto', title: 'From language' }, { value: 'ltr', title: 'Left to right' }, { value: 'rtl', title: 'Right to left' }]) }
    },
    language: {
      description: 'Interface language',
      toolbar: { title: 'Language', icon: 'globe', dynamicTitle: true, items: items(LANGUAGES) }
    },
    timeZone: {
      description: 'Time zone for dates',
      toolbar: { title: 'Time zone', icon: 'time', dynamicTitle: true, items: TIME_ZONES.map(zone => ({ value: zone, title: zone })) }
    }
  },
  parameters: {
    layout: 'fullscreen',
    controls: { expanded: true },
    // Every story is a fragment of a page: the page heading and the single main landmark belong to the host.
    a11y: {
      test: 'error',
      options: { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } },
      config: { rules: [{ id: 'page-has-heading-one', enabled: false }, { id: 'landmark-one-main', enabled: false }] }
    },
    viewport: {
      options: {
        narrow: { name: 'Narrow 320', styles: { width: '320px', height: '720px' }, type: 'mobile' },
        tablet: { name: 'Tablet 768', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
        wide: { name: 'Wide 1280', styles: { width: '1280px', height: '800px' }, type: 'desktop' }
      }
    },
    docs: { toc: true },
    options: { storySort: { order: ['Start here', 'Foundations', 'Components', 'Forms', 'Table', 'Console', 'Authoring'] } }
  },
  tags: ['autodocs']
}
export default preview
