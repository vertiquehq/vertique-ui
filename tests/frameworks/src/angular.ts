import { Component, CUSTOM_ELEMENTS_SCHEMA, type ElementRef, signal, viewChild } from '@angular/core'
import { bootstrapApplication } from '@angular/platform-browser'
import type { FormElement } from '@vertique/ui-forms'
import * as data from './data.js'

@Component({
  selector: 'main',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <button (click)="toggle()">Toggle editor</button>
    <output id="events">{{ events() }}</output>
    <output id="result">{{ result() }}</output>
    @if (mounted()) {
      <section [attr.data-dirty]="dirty()">
        <vertique-table [context]="data.context" caption="Items" [columns]="data.columns" [rows]="data.rows"
          [selectable]="true" [selectedId]="data.rows[index()].id"
          (vertique-table-row-selected)="select($event)" />
        <vertique-form #editor [context]="data.context" [schema]="data.schema" [values]="data.values[index()]"
          (vertique-form-dirty)="changed($event)" />
        <button (click)="validate()">Validate</button>
      </section>
    }`,
})
class App {
  readonly data = data
  readonly editor = viewChild.required<ElementRef<FormElement>>('editor')
  readonly mounted = signal(true)
  readonly index = signal(0)
  readonly events = signal(0)
  readonly dirty = signal(false)
  readonly result = signal('')

  toggle() {
    this.result.set('')
    this.dirty.set(false)
    this.mounted.update(value => !value)
  }

  select(event: Event) {
    const next = data.indexOfRow(event)
    if (next !== this.index()) this.result.set('')
    this.index.set(next)
    this.events.update(n => n + 1)
  }

  changed(event: Event) {
    this.dirty.set((event as CustomEvent<{ dirty: boolean }>).detail.dirty)
  }

  async validate() {
    this.result.set(await data.validate(this.editor().nativeElement))
  }
}

await bootstrapApplication(App)
