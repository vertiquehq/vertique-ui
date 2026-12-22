import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// A package opts into a framework entry by declaring a types-only subpath such as `./react`.
// The generated file only augments that framework's own element typing and imports the element
// and event map types from the package entry. Nothing here runs in a browser.
const frameworks = ['react', 'vue', 'svelte']

/** The framework subpaths a package declares, validated. Undeclared frameworks produce nothing. */
export function frameworkExports(slug, pkg) {
  const declared = []
  for (const name of frameworks) {
    const target = pkg.exports?.['./' + name]
    if (target === undefined) continue
    if (target?.types !== './dist/' + name + '.d.ts' || Object.keys(target).length !== 1) {
      throw new Error(slug + ': the ./' + name + ' export must be exactly { "types": "./dist/' + name + '.d.ts" }')
    }
    declared.push(name)
  }
  return declared
}

const pascal = tag => tag.split('-').map(part => part[0].toUpperCase() + part.slice(1)).join('')
const union = keys => keys.map(key => "'" + key + "'").join(' | ')

// Event handler props are `on` plus the exact event name, with dashes kept.
const handlers = "type Handlers<Map> = { [K in keyof Map & string as `on${K}`]?: (event: Map[K]) => void }"

function header(model) {
  const imports = new Map()
  for (const { entry, name, map } of model) {
    const names = imports.get(entry) ?? []
    names.push(name)
    if (map) names.push(map)
    imports.set(entry, names)
  }
  return [...imports].map(([entry, names]) => 'import type { ' + names.join(', ') + " } from './" + entry + ".js'")
}

function aliases(model, withHandlers = true) {
  const lines = []
  for (const { tagName, name, map, writable } of model) {
    const base = pascal(tagName)
    lines.push('type ' + base + 'Props = ' + (writable.length
      ? 'Partial<Pick<' + name + ', ' + union(writable) + '>>' : '{}'))
    if (withHandlers) lines.push('type ' + base + 'Handlers = ' + (map ? 'Handlers<' + map + '>' : '{}'))
  }
  return lines
}

function react(model) {
  return [
    "import type { DetailedHTMLProps, HTMLAttributes } from 'react'",
    ...header(model), '', handlers, ...aliases(model), '',
    "declare module 'react' {", '  namespace JSX {', '    interface IntrinsicElements {',
    ...model.map(({ tagName, name }) => "      '" + tagName + "': DetailedHTMLProps<HTMLAttributes<" + name + '>, ' + name + '> & ' +
      pascal(tagName) + 'Props & ' + pascal(tagName) + 'Handlers'),
    '    }', '  }', '}', '', 'export {}',
  ]
}

function vue(model) {
  return [
    "import type { EmitFn, HTMLAttributes, PublicProps } from 'vue'",
    ...header(model), '',
    'type Emits<Map> = { [K in keyof Map]: (event: Map[K]) => void }',
    'type Component<El, Props, Map> = new () => El & { $props: HTMLAttributes & Props & PublicProps; $emit: EmitFn<Emits<Map>> }',
    ...aliases(model, false), '',
    "declare module 'vue' {", '  interface GlobalComponents {',
    ...model.map(({ tagName, name, map }) => "    '" + tagName + "': Component<" + name + ', ' + pascal(tagName) + 'Props, ' + (map ?? '{}') + '>'),
    '  }', '}', '', 'export {}',
  ]
}

function svelte(model) {
  return [
    "import type { HTMLAttributes } from 'svelte/elements'",
    ...header(model), '', handlers, ...aliases(model), '',
    "declare module 'svelte/elements' {", '  interface SvelteHTMLElements {',
    ...model.map(({ tagName, name }) => "    '" + tagName + "': HTMLAttributes<" + name + '> & ' + pascal(tagName) + 'Props & ' + pascal(tagName) + 'Handlers'),
    '  }', '}', '', 'export {}',
  ]
}

const shapes = { react, vue, svelte }

/** Write `dist/<framework>.d.ts` for each declared framework export. */
export async function writeFrameworkEntries({ dir, slug, pkg }, model) {
  const declared = frameworkExports(slug, pkg)
  if (declared.length && !model.length) throw new Error(slug + ': declares ./' + declared[0] + ' but the package has no elements')
  for (const name of declared) {
    for (const { tagName, name: element, entry, exported } of model) {
      if (!exported) throw new Error(slug + ': export ' + element + ' from the ' + entry + ' entry so ./' + name + ' can type ' + tagName)
    }
    await writeFile(join(dir, 'dist', name + '.d.ts'), '// Generated from the element declarations. Types only.\n' + shapes[name](model).join('\n') + '\n')
  }
}
