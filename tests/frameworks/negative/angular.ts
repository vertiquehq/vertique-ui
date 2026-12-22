// Never bootstrapped. A separate ngc run must fail on exactly the two `$event.detail` expressions below.
// The property bindings on the last line are wrong too, but CUSTOM_ELEMENTS_SCHEMA leaves them unchecked.
import { Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core'
import type {} from '@vertique/ui-forms'
import type {} from '@vertique/ui-table'

@Component({
  selector: 'main',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <vertique-form (vertique-form-dirty)="dirty.set($event.detail.dirty)" />
    <vertique-form (vertique-form-dirty)="dirty.set($event.detail.nope)" />
    <vertique-table (vertique-table-page)="dirty.set($event.detail.page)" />
    <vertique-form [schemaa]="1" [disabled]="'yes'" />`,
})
export class App {
  readonly dirty = signal(false)
}
