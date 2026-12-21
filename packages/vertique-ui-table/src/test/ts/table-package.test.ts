import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as index from '../../main/ts/index.js'

const SOURCES = join(import.meta.dirname, '../../main/ts')
const files = readdirSync(SOURCES).filter((name) => name.endsWith('.ts'))
const text = (name: string): string => readFileSync(join(SOURCES, name), 'utf8')

describe('public package', () => {
  it('exports the registration, the tag and the model at runtime and nothing else', () => {
    expect(Object.keys(index).sort()).toEqual(['TABLE_TAG', 'TableModel', 'registerTable'])
  })

  it('loads without a DOM and registers no element', () => {
    expect(typeof index.registerTable).toBe('function')
    expect(index.TABLE_TAG).toBe('vertique-table')
  })

  it('imports nothing outside its own source by a relative path', () => {
    for (const name of files) {
      for (const match of text(name).matchAll(/from '([^']+)'/g)) {
        const target = match[1]!
        expect(target.startsWith('.') ? target.startsWith('./') && !target.includes('..') : true, `${name}: ${target}`).toBe(true)
      }
    }
  })

  it('imports the table library only in the private model', () => {
    const users = files.filter((name) => /from '@tanstack\//.test(text(name)))
    expect(users).toEqual(['table-model.ts'])
  })

  it('imports only the foundation packages, Lit and the table library', () => {
    const allowed = /^(\.\/|lit($|\/)|@tanstack\/lit-table$|@vertique\/ui-core$|@vertique\/ui-components$)/
    for (const name of files) {
      for (const match of text(name).matchAll(/from '([^']+)'/g)) {
        expect(match[1], `${name}: ${match[1]}`).toMatch(allowed)
      }
    }
  })

  it('leaks no table-library type through the public entry', () => {
    expect(text('index.ts')).not.toMatch(/tanstack/i)
    for (const name of ['table.ts', 'table-state.ts']) {
      expect(text(name), name).not.toMatch(/tanstack/i)
    }
  })

  it('draws no raw HTML, inline style or storage', () => {
    for (const name of files) {
      expect(text(name), name).not.toMatch(/unsafeHTML|unsafeCSS|innerHTML|insertAdjacentHTML|localStorage|sessionStorage|style=\$\{|setAttribute\('style'/)
    }
  })
})
