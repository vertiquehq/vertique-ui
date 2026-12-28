// Shared stylesheet for every Vertique element, plus the confirmation dialog.
//
// Rules: font stacks only (the page serves any web font), no inline styles, no network loads, logical properties throughout so
// right-to-left needs no overrides, container queries so a view reflows by the space it is given
// rather than by the viewport, outline and border (never shadow alone) for focus and selection so
// forced colours keep them visible.

import { tokenDeclarations } from '@vertique/ui-design';

const tokens = tokenDeclarations();

export const sharedCss: string = `
  :host {
    ${tokens}
    display: block;
    min-inline-size: 0;
    color: var(--vq-ink);
    font: 400 1rem/1.5 var(--vq-font);
    -webkit-text-size-adjust: 100%;
    text-size-adjust: 100%;
    accent-color: var(--vq-primary);
    text-rendering: optimizeLegibility;
  }
  :host([hidden]) {
    display: none;
  }
  :host([data-theme='dark']) {
    color-scheme: dark;
    background: var(--vq-bg);
  }
  :host([data-theme='light']) {
    color-scheme: light;
    background: var(--vq-bg);
  }
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }
  [hidden] {
    display: none !important;
  }

  /* Typography */
  h2,
  h3 {
    margin: 0;
    font-family: var(--vq-display);
    font-weight: 640;
    letter-spacing: -0.02em;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  h2 {
    font-size: clamp(1.5rem, 1.2rem + 1.6cqi, 2.125rem);
    line-height: 1.15;
  }
  h3 {
    font-size: 1.25rem;
    line-height: 1.25;
  }
  p {
    margin: 0;
    max-inline-size: 70ch;
    text-wrap: pretty;
  }
  a {
    color: var(--vq-primary);
    text-decoration-thickness: 0.0625em;
    text-underline-offset: 0.2em;
  }
  a:hover {
    text-decoration-thickness: 0.125em;
  }
  code,
  kbd {
    font-family: var(--vq-mono);
    font-size: 0.875em;
  }
  .eyebrow {
    margin: 0;
    font: 600 0.75rem/1.4 var(--vq-mono);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--vq-accent);
    overflow-wrap: anywhere;
  }
  .muted {
    color: var(--vq-muted);
  }
  .mono {
    font-family: var(--vq-mono);
    font-size: 0.875em;
    overflow-wrap: anywhere;
  }

  /* Focus and keyboard scrolling */
  :focus-visible {
    outline: 2px solid var(--vq-focus);
    outline-offset: 2px;
  }
  :where(button, a, input, select, textarea, summary, h2, h3, [tabindex]) {
    scroll-margin-block: 1.5rem;
  }
  .scroll {
    max-inline-size: 100%;
    overflow: auto;
    scroll-padding: 1rem;
    border-radius: var(--vq-radius);
  }
  .scroll:focus-visible {
    outline-offset: -2px;
  }
  .sr-only {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  /* Layout */
  .view {
    display: grid;
    gap: 1.5rem;
    min-inline-size: 0;
    container: vq / inline-size;
  }
  .view[aria-busy='true'] {
    cursor: progress;
  }
  .view-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 0.75rem 1.5rem;
    min-inline-size: 0;
  }
  .view-head > :where(div, header) {
    display: grid;
    gap: 0.25rem;
    min-inline-size: 0;
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    min-inline-size: 0;
  }
  .toolbar > * {
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem;
  }
  .stack {
    display: grid;
    gap: 1rem;
    align-content: start;
    min-inline-size: 0;
  }
  .cluster {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    min-inline-size: 0;
  }

  /* Queue and detail */
  .split {
    display: grid;
    grid-template-columns: minmax(15rem, 22rem) minmax(0, 1fr);
    gap: 1.5rem;
    align-items: start;
    min-inline-size: 0;
  }
  .queue {
    margin: 0;
    padding: 0;
    list-style: none;
    min-inline-size: 0;
    overflow: clip;
    background: var(--vq-panel);
    border: 1px solid var(--vq-line);
    border-radius: calc(var(--vq-radius) + 0.25rem);
  }
  .queue > li {
    display: block;
  }
  .row {
    display: grid;
    gap: 0.125rem;
    justify-content: stretch;
    justify-items: start;
    align-content: center;
    inline-size: 100%;
    min-block-size: 3.5rem;
    margin: 0;
    padding: 0.875rem 1rem;
    padding-inline-start: calc(1rem - 3px);
    border: 0;
    border-inline-start: 3px solid transparent;
    border-block-end: 1px solid var(--vq-line);
    border-radius: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  .row strong {
    font-weight: 600;
  }
  .queue > .row:last-child,
  .queue > :last-child > .row {
    border-block-end: 0;
  }
  .row:hover {
    background: var(--vq-soft);
  }
  .row[aria-current='true'] {
    background: var(--vq-accent-soft);
    border-inline-start-color: var(--vq-accent);
  }
  .row:focus-visible {
    outline-offset: -3px;
  }
  .detail {
    display: grid;
    gap: 1.25rem;
    align-content: start;
    min-inline-size: 0;
    padding: clamp(1rem, 4cqi, 1.75rem);
    background: var(--vq-panel);
    border: 1px solid var(--vq-line);
    border-radius: calc(var(--vq-radius) + 0.5rem);
  }
  .detail > .view-head {
    align-items: flex-start;
  }
  .back {
    display: none;
    justify-self: start;
    margin-inline-start: -0.5rem;
    padding-inline: 0.5rem 0.875rem;
  }
  @container vq (max-width: 46rem) {
    .split {
      grid-template-columns: minmax(0, 1fr);
      gap: 1rem;
    }
    .split.has-selection > .queue,
    .split:not(.has-selection) > .detail {
      display: none;
    }
    .back {
      display: inline-flex;
    }
  }
  /* Surfaces */
  .panel {
    min-inline-size: 0;
    padding: 1rem 1.25rem;
    background: var(--vq-panel);
    border: 1px solid var(--vq-line);
    border-radius: var(--vq-radius);
  }
  .panel.soft,
  .soft {
    background: var(--vq-soft);
    border-color: var(--vq-line);
  }
  .empty {
    padding: 2.5rem 1rem;
    color: var(--vq-muted);
    text-align: center;
    border: 1px dashed var(--vq-line-strong);
    border-radius: var(--vq-radius);
  }
  .notice,
  .error {
    margin: 0;
    padding: 0.75rem 1rem;
    background: var(--vq-panel);
    border: 1px solid var(--vq-line);
    border-inline-start: 3px solid var(--vq-accent);
    border-radius: var(--vq-radius);
    overflow-wrap: anywhere;
  }
  .error {
    background: var(--vq-danger-soft);
    border-color: var(--vq-danger);
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.0625rem 0.5rem;
    background: var(--vq-soft);
    color: var(--vq-ink);
    border: 1px solid var(--vq-line);
    border-radius: 0.375rem;
    font: 500 0.75rem/1.5 var(--vq-mono);
    white-space: nowrap;
  }
  .badge.success {
    background: var(--vq-success-soft);
    color: var(--vq-success);
    border-color: color-mix(in srgb, var(--vq-success) 40%, transparent);
  }
  .badge.warning {
    background: var(--vq-warning-soft);
    color: var(--vq-warning);
    border-color: color-mix(in srgb, var(--vq-warning) 40%, transparent);
  }
  .badge.danger {
    background: var(--vq-danger-soft);
    color: var(--vq-danger);
    border-color: color-mix(in srgb, var(--vq-danger) 40%, transparent);
  }

  /* Controls: zero-specificity element defaults, then class variants */
  :where(button, select, input, textarea) {
    font: inherit;
    color: inherit;
    max-inline-size: 100%;
  }
  :where(button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    min-block-size: 2.5rem;
    padding: 0.5rem 1rem;
    background: var(--vq-panel);
    border: 1px solid var(--vq-line-strong);
    border-radius: var(--vq-radius);
    font-weight: 500;
    line-height: 1.25;
    text-align: center;
    cursor: pointer;
  }
  :where(button):hover {
    background: var(--vq-soft);
  }
  :where(select, input:not([type='checkbox'], [type='radio']), textarea) {
    min-block-size: 2.5rem;
    padding: 0.5rem 0.75rem;
    background: var(--vq-panel);
    border: 1px solid var(--vq-line-strong);
    border-radius: var(--vq-radius);
  }
  :where(textarea) {
    inline-size: 100%;
    min-block-size: 6rem;
    resize: vertical;
  }
  :where(input[type='checkbox'], input[type='radio']) {
    inline-size: 1.125rem;
    block-size: 1.125rem;
    margin: 0;
  }
  ::placeholder {
    color: var(--vq-muted);
    opacity: 1;
  }
  button.primary {
    background: var(--vq-primary);
    border-color: var(--vq-primary);
    color: var(--vq-on-primary);
  }
  button.primary:hover {
    background: color-mix(in srgb, var(--vq-primary) 86%, var(--vq-ink));
  }
  button.danger {
    background: var(--vq-danger);
    border-color: var(--vq-danger);
    color: var(--vq-on-danger);
  }
  button.danger:hover {
    background: color-mix(in srgb, var(--vq-danger) 86%, var(--vq-ink));
  }
  button.quiet,
  button.icon-button {
    background: transparent;
    border-color: transparent;
  }
  button.quiet:hover,
  button.icon-button:hover {
    background: var(--vq-soft);
  }
  button.icon-button {
    inline-size: 2.5rem;
    padding: 0;
  }
  :where(button, input, select, textarea):disabled,
  [aria-disabled='true'] {
    opacity: 0.55;
    cursor: not-allowed;
  }
  button[aria-busy='true'] {
    cursor: progress;
  }
  .field {
    display: grid;
    gap: 0.375rem;
    min-inline-size: 0;
  }

  /* Icons */
  .icon {
    flex: none;
    inline-size: 1.125em;
    block-size: 1.125em;
    stroke-width: 1.75;
  }
  .icon.spin {
    animation: vq-spin 1s linear infinite;
  }
  :host([dir='rtl']) .icon[data-flip] {
    transform: scaleX(-1);
  }

  /* Tables and definition lists */
  table {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: 0.9375rem;
  }
  caption {
    padding-block-end: 0.5rem;
    color: var(--vq-muted);
    text-align: start;
  }
  th:not([scope='row']) {
    padding: 0.625rem 0.75rem;
    border-block-end: 1px solid var(--vq-line-strong);
    color: var(--vq-muted);
    font: 600 0.75rem/1.4 var(--vq-mono);
    letter-spacing: 0.06em;
    text-align: start;
    text-transform: uppercase;
    white-space: nowrap;
  }
  th[scope='row'],
  td {
    padding: 0.75rem;
    border-block-end: 1px solid var(--vq-line);
    vertical-align: top;
    overflow-wrap: anywhere;
  }
  th[scope='row'] {
    text-align: start;
  }
  tbody tr:hover th[scope='row'],
  tbody tr:hover td {
    background: var(--vq-soft);
  }
  dl {
    display: grid;
    grid-template-columns: minmax(7rem, 14rem) minmax(0, 1fr);
    margin: 0;
  }
  dl > div {
    display: grid;
    grid-template-columns: subgrid;
    grid-column: 1 / -1;
  }
  dt,
  dd {
    margin: 0;
    padding: 0.75rem 0;
    border-block-end: 1px solid var(--vq-line);
    overflow-wrap: anywhere;
  }
  dt {
    color: var(--vq-muted);
    padding-inline-end: 1rem;
  }

  @container vq (max-width: 30rem) {
    .view-head {
      align-items: flex-start;
    }
    .view-head .actions {
      justify-content: flex-start;
    }
    dl {
      grid-template-columns: minmax(0, 1fr);
    }
    dl > div {
      grid-template-columns: minmax(0, 1fr);
    }
    dt {
      border-block-end: 0;
      padding-block-end: 0;
    }
  }

  @keyframes vq-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    :where(button, .row, select, input, textarea) {
      transition:
        background-color 120ms ease,
        border-color 120ms ease;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      scroll-behavior: auto !important;
    }
  }
  @media (forced-colors: active) {
    :focus-visible {
      outline-color: Highlight;
    }
    .row {
      border-inline-start-color: Canvas;
    }
    .row[aria-current='true'] {
      border-inline-start-color: Highlight;
      border-inline-start-width: 6px;
      padding-inline-start: calc(1rem - 6px);
    }
    .badge,
    .notice,
    .error,
    .panel,
    .detail,
    .queue,
    button {
      border-color: CanvasText;
    }
    .error,
    .notice {
      border-inline-start-width: 6px;
    }
    :where(button, input, select, textarea):disabled,
    [aria-disabled='true'] {
      opacity: 1;
      color: GrayText;
      border-color: GrayText;
    }
    button.primary,
    button.danger {
      border: 2px solid ButtonText;
    }
  }
`;

export const dialogCss: string = `
  dialog {
    inline-size: min(32rem, calc(100vw - 2rem));
    max-block-size: calc(100dvh - 2rem);
    margin: auto;
    padding: 0;
    overflow: auto;
    background: var(--vq-panel);
    color: var(--vq-ink);
    border: 1px solid var(--vq-line-strong);
    border-radius: calc(var(--vq-radius) + 0.5rem);
    box-shadow: 0 1.5rem 3rem -1rem rgb(10 13 16 / 45%);
  }
  /* A neutral scrim, not a theme token: the backdrop is not guaranteed to inherit custom properties. */
  dialog::backdrop {
    background: rgb(10 13 16 / 58%);
  }
  .dialog-body {
    display: grid;
    gap: 0.75rem;
    padding: clamp(1.25rem, 5vw, 1.75rem);
  }
  .dialog-body :is(h2, h3) {
    font-size: 1.5rem;
  }
  .dialog-body .actions {
    margin-block-start: 0.75rem;
  }
  @media (max-width: 30rem) {
    .dialog-body .actions {
      flex-direction: column-reverse;
      align-items: stretch;
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    dialog[open] {
      animation: vq-rise 160ms ease-out;
    }
    @keyframes vq-rise {
      from {
        opacity: 0;
        transform: translateY(0.5rem);
      }
    }
  }
  @media (forced-colors: active) {
    dialog {
      border-color: CanvasText;
    }
  }
`;

let sheet: CSSStyleSheet | undefined;

/** A fresh adoption list, backed by one shared sheet. No DOM is needed during server imports. */
export function sharedStyles(): CSSStyleSheet[] {
  if (typeof CSSStyleSheet === 'undefined' || !CSSStyleSheet.prototype.replaceSync) return [];
  if (!sheet) {
    const styles = new CSSStyleSheet();
    styles.replaceSync(sharedCss);
    sheet = styles;
  }
  return [sheet];
}
