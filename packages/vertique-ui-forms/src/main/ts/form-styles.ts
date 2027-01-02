// Styles for generated forms and read-only presentations. Logical properties only, no inline styles.

const rules = `
  :host {
    display: block;
  }
  .form { overflow-wrap: anywhere }
  .form,
  .presentation {
    display: grid;
    gap: 1rem;
    min-inline-size: 0;
  }
  @media (forced-colors: active) {
    .form :is(input, button, select, textarea):focus-visible {
      outline: 3px solid CanvasText;
    }
  }
  fieldset {
    min-inline-size: 0;
    margin: 0;
    padding: 0.75rem 1rem 1rem;
    border: 1px solid var(--vq-line);
    border-radius: var(--vq-radius);
    display: grid;
    gap: 0.875rem;
  }
  fieldset.plain {
    padding: 0;
    border: 0;
  }
  legend {
    padding-inline: 0.375rem;
    font-weight: 600;
  }
  .field label,
  .label {
    font-weight: 550;
  }
  .required-mark {
    margin-inline-start: 0.25rem;
    color: var(--vq-danger);
  }
  .help {
    margin: 0;
    color: var(--vq-muted);
    font-size: 0.875rem;
  }
  .field-error {
    margin: 0;
    color: var(--vq-danger);
    font-size: 0.875rem;
    display: grid;
    gap: 0.125rem;
  }
  .field-error p {
    margin: 0;
  }
  [aria-invalid='true'] {
    border-color: var(--vq-danger);
  }
  .control {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    min-inline-size: 0;
  }
  .control > :where(input:not([type='checkbox']), select, textarea) {
    flex: 1 1 14rem;
    min-inline-size: 0;
  }
  .control > .widget {
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  .mode {
    flex: 0 1 12rem;
  }
  .rows {
    display: grid;
    gap: 0.75rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .row-item {
    display: grid;
    gap: 0.5rem;
    min-inline-size: 0;
  }
  .row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .summary {
    margin: 0;
    padding: 0.75rem 1rem;
    border: 1px solid var(--vq-danger);
    border-inline-start-width: 3px;
    border-radius: var(--vq-radius);
    background: var(--vq-danger-soft);
  }
  .summary h3 {
    margin: 0 0 0.375rem;
    font-size: 1rem;
  }
  .summary ul {
    margin: 0;
    padding-inline-start: 1.25rem;
  }
  .summary a {
    color: inherit;
  }
  .reasons {
    margin: 0.5rem 0 0;
    padding-inline-start: 1.25rem;
  }
  .text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .block {
    display: grid;
    gap: 0.5rem;
    min-inline-size: 0;
  }
  .block > h3 {
    margin: 0;
    font-size: 1rem;
  }
  .plain-list {
    margin: 0;
    padding-inline-start: 1.25rem;
  }
  .nested {
    padding-inline-start: 0.75rem;
    border-inline-start: 1px solid var(--vq-line);
  }
`

let sheet: CSSStyleSheet | undefined

/** Shared by the editor and read-only views. The caller owns the adoption list. */
export function formStyles(): CSSStyleSheet[] {
  if (typeof CSSStyleSheet === 'undefined' || !CSSStyleSheet.prototype.replaceSync) return []
  if (!sheet) {
    const styles = new CSSStyleSheet()
    styles.replaceSync(rules)
    sheet = styles
  }
  return [sheet]
}
