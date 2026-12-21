import { describe, expect, it } from 'vitest';
import { dialogStyles, sharedStyles } from '../../main/ts/visual-styles.js';
import { tokenDeclarations } from '@vertique/ui-design';

const css = sharedStyles.cssText;
const dialogCss = dialogStyles.cssText;
const tokens = tokenDeclarations();

describe('shared stylesheet', () => {
  it('declares every contract token on :host with the host override path', () => {
    for (const name of ['bg', 'panel', 'ink', 'muted', 'line', 'accent', 'primary', 'danger', 'soft', 'display', 'mono', 'font', 'radius']) {
      expect(css).toContain(`--vq-${name}: var(--vq-theme-${name},`);
    }
    for (const line of tokenDeclarations().split('\n')) {
      expect(line.trim()).toMatch(/^--vq-[a-z-]+: var\(--vq-theme-[a-z-]+, .+\);$/);
    }
  });

  it('never declares a token without the override indirection', () => {
    const declarations = css.match(/--vq-[a-z-]+:\s*[^;]+;/g) ?? [];
    expect(declarations.length).toBeGreaterThan(20);
    for (const declaration of declarations) {
      expect(declaration).toMatch(/^--vq-[a-z-]+:\s*var\(--vq-theme-/);
    }
  });

  it('provides every class of the foundation contract', () => {
    for (const selector of [
      '.view',
      '.view-head',
      '.eyebrow',
      '.toolbar',
      '.actions',
      '.split',
      '.split.has-selection',
      '.queue',
      '.row',
      '.row[aria-current=\'true\']',
      '.detail',
      '.back',
      '.panel',
      '.stack',
      '.cluster',
      '.muted',
      '.mono',
      '.badge',
      '.badge.success',
      '.badge.warning',
      '.badge.danger',
      '.empty',
      '.notice',
      '.error',
      'button.primary',
      'button.danger',
      '.icon-button',
      '.quiet',
      '.sr-only',
      'table',
      'dl',
    ]) {
      expect(css, selector).toContain(selector);
    }
  });

  it('reflows by container, collapses the split and shows the back button', () => {
    expect(css).toMatch(/container:\s*vq\s*\/\s*inline-size/);
    expect(css).toMatch(/@container vq \(max-width: 46rem\)/);
    expect(css).toContain('.split:not(.has-selection) > .detail');
  });

  it('covers dark opt-in, forced colours, reduced motion and right-to-left', () => {
    expect(css).toContain('light-dark(');
    expect(css).toContain(':host([data-theme=\'dark\'])');
    expect(css).toContain('@media (forced-colors: active)');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain(':host([dir=\'rtl\']) .icon[data-flip]');
  });

  it('keeps focus and selection visible without relying on shadow or background', () => {
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--vq-focus\)/);
    expect(css).toMatch(/\.row\[aria-current='true'\]\s*\{[^}]*border-inline-start-color/);
  });

  it('uses logical properties only', () => {
    for (const source of [css, dialogCss]) {
      expect(source).not.toMatch(/(margin|padding|border)-(left|right)\b/);
      expect(source).not.toMatch(/(^|[;{\s])(left|right)\s*:/);
      expect(source).not.toMatch(/text-align:\s*(left|right)/);
      expect(source).not.toMatch(/(^|[;{\s])(min-|max-)?(width|height)\s*:/);
      expect(source).not.toMatch(/float\s*:/);
    }
  });

  it('loads nothing and styles nothing outside the policy', () => {
    for (const source of [css, dialogCss]) {
      expect(source).not.toMatch(/@import|url\(|https?:|expression\(|javascript:/i);
      expect(source).not.toMatch(/gradient/i);
      expect(source).not.toContain(':host-context');
      expect(source).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it('sets type from the font tokens, with the display face for headings', () => {
    expect(css).toMatch(/h2,\s*h3\s*\{[^}]*font-family:\s*var\(--vq-display\)/);
    expect(css).toMatch(/font:\s*400 1rem\/1\.5 var\(--vq-font\)/);
    expect(css).toContain('var(--vq-mono)');
  });

  it('names no color or font outside the token declarations', () => {
    const body = css.replace(tokens, '');
    expect(body).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(body).not.toMatch(/(?<!sans-)serif|Georgia|Iowan|Palatino|Times|ui-sans-serif|system-ui/);
    expect(body).not.toMatch(/rgba?\(/);
  });

  it('keeps text resizable: sizes in rem or em, no fixed heights on controls', () => {
    expect(css).not.toMatch(/font(-size)?:[^;]*\d(px)\b/);
    expect(css).not.toMatch(/(^|[;{\s])(min-|max-)?block-size:\s*(?!1px)\d+(\.\d+)?px/);
  });
});

describe('dialog stylesheet', () => {
  it('styles the native dialog, its backdrop and its body', () => {
    expect(dialogCss).toContain('dialog::backdrop');
    expect(dialogCss).toContain('.dialog-body');
    expect(dialogCss).toContain('@media (forced-colors: active)');
  });

  it('paints the dialog from the theme tokens so a scoped theme reaches the modal', () => {
    expect(dialogCss).toMatch(/dialog\s*\{[^}]*background:\s*var\(--vq-panel\)/);
    expect(dialogCss).toMatch(/dialog\s*\{[^}]*color:\s*var\(--vq-ink\)/);
    expect(dialogCss).toMatch(/dialog\s*\{[^}]*border:\s*1px solid var\(--vq-line-strong\)/);
    expect(dialogCss).toContain('.dialog-body :is(h2, h3)');
  });

  it('uses a neutral scrim that does not depend on inherited custom properties', () => {
    expect(dialogCss).toMatch(/dialog::backdrop\s*\{[^}]*background:\s*rgb\(10 13 16 \/ 58%\)/);
    expect(dialogCss).not.toContain('13 21 23');
    expect(dialogCss).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});
