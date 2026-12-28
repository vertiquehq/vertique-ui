// Context session shared by every element: subscriptions, disposal and request tickets.
//
// This file has no DOM and no Lit dependency, so its lifecycle rules are covered by plain unit
// tests. The context mixin is a thin shell over it.

import type { UiContext } from '@vertique/ui-core';

/** What a request ticket guarantees to the caller that holds it. */
export interface SessionTicket {
  /** Aborts when the ticket is superseded, invalidated, detached or the context is disposed. */
  readonly signal: AbortSignal;
  /** True only while the session is attached to the same context and nothing has superseded this ticket. */
  current(): boolean;
}

/** Notifications the session sends to its owner, always after its own state is consistent. */
export interface SessionHooks {
  /** A key was invalidated. Affected tickets are already aborted. */
  invalidated(key: string, reason?: 'revoked'): void;
  /** The locale changed: redraw and reapply language and direction. */
  localeChanged(): void;
  /** The attached context was disposed; the session is no longer live. */
  disposed(): void;
}

interface TicketEntry {
  readonly controller: AbortController;
  readonly key: string | undefined;
  readonly generation: number;
  readonly epoch: number;
}

/** True when invalidating `invalidated` makes a ticket on `key` stale: the same key or a parent key. */
export function invalidates(invalidated: string, key: string): boolean {
  return key === invalidated || key.startsWith(`${invalidated}:`);
}

export class VisualSession {
  readonly #hooks: SessionHooks;
  #context: UiContext | undefined;
  #live = false;
  #epoch = 0;
  #cleanups: Array<() => void> = [];
  readonly #tickets = new Map<string, TicketEntry>();

  constructor(hooks: SessionHooks) {
    this.#hooks = hooks;
  }

  /** The context this session was last attached to, even after it was disposed. */
  get context(): UiContext | undefined {
    return this.#context;
  }

  /** True while attached to a context that has not been disposed. */
  get live(): boolean {
    return this.#live;
  }

  /**
   * Attach to a context, first releasing the previous one. A context that is already disposed is
   * remembered but never subscribed to.
   */
  attach(context: UiContext | undefined): void {
    this.detach();
    this.#context = context;
    if (!context || context.signal.aborted) {
      return;
    }
    this.#epoch += 1;
    this.#live = true;
    const unsubscribeKeys = context.subscribe((key, reason) => this.#onInvalidated(key, reason));
    const unsubscribeLocale = context.locale.subscribe(() => this.#hooks.localeChanged());
    const onAbort = (): void => this.#onDisposed(context);
    context.signal.addEventListener('abort', onAbort, { once: true });
    this.#cleanups = [
      unsubscribeKeys,
      unsubscribeLocale,
      () => context.signal.removeEventListener('abort', onAbort),
    ];
  }

  /** Release subscriptions and abort every outstanding ticket. Safe to call repeatedly. */
  detach(): void {
    const cleanups = this.#cleanups;
    this.#cleanups = [];
    this.#live = false;
    this.#epoch += 1;
    this.#abortAll();
    for (const cleanup of cleanups) {
      try {
        cleanup();
      } catch {
        // A misbehaving unsubscribe must not keep the remaining ones from running.
      }
    }
  }

  /**
   * Issue the current ticket for a channel, superseding the previous one. A key ties the ticket to
   * one resource: invalidating that key or a parent of it makes the ticket stale.
   */
  ticket(channel: string, key?: string): SessionTicket {
    this.#tickets.get(channel)?.controller.abort();
    this.#tickets.delete(channel);
    const controller = new AbortController();
    const context = this.#context;
    if (!this.#live || !context) {
      controller.abort();
      return { signal: controller.signal, current: () => false };
    }
    const entry: TicketEntry = {
      controller,
      key,
      generation: key === undefined ? 0 : context.generation(key),
      epoch: this.#epoch,
    };
    this.#tickets.set(channel, entry);
    return {
      signal: controller.signal,
      current: () =>
        !controller.signal.aborted &&
        this.#live &&
        this.#epoch === entry.epoch &&
        (entry.key === undefined || context.generation(entry.key) === entry.generation),
    };
  }

  #onInvalidated(key: string, reason?: 'revoked'): void {
    for (const [channel, entry] of this.#tickets) {
      if (entry.key !== undefined && invalidates(key, entry.key)) {
        entry.controller.abort();
        this.#tickets.delete(channel);
      }
    }
    if (reason) this.#hooks.invalidated(key, reason);
    else this.#hooks.invalidated(key);
  }

  #onDisposed(context: UiContext): void {
    if (this.#context !== context || !this.#live) {
      return;
    }
    this.detach();
    this.#hooks.disposed();
  }

  #abortAll(): void {
    for (const entry of this.#tickets.values()) {
      entry.controller.abort();
    }
    this.#tickets.clear();
  }
}
