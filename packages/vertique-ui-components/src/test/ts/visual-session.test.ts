import { describe, expect, it, vi } from 'vitest';
import type { UiContext } from '@vertique/ui-core';
import { invalidates, VisualSession, type SessionHooks } from '../../main/ts/visual-session.js';

interface FakeContext {
  readonly context: UiContext;
  readonly controller: AbortController;
  readonly keyListeners: Set<(key: string) => void>;
  readonly localeListeners: Set<() => void>;
  readonly counters: Map<string, number>;
  invalidate(key: string): void;
  bumpSilently(key: string): void;
  changeLocale(): void;
  dispose(): void;
}

function fakeContext(): FakeContext {
  const controller = new AbortController();
  const keyListeners = new Set<(key: string) => void>();
  const localeListeners = new Set<() => void>();
  const counters = new Map<string, number>();
  const generation = (key: string): number => {
    let total = counters.get(key) ?? 0;
    for (const [other, count] of counters) {
      if (key.startsWith(`${other}:`)) {
        total += count;
      }
    }
    return total;
  };
  const context = {
    signal: controller.signal,
    generation,
    subscribe(listener: (key: string) => void) {
      keyListeners.add(listener);
      return () => void keyListeners.delete(listener);
    },
    locale: {
      subscribe(listener: () => void) {
        localeListeners.add(listener);
        return () => void localeListeners.delete(listener);
      },
    },
  } as unknown as UiContext;
  return {
    context,
    controller,
    keyListeners,
    localeListeners,
    counters,
    invalidate(key) {
      counters.set(key, (counters.get(key) ?? 0) + 1);
      for (const listener of [...keyListeners]) {
        listener(key);
      }
    },
    bumpSilently(key) {
      counters.set(key, (counters.get(key) ?? 0) + 1);
    },
    changeLocale() {
      for (const listener of [...localeListeners]) {
        listener();
      }
    },
    dispose() {
      controller.abort();
    },
  };
}

interface SpyHooks extends SessionHooks {
  readonly invalidated: ReturnType<typeof vi.fn<(key: string) => void>>;
  readonly localeChanged: ReturnType<typeof vi.fn<() => void>>;
  readonly disposed: ReturnType<typeof vi.fn<() => void>>;
}

function hooks(): SpyHooks {
  return { invalidated: vi.fn<(key: string) => void>(), localeChanged: vi.fn<() => void>(), disposed: vi.fn<() => void>() };
}

describe('invalidates', () => {
  it('matches the same key and its parents only', () => {
    expect(invalidates('task:1', 'task:1')).toBe(true);
    expect(invalidates('task:1', 'task:1:payload')).toBe(true);
    expect(invalidates('task:1:payload', 'task:1')).toBe(false);
    expect(invalidates('task:1', 'task:10')).toBe(false);
    expect(invalidates('task:1', 'instance:1')).toBe(false);
  });
});

describe('VisualSession context lifecycle', () => {
  it('subscribes once to keys and to locale', () => {
    const fake = fakeContext();
    const session = new VisualSession(hooks());
    session.attach(fake.context);
    expect(session.live).toBe(true);
    expect(fake.keyListeners.size).toBe(1);
    expect(fake.localeListeners.size).toBe(1);
  });

  it('releases the previous context exactly once when replaced', () => {
    const first = fakeContext();
    const second = fakeContext();
    const session = new VisualSession(hooks());
    session.attach(first.context);
    const removeSpy = vi.spyOn(first.controller.signal, 'removeEventListener');
    session.attach(second.context);
    expect(first.keyListeners.size).toBe(0);
    expect(first.localeListeners.size).toBe(0);
    expect(removeSpy).toHaveBeenCalledTimes(1);
    expect(second.keyListeners.size).toBe(1);
    expect(second.localeListeners.size).toBe(1);
    expect(session.context).toBe(second.context);
  });

  it('replacing with the same context does not duplicate subscriptions', () => {
    const fake = fakeContext();
    const session = new VisualSession(hooks());
    session.attach(fake.context);
    session.attach(fake.context);
    expect(fake.keyListeners.size).toBe(1);
    expect(fake.localeListeners.size).toBe(1);
  });

  it('detach is idempotent and releases everything', () => {
    const fake = fakeContext();
    const session = new VisualSession(hooks());
    session.attach(fake.context);
    session.detach();
    session.detach();
    expect(session.live).toBe(false);
    expect(fake.keyListeners.size).toBe(0);
    expect(fake.localeListeners.size).toBe(0);
  });

  it('keeps releasing when one unsubscribe throws', () => {
    const fake = fakeContext();
    const original = fake.context.subscribe.bind(fake.context);
    (fake.context as { subscribe: unknown }).subscribe = (listener: (key: string) => void) => {
      original(listener);
      return () => {
        throw new Error('unsubscribe failed');
      };
    };
    const session = new VisualSession(hooks());
    session.attach(fake.context);
    expect(() => session.detach()).not.toThrow();
    expect(fake.localeListeners.size).toBe(0);
  });

  it('attaching undefined detaches and leaves no live session', () => {
    const fake = fakeContext();
    const session = new VisualSession(hooks());
    session.attach(fake.context);
    session.attach(undefined);
    expect(session.live).toBe(false);
    expect(session.context).toBeUndefined();
    expect(fake.keyListeners.size).toBe(0);
  });

  it('reconnects: attaching again resubscribes and old tickets stay dead', () => {
    const fake = fakeContext();
    const session = new VisualSession(hooks());
    session.attach(fake.context);
    const before = session.ticket('list');
    session.detach();
    session.attach(fake.context);
    expect(before.current()).toBe(false);
    expect(before.signal.aborted).toBe(true);
    expect(fake.keyListeners.size).toBe(1);
    expect(session.ticket('list').current()).toBe(true);
  });

  it('forwards locale changes', () => {
    const fake = fakeContext();
    const h = hooks();
    const session = new VisualSession(h);
    session.attach(fake.context);
    fake.changeLocale();
    expect(h.localeChanged).toHaveBeenCalledTimes(1);
  });
});

describe('VisualSession disposal', () => {
  it('resets when the context is disposed', () => {
    const fake = fakeContext();
    const h = hooks();
    const session = new VisualSession(h);
    session.attach(fake.context);
    const ticket = session.ticket('list', 'task:1');
    fake.dispose();
    expect(h.disposed).toHaveBeenCalledTimes(1);
    expect(session.live).toBe(false);
    expect(ticket.signal.aborted).toBe(true);
    expect(ticket.current()).toBe(false);
    expect(fake.keyListeners.size).toBe(0);
    expect(fake.localeListeners.size).toBe(0);
  });

  it('treats an already disposed context as not live and never subscribes', () => {
    const fake = fakeContext();
    fake.dispose();
    const h = hooks();
    const session = new VisualSession(h);
    session.attach(fake.context);
    expect(session.live).toBe(false);
    expect(session.context).toBe(fake.context);
    expect(fake.keyListeners.size).toBe(0);
    const ticket = session.ticket('list');
    expect(ticket.signal.aborted).toBe(true);
    expect(ticket.current()).toBe(false);
    expect(h.disposed).not.toHaveBeenCalled();
  });

  it('removes its abort listener when replaced so a later disposal is silent', () => {
    const first = fakeContext();
    const second = fakeContext();
    const h = hooks();
    const session = new VisualSession(h);
    session.attach(first.context);
    session.attach(second.context);
    first.dispose();
    expect(h.disposed).not.toHaveBeenCalled();
    expect(session.live).toBe(true);
  });
});

describe('VisualSession tickets', () => {
  it('supersedes the previous ticket on the same channel only', () => {
    const fake = fakeContext();
    const session = new VisualSession(hooks());
    session.attach(fake.context);
    const first = session.ticket('list');
    const other = session.ticket('detail');
    const second = session.ticket('list');
    expect(first.signal.aborted).toBe(true);
    expect(first.current()).toBe(false);
    expect(second.current()).toBe(true);
    expect(other.current()).toBe(true);
  });

  it('is detached from the session when the session detaches', () => {
    const fake = fakeContext();
    const session = new VisualSession(hooks());
    session.attach(fake.context);
    const ticket = session.ticket('list');
    session.detach();
    expect(ticket.signal.aborted).toBe(true);
    expect(ticket.current()).toBe(false);
  });

  it('is replaced with the context: tickets of the old context are dead', () => {
    const first = fakeContext();
    const second = fakeContext();
    const session = new VisualSession(hooks());
    session.attach(first.context);
    const ticket = session.ticket('list', 'task:1');
    session.attach(second.context);
    expect(ticket.current()).toBe(false);
    expect(ticket.signal.aborted).toBe(true);
  });

  it('goes stale when its key or a parent key is invalidated, and not for other keys', () => {
    const fake = fakeContext();
    const session = new VisualSession(hooks());
    session.attach(fake.context);
    const payload = session.ticket('payload', 'task:1:payload');
    const sibling = session.ticket('sibling', 'task:2');
    const unkeyed = session.ticket('list');
    fake.invalidate('task:1');
    expect(payload.current()).toBe(false);
    expect(payload.signal.aborted).toBe(true);
    expect(sibling.current()).toBe(true);
    expect(unkeyed.current()).toBe(true);
    fake.invalidate('task:2:payload');
    expect(sibling.current()).toBe(true);
    fake.invalidate('task:2');
    expect(sibling.current()).toBe(false);
  });

  it('goes stale on a generation change that arrived without an event', () => {
    const fake = fakeContext();
    const session = new VisualSession(hooks());
    session.attach(fake.context);
    const ticket = session.ticket('detail', 'task:9');
    fake.bumpSilently('task:9');
    expect(ticket.current()).toBe(false);
  });

  it('aborts affected tickets before the invalidation hook runs, so a ticket issued in the hook survives', () => {
    const fake = fakeContext();
    let session!: VisualSession;
    let before: boolean | undefined;
    let reissued: ReturnType<VisualSession['ticket']> | undefined;
    let stale!: ReturnType<VisualSession['ticket']>;
    session = new VisualSession({
      invalidated: () => {
        before = stale.current();
        reissued = session.ticket('detail', 'task:1');
      },
      localeChanged: () => {},
      disposed: () => {},
    });
    session.attach(fake.context);
    stale = session.ticket('detail', 'task:1');
    fake.invalidate('task:1');
    expect(before).toBe(false);
    expect(reissued?.current()).toBe(true);
    expect(reissued?.signal.aborted).toBe(false);
  });

  it('issues a dead ticket before any context is attached', () => {
    const session = new VisualSession(hooks());
    const ticket = session.ticket('list');
    expect(ticket.signal.aborted).toBe(true);
    expect(ticket.current()).toBe(false);
  });
});
