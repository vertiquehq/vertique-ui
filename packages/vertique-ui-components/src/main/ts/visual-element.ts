import type { UiContext } from '@vertique/ui-core';
import { VisualSession, type SessionTicket } from './visual-session.js';

/** Fill `{name}` placeholders from args; a missing argument leaves its placeholder visible. */
export function fillArguments(text: string, args?: Readonly<Record<string, string | number>>): string {
  if (!args) {
    return text;
  }
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(args, name) ? String(args[name]) : placeholder,
  );
}

type ElementBase = new (...args: any[]) => HTMLElement & {
  connectedCallback?(): void;
  disconnectedCallback?(): void;
};

// Describe the protected extension points without evaluating HTMLElement at module load.
export declare class ContextElement extends HTMLElement {
  context: UiContext | undefined;
  connectedCallback(): void;
  disconnectedCallback(): void;
  protected onContextChanged(): void;
  protected onLocaleChanged(): void;
  protected onInvalidated(key: string, reason?: 'revoked'): void;
  protected onDisconnect(): void;
  protected t(key: string, english: string, args?: Record<string, string | number>): string;
  protected can(action: string): boolean;
  protected date(value?: string | number | Date | null): string;
  protected emit(name: string, detail: unknown): void;
  protected ticket(channel: string, key?: string): SessionTicket;
}

/** Add context ownership to a native or framework element. The host schedules its own redraw. */
export function withUiContext<T extends ElementBase>(
  Base: T,
  redraw?: (host: InstanceType<T>, change?: { previous: UiContext | undefined }) => void,
): T & (new (...args: any[]) => ContextElement);
export function withUiContext(
  Base: ElementBase,
  redraw?: (host: HTMLElement, change?: { previous: UiContext | undefined }) => void,
): ElementBase {
  class ConnectedElement extends Base {
    readonly #session: VisualSession = new VisualSession({
      invalidated: (key, reason) => this.onInvalidated(key, reason),
      localeChanged: () => {
        this.#applyLocale();
        this.onLocaleChanged();
        redraw?.(this);
      },
      disposed: () => {
        this.#applyLocale();
        redraw?.(this);
        this.onContextChanged();
      },
    });
    #context: UiContext | undefined;
    #connected = false;
    #saved: { dir: string | null; lang: string | null } | undefined;

    /** The host-supplied context. Assign it as a property; replacing it releases the previous one. */
    get context(): UiContext | undefined {
      return this.#context;
    }

    set context(value: UiContext | undefined) {
      const previous = this.#context;
      if (value === previous) {
        return;
      }
      this.#context = value;
      if (this.#connected) {
        this.#bind();
      }
      redraw?.(this, { previous });
    }

    override connectedCallback(): void {
      super.connectedCallback?.();
      // A host may have assigned context before customElements.define upgraded the node.
      if (Object.hasOwn(this, 'context')) {
        const value = this.context;
        Reflect.deleteProperty(this, 'context');
        this.context = value;
      }
      this.#connected = true;
      this.#bind();
    }

    override disconnectedCallback(): void {
      this.#connected = false;
      try {
        this.onDisconnect();
      } finally {
        try {
          this.#session.detach();
          this.#restoreLocale();
        } finally {
          super.disconnectedCallback?.();
        }
      }
    }

    /** A new context arrived on connect or replacement, possibly undefined or already disposed. */
    protected onContextChanged(): void {}

    protected onLocaleChanged(): void {}

    /** A key was invalidated. Requests tied to it are already cancelled. */
    protected onInvalidated(_key: string, _reason?: 'revoked'): void {}

    /** The element left the page. Release anything the view holds; the context is already being released. */
    protected onDisconnect(): void {}

    protected t(key: string, english: string, args?: Record<string, string | number>): string {
      const locale = this.#session.live ? this.#session.context?.locale : undefined;
      return locale ? locale.t(key, english, args) : fillArguments(english, args);
    }

    protected can(action: string): boolean {
      return this.#session.live && (this.#session.context?.can(action) ?? false);
    }

    protected date(value?: string | number | Date | null): string {
      if (value === undefined || value === null || value === '') {
        return '';
      }
      const locale = this.#session.live ? this.#session.context?.locale : undefined;
      if (locale) {
        return locale.date(value);
      }
      const parsed = value instanceof Date ? value : new Date(value);
      return Number.isNaN(parsed.getTime()) ? (typeof value === 'string' ? value : '') : parsed.toLocaleString();
    }

    /** Announce user intent to the host. Events bubble and cross shadow boundaries. */
    protected emit(name: string, detail: unknown): void {
      this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
    }

    /**
     * The current request ticket for a channel; asking again supersedes the previous one. It is
     * current only while this element is connected to the same live context, the keyed resource is
     * unchanged and nothing newer was issued. Check `current()` before applying any result.
     */
    protected ticket(channel: string, key?: string): SessionTicket {
      return this.#session.ticket(channel, key);
    }

    #bind(): void {
      this.#session.attach(this.#context);
      this.#applyLocale();
      this.onContextChanged();
    }

    #applyLocale(): void {
      const locale = this.#session.live ? this.#session.context?.locale : undefined;
      if (!locale) {
        this.#restoreLocale();
        return;
      }
      this.#saved ??= { dir: this.getAttribute('dir'), lang: this.getAttribute('lang') };
      this.setAttribute('dir', locale.direction);
      this.setAttribute('lang', locale.language);
    }

    #restoreLocale(): void {
      const saved = this.#saved;
      if (!saved) {
        return;
      }
      this.#saved = undefined;
      for (const [name, value] of [['dir', saved.dir], ['lang', saved.lang]] as const) {
        if (value === null) {
          this.removeAttribute(name);
        } else {
          this.setAttribute(name, value);
        }
      }
    }
  }
  return ConnectedElement;
}
