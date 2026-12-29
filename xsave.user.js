// ==UserScript==
// @name         xsave
// @namespace    https://github.com/13c37/xsave
// @version      1.8.13
// @description  download x (twitter) photos, videos and gifs in original quality · old and new layout
// @author       13c37
// @license      MIT
// @homepageURL  https://github.com/13c37/xsave
// @supportURL   https://github.com/13c37/xsave/issues
// @downloadURL  https://raw.githubusercontent.com/13c37/xsave/main/xsave.user.js
// @updateURL    https://raw.githubusercontent.com/13c37/xsave/main/xsave.user.js
// @match        https://x.com/*
// @match        https://twitter.com/*
// @exclude      https://x.com/i/flow/*
// @grant        GM_download
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @sandbox      JavaScript
// @inject-into  page
// @run-at       document-start
// @noframes
// ==/UserScript==

// built from src/ in github.com/13c37/xtweaks by build.js, edit the sources there

(() => {
  'use strict';

  const APP = { name: 'xsave', single: true,
    icon: 'M13 3v8.59l3.3-3.3 1.4 1.42-5.7 5.7-5.7-5.7 1.4-1.42 3.3 3.3V3zM5 15v3c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3h2v3a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-3z' };

  // ── core: modules, settings, settings panel, toast ─────────────────────────
  // APP (written by build.js) says which script this is: xtweaks with every module, or a single script with one.
  // every tweak is a module (src/modules/*.js) that registers itself with defineModule().
  // the core loads each module's settings, starts the switched-on ones (each on its own, so one
  // broken module can't take the others down) and builds one settings panel for all of them.

  // a second copy (installed twice, or in two managers) would run every tweak twice
  // (a flag on the page's window: at document-start there is no <html> element yet)
  if (unsafeWindow[`${APP.name}Loaded`]) return;
  unsafeWindow[`${APP.name}Loaded`] = true;

  const LOG = `[${APP.name}]`;
  const IMAGE_PAGE = location.hostname === 'pbs.twimg.com';

  /**
   * @typedef {object} Module
   * @property {string} id         storage key and css prefix (`xsave-<id>-…`), never renamed
   * @property {string} name       switch label in the panel
   * @property {string} [hint]     one line under the switch
   * @property {object} defaults   the module's settings
   * @property {Array} fields      [[section, [[key, label, control, hint?]]]]; control: 'switch' | 'text' | 'text:<placeholder>' | [[value, text]]
   * @property {(settings: object) => void} [load]   fixes stored values after loading (e.g. a removed preset)
   * @property {(key: string, value: any) => any} [clean]  cleans a form value before it is saved
   * @property {(inputs: object) => void} [sync]     enables / disables fields that depend on others
   * @property {(key: string, input: HTMLElement) => HTMLElement | void} [helper]  extra controls under a field's row
   * @property {(settings: object) => ({ refresh?: () => void, spots?: () => Spot[] } | void)} start  runs once, if
   *   switched on; without refresh, changed settings apply after reloading x. spots: see watchSpots()
   * @property {() => boolean} [startsOff]  asked once, before a switch is stored for it: true switches the tweak off (a
   *   setting that became a tweak of its own keeps the user's choice)
   * @property {boolean} [imagePages]  also runs on photo pages (pbs.twimg.com/media/…)
   */
  /**
   * something a module must find on x's pages to work
   * @typedef {[message: string, place: string, found: () => boolean | null]} Spot  place: selector of what has the spot in it;
   *   found: null when this page can't tell
   */
  /** @type {Module[]} */
  const MODULES = [];
  const defineModule = (mod) => MODULES.push(mod);

  const enabled = GM_getValue('modules', {});
  const isOn = (mod) => APP.single || enabled[mod.id] !== false; // a single script has no module switch
  // single scripts keep the key they had before they were built from here: users' settings live under it
  const storageKey = (mod) => (APP.single ? 'settings' : mod.id);
  const store = {};
  const running = {};

  function h(tag, props, ...children) {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children.filter(Boolean));
    return el;
  }

  function isDark() {
    const theme = document.documentElement.dataset.theme;
    if (theme) return theme !== 'light';
    const [r, g, b] = (getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [255, 255, 255]).map(Number);
    return r + g + b < 384;
  }

  let toastTimer;
  function toast(text) {
    let el = document.querySelector('.xsave-toast');
    if (!el) document.body.append((el = h('div', { className: 'xsave-toast', role: 'status' })));
    el.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), 2500);
  }

  function startModules() {
    for (const mod of MODULES) {
      store[mod.id] = { ...mod.defaults, ...GM_getValue(storageKey(mod), {}) };
      if (IMAGE_PAGE && !mod.imagePages) continue;
      try {
        if (!APP.single && enabled[mod.id] === undefined && mod.startsOff?.()) {
          enabled[mod.id] = false;
          GM_setValue('modules', { ...enabled });
        }
        mod.load?.(store[mod.id]);
        if (isOn(mod)) running[mod.id] = mod.start(store[mod.id]) || {};
      } catch (err) {
        console.error(LOG, `${mod.id} failed to start`, err);
      }
    }
  }

  // ── self-check ──────────────────────────────────────────────────────────
  // x changes its pages without notice, and a module that no longer finds its spot just does nothing. so every few seconds
  // the core looks for each module's spots and writes one line to the console when one is missing although its places are
  // there. only on the home feed and on post pages: other pages have posts without photos, buttons or rows of their own.
  // it only reads the page: nothing is sent, and the line holds nothing about the posts.
  function watchSpots() {
    const PAGES = /^\/(?:home|\w{1,20}\/status\/\d+)\/?$/;
    const EVERY = 5000; // ms
    const PLACES = 3; // so many places without the spot on the page …
    const TIMES = 3; // … on so many looks in a row: a page still loading is not a changed page
    const misses = new Map();
    const settled = new Set(); // found or reported: done until the next page load
    setInterval(() => {
      if (document.hidden) return;
      for (const mod of MODULES) {
        for (const [message, place, found] of running[mod.id]?.spots?.() || []) {
          const key = `${mod.id}: ${message}`;
          if (settled.has(key)) continue;
          const there = PAGES.test(location.pathname) && document.querySelectorAll(place).length >= PLACES ? found() : null;
          if (there === null) misses.delete(key);
          else if (there) settled.add(key);
          else {
            misses.set(key, (misses.get(key) || 0) + 1);
            if (misses.get(key) < TIMES) continue;
            settled.add(key);
            const layout = document.getElementById('react-root') ? 'old' : 'new';
            console.warn(LOG, `${GM_info.script.version}: ${key} (${layout} layout). x may have changed its page`);
          }
        }
      }
    }, EVERY);
  }

  // ── settings panel ───────────────────────────────────────────────────────
  // shared with the author's standalone userscripts (xembed, xsave, twOpenOriginalImage): opening one settings
  // panel closes the others. the name is a contract between all of them.
  const PANEL_EVENT = '13c37:settings-open';
  let announcing = false;

  function openSettings() {
    if (document.querySelector('.xsave-overlay')) return;
    announcing = true;
    document.dispatchEvent(new CustomEvent(PANEL_EVENT));
    announcing = false;

    /** inputs[module id] = { '': module switch, [key]: field } */
    const inputs = {};
    const control = (id, key, kind) => {
      const input = kind === 'switch' ? h('input', { type: 'checkbox', role: 'switch', className: 'xsave-switch' })
        : typeof kind === 'string' ? h('input', { type: 'text', spellcheck: false, placeholder: kind.slice(5) })
        : h('select', {}, ...kind.map(([value, text]) => h('option', { value, textContent: text })));
      input.dataset.key = key ? `${id}.${key}` : id;
      (inputs[id] ||= {})[key] = input;
      return input;
    };
    const row = (input, label, hint, className = 'xsave-row') =>
      h('label', { className }, h('span', { textContent: label }, hint && h('small', { textContent: hint })), input);
    const section = (mod) => h('section', { className: 'xsave-module' },
      !APP.single && row(control(mod.id, '', 'switch'), mod.name, mod.hint, 'xsave-row xsave-head'),
      ...mod.fields.map(([title, rows]) => h('div', { className: 'xsave-fields' },
        h('h3', { textContent: title }),
        ...rows.map(([key, label, kind, hint]) => {
          const input = control(mod.id, key, kind);
          const more = mod.helper?.(key, input);
          return more ? h('div', { className: 'xsave-field' }, row(input, label, hint), more) : row(input, label, hint);
        }))));

    const value = (input) => (input.type === 'checkbox' ? input.checked : input.value);
    const sync = () => {
      for (const mod of MODULES) {
        const { '': on = { checked: true }, ...fields } = inputs[mod.id];
        for (const input of Object.values(fields)) input.disabled = !on.checked;
        if (on.checked) mod.sync?.(fields);
      }
    };
    const fill = (values, modules) => {
      for (const mod of MODULES) {
        for (const [key, input] of Object.entries(inputs[mod.id])) {
          input[input.type === 'checkbox' ? 'checked' : 'value'] = key ? values(mod)[key] : modules(mod);
          if (input.type === 'text') input.dispatchEvent(new Event('input'));
        }
      }
      sync();
    };
    // changes save as they are made (switches act at once, see docs/settings-panel.md); a reload hint waits for close
    const onAtOpen = Object.fromEntries(MODULES.map((mod) => [mod.id, isOn(mod)]));
    let apply = false;
    const applied = (mod) => {
      if (running[mod.id]?.refresh) running[mod.id].refresh();
      else if (running[mod.id]) apply = true;
    };
    // another tab may have saved since this page loaded: take its values over first, or the next change here would undo them
    Object.assign(enabled, GM_getValue('modules', {}));
    for (const mod of MODULES) {
      const settings = store[mod.id];
      const before = JSON.stringify(settings);
      Object.assign(settings, mod.defaults, GM_getValue(storageKey(mod), {}));
      mod.load?.(settings);
      if (JSON.stringify(settings) !== before) applied(mod);
    }
    let filling = true;
    const save = () => {
      if (filling) return;
      for (const mod of MODULES) {
        const { '': on, ...fields } = inputs[mod.id];
        const settings = store[mod.id];
        const before = JSON.stringify(settings);
        for (const [key, input] of Object.entries(fields)) settings[key] = mod.clean ? mod.clean(key, value(input)) : value(input);
        if (on) enabled[mod.id] = on.checked;
        if (JSON.stringify(settings) === before) continue;
        GM_setValue(storageKey(mod), { ...settings });
        applied(mod);
      }
      if (!APP.single) GM_setValue('modules', { ...enabled });
    };
    const close = () => {
      overlay.remove();
      theme.disconnect();
      clearTimeout(resetTimer);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener(PANEL_EVENT, onOtherPanel);
      if (MODULES.some((mod) => isOn(mod) !== onAtOpen[mod.id])) toast('Reload x to switch tweaks on or off');
      else if (apply) toast('Reload x to apply the changes');
    };
    const onOtherPanel = () => announcing || close();
    // keep tab inside the dialog
    const trapTab = (e) => {
      const all = [...panel.querySelectorAll('a[href], button, input, select')].filter((el) => !el.disabled && el.offsetParent);
      const first = all[0];
      const last = all[all.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === panel)) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && at === last) (e.preventDefault(), first.focus());
    };
    const onKey = (e) => {
      e.stopPropagation(); // x's shortcuts must not run behind the dialog
      if (e.key === 'Escape') close();
      else if (e.key === 'Tab') trapTab(e);
    };
    // reset applies at once, so it asks twice
    let resetTimer;
    const resetLabel = 'reset to defaults';
    const reset = h('button', { type: 'button', textContent: resetLabel, className: 'xsave-link xsave-reset', onclick: () => {
      if (reset.textContent === resetLabel) {
        reset.textContent = 'click again to reset';
        resetTimer = setTimeout(() => (reset.textContent = resetLabel), 3000);
        return;
      }
      clearTimeout(resetTimer);
      reset.textContent = resetLabel;
      filling = true;
      fill((mod) => mod.defaults, () => true);
      filling = false;
      save();
    } });
    const link = (href, textContent, title) => h('a', { href, textContent, title, target: '_blank', rel: 'noopener' });

    const panel = h('div', { className: `xsave-panel${isDark() ? ' xsave-dark' : ''}`, role: 'dialog', ariaModal: 'true', tabIndex: -1 },
      h('header', {},
        h('h2', { id: 'xsave-title' }, link(`https://github.com/13c37/${APP.name}`, APP.name, `${APP.name} on github`),
          h('span', { className: 'xsave-version', textContent: `v${GM_info.script.version}` })),
        h('button', { type: 'button', className: 'xsave-x', ariaLabel: 'close', title: 'close', onclick: close })),
      h('main', {}, ...MODULES.map(section)),
      h('footer', {},
        reset,
        h('span', { className: 'xsave-by' }, 'maintained by ', link('https://github.com/13c37', '13c37', '13c37 on github'))));
    panel.setAttribute('aria-labelledby', 'xsave-title');
    const overlay = h('div', { className: 'xsave-overlay', onclick: (e) => { if (e.target === overlay) close(); } }, panel);
    // follow x's theme while the panel is open: new x sets <html data-theme>, old x the body background
    const theme = new MutationObserver(() => panel.classList.toggle('xsave-dark', isDark()));
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    theme.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    overlay.addEventListener('change', () => (sync(), save()));
    overlay.addEventListener('input', save);
    fill((mod) => store[mod.id], isOn);
    filling = false;
    document.addEventListener('keydown', onKey, true);
    document.addEventListener(PANEL_EVENT, onOtherPanel);
    document.body.append(overlay);
    panel.focus();
  }

  // ── settings entry in x's More menu ──────────────────────────────────────
  // one "Scripts" row above "Settings and privacy" for all of the author's x scripts (docs/x-ui-rules.md, rule 10): a
  // copy of x's settings row, so it looks like x's own. a click closes x's menu and asks every script for its row
  // (13c37:settings-menu); each one that runs adds a button that opens its panel. one script: its panel opens at once.
  // the attribute names and the event are a contract between all of them; whichever script comes first adds the entry.
  // the same block is in every script.
  function navSettings(name, icon, open) {
    const EVENT = '13c37:settings-menu', ENTRY = 'data-13c37-settings', MENU = 'data-13c37-menu';
    // x's own icon-code
    const CODE = 'm10.85 10.5-3.11 3.42-1.48-1.34 1.89-2.08-1.89-2.08 1.48-1.34zM14.1 2.5q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.9q-.02-1.65.06-2.7c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q1.06-.07 2.71-.06zm-4.2 2c-1.14 0-1.93 0-2.55.05-.6.05-.95.14-1.21.28a3 3 0 0 0-1.31 1.3 3 3 0 0 0-.28 1.22c-.05.62-.05 1.41-.05 2.55v4.2c0 1.14 0 1.93.05 2.55.05.6.14.95.28 1.21a3 3 0 0 0 1.3 1.31c.27.14.62.23 1.22.28.62.05 1.41.05 2.55.05h4.2c1.14 0 1.93 0 2.55-.05.6-.05.95-.14 1.21-.28a3 3 0 0 0 1.31-1.3c.14-.27.23-.62.28-1.22.05-.62.05-1.41.05-2.55V9.9c0-1.14 0-1.93-.05-2.55a3 3 0 0 0-.28-1.21 3 3 0 0 0-1.3-1.31 3 3 0 0 0-1.22-.28c-.62-.05-1.41-.05-2.55-.05z';
    // x-web's own menu values; the fallbacks are the old layout's look.
    // the nav rule hides the entry older versions of the scripts still add there
    const CSS = `
      nav [${ENTRY}] { display: none !important; }
      [${ENTRY}] { cursor: pointer; }
      [${ENTRY}]:hover, [${ENTRY}]:focus-visible { outline: 0; background-color: var(--x-hover-subtle, rgba(127, 127, 127, .15)); }
      .x13-list { --bg: #fff; --fg: #0f1419; --glow: rgba(101, 119, 134, .2) 0 0 15px, rgba(101, 119, 134, .15) 0 0 3px 1px;
        position: fixed; z-index: 2147483646; box-sizing: border-box; min-width: 180px; padding: 4px; border: .5px solid var(--x-border-normal, transparent);
        border-radius: calc(16px * var(--x-radius-m, 1)); background: var(--x-bg-modal, var(--bg)); color: var(--x-fg-primary, var(--fg)); box-shadow: var(--x-shadow-lg, var(--glow));
        font: 500 calc(15px * var(--x-font-scale, 1))/calc(20px * var(--x-font-scale, 1)) var(--x-font-sans, TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif); }
      .x13-list.x13-dark { --bg: #000; --fg: #e7e9ea; --glow: rgba(255, 255, 255, .2) 0 0 15px, rgba(255, 255, 255, .15) 0 0 3px 1px; }
      .x13-list button { display: flex; align-items: center; gap: 12px; width: 100%; margin: 0; padding: 10px 12px; border: 0; border-radius: calc(16px * var(--x-radius-m, 1));
        background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
      .x13-list button:hover, .x13-list button:focus-visible { outline: 0; background: var(--x-hover-subtle, rgba(127, 127, 127, .15)); }
      .x13-list svg, .x13-list button:not(:has(svg))::before { content: ""; flex: none; width: 20px; height: 20px; }`;

    const dark = () => {
      const theme = document.documentElement.dataset.theme;
      if (theme) return theme !== 'light';
      const [r, g, b] = (getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [255, 255, 255]).map(Number);
      return r + g + b < 384;
    };
    const stop = (e) => (e.preventDefault(), e.stopPropagation());
    const draw = (svg, d) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill-rule', 'evenodd');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'currentColor');
      svg.setAttribute('aria-hidden', 'true');
      svg.replaceChildren(path);
      return svg;
    };

    // x's menu fades out and hands the focus back to More: once it's gone, return it to what we opened
    const keepFocus = (menu) => {
      const ours = document.activeElement;
      if (ours === document.body || menu.contains(ours)) return;
      const gone = new MutationObserver(() => {
        if (menu.isConnected) return;
        gone.disconnect();
        requestAnimationFrame(() => ours.isConnected && !ours.closest('body > *').contains(document.activeElement) && ours.focus());
      });
      gone.observe(document.body, { childList: true, subtree: true });
    };

    const openList = (box) => {
      document.querySelector(`[${MENU}]`)?.remove();
      const list = document.createElement('div');
      list.className = `x13-list${dark() ? ' x13-dark' : ''}`;
      list.setAttribute('role', 'menu');
      list.setAttribute('aria-label', 'Scripts');
      list.setAttribute(MENU, '');
      document.body.append(list);
      // every script of the set adds its row now
      document.dispatchEvent(new CustomEvent(EVENT));
      const rows = [...list.children].sort((a, b) => a.textContent.localeCompare(b.textContent));
      if (rows.length < 2) {
        list.remove();
        return rows[0]?.click();
      }
      list.append(...rows);
      // where x's menu was, growing up from the same corner
      list.style.left = `${box.left}px`;
      list.style.bottom = `${innerHeight - box.bottom}px`;
      const close = (e) => {
        if (e.type === 'pointerdown' && list.contains(e.target)) return;
        if (e.type === 'keydown') {
          const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
          if (step) return stop(e), rows.at((rows.indexOf(document.activeElement) + step) % rows.length).focus();
          if (e.key !== 'Escape') return;
        }
        list.remove();
      };
      const off = new MutationObserver(() => {
        if (list.isConnected) return;
        off.disconnect();
        document.removeEventListener('pointerdown', close, true);
        document.removeEventListener('keydown', close, true);
        window.removeEventListener('resize', close);
      });
      off.observe(document.body, { childList: true });
      document.addEventListener('pointerdown', close, true);
      document.addEventListener('keydown', close, true);
      window.addEventListener('resize', close);
      rows[0].focus();
    };

    const addEntry = () => {
      const settings = document.querySelector('[role="menu"] a[role="menuitem"][href="/settings"]');
      const menu = settings?.closest('[role="menu"]');
      if (!menu || menu.querySelector(`[${ENTRY}]`)) return;
      // x-web wraps every row in a div of its own, the old layout doesn't
      const wrapped = settings.parentElement.children.length === 1;
      const row = wrapped ? settings.parentElement : settings;
      const copy = row.cloneNode(true);
      const entry = wrapped ? copy.firstElementChild : copy;
      for (const el of [copy, ...copy.querySelectorAll('*')]) for (const attr of ['id', 'data-testid', 'href']) el.removeAttribute(attr);
      entry.setAttribute(ENTRY, '');
      // x's hover style wants it; x sets it itself on its own rows
      entry.setAttribute('data-highlighted', '');
      entry.tabIndex = -1;
      entry.title = 'settings of the 13c37 scripts';
      // x's own svg element with another path inside, so its size and colour stay x's
      const svg = entry.querySelector('svg');
      if (svg) (svg.removeAttribute('data-icon'), draw(svg, CODE));
      // the label: the last element with text and no children ("Settings and privacy", in any language)
      const label = [...entry.querySelectorAll('*')].filter((el) => !el.children.length && el.textContent.trim()).pop();
      if (label) label.textContent = 'Scripts';

      const go = (e) => {
        stop(e);
        const box = menu.getBoundingClientRect();
        menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
        openList(box);
        keepFocus(menu);
      };
      entry.addEventListener('click', go);
      // x's arrow keys only know x's rows: step onto and off ours here, leave the rest to x
      menu.addEventListener('keydown', (e) => {
        if (!entry.isConnected) return;
        const at = document.activeElement;
        if (at === entry && (e.key === 'Enter' || e.key === ' ')) return go(e);
        const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        const rows = [...menu.querySelectorAll('[role="menuitem"]')].filter((el) => el.offsetHeight);
        const next = step && rows.includes(at) && rows[rows.indexOf(at) + step];
        if (next && (at === entry || next === entry)) (stop(e), next.focus());
      }, true);
      row.before(copy);
    };

    // this script's row in the list
    document.addEventListener(EVENT, () => {
      const list = document.querySelector(`[${MENU}]`);
      if (!list) return;
      const row = document.createElement('button');
      row.type = 'button';
      row.setAttribute('role', 'menuitem');
      row.append(draw(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), icon), name);
      row.onclick = () => (list.remove(), open());
      list.append(row);
    });
    // x builds its menu on every open: add the entry whenever it's missing
    let queued = false;
    const check = () => {
      queued = false;
      addEntry();
    };
    // the script starts before the page has a body
    const watch = () => {
      if (!document.querySelector('style[data-x13-list]')) {
        const style = document.createElement('style');
        style.setAttribute('data-x13-list', '');
        style.textContent = CSS;
        document.head.append(style);
      }
      new MutationObserver(() => queued || ((queued = true), requestAnimationFrame(check))).observe(document.body, { childList: true, subtree: true });
      check();
    };
    if (document.body) watch();
    else document.addEventListener('DOMContentLoaded', watch, { once: true });
  }

  const CORE_CSS = `
    .xsave-toast { position: fixed; left: 50%; bottom: 32px; transform: translateX(-50%); z-index: 2147483647; pointer-events: none;
      padding: 12px 16px; border-radius: 4px; background: var(--x-fg-brand, rgb(29, 155, 240)); color: #fff;
      font: 15px/20px var(--x-font-sans, TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif);
      box-shadow: rgba(101, 119, 134, .2) 0 0 15px, rgba(101, 119, 134, .15) 0 0 3px 1px; animation: xsave-in .15s ease-out; }
    @keyframes xsave-in { from { opacity: 0; transform: translate(-50%, 8px); } }
    .xsave-overlay { position: fixed; inset: 0; z-index: 2147483647; display: grid; place-items: center; background: rgba(91, 112, 131, .4);
      font: 15px/1.35 var(--x-font-sans, TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif); }
    .xsave-panel { color-scheme: light; --bg: #fff; --fg: #0f1419; --muted: #536471; --line: #cfd9de; --accent: var(--x-fg-brand, #1d9bf0);
      position: relative; inset: auto; display: block; margin: 0; padding: 0; border: 0;
      box-sizing: border-box; width: min(600px, calc(100vw - 32px)); max-height: calc(100vh - 32px); max-height: calc(100dvh - 32px);
      overflow: auto; overscroll-behavior: contain; outline: none;
      background: var(--bg); color: var(--fg); border-radius: 16px; box-shadow: 0 8px 28px rgba(0, 0, 0, .25); }
    .xsave-panel.xsave-dark { color-scheme: dark; --bg: #000; --fg: #e7e9ea; --muted: #71767b; --line: #333639; box-shadow: 0 0 0 1px #333639, 0 8px 28px rgba(0, 0, 0, .5); }
    .xsave-panel * { box-sizing: border-box; font: inherit; color: inherit; }
    /* solid bars: nothing see-through (docs/settings-panel.md) */
    .xsave-panel header, .xsave-panel footer { position: sticky; z-index: 1; display: flex; align-items: center; gap: 12px; background: var(--bg); }
    .xsave-panel header { top: 0; height: 53px; padding: 0 12px 0 20px; border-bottom: 1px solid var(--line); }
    .xsave-panel footer { bottom: 0; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; padding: 12px 20px;
      border-top: 1px solid var(--line); color: var(--muted); font-size: 13px; }
    .xsave-panel h2 { display: flex; align-items: baseline; gap: 8px; min-width: 0; margin: 0 auto 0 0; }
    .xsave-panel h2 a { font-size: 17px; font-weight: 700; text-decoration: none; white-space: nowrap; }
    .xsave-panel h2 a:hover, .xsave-by a:hover { text-decoration: underline; }
    .xsave-version { color: var(--muted); font-size: 13px; }
    .xsave-panel .xsave-by a { color: inherit; text-decoration: none; }
    .xsave-panel main { padding: 0 20px; }
    .xsave-module { padding: 8px 0 12px; }
    .xsave-module + .xsave-module { border-top: 1px solid var(--line); }
    .xsave-head > span { font-size: 17px; font-weight: 800; }
    .xsave-head small { font-weight: 400; }
    .xsave-panel h3 { margin: 10px 0 2px; color: var(--muted); font-size: 13px; font-weight: 700; }
    /* a single script's sections have no module name above them */
    .xsave-module:not(:has(> .xsave-head)) h3 { margin: 14px 0 4px; color: inherit; font-size: 17px; font-weight: 800; }
    .xsave-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 44px; padding: 8px 0; cursor: pointer; }
    .xsave-row:has(:disabled) { opacity: .5; cursor: default; }
    .xsave-fields:not(:has(:enabled)) h3 { opacity: .5; }
    .xsave-row small { display: block; color: var(--muted); font-size: 13px; }
    .xsave-row input[type="text"], .xsave-row select { flex: none; width: 230px; padding: 8px 10px; border: 1px solid var(--line);
      border-radius: 6px; background: var(--bg); outline: none; }
    .xsave-row input[type="text"]:focus, .xsave-row select:focus { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
    .xsave-switch { appearance: none; flex: none; position: relative; width: 44px; height: 24px; margin: 0; border-radius: 12px;
      background: var(--line); cursor: pointer; transition: background-color .2s; }
    .xsave-switch::before { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%;
      background: #fff; transition: transform .2s; }
    .xsave-switch:checked { background: var(--accent); }
    .xsave-switch:checked::before { transform: translateX(20px); }
    .xsave-panel button, .xsave-link { border: 0; background: none; cursor: pointer; text-decoration: none; }
    .xsave-link { color: var(--muted) !important; font-size: 14px; }
    .xsave-link:hover { text-decoration: underline; }
    .xsave-help { padding: 0 0 8px; }
    .xsave-field:has(:disabled) .xsave-help { opacity: .5; pointer-events: none; }
    .xsave-example { margin-bottom: 8px; color: var(--muted); font-size: 13px; overflow-wrap: anywhere; }
    .xsave-tokens { display: flex; flex-wrap: wrap; gap: 6px; }
    .xsave-panel .xsave-token { padding: 3px 10px; border: 1px solid var(--line); border-radius: 9999px; color: var(--fg); font-size: 13px; }
    .xsave-panel .xsave-token:hover { border-color: var(--accent); color: var(--accent); }
    .xsave-panel footer .xsave-reset { padding: 0; color: #f4212e !important; font-size: 13px; }
    .xsave-panel :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    /* round icon button, the cross drawn in css: no svg markup for x's trusted types */
    .xsave-panel .xsave-x { position: relative; flex: none; width: 36px; height: 36px; border-radius: 50%; transition: background-color .2s; }
    .xsave-panel .xsave-x:hover { background: color-mix(in srgb, var(--fg) 10%, transparent); }
    .xsave-x::before, .xsave-x::after { content: ""; position: absolute; top: 17px; left: 9px; width: 18px; height: 2px; border-radius: 1px;
      background: var(--fg); transform: rotate(45deg); }
    .xsave-x::after { transform: rotate(-45deg); }
    /* small screens: fill the screen, stack text fields and selects under their label */
    @media (max-width: 600px) {
      .xsave-overlay { place-items: stretch; }
      .xsave-panel { width: 100vw; max-height: none; height: 100vh; height: 100dvh; border-radius: 0; }
      .xsave-row:has(input[type="text"], select) { flex-direction: column; align-items: stretch; gap: 8px; }
      .xsave-row input[type="text"], .xsave-row select { width: 100%; }
    }
    @media (prefers-reduced-motion: reduce) { .xsave-panel *, .xsave-panel *::before { transition: none !important; } }
  `;

  // ── save: a download button on every post with media ───────────────────────
  // also built into the single script xsave (github.com/13c37/xsave), whose docs/how-it-works.md explains it.
  // in sync with xsave 1.8.13
  defineModule((() => {
    const DEFAULTS = { filename: '{user}-{id}-{n}', quoted: true, gifFormat: 'gif', gifFps: 'auto' };
    /** the file name parts, as buttons under the file name field */
    const TOKENS = [
      ['user', 'user', "the poster's handle"],
      ['id', 'id', "the post's number"],
      ['n', 'n', 'number of the media in the post: 1, 2, 3 …'],
      ['date', 'date', 'post date, yyyy-mm-dd'],
      ['type', 'type', 'photo, video or gif'],
      ['filename', 'filename', "x's own name of the media file"],
      ['/', '/ folder', 'everything before it becomes a subfolder'],
    ];
    /** a real post, for the example under the file name field */
    const SAMPLE = ['1866169380556706099', 'nasa', 1, 'photo', 'https://pbs.twimg.com/media/GeUH7xXWsAAx3Qz?format=jpg&name=orig', 'jpg'];

    return {
      id: 'save',
      name: 'download button',
      hint: 'one button per post with media: original photos, best videos, gifs as .gif',
      defaults: DEFAULTS,
      fields: [
        ['downloads', [
          ['filename', 'file name', 'text:{user}-{id}-{n}', 'click a part below to add it'],
          ['quoted', 'include media of quoted posts', 'switch'],
        ]],
        ['gifs', [
          ['gifFormat', 'save gifs as', [['gif', '.gif (converted)'], ['mp4', '.mp4 (original file)']]],
          ['gifFps', 'gif frame rate', [['auto', 'auto (fits the clip)'], [10, '10 fps (smaller)'], [15, '15 fps'], [25, '25 fps (smoother)']]],
        ]],
      ],
      // empty text falls back to the default, frame rates are stored as numbers
      clean(key, value) {
        if (typeof value !== 'string') return value;
        value = value.trim();
        return value === '' ? DEFAULTS[key] : key === 'gifFps' && /^\d+$/.test(value) ? Number(value) : value;
      },
      // live example of the file name, and one button per part that adds it where the cursor is
      helper(key, input) {
        if (key !== 'filename') return;
        const example = h('div', { className: 'xsave-example' });
        input.addEventListener('input', () => {
          const [id, user, n, type, url, ext] = SAMPLE;
          example.textContent = `→ ${fileName(input.value.trim() || DEFAULTS.filename, id, user, n, type, url)}.${ext}`;
        });
        const add = (token) => {
          input.focus();
          input.setRangeText(token, input.selectionStart, input.selectionEnd, 'end');
          input.dispatchEvent(new Event('input', { bubbles: true }));
        };
        const parts = TOKENS.map(([token, textContent, title]) => h('button', {
          type: 'button', className: 'xsave-token', textContent, title, onclick: () => add(token === '/' ? '/' : `{${token}}`),
        }));
        return h('div', { className: 'xsave-help' }, example, h('div', { className: 'xsave-tokens' }, ...parts));
      },
      start,
    };

    /** file name (may contain folders) from a template */
    function fileName(template, id, user, n, type, url) {
      const date = new Date(Number(BigInt(id) >> 22n) + 1288834974657).toISOString().slice(0, 10);
      const filename = url ? new URL(url).pathname.split('/').pop().replace(/\.\w+$/, '') : '';
      const tokens = { user, id, n, date, type, filename };
      return String(template) // older versions stored a name of digits as a number
        .replace(/\{(\w+)\}/g, (m, key) => tokens[key] ?? m)
        .split(/[/\\]/)
        .map((part) => part.replace(/[:*?"<>|\x00-\x1f]/g, '_').trim())
        .filter((part) => part && part !== '.' && part !== '..')
        .join('/') || `${user}-${id}-${n}`;
    }

    function start(settings) {
      // the standalone xsave in the same browser: the first one to run adds the buttons, the other stays inactive
      const page = unsafeWindow;
      if (!APP.single && page.xsaveLoaded) return console.info(LOG, 'save: the standalone xsave is running, download buttons stay off here');
      page.xsaveLoaded = true;

      // ── media store ──────────────────────────────────────────────────────────
      /** tweet id → { user, items: [{ type, url, ext }] } */
      const media = new Map();
      /** tweet id → quoted tweet id */
      const quotes = new Map();

      function toItem(m) {
        if (m?.type === 'photo' && m.media_url_https) {
          const u = new URL(m.media_url_https);
          const ext = u.searchParams.get('format') || u.pathname.split('.').pop();
          return { type: 'photo', ext, url: `${u.origin}${u.pathname.replace(/\.\w+$/, '')}?format=${ext}&name=orig` };
        }
        const best = (m?.video_info?.variants || [])
          .filter((v) => v.content_type === 'video/mp4' || /\.mp4(\?|$)/.test(v.url))
          .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
        if (!best) return null;
        return { type: m.type === 'animated_gif' ? 'gif' : 'video', ext: 'mp4', url: best.url };
      }

      function quotedId(t) {
        if (t.legacy?.quoted_status_id_str) return t.legacy.quoted_status_id_str;
        for (const key in t) {
          if (!key.startsWith('quoted')) continue;
          const q = t[key]?.result ?? t[key];
          const id = (q?.tweet ?? q)?.rest_id;
          if (id) return id;
        }
      }

      /** media key in a thumbnail / photo url (video poster, img src, media_url_https) */
      const mediaKey = (url) => /\/(?:amplify_video_thumb|ext_tw_video_thumb|tweet_video_thumb|media)\/([\w-]+)/.exec(url || '')?.[1];

      /** media key → post id, so a share row outside any article (immersive feed) finds its post from the media it shows */
      const keys = new Map();
      function addKeys(id, list) {
        for (const m of list) {
          const key = mediaKey(m?.media_url_https);
          if (key) keys.set(key, id);
        }
      }

      function addTweet(t) {
        const user = t.core?.user_results?.result;
        const raw = t.media_entities2 ?? t.legacy?.extended_entities?.media ?? [];
        addKeys(t.rest_id, raw);
        const items = raw.map(toItem).filter(Boolean);
        if (items.length) media.set(t.rest_id, { user: user?.core?.screen_name ?? user?.legacy?.screen_name, items });
        const q = quotedId(t);
        if (q) quotes.set(t.rest_id, q);
      }

      function walk(o) {
        if (!o || typeof o !== 'object') return;
        if (o.__typename === 'Tweet' && o.rest_id) addTweet(o);
        for (const key in o) walk(o[key]);
      }

      function ingest(body) {
        try {
          walk(typeof body === 'string' ? JSON.parse(body) : body);
        } catch {}
        // data can arrive after the posts are drawn: relabel every post without waiting for the next dom change
        queueScan(true);
      }

      // ── network capture: graphql over fetch + xhr, plus x-web's ssr payloads ──
      const expose = (fn) => (typeof exportFunction === 'function' ? exportFunction(fn, page) : fn);
      const isGraphql = (url) => /\/graphql\/[^/]+\/\w+/.test(url);

      const pageFetch = page.fetch;
      page.fetch = expose(function (input) {
        const res = pageFetch.apply(this, arguments);
        if (isGraphql(typeof input === 'string' ? input : String(input?.url ?? input))) {
          res.then((r) => r.clone().text()).then(ingest, () => {});
        }
        return res;
      });

      const xhrOpen = page.XMLHttpRequest.prototype.open;
      page.XMLHttpRequest.prototype.open = expose(function (method, url) {
        if (isGraphql(String(url))) {
          this.addEventListener('load', () => ingest(this.responseType === 'json' ? this.response : this.responseText));
        }
        return xhrOpen.apply(this, arguments);
      });

      // x-web streams graphql results into inline scripts as kind:"Result.Ok",value:"<json string>" and removes them
      function ingestSsr(script) {
        if (script.src || !script.textContent.includes('Result.Ok')) return;
        for (const [, literal] of script.textContent.matchAll(/kind:"Result\.Ok",value:"((?:[^"\\]|\\.)*)"/g)) {
          try {
            ingest(JSON.parse(`"${literal.replace(/\\x([\da-f]{2})/gi, '\\u00$1').replace(/\\'/g, "'")}"`));
          } catch {}
        }
      }

      const fileNameOf = (...args) => fileName(settings.filename, ...args);

      // ── gif encoder (median-cut quantizer + lzw), built on the first gif download ──
      let gifEncoder;
      function createGifEncoder() {
        const codes = new Int32Array(1 << 20);
        const stamps = new Int32Array(1 << 20);
        let generation = 0;

        function quantize(rgba) {
          const n = rgba.length >> 2;
          const bins = new Uint16Array(n);
          const hist = new Uint32Array(32768);
          for (let i = 0, j = 0; i < n; i++, j += 4) {
            bins[i] = ((rgba[j] >> 3) << 10) | ((rgba[j + 1] >> 3) << 5) | (rgba[j + 2] >> 3);
            hist[bins[i]]++;
          }
          const channel = (c, ch) => (c >> (10 - ch * 5)) & 31;
          const box = (colors) => {
            let count = 0, widest = 0, axis = 0;
            for (let ch = 0; ch < 3; ch++) {
              let lo = 31, hi = 0;
              for (const c of colors) {
                const v = channel(c, ch);
                if (v < lo) lo = v;
                if (v > hi) hi = v;
              }
              if (hi - lo > widest) [widest, axis] = [hi - lo, ch];
            }
            for (const c of colors) count += hist[c];
            return { colors, axis, score: colors.length > 1 ? count * (widest + 1) : 0 };
          };
          const used = [];
          for (let c = 0; c < 32768; c++) if (hist[c]) used.push(c);
          const boxes = [box(used)];
          while (boxes.length < 256) {
            const i = boxes.reduce((best, b, k) => (b.score > boxes[best].score ? k : best), 0);
            const { colors, axis, score } = boxes[i];
            if (!score) break;
            colors.sort((a, b) => channel(a, axis) - channel(b, axis));
            let half = 0, total = 0, cut = 1;
            for (const c of colors) total += hist[c];
            while (cut < colors.length - 1 && (half += hist[colors[cut - 1]]) < total / 2) cut++;
            boxes.splice(i, 1, box(colors.slice(0, cut)), box(colors.slice(cut)));
          }
          const palette = new Uint8Array(768);
          const lut = new Uint8Array(32768);
          boxes.forEach(({ colors }, k) => {
            let r = 0, g = 0, b = 0, w = 0;
            for (const c of colors) {
              const h = hist[c];
              r += channel(c, 0) * h;
              g += channel(c, 1) * h;
              b += channel(c, 2) * h;
              w += h;
              lut[c] = k;
            }
            palette.set([r, g, b].map((v) => Math.round((v / w) * 255 / 31)), k * 3);
          });
          return { palette, indices: bins.map((c) => lut[c]) };
        }

        function lzw(px) {
          const raw = new Uint8Array(px.length * 2 + 16);
          let pos = 0, acc = 0, bits = 0, size = 9, next = 258;
          const emit = (code) => {
            acc |= code << bits;
            for (bits += size; bits >= 8; bits -= 8, acc >>>= 8) raw[pos++] = acc & 255;
            if (size < 12 && next > (1 << size) - 1) size++;
          };
          emit(256);
          generation++;
          let prefix = px[0];
          for (let i = 1; i < px.length; i++) {
            const key = (prefix << 8) | px[i];
            if (stamps[key] === generation) {
              prefix = codes[key];
              continue;
            }
            emit(prefix);
            if (next < 4096) {
              codes[key] = next++;
              stamps[key] = generation;
            } else {
              emit(256);
              generation++;
              size = 9;
              next = 258;
            }
            prefix = px[i];
          }
          emit(prefix);
          emit(257);
          if (bits) raw[pos++] = acc & 255;
          const out = new Uint8Array(1 + pos + Math.ceil(pos / 255) + 1);
          let o = 0;
          out[o++] = 8;
          for (let i = 0; i < pos; i += 255) {
            const chunk = raw.subarray(i, Math.min(i + 255, pos));
            out[o++] = chunk.length;
            out.set(chunk, o);
            o += chunk.length;
          }
          out[o++] = 0;
          return out.subarray(0, o);
        }

        return function encode(width, height) {
          const u16 = (v) => [v & 255, (v >> 8) & 255];
          const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
          const parts = [
            Uint8Array.from([...ascii('GIF89a'), ...u16(width), ...u16(height), 0, 0, 0]),
            Uint8Array.from([0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0]),
          ];
          return {
            frame(rgba, delayCs) {
              const { palette, indices } = quantize(rgba);
              parts.push(
                Uint8Array.from([0x21, 0xf9, 4, 0, ...u16(delayCs), 0, 0, 0x2c, 0, 0, 0, 0, ...u16(width), ...u16(height), 0x87]),
                palette,
                lzw(indices),
              );
            },
            finish: () => new Blob([...parts, Uint8Array.of(0x3b)], { type: 'image/gif' }),
          };
        };
      }

      const once = (el, event) =>
        new Promise((resolve, reject) => {
          el.addEventListener(event, resolve, { once: true });
          el.addEventListener('error', () => reject(el.error || new Error(`${event} failed`)), { once: true });
        });

      /** native frame rate from the mp4's mdhd timescale and stts sample durations, if readable */
      function mp4Fps(buf) {
        const bytes = new Uint8Array(buf);
        const view = new DataView(buf);
        const find = (type, from = 0) => {
          for (let i = from; i < bytes.length - 4; i++) {
            if (bytes[i] === type.charCodeAt(0) && String.fromCharCode(...bytes.subarray(i, i + 4)) === type) return i + 4;
          }
          return -1;
        };
        const mdhd = find('mdhd');
        const stts = mdhd < 0 ? -1 : find('stts', mdhd);
        if (stts < 0) return 0;
        const timescale = view.getUint32(mdhd + (bytes[mdhd] === 1 ? 20 : 12));
        let samples = 0, ticks = 0;
        for (let i = 0, n = view.getUint32(stts + 4); i < n; i++) {
          const count = view.getUint32(stts + 8 + i * 8);
          samples += count;
          ticks += count * view.getUint32(stts + 12 + i * 8);
        }
        const fps = ticks ? (timescale * samples) / ticks : 0;
        return fps > 0 && fps <= 120 ? fps : 0;
      }

      /** gif frame delay in 1/100 s: the clip's own rate up to 25 fps, lowered for long or large clips to keep files sane */
      function autoDelay(fps, width, height, duration) {
        const PIXEL_BUDGET = 40e6; // decoded pixels over all frames, roughly 10–25 mb of gif
        let delay = Math.max(4, Math.round(100 / (fps || 15)));
        while (delay < 10 && (duration * 100 / delay) * width * height > PIXEL_BUDGET) delay++;
        return delay;
      }

      async function mp4ToGif(url) {
        gifEncoder ??= createGifEncoder();
        const buf = await (await fetch(url)).arrayBuffer();
        const src = URL.createObjectURL(new Blob([buf], { type: 'video/mp4' }));
        try {
          const video = Object.assign(document.createElement('video'), { muted: true, preload: 'auto', src });
          await once(video, 'loadeddata');
          const { videoWidth: w, videoHeight: h, duration } = video;
          const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
          const gif = gifEncoder(w, h);
          const delayCs = settings.gifFps === 'auto' ? autoDelay(mp4Fps(buf), w, h, duration) : Math.round(100 / settings.gifFps);
          for (let t = 0; t < duration; t += delayCs / 100) {
            video.currentTime = t;
            await once(video, 'seeked');
            ctx.drawImage(video, 0, 0, w, h);
            gif.frame(ctx.getImageData(0, 0, w, h).data, delayCs);
          }
          return gif.finish();
        } finally {
          URL.revokeObjectURL(src);
        }
      }

      // ── downloads ────────────────────────────────────────────────────────────
      function saveBlob(blob, name) {
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name.split('/').pop() });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
      }

      async function saveUrl(url, name) {
        try {
          await new Promise((onload, onerror) => GM_download({ url, name, onload, onerror, ontimeout: onerror }));
        } catch (err) {
          console.warn(LOG, 'save: GM_download failed, using fetch fallback', err);
          const res = await fetch(url);
          if (!res.ok) throw new Error(`${res.status} ${url}`);
          saveBlob(await res.blob(), name);
        }
      }

      async function save({ type, url, ext, name }) {
        if (type === 'gif' && settings.gifFormat === 'gif') {
          try {
            return saveBlob(await mp4ToGif(url), `${name}.gif`);
          } catch (err) {
            console.warn(LOG, 'save: gif conversion failed, saving the mp4 instead', err);
          }
        }
        await saveUrl(url, `${name}.${ext}`);
      }

      // ── dom ──────────────────────────────────────────────────────────────────
      const STATUS = /\/(\w{1,20})\/status\/(\d+)/;
      const MEDIA_SELECTOR = 'img[src*="//pbs.twimg.com/media/"], img[src*="video_thumb/"], video';
      // old layout: data-testid; x-web: data-engagement-action (see insin/control-panel-for-twitter "xweb:" commits)
      const LIKE_SELECTOR = '[data-testid="like"], [data-testid="unlike"], [data-engagement-action="like"]';

      // every share button of a post gets the download button next to it; outside articles (media viewer, immersive feed)
      // the share row is found from share itself, not from the route
      const SHARE_SELECTOR = '[data-engagement-action="share"], [aria-label="Share post"]';

      /** the media a share row outside any article belongs to: the nearest ancestor that shows media and holds no other post's share */
      function mediaScope(el) {
        for (let n = el.parentElement, i = 0; n && i < 12; n = n.parentElement, i++) {
          if (n.querySelectorAll(SHARE_SELECTOR).length > 1) return null;
          if (n.querySelector(MEDIA_SELECTOR)) return n;
        }
        return null;
      }

      /**
       * status ids in an article (own, links, quotes) → author handle seen in the dom; without an article, the post whose
       * media the share row's scope shows, else the post in the url
       */
      function tweetIds(article, scope) {
        const ids = new Map();
        const add = (href) => {
          const m = STATUS.exec(href || '');
          if (m && !ids.has(m[2])) ids.set(m[2], m[1]);
        };
        if (article) {
          add(article.closest('[data-href]')?.getAttribute('data-href'));
          for (const a of article.querySelectorAll('a[href*="/status/"]')) add(a.getAttribute('href'));
        } else if (scope) {
          for (const el of scope.querySelectorAll(MEDIA_SELECTOR)) {
            const id = keys.get(mediaKey(el.poster || el.src));
            if (id && !ids.has(id)) ids.set(id, '');
          }
        }
        if (!ids.size) add(location.pathname);
        for (const id of ids.keys()) {
          const q = quotes.get(id);
          if (q && !ids.has(q)) ids.set(q, '');
        }
        return ids;
      }

      function actionBar(article) {
        for (const like of article.querySelectorAll(LIKE_SELECTOR)) {
          if (like.closest('article') !== article) continue;
          return like.dataset.engagementAction ? like.parentElement : like.closest('[role="group"]');
        }
      }

      const ICONS = {
        idle: [null, 'M12 3v11.5M6.5 9l5.5 5.5L17.5 9M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15'],
        loading: ['Downloading…', 'M12 3a9 9 0 1 0 9 9'],
        done: ['Downloaded', 'M5 12.5l4.5 4.5L19 7'],
        fail: ['Download failed', 'M7 7l10 10M17 7 7 17'],
      };

      function setState(btn, state) {
        const [fixed, d] = ICONS[state];
        const label = fixed ?? (btn.dataset.label || 'Download media');
        btn.dataset.state = state;
        btn.title = label;
        btn.setAttribute('aria-label', label);
        btn.querySelector('path').setAttribute('d', d);
      }

      function createButton() {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.append(document.createElementNS(ns, 'path'));
        const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'xsave-btn' });
        btn.append(svg);
        btn.addEventListener('click', onClick);
        setState(btn, 'idle');
        return btn;
      }

      function collectJobs(article, ids = tweetIds(article)) {
        const jobs = [];
        const seen = new Set();
        for (const [id, domUser] of settings.quoted ? ids : [...ids].slice(0, 1)) {
          const entry = media.get(id);
          entry?.items.forEach((item, i) => {
            if (seen.has(item.url)) return;
            seen.add(item.url);
            jobs.push({ ...item, name: fileNameOf(id, entry.user || domUser || 'x', i + 1, item.type, item.url) });
          });
        }
        return jobs;
      }

      /** "Download image", "Download 4 images + 1 video", "Download GIF as mp4", … */
      function describe(jobs) {
        if (!jobs.length) return 'Download media';
        const nouns = {
          photo: ['image', 'images'],
          video: ['video', 'videos'],
          gif: settings.gifFormat === 'gif' ? ['GIF', 'GIFs'] : ['GIF as mp4', 'GIFs as mp4'],
        };
        const counts = {};
        for (const { type } of jobs) counts[type] = (counts[type] || 0) + 1;
        if (jobs.length === 1) return `Download ${nouns[jobs[0].type][0]}`;
        return `Download ${Object.entries(counts).map(([type, n]) => `${n} ${nouns[type][n === 1 ? 0 : 1]}`).join(' + ')}`;
      }

      // buttons waiting for the native look. scan() measures them all first, then styles them: reading layout between
      // dom writes would force a fresh layout for every post
      let unstyled = [];

      /** copy icon size, hit area and colour from x's own share / bookmark icon in the same bar */
      function matchNative() {
        const looks = unstyled.map(([btn, bar]) => {
          // share's icon first: other scripts' buttons may sit in the same bar
          const icon = bar.querySelector(`:is(${SHARE_SELECTOR}) svg`) || [...bar.querySelectorAll('svg')].reverse().find((svg) => !btn.contains(svg));
          const size = icon?.getBoundingClientRect().width;
          if (!size) return null;
          const box = icon.closest('button, a, [role="button"]')?.getBoundingClientRect();
          return { size, box: box?.height > size ? box.height : 0, color: getComputedStyle(icon).color };
        });
        unstyled.forEach(([btn], i) => {
          const look = looks[i];
          if (!look) return;
          btn.style.setProperty('--xsave-size', `${look.size}px`);
          if (look.box) btn.style.setProperty('--xsave-box', `${look.box}px`);
          btn.style.setProperty('--xsave-color', look.color);
          btn.dataset.styled = '';
        });
        unstyled = [];
      }

      /** a post's media from x's own relay store on the page: the store hangs on a react provider far above the post, a post is
       * the record btoa('Tweet:' + id) and its media are linked records ({ __ref } / { __refs }) under media_entities2 */
      function fromRelay(el, id) {
        try {
          const key = el && Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
          for (let fiber = key && el[key], depth = 0; fiber && depth < 800; fiber = fiber.return, depth++) {
            const p = fiber.memoizedProps;
            const env = p && [p, p.value, p.environment, p.value?.environment].find((c) => typeof c?.getStore === 'function');
            if (!env) continue;
            const source = env.getStore().getSource();
            const link = (v, n = 0) => {
              if (!v || typeof v !== 'object' || n > 8) return v;
              if (v.__ref) return link(source.get(v.__ref), n + 1);
              if (v.__refs) return v.__refs.map((r) => link(source.get(r), n + 1));
              if (Array.isArray(v)) return v.map((x) => link(x, n + 1));
              return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, link(x, n + 1)]));
            };
            const list = link(source.get(btoa(`Tweet:${id}`))?.media_entities2);
            return Array.isArray(list) ? list : [];
          }
        } catch (err) {
          console.warn(LOG, 'save: relay store lookup failed', err);
        }
        return [];
      }

      /** fills in a post the graphql capture missed (rendered before the hook, other endpoints) from x's relay store on the page.
       * x's public embed api is no option: since 2026-12-18 it answers x's own embed widget only (xsave's docs/how-it-works.md) */
      function resolve(id, user, el) {
        const list = fromRelay(el, id);
        const found = list.map(toItem).filter(Boolean);
        if (!found.length) return;
        addKeys(id, list);
        media.set(id, { user, items: found });
      }

      /** last resort: original-size versions of the photos shown in the post */
      function domPhotos(article) {
        if (!article) return [];
        const [id, user] = tweetIds(article).entries().next().value || [];
        const urls = [...new Set([...article.querySelectorAll('img[src*="//pbs.twimg.com/media/"]')].map((img) => img.src))];
        return urls.map((src, i) => {
          const item = toItem({ type: 'photo', media_url_https: src });
          return { ...item, name: fileNameOf(id || '0', user || 'x', i + 1, 'photo', item.url) };
        });
      }

      async function onClick(e) {
        e.preventDefault();
        e.stopPropagation();
        const btn = e.currentTarget;
        if (btn.dataset.state === 'loading') return;
        const article = btn.closest('article');
        const scope = article ? null : mediaScope(btn);
        setState(btn, 'loading');
        try {
          // first, not only when nothing is there: a captured quote must not hide that the post's own media is missing
          for (const [id, user] of tweetIds(article, scope)) if (!media.has(id)) resolve(id, user, article || scope);
          let jobs = collectJobs(article, tweetIds(article, scope));
          if (!jobs.length) jobs = domPhotos(article);
          if (!jobs.length) throw new Error('no downloadable media found for this post');
          for (const job of jobs) await save(job);
          setState(btn, 'done');
        } catch (err) {
          console.error(LOG, 'save:', err);
          setState(btn, 'fail');
          setTimeout(() => btn.dataset.state === 'fail' && setState(btn, 'idle'), 3000);
        }
      }

      // a narrow row on x-web (the post beside an open photo): x gives every cell the same share of the width, so an added
      // button pushes the counts into the next icon. there the cells are as wide as their content and the icons sit closer.
      // 470 px: where x's icons, five-character counts and two added buttons stop fitting at x's own spacing
      const TIGHT = 470;
      const rows = new ResizeObserver((entries) => {
        for (const { target, contentRect } of entries) target.toggleAttribute('data-xsave-tight', contentRect.width < TIGHT);
      });

      function fitRow(bar, on) {
        if (on && bar.querySelector(':scope > [data-engagement-action]')) return rows.observe(bar);
        rows.unobserve(bar);
        bar.removeAttribute('data-xsave-tight');
      }

      /**
       * article: the post, null for a share row outside any article (media viewer, immersive feed), where the button shows
       * when the row has media and a post. the button goes right after share, before other scripts' buttons
       * (shared order: xtweaks docs/x-ui-rules.md), or at the end of the bar when it has no share
       */
      function process(article, bar = actionBar(article), share = null) {
        if (!bar) return;
        const scope = article ? null : mediaScope(bar);
        const ids = tweetIds(article, scope);
        const show = article
          ? !!article.querySelector(MEDIA_SELECTOR) || [...ids.keys()].some((id) => media.has(id))
          : !!scope && ids.size > 0;
        let btn = bar.querySelector(':scope > .xsave-btn');
        const shown = !!btn && !btn.hidden;
        if (!btn) {
          if (!show) return;
          btn = createButton();
          bar.dataset.xsave = '';
          share ||= bar.querySelector(SHARE_SELECTOR);
          const slot = share && [...bar.children].find((c) => c.contains(share));
          if (slot) slot.after(btn);
          else bar.append(btn);
        }
        if (!('styled' in btn.dataset)) unstyled.push([btn, bar]);
        // x recycles article nodes: reset the button when it now belongs to another post
        const main = ids.keys().next().value || '';
        // the label follows the captured media, which can arrive after the button
        const label = describe(collectJobs(article, ids));
        if (btn.dataset.tweet !== main || btn.dataset.label !== label) {
          if (btn.dataset.tweet !== main) btn.dataset.state = 'idle';
          btn.dataset.tweet = main;
          btn.dataset.label = label;
          if (btn.dataset.state === 'idle') setState(btn, 'idle');
        }
        btn.hidden = !show;
        if (show !== shown) fitRow(bar, show);
      }

      // x changes the page many times per second, mostly inside one post (counts, media loading): a scan visits only the
      // posts the dom changed in since the last one. new post data, another url or changed settings revisit every post
      let queued = false;
      let full = true;
      let path = '';
      const changed = new Set();
      function queueScan(all = false) {
        if (all) full = true;
        if (queued) return;
        queued = true;
        requestAnimationFrame(scan);
      }

      function changedArticles() {
        const out = new Set();
        const up = (el) => {
          for (let a = el?.closest('article'); a; a = a.parentElement?.closest('article')) out.add(a);
        };
        for (const node of changed) {
          if (!node.isConnected) continue;
          up(node);
          if (node.nodeType === 1) for (const a of node.querySelectorAll('article')) out.add(a);
        }
        changed.clear();
        return out;
      }

      function scan() {
        queued = false;
        if (location.pathname !== path) {
          path = location.pathname;
          full = true;
        }
        const articles = full ? document.querySelectorAll('article') : changedArticles();
        if (full) changed.clear();
        full = false;
        // every post with its own action bar, x-web nests posts in an outer article; quoted posts never get one
        for (const article of articles) {
          if (article.isConnected && !article.closest('[data-slot="embedded-tweet-frame"]')) process(article);
        }
        for (const share of document.querySelectorAll(SHARE_SELECTOR)) {
          if (!share.closest('article, .xsave-btn')) process(null, share.closest('[role="group"]') || share.parentElement, share);
        }
        matchNative();
      }

      new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.target.nodeName === 'SCRIPT') ingestSsr(m.target);
          for (const node of m.addedNodes) {
            if (node.nodeName === 'SCRIPT') ingestSsr(node);
            // an added element may hold whole posts; added text or a removed child changes the post it sits in
            else changed.add(node.nodeType === 1 ? node : m.target);
          }
          if (m.removedNodes.length) changed.add(m.target);
        }
        queueScan();
      }).observe(document, { childList: true, subtree: true });

      GM_addStyle(`
        .xsave-btn { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; align-self: center;
          width: var(--xsave-box, 34.75px); height: var(--xsave-box, 34.75px); border-radius: 9999px;
          color: var(--xsave-color, rgb(113, 118, 123)); cursor: pointer; flex: none; pointer-events: auto;
          transition: color .2s, background-color .2s; }
        [data-xsave-tight] > [data-engagement-action] { flex: 0 1 auto; }
        [data-xsave-tight] [data-engagement-action] > button > :first-child { padding-inline: 3px; }
        [data-xsave-tight] button[data-engagement-action="share"], [data-xsave-tight] button[data-engagement-action="share"] > :first-child { width: 30px; min-width: 0; padding-inline: 0; }
        [data-xsave-tight] > .xsave-btn { width: 26px; }
        .xsave-btn[hidden] { display: none; }
        .xsave-btn:hover, .xsave-btn:focus-visible { color: rgb(29, 155, 240); background-color: rgba(29, 155, 240, .1); }
        .xsave-btn svg { width: var(--xsave-size, 18.75px); height: var(--xsave-size, 18.75px); fill: none; stroke: currentColor;
          stroke-width: 2; stroke-linecap: butt; stroke-linejoin: miter; }
        .xsave-btn[data-state="loading"] svg { stroke-linecap: round; }
        .xsave-btn[data-state="loading"] svg { animation: xsave-spin .8s linear infinite; }
        .xsave-btn[data-state="done"] { color: rgb(0, 186, 124); }
        .xsave-btn[data-state="fail"] { color: rgb(244, 33, 46); }
        @keyframes xsave-spin { to { transform: rotate(360deg); } }
      `);

      return {
        refresh: () => queueScan(true),
        spots: () => [['no download button on posts with photos', 'article img[src*="//pbs.twimg.com/media/"]',
          () => !!document.querySelector('.xsave-btn')]],
      };
    }
  })());

  // ── start ────────────────────────────────────────────────────────────────
  GM_addStyle(CORE_CSS);
  // photo pages (pbs.twimg.com) only run the modules that work there, and have no settings
  if (!IMAGE_PAGE) {
    GM_registerMenuCommand('settings', openSettings);
    navSettings(APP.name, APP.icon, openSettings);
  }
  startModules();
  if (!IMAGE_PAGE) watchSpots();
})();
