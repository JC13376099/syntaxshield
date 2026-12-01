// SPDX-License-Identifier: GPL-3.0-or-later
// Element picker (M9) and eraser (M17). Injected on demand via scripting.executeScript into the
// active tab. UI lives in a closed shadow root; fully keyboard operable (SPEC rule 13).

import { ext } from '../platform/browser';
import { countMatches, suggestSelector } from './selector';

(() => {
  const w = window as unknown as Record<string, unknown>;
  const eraser = w.__syntaxshieldPickerEraser === true;
  const existing = w.__syntaxshieldPicker as { close: () => void } | undefined;
  existing?.close();

  const t = (k: string, s?: string | string[]) => ext.i18n.getMessage(k, s) || k;

  const host = document.createElement('syntaxshield-picker');
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'closed' });
  const css = `
    :host { all: initial; }
    .hl { position: fixed; pointer-events: none; outline: 2px solid #d1242f; background: rgba(209,36,47,.15); border-radius: 2px; }
    .panel { position: fixed; right: 16px; bottom: 16px; width: min(380px, calc(100vw - 32px)); pointer-events: auto;
      font: 14px/1.4 system-ui, sans-serif; color: #1f2328; background: #fff; border: 1px solid #8c959f; border-radius: 8px;
      box-shadow: 0 8px 24px rgba(0,0,0,.25); padding: 12px; box-sizing: border-box; }
    @media (prefers-color-scheme: dark) { .panel { color: #e6edf3; background: #161b22; border-color: #6e7681; } input { background:#0d1117; color:#e6edf3; } }
    h2 { font-size: 15px; margin: 0 0 6px; }
    p { margin: 0 0 8px; }
    label { display:block; font-weight: 600; margin: 6px 0 2px; }
    input { width: 100%; box-sizing: border-box; font: 13px ui-monospace, monospace; padding: 6px; border: 1px solid #8c959f; border-radius: 4px; }
    .row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    button { font: inherit; padding: 6px 10px; border-radius: 6px; border: 1px solid #8c959f; background: #f6f8fa; color: #1f2328; cursor: pointer; }
    button.primary { background: #0969da; border-color: #0969da; color: #fff; }
    button:focus-visible, input:focus-visible { outline: 3px solid #0969da; outline-offset: 2px; }
    .status { min-height: 1.4em; font-size: 13px; }
    [hidden] { display: none !important; }
  `;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shadow.adoptedStyleSheets = [sheet];
  } catch {
    const style = document.createElement('style');
    style.textContent = css;
    shadow.append(style);
  }

  const hl = document.createElement('div');
  hl.className = 'hl';
  hl.hidden = true;
  const panel = document.createElement('div');
  panel.className = 'panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', t(eraser ? 'pickerEraserTitle' : 'pickerTitle'));
  panel.innerHTML = `
    <h2></h2>
    <p class="hint"></p>
    <div class="editor" hidden>
      <label for="sel"></label>
      <input id="sel" type="text" spellcheck="false" autocomplete="off">
      <div class="status" role="status" aria-live="polite"></div>
      <div class="row">
        <button type="button" class="preview" aria-pressed="false"></button>
        <button type="button" class="parent"></button>
        <button type="button" class="save primary"></button>
      </div>
    </div>
    <div class="row"><button type="button" class="cancel"></button></div>`;
  const $ = <T extends Element>(s: string) => panel.querySelector(s) as T;
  $('h2').textContent = t(eraser ? 'pickerEraserTitle' : 'pickerTitle');
  $('.hint').textContent = t(eraser ? 'pickerEraserHint' : 'pickerHint');
  $('label').textContent = t('pickerSelector');
  $('.preview').textContent = t('pickerPreview');
  $('.parent').textContent = t('pickerParent');
  $('.save').textContent = t('pickerSave');
  $('.cancel').textContent = t('pickerCancel');
  shadow.append(hl, panel);
  document.documentElement.append(host);

  const input = $<HTMLInputElement>('#sel');
  const status = $<HTMLElement>('.status');
  let current: Element | null = null;
  let previewed: HTMLElement[] = [];
  let locked = false;

  const highlight = (el: Element | null) => {
    if (!el) {
      hl.hidden = true;
      return;
    }
    const r = el.getBoundingClientRect();
    Object.assign(hl.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    hl.hidden = false;
  };

  const stopPreview = () => {
    for (const el of previewed) el.style.removeProperty('display');
    previewed = [];
    $('.preview').setAttribute('aria-pressed', 'false');
  };

  const updateStatus = () => {
    const n = countMatches(input.value);
    status.textContent = n === null ? t('pickerInvalid') : t('pickerMatches', String(n));
    $<HTMLButtonElement>('.save').disabled = n === null || n === 0;
  };

  const select = (el: Element | null) => {
    if (!el || el === host) return;
    current = el;
    highlight(el);
    if (!eraser) {
      input.value = suggestSelector(el);
      $<HTMLElement>('.editor').hidden = false;
      updateStatus();
    }
  };

  const isOwn = (target: EventTarget | null) => target === host;

  const onMove = (e: MouseEvent) => {
    if (locked || isOwn(e.target)) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (el && el !== host) {
      current = el;
      highlight(el);
    }
  };

  const onClick = (e: MouseEvent) => {
    if (isOwn(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el === host) return;
    if (eraser) {
      el.remove();
      highlight(null);
      return;
    }
    locked = true;
    select(el);
    input.focus();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    // The shadow root is closed, so composedPath() from a document listener does not reveal
    // our nodes. Ask the shadow root what is focused instead (regression: Enter did not save).
    const focused = shadow.activeElement;
    if (focused === input) {
      if (e.key === 'Enter') {
        e.preventDefault();
        void save();
      }
      return;
    }
    const nav: Record<string, (el: Element) => Element | null> = {
      ArrowUp: (el) => (el.parentElement && el.parentElement !== document.documentElement ? el.parentElement : el),
      ArrowDown: (el) => el.firstElementChild ?? el,
      ArrowLeft: (el) => el.previousElementSibling ?? el,
      ArrowRight: (el) => el.nextElementSibling ?? el,
    };
    const fn = nav[e.key];
    if (fn) {
      e.preventDefault();
      current = fn(current ?? document.body);
      if (current === host) current = document.body;
      highlight(current);
      if (!eraser && locked) select(current);
      return;
    }
    if (e.key === 'Enter' && current && !(focused instanceof HTMLButtonElement)) {
      e.preventDefault();
      if (eraser) {
        const next = current.parentElement;
        current.remove();
        current = next;
        highlight(current);
      } else {
        locked = true;
        select(current);
        input.focus();
      }
    }
  };

  async function save() {
    const selector = input.value.trim();
    if (countMatches(selector) === null) {
      updateStatus();
      return;
    }
    stopPreview();
    const res = (await ext.runtime.sendMessage({ type: 'picker:save', selector })) as { ok: boolean; reason?: string };
    if (res?.ok) {
      status.textContent = t('pickerSaved');
      setTimeout(close, 600);
    } else {
      status.textContent = `${t('pickerInvalid')} ${res?.reason ?? ''}`;
    }
  }

  function close() {
    stopPreview();
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
    host.remove();
    delete w.__syntaxshieldPicker;
    delete w.__syntaxshieldPickerEraser;
  }

  input.addEventListener('input', () => {
    stopPreview();
    updateStatus();
  });
  $('.preview').addEventListener('click', () => {
    if (previewed.length) {
      stopPreview();
      return;
    }
    try {
      previewed = [...document.querySelectorAll<HTMLElement>(input.value)].filter((el) => el !== host);
    } catch {
      previewed = [];
    }
    for (const el of previewed) el.style.setProperty('display', 'none', 'important');
    $('.preview').setAttribute('aria-pressed', 'true');
  });
  $('.parent').addEventListener('click', () => {
    if (current?.parentElement && current.parentElement !== document.documentElement) select(current.parentElement);
  });
  $('.save').addEventListener('click', () => void save());
  $('.cancel').addEventListener('click', close);

  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  w.__syntaxshieldPicker = { close };

  // Keyboard users start with the element in the middle of the viewport.
  current = document.elementFromPoint(innerWidth / 2, innerHeight / 2) ?? document.body;
  if (current === host) current = document.body;
  highlight(current);
  // Focus the dialog itself so arrow keys + Enter act on the selection; Tab reaches the buttons.
  panel.tabIndex = -1;
  panel.focus();
})();
