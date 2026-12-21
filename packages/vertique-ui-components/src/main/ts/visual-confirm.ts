// confirmAction: a native modal confirmation that is safe for keyboard and screen-reader use.
//
// The dialog lives in its own shadow root, mounted inside the invoking element's root, so tokens,
// language and direction inherit while the page's style policy still holds: styles are adopted
// constructable sheets, never injected <style> or inline style. It settles exactly once, resolves
// false when the invoker disappears, and returns focus to the invoker or a surviving fallback.

import { dialogCss, sharedStyles } from './visual-styles.js';

export interface ConfirmOptions {
  readonly title: string;
  readonly heading?: 'h2' | 'h3';
  readonly description: string;
  readonly confirm: string;
  readonly cancel: string;
  /** A destructive operation: focus starts on Cancel and the confirm button is styled as dangerous. */
  readonly danger?: boolean;
}

const TAG = 'vertique-ui-confirm';
const open = new WeakSet<HTMLElement>();
let sequence = 0;

/** The element that has focus, looking through open shadow roots. */
function deepActiveElement(): HTMLElement | undefined {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active instanceof HTMLElement ? active : undefined;
}

function focusable(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')];
}

/** Put focus back on the invoker, or on a heading or the host itself when the invoker is gone. */
function restoreFocus(invoker: HTMLElement | undefined, host: HTMLElement): void {
  if (invoker?.isConnected) {
    invoker.focus({ preventScroll: false });
    return;
  }
  if (!host.isConnected) {
    return;
  }
  const root: ParentNode = host.shadowRoot ?? host;
  const target = root.querySelector<HTMLElement>('h2, h3') ?? host;
  if (!target.hasAttribute('tabindex')) {
    target.setAttribute('tabindex', '-1');
  }
  target.focus();
}

/** The dialog host. It reports its own removal so a vanished invoker cannot leave a promise pending. */
function dialogHostClass(): CustomElementConstructor {
  return class ConfirmHost extends HTMLElement {
    onRemoved: (() => void) | undefined;
    disconnectedCallback(): void {
      this.onRemoved?.();
    }
  };
}

function ensureDefined(): void {
  if (!customElements.get(TAG)) {
    customElements.define(TAG, dialogHostClass());
  }
}

/**
 * Ask the user to confirm an operation. Resolves true only for an explicit confirm; Escape, Cancel,
 * a click outside the dialog and the invoker leaving the page all resolve false. Only one
 * confirmation per host is open at a time: a second request resolves false immediately.
 */
export function confirmAction(host: HTMLElement, options: ConfirmOptions): Promise<boolean> {
  if (open.has(host) || !host.isConnected) {
    return Promise.resolve(false);
  }
  ensureDefined();
  const invoker = deepActiveElement();

  return new Promise<boolean>((resolve) => {
    const id = `vq-confirm-${(sequence += 1)}`;
    const wrapper = document.createElement(TAG) as HTMLElement & { onRemoved?: () => void };
    const shadow = wrapper.attachShadow({ mode: 'open' });
    // Keep the native dialog available on hosts without constructable sheets.
    try {
      const base = sharedStyles();
      if (base.length) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(dialogCss);
        shadow.adoptedStyleSheets = [...base, sheet];
      }
    } catch {
      // A host can also reject sheet adoption. Use browser styling under the same policy.
    }

    const direction = getComputedStyle(host).direction;
    wrapper.setAttribute('dir', direction === 'rtl' ? 'rtl' : 'ltr');
    const lang = host.closest('[lang]')?.getAttribute('lang') ?? document.documentElement.lang;
    if (lang) {
      wrapper.setAttribute('lang', lang);
    }

    const dialog = document.createElement('dialog');
    dialog.setAttribute('role', options.danger ? 'alertdialog' : 'dialog');
    dialog.setAttribute('aria-labelledby', `${id}-title`);
    dialog.setAttribute('aria-describedby', `${id}-description`);

    const body = document.createElement('div');
    body.className = 'dialog-body';
    const title = document.createElement(options.heading ?? 'h2');
    title.id = `${id}-title`;
    title.textContent = options.title;
    const description = document.createElement('p');
    description.id = `${id}-description`;
    description.textContent = options.description;
    const actions = document.createElement('div');
    actions.className = 'actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'quiet';
    cancel.textContent = options.cancel;
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = options.danger ? 'danger' : 'primary';
    confirm.textContent = options.confirm;
    actions.append(cancel, confirm);
    body.append(title, description, actions);
    dialog.append(body);
    shadow.append(dialog);

    let settled = false;
    const settle = (result: boolean, restore: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      wrapper.onRemoved = undefined;
      open.delete(host);
      if (dialog.open) {
        dialog.close();
      }
      wrapper.remove();
      if (restore) {
        restoreFocus(invoker, host);
      }
      resolve(result);
    };

    wrapper.onRemoved = () => settle(false, false);
    cancel.addEventListener('click', () => settle(false, true));
    confirm.addEventListener('click', () => settle(true, true));
    // Escape fires cancel; close covers any other native dismissal.
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      settle(false, true);
    });
    dialog.addEventListener('close', () => settle(false, true));
    // A click that starts and ends on the dialog element itself is outside its content.
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (event) => {
      pressedOutside = event.target === dialog;
    });
    dialog.addEventListener('click', (event) => {
      if (pressedOutside && event.target === dialog) {
        settle(false, true);
      }
      pressedOutside = false;
    });
    // Keep Tab and Shift+Tab inside the dialog. Cycling by hand behaves the same in every browser,
    // including those that do not tab to buttons by default.
    dialog.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') {
        return;
      }
      event.preventDefault();
      const items = focusable(dialog);
      if (items.length === 0) {
        return;
      }
      const index = items.findIndex((item) => item === shadow.activeElement);
      const step = event.shiftKey ? -1 : 1;
      const next = index === -1 ? (event.shiftKey ? items.length - 1 : 0) : (index + step + items.length) % items.length;
      items[next]?.focus();
    });

    try {
      const mount: ParentNode = host.shadowRoot ?? host;
      open.add(host);
      mount.append(wrapper);
      dialog.showModal();
      (options.danger ? cancel : confirm).focus();
    } catch {
      // The host left the page or the dialog could not open: nothing was confirmed.
      settle(false, false);
    }
  });
}
