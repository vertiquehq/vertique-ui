// The inventory of public entries the catalogue documents. `entries.test.ts` compares it with the
// export maps of the packages, so a new or removed entry fails the build until this page is updated.

export interface Entry {
  readonly specifier: string
  /** The function that defines the element, when the entry has one. Importing never registers anything. */
  readonly register?: string
  readonly element?: string
  readonly summary: string
}

export const ENTRIES: readonly Entry[] = [
  { specifier: '@vertique/ui-core', summary: 'Context, capabilities, locale, view and element definition' },
  { specifier: '@vertique/ui-core/transport', summary: 'DOM-free typed requests, problems, exact decimals and safe paths' },
  { specifier: '@vertique/ui-i18n', summary: 'Optional FormatJS adapter for translations and language switching' },
  { specifier: '@vertique/ui-design', summary: 'Design tokens, native SVG icons and the optional host stylesheet' },
  { specifier: '@vertique/ui-design/theme.css', summary: 'Resolved tokens for host content inside a vq-design container' },
  { specifier: '@vertique/ui-components', summary: 'withUiContext mixin, shared CSS, icon and confirmAction' },
  { specifier: '@vertique/ui-time', summary: 'Calendar, date and date-time fields and preset or custom time ranges' },
  { specifier: '@vertique/ui-time/range', summary: 'Time service, week start and exact range resolution' },
  { specifier: '@vertique/ui-time/react', summary: 'React JSX types for time elements, type-only' },
  { specifier: '@vertique/ui-time/vue', summary: 'Vue template types for time elements, type-only' },
  { specifier: '@vertique/ui-time/svelte', summary: 'Svelte markup types for time elements, type-only' },
  { specifier: '@vertique/ui-forms', register: 'registerForm', element: 'vertique-form', summary: 'Schema-driven, validated forms' },
  { specifier: '@vertique/ui-forms/react', summary: 'React JSX types for <vertique-form>, type-only' },
  { specifier: '@vertique/ui-forms/vue', summary: 'Vue template types for <vertique-form>, type-only' },
  { specifier: '@vertique/ui-forms/svelte', summary: 'Svelte markup types for <vertique-form>, type-only' },
  { specifier: '@vertique/ui-table', register: 'registerTable', element: 'vertique-table', summary: 'Accessible table for host-supplied rows' },
  { specifier: '@vertique/ui-table/react', summary: 'React JSX types for <vertique-table>, type-only' },
  { specifier: '@vertique/ui-table/vue', summary: 'Vue template types for <vertique-table>, type-only' },
  { specifier: '@vertique/ui-table/svelte', summary: 'Svelte markup types for <vertique-table>, type-only' },
  { specifier: '@vertique/ui-console', register: 'registerConsole', element: 'vertique-console', summary: 'Navigation shell for permitted views' },
  { specifier: '@vertique/ui-console/react', summary: 'React JSX types for <vertique-console>, type-only' },
  { specifier: '@vertique/ui-console/vue', summary: 'Vue template types for <vertique-console>, type-only' },
  { specifier: '@vertique/ui-console/svelte', summary: 'Svelte markup types for <vertique-console>, type-only' }
]

export const packageOf = (specifier: string): string => specifier.split('/').slice(0, 2).join('/')

export interface Snippet {
  readonly id: 'npm' | 'java'
  readonly title: string
  readonly steps: readonly { readonly heading: string; readonly code: string; readonly note?: string }[]
}

export const SNIPPETS: readonly Snippet[] = [
  {
    id: 'npm',
    title: 'npm (bundler or plain ES modules)',
    steps: [
      {
        heading: '1 · Install the packages you use',
        code: 'npm install @vertique/ui-core @vertique/ui-components @vertique/ui-design @vertique/ui-console',
        note: 'Add @vertique/ui-forms and @vertique/ui-table when you need them. Importing a package registers nothing.'
      },
      {
        heading: '2 · Give the page a theme and a context',
        code: [
          "import '@vertique/ui-design/theme.css'",
          "import { createUiContext } from '@vertique/ui-core'",
          '',
          'const context = createUiContext({',
          '  request: async (raw) => ({ status: 200, text: \'{}\' }), // your handler adds credentials and origin',
          "  capabilities: ['shop.returns.read']                      // the actions this person holds",
          '})'
        ].join('\n')
      },
      {
        heading: '3 · Register, assign properties, mount',
        code: [
          "import { registerConsole } from '@vertique/ui-console'",
          '',
          'registerConsole()',
          "const shell = document.createElement('vertique-console')",
          'shell.context = context',
          'shell.views = [myView]',
          'document.body.append(shell)'
        ].join('\n')
      }
    ]
  },
  {
    id: 'java',
    title: 'Java (classpath assets, no Node installation)',
    steps: [
      {
        heading: '1 · Add the jars',
        code: [
          '<dependency>',
          '  <groupId>dev.vertique.ui</groupId>',
          '  <artifactId>vertique-ui-console</artifactId>',
          '  <version>${vertique.ui.version}</version>',
          '</dependency>'
        ].join('\n'),
        note: 'Give every UI artifact the same version. Required packs are selected for you.'
      },
      {
        heading: '2 · Select the packs once at start-up',
        code: [
          'UiAssets assets = UiAssets.of("ui-console");',
          'UiAssets.Mount mount = assets.mount("/app/assets/");',
          'mount.url("ui-console", "index.js");   // "/app/assets/<hash>/ui-console/index.js"'
        ].join('\n')
      },
      {
        heading: '3 · Serve the files and your own entry page',
        code: 'Optional<UiAsset> asset = mount.find(rawRequestPath); // GET and HEAD only; 404 when empty',
        note: 'The entry page, the bootstrap script and the content security policy are yours.'
      }
    ]
  }
]
