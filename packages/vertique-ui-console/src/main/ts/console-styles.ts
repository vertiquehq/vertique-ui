import { css } from 'lit'

export const consoleStyles = css`
  :host {
    /* The rail follows the theme tokens. Hosts that want a distinct rail set the two hooks; every
       other rail colour is mixed from that pair, so the rail stays readable whatever they choose. */
    --_rail-bg: var(--vq-console-rail-bg, var(--vq-panel));
    --_rail-ink: var(--vq-console-rail-ink, var(--vq-ink));
    --_rail-muted: color-mix(in srgb, var(--_rail-ink) 74%, var(--_rail-bg));
    --_rail-line: color-mix(in srgb, var(--_rail-ink) 16%, var(--_rail-bg));
    --_rail-hover: color-mix(in srgb, var(--_rail-ink) 8%, var(--_rail-bg));
    --_rail-active: color-mix(in srgb, var(--_rail-ink) 14%, var(--_rail-bg));
    --_rail-width: 15.5rem;
    display: block;
    block-size: var(--vq-console-height, 100dvh);
    container-type: inline-size;
    container-name: console;
    background: var(--vq-bg);
    color: var(--vq-ink);
    font-family: var(--vq-font);
  }
  :host([hidden]) { display: none; }
  *, *::before, *::after { box-sizing: border-box; }

  .vh {
    position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0;
    overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
  }

  .frame {
    display: grid;
    grid-template-columns: var(--_rail-width) minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-areas: "rail top" "rail main";
    block-size: 100%;
  }
  .frame.collapsed { --_rail-width: 4.25rem; }

  .skip {
    position: absolute; inset-block-start: 0.5rem; inset-inline-start: 0.5rem; z-index: 5;
    padding: 0.5rem 0.75rem; background: var(--vq-primary); color: var(--vq-on-primary);
    border-radius: 0.375rem; transform: translateY(-200%);
  }
  .skip:focus-visible { transform: none; }

  /* Rail */
  .rail {
    grid-area: rail; display: flex; flex-direction: column; min-inline-size: 0; min-block-size: 0;
    background: var(--_rail-bg); color: var(--_rail-ink);
    border-inline-end: 1px solid var(--vq-line);
  }
  .brand {
    display: flex; align-items: center; gap: 0.7rem; padding: 1rem 1rem 0.9rem;
    border-block-end: 1px solid var(--_rail-line); min-block-size: 3.75rem;
  }
  .mark { flex: none; inline-size: 1.75rem; block-size: 1.75rem; }
  /* The brand mark is drawn from the primary token, so a themed console carries its own colour. */
  .mark .left { fill: var(--vq-primary); }
  .mark .middle { fill: color-mix(in srgb, var(--vq-primary) 55%, #000); }
  .mark .right { fill: color-mix(in srgb, var(--vq-primary) 70%, #fff); }
  .wordmark { font-family: var(--vq-display); font-size: 1.25rem; font-weight: 640; letter-spacing: -0.01em; }
  .wordmark small {
    display: block; font-family: var(--vq-font); font-weight: 400; font-size: 0.6875rem;
    letter-spacing: 0.12em; text-transform: uppercase; color: var(--_rail-muted); margin-block-start: 0.1rem;
  }
  .workspace-slot {
    padding: 0.7rem 1rem; border-block-end: 1px solid var(--_rail-line); font-size: 0.8125rem;
    color: var(--_rail-muted); min-inline-size: 0; overflow-wrap: anywhere;
  }
  .workspace-name { color: var(--_rail-ink); font-weight: 600; }

  .rail-nav { flex: 1; overflow-y: auto; padding: 0.75rem 0.6rem; min-block-size: 0; }
  .rail-nav ul { list-style: none; margin: 0; padding: 0; }
  .rail-nav h3 {
    margin: 1.1rem 0.55rem 0.35rem; font-family: var(--vq-font);
    font-size: 0.6875rem; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase;
    color: var(--_rail-muted);
  }
  .rail-nav ul + h3 { margin-block-start: 1.2rem; }
  .nav-item {
    display: flex; align-items: center; gap: 0.7rem; inline-size: 100%; min-block-size: 2.5rem;
    padding: 0.45rem 0.65rem; border: 0; border-radius: var(--vq-radius); background: transparent;
    color: var(--_rail-ink); font: inherit; font-size: 0.9375rem; text-align: start; text-decoration: none;
    cursor: pointer; position: relative;
  }
  .nav-item:hover { background: var(--_rail-hover); }
  .nav-item[aria-current='page'] { background: var(--_rail-active); font-weight: 600; }
  .nav-item[aria-current='page']::before {
    content: ''; position: absolute; inset-block: 0.55rem; inset-inline-start: -0.6rem; inline-size: 3px;
    border-radius: 0 2px 2px 0; background: var(--_rail-ink);
  }
  .nav-item svg { flex: none; inline-size: 1.15rem; block-size: 1.15rem; opacity: 0.92; }
  .nav-label { min-inline-size: 0; overflow-wrap: anywhere; }
  .rail a:focus-visible, .rail button:focus-visible {
    outline-color: var(--_rail-ink);
  }

  .rail-foot { padding: 0.6rem; border-block-start: 1px solid var(--_rail-line); display: grid; gap: 0.4rem; }
  .user {
    overflow: hidden; display: flex; align-items: center; gap: 0.65rem; padding: 0.35rem 0.4rem; min-inline-size: 0;
  }
  .avatar {
    flex: none; inline-size: 2rem; block-size: 2rem; border-radius: 50%; display: grid; place-items: center;
    background: var(--_rail-active); border: 1px solid var(--_rail-line); font-size: 0.75rem; font-weight: 600;
    letter-spacing: 0.04em;
  }
  .avatar svg { inline-size: 1rem; block-size: 1rem; }
  .user-name { font-size: 0.875rem; overflow-wrap: anywhere; min-inline-size: 0; }

  .collapsed .brand { padding-inline: 0.75rem; justify-content: center; }
  .collapsed .workspace-slot { display: none; }
  .collapsed .wordmark, .collapsed .nav-label, .collapsed .rail-nav h3,
  .collapsed .user-name, .collapsed .toggle-label {
    position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
  }
  .collapsed .nav-item { justify-content: center; padding-inline: 0; }
  .collapsed .user { justify-content: center; }

  /* Top bar */
  .top {
    position: relative; grid-area: top; display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;
    padding: 0.55rem 1.25rem; min-block-size: 3.75rem; background: var(--vq-bg);
    border-block-end: 1px solid var(--vq-line);
  }
  .icon-btn.menu-button, .icon-btn.rail-close, .scrim { display: none; }
  .crumbs { flex: 1 1 12rem; min-inline-size: 0; }
  .crumbs h1 { font: inherit; margin: 0; }
  .crumbs ol { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; list-style: none; margin: 0; padding: 0; font-size: 0.875rem; }
  .crumbs li { display: inline-flex; align-items: center; gap: 0.25rem; color: var(--vq-muted); }
  .crumbs li + li::before { content: '/'; opacity: 0.55; margin-inline-end: 0.25rem; }
  .crumbs li[aria-current='page'] { color: var(--vq-ink); font-weight: 600; }
  .top-actions { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; min-inline-size: 0; }
  .search-button {
    display: inline-flex; align-items: center; gap: 0.6rem; min-block-size: 2.5rem; padding: 0.35rem 0.7rem;
    background: transparent; color: var(--vq-muted); border: 1px solid var(--vq-line-strong);
    border-radius: 0.45rem; font: inherit; font-size: 0.875rem; cursor: pointer;
  }
  .search-button:hover { border-color: var(--vq-muted); color: var(--vq-ink); }
  .search-button svg, .icon-btn svg { inline-size: 1.1rem; block-size: 1.1rem; }
  .search-hint { min-inline-size: 7.5rem; text-align: start; }
  kbd {
    font-family: var(--vq-mono); font-size: 0.75rem; padding: 0.1rem 0.4rem;
    border: 1px solid var(--vq-line); border-radius: 0.3rem; background: var(--vq-panel);
    color: var(--vq-muted);
  }
  .icon-btn {
    display: inline-grid; place-items: center; inline-size: 2.5rem; block-size: 2.5rem; padding: 0;
    background: transparent; color: inherit; border: 1px solid var(--vq-line-strong); border-radius: 0.45rem; cursor: pointer;
  }
  .icon-btn:hover { border-color: var(--vq-muted); }

  /* Main */
  .main {
    grid-area: main; overflow: auto; min-inline-size: 0; min-block-size: 0; padding: 1.5rem 1.5rem 3rem;
    outline: none;
  }
  .main:focus-visible { outline: none; }
  .stage { min-block-size: 100%; }
  .stage[hidden] { display: none; }
  .state { max-inline-size: 36rem; padding-block: 3rem; }
  .state h2 { font-family: var(--vq-display); font-weight: 640; font-size: 1.5rem; margin: 0.25rem 0 0.5rem; }
  .state p { margin: 0 0 1rem; color: var(--vq-muted); line-height: 1.5; }
  .pulse { display: inline-block; inline-size: 0.6rem; block-size: 0.6rem; border-radius: 50%; background: var(--vq-primary); margin-inline-end: 0.5rem; animation: pulse 1.2s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.25; } }
  :host([dir='rtl']) { --_dir: -1; }
  @media (prefers-reduced-motion: reduce) {
    .rail, .scrim { transition: none !important; }
    .pulse { animation: none; }
    }

  .row-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }

  /* Overview */
  .overview { max-inline-size: 70rem; }
  .overview-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; flex-wrap: wrap; padding-block-end: 1.25rem; border-block-end: 1px solid var(--vq-line); }
  .overview-head h2 { margin: 0.2rem 0 0; font-family: var(--vq-display); font-weight: 640; font-size: 2.125rem; line-height: 1.1; letter-spacing: -0.02em; }
  .overview-head .search-button { background: var(--vq-panel); }
  .section { margin-block-start: 2.25rem; }
  .section h3 {
    display: flex; align-items: center; gap: 0.75rem; margin: 0 0 0.9rem; font-size: 0.75rem; font-weight: 600;
    letter-spacing: 0.1em; text-transform: uppercase; color: var(--vq-muted);
  }
  .section h3::after { content: ''; flex: 1; border-block-start: 1px solid var(--vq-line); }
  .small-note { font-size: 0.875rem; color: var(--vq-muted); line-height: 1.5; max-inline-size: 42rem; margin: 0; }

  /* Figures: one tile per summary, saying what the number counts and when it was read */
  .tiles { list-style: none; margin: 0; padding: 0; display: grid; gap: 1rem; grid-template-columns: repeat(auto-fill, minmax(min(100%, 14.5rem), 1fr)); }
  .tile {
    position: relative; display: flex; flex-direction: column; gap: 0.5rem; min-inline-size: 0; padding: 1rem 1.1rem 0.9rem;
    background: var(--vq-panel); border: 1px solid var(--vq-line); border-radius: 0.75rem;
  }
  .tile.linked:hover { border-color: var(--vq-line-strong); }
  .tile.linked:has(.tile-link:focus-visible) { outline: 2px solid var(--vq-focus); outline-offset: 2px; }
  .tile-top { display: flex; align-items: center; gap: 0.65rem; min-inline-size: 0; }
  .tile-icon {
    flex: none; display: grid; place-items: center; inline-size: 2rem; block-size: 2rem; border-radius: 0.5rem;
    background: var(--vq-soft); color: var(--vq-primary);
  }
  .tile-icon svg { inline-size: 1.1rem; block-size: 1.1rem; }
  .tile-link, .tile-title {
    flex: 1; min-inline-size: 0; padding: 0; border: 0; background: none; font: inherit; font-size: 0.9375rem; font-weight: 600;
    color: var(--vq-ink); text-align: start; overflow-wrap: anywhere;
  }
  .tile-link { cursor: pointer; justify-content: flex-start; }
  .tile-link::after { content: ''; position: absolute; inset: 0; border-radius: inherit; }
  .tile-link:focus-visible { outline: none; }
  .tile-refresh {
    position: relative; z-index: 1; flex: none; display: grid; place-items: center; inline-size: 2.25rem; block-size: 2.25rem; padding: 0;
    background: transparent; color: var(--vq-muted); border: 1px solid transparent; border-radius: 0.45rem; cursor: pointer;
  }
  .tile-refresh:hover { color: var(--vq-ink); border-color: var(--vq-line-strong); }
  .tile-refresh svg { inline-size: 1.05rem; block-size: 1.05rem; }
  .figure { display: flex; align-items: baseline; gap: 0.5rem; flex-wrap: wrap; margin-block-start: 0.15rem; }
  .figure strong { font-family: var(--vq-display); font-size: 2.5rem; font-weight: 640; line-height: 1; font-variant-numeric: lining-nums tabular-nums; }
  .figure span { font-size: 0.8125rem; color: var(--vq-muted); }
  .fig-loading .figure strong, .fig-unavailable .figure strong { color: var(--vq-muted); }
  .note { margin: 0; font-size: 0.8125rem; line-height: 1.4; color: var(--vq-muted); overflow-wrap: anywhere; }
  .tile-foot { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-block-start: auto; padding-block-start: 0.65rem; border-block-start: 1px solid var(--vq-line); }
  .fresh { display: inline-flex; align-items: center; gap: 0.4rem; min-inline-size: 0; font-size: 0.75rem; color: var(--vq-muted); }
  .fresh svg { flex: none; inline-size: 0.9rem; block-size: 0.9rem; }
  .tile-go { flex: none; display: inline-flex; color: var(--vq-muted); }
  .tile-go svg { inline-size: 1.05rem; block-size: 1.05rem; }
  .tile.linked:hover .tile-go { color: var(--vq-primary); }

  /* Destinations: grouped as the navigation groups them */
  .dest-groups { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fill, minmax(min(100%, 11.75rem), 1fr)); align-items: start; }
  .dest-group { padding: 0.35rem; background: var(--vq-panel); border: 1px solid var(--vq-line); border-radius: 0.75rem; }
  .dest-group h4 { margin: 0; padding: 0.6rem 0.65rem 0.3rem; font-size: 0.6875rem; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--vq-muted); }
  .dest-group ul { list-style: none; margin: 0; padding: 0; }
  .dest {
    display: flex; align-items: center; gap: 0.7rem; inline-size: 100%; min-block-size: 2.75rem; padding: 0.4rem 0.65rem;
    background: transparent; border: 0; border-radius: 0.5rem; font: inherit; font-size: 0.9375rem; color: var(--vq-ink); text-align: start; cursor: pointer;
  }
  .dest:hover { background: var(--vq-soft); }
  .dest svg:first-child { flex: none; inline-size: 1.15rem; block-size: 1.15rem; color: var(--vq-primary); }
  .dest svg:last-child { flex: none; inline-size: 1rem; block-size: 1rem; margin-inline-start: auto; color: var(--vq-muted); }
  .dest:hover svg:last-child { color: var(--vq-ink); }
  .dest-label { min-inline-size: 0; overflow-wrap: anywhere; }

  /* Saved views */
  .chips { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .chip { display: inline-flex; align-items: stretch; max-inline-size: 100%; background: var(--vq-panel); border: 1px solid var(--vq-line-strong); border-radius: 999px; overflow: hidden; }
  .chip-link, .chip-remove { display: inline-flex; align-items: center; gap: 0.5rem; min-block-size: 2.25rem; background: transparent; border: 0; font: inherit; font-size: 0.875rem; color: var(--vq-ink); cursor: pointer; }
  .chip-link { min-inline-size: 0; padding-inline: 0.85rem 0.6rem; text-align: start; overflow-wrap: anywhere; }
  .chip-link svg { flex: none; inline-size: 1rem; block-size: 1rem; color: var(--vq-primary); }
  .chip-remove { padding-inline: 0.55rem 0.7rem; color: var(--vq-muted); }
  .chip-remove svg { inline-size: 0.95rem; block-size: 0.95rem; }
  .chip-link:hover, .chip-remove:hover { background: var(--vq-soft); }
  .chip-remove:hover { color: var(--vq-ink); }

  /* Dialogs */
  dialog { color: var(--vq-ink); background: var(--vq-bg); border: 1px solid var(--vq-line); padding: 0; font-family: var(--vq-font); }
  dialog::backdrop { background: rgb(10 13 16 / 58%); }
  .palette { inline-size: min(36rem, calc(100vw - 1.5rem)); max-block-size: min(32rem, calc(100dvh - 4rem)); margin-block-start: 8vh; border-radius: 0.75rem; box-shadow: 0 24px 60px rgb(10 13 16 / 35%); overflow: hidden; }
  .palette[open] { display: flex; flex-direction: column; }
  .palette-field { display: flex; align-items: center; gap: 0.6rem; padding: 0.75rem 1rem; border-block-end: 1px solid var(--vq-line); }
  .palette-field svg { inline-size: 1.15rem; block-size: 1.15rem; flex: none; color: var(--vq-muted); }
  .palette-field input { flex: 1; min-inline-size: 0; border: 0; background: transparent; font: inherit; font-size: 1rem; color: inherit; padding: 0.3rem 0; }
  .palette-field input:focus-visible { outline: none; }
  .palette-field:focus-within { box-shadow: inset 0 -2px 0 var(--vq-focus); outline: 2px solid transparent; outline-offset: -2px; }
  .results { list-style: none; margin: 0; padding: 0.35rem; overflow-y: auto; }
  .results li {
    display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; padding: 0.6rem 0.7rem; border-radius: 0.4rem; cursor: pointer; min-block-size: 2.5rem;
  }
  .results li[aria-selected='true'] { background: var(--vq-soft); box-shadow: inset 2px 0 0 var(--vq-primary); }
  .results .opt-main { min-inline-size: 0; overflow-wrap: anywhere; }
  .results .opt-desc { display: block; font-size: 0.8125rem; color: var(--vq-muted); }
  .results .opt-kind { flex: none; font-size: 0.75rem; color: var(--vq-muted); }
  .no-results { padding: 1.25rem 1rem; margin: 0; color: var(--vq-muted); font-size: 0.9375rem; }
  .palette-foot { display: flex; gap: 1rem; flex-wrap: wrap; padding: 0.5rem 1rem; border-block-start: 1px solid var(--vq-line); font-size: 0.75rem; color: var(--vq-muted); }

  .save-dialog { inline-size: min(26rem, calc(100vw - 1.5rem)); border-radius: 0.75rem; box-shadow: 0 24px 60px rgb(10 13 16 / 35%); }
  .save-dialog form { padding: 1.25rem; display: grid; gap: 0.75rem; }
  .save-dialog h2 { margin: 0; font-family: var(--vq-display); font-weight: 640; font-size: 1.25rem; }
  .save-dialog p { margin: 0; font-size: 0.875rem; color: var(--vq-muted); line-height: 1.45; }
  .save-dialog label { font-size: 0.875rem; font-weight: 600; }
  .save-dialog input { inline-size: 100%; min-block-size: 2.5rem; padding: 0.4rem 0.6rem; border: 1px solid var(--vq-line-strong); border-radius: 0.4rem; font: inherit; background: var(--vq-panel); color: inherit; }
  .save-dialog input[aria-invalid='true'] { border-color: var(--vq-danger); }
  .field-error { color: var(--vq-danger); font-size: 0.875rem; }

  /* Narrow: one column, drawer navigation */
  @container console (max-width: 47.9375rem) {
    .frame, .frame.collapsed { grid-template-columns: minmax(0, 1fr); grid-template-areas: "top" "main"; }
    .rail {
      position: fixed; inset-block: 0; inset-inline-start: 0; z-index: 20; inline-size: min(19rem, 88vw);
      visibility: hidden; transform: translateX(calc(-100% * var(--_dir, 1))); transition: transform 0.18s ease, visibility 0s linear 0.18s;
    }
    .drawer-open .rail { visibility: visible; transform: none; transition: transform 0.18s ease; }
    .scrim { display: block; position: fixed; inset: 0; z-index: 10; background: rgb(10 13 16 / 58%); visibility: hidden; opacity: 0; transition: opacity 0.18s ease, visibility 0s linear 0.18s; }
    .drawer-open .scrim { visibility: visible; opacity: 1; transition: opacity 0.18s ease; }
    .icon-btn.rail-close { display: inline-grid; margin-inline-start: auto; color: var(--_rail-ink); border-color: var(--_rail-line); }
    .icon-btn.menu-button { display: inline-grid; }
    .collapse-toggle { display: none; }
    .top { padding-inline: 0.75rem; }
    .main { padding: 1rem 0.75rem 2rem; }
    .search-hint { min-inline-size: 0; }
    .search-label, .search-button kbd { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .overview-head h2 { font-size: 1.75rem; }
    .overview-head .row-actions, .overview-head .search-button { inline-size: 100%; }
    .overview-head .search-button kbd { position: static; inline-size: auto; block-size: auto; clip-path: none; margin-inline-start: auto; }
  }

  @media (forced-colors: active) {
    .nav-item[aria-current='page'] { outline: 2px solid CanvasText; }
    .nav-item[aria-current='page']::before { background: Highlight; }
    .results li[aria-selected='true'] { outline: 2px solid Highlight; }
    .rail, .top { border-color: CanvasText; }
  }
`
