import { css, LitElement } from 'lit';
import { describe, expect, it } from 'vitest';
import { defineMessages } from '@vertique/ui-core';
import { sharedStyles, withUiContext } from '../../main/ts/index.js';

const probeMessages = defineMessages({
  title: { id: 'probe.title', defaultMessage: '{count, plural, one {# task} other {# tasks}}', description: 'Probe heading' }
});

const UiElement = withUiContext(LitElement, host => host.requestUpdate());

// An application-style subclass. This file is type-checked by `tsc`: it proves that a static styles array,
// static properties, a declared reactive field and the protected members compile under strict mode.
class Probe extends UiElement {
  static override styles = [...sharedStyles(), css`:host { display: block; }`];
  static override properties = { context: { attribute: false, noAccessor: true }, taskId: { type: String } };
  declare taskId?: string;

  constructor() {
    super();
    this.taskId = undefined;
  }

  protected override onContextChanged(): void {
    void this.formatMessage(probeMessages.title, { count: 2 });
  }

  protected override onInvalidated(key: string): void {
    if (this.can('probe.read')) {
      this.emit('probe-changed', { key });
    }
  }

  protected override onDisconnect(): void {
    this.taskId = undefined;
  }

  load(): string {
    const ticket = this.ticket('load', `task:${this.taskId ?? ''}`);
    return ticket.current() ? this.date('2024-01-01T00:00:00Z') : '';
  }
}

describe('UiElement subclass contract', () => {
  it('can declare styles without a browser at import time', () => {
    expect(Array.isArray(Probe.styles)).toBe(true);
    expect(sharedStyles()).toEqual([]); // No browser document in the Node consumer.
    expect(Probe.styles).toHaveLength(1);
  });

  it('declares context as a property without an attribute', () => {
    // observedAttributes finalizes the class, which merges inherited and own properties.
    void Probe.observedAttributes;
    expect(Probe.elementProperties.has('context')).toBe(true);
    expect(Probe.elementProperties.has('taskId')).toBe(true);
    expect(Probe.elementProperties.get('context')?.attribute).toBe(false);
  });

  it('keeps context a prototype accessor so instance fields cannot shadow it', () => {
    const descriptor = Object.getOwnPropertyDescriptor(UiElement.prototype, 'context');
    expect(typeof descriptor?.get).toBe('function');
    expect(typeof descriptor?.set).toBe('function');
  });
});
