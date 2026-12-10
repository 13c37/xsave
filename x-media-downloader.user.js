// ==UserScript==
// @name         X Media Downloader
// @namespace    https://github.com/13c37/x-media-downloader
// @version      1.0.0
// @description  One download button per post with media on x.com: original-quality photos, highest-bitrate videos, GIFs as real .gif. Works on the old and the new x-web layout.
// @author       13c37
// @license      MIT
// @homepageURL  https://github.com/13c37/x-media-downloader
// @supportURL   https://github.com/13c37/x-media-downloader/issues
// @downloadURL  https://raw.githubusercontent.com/13c37/x-media-downloader/main/x-media-downloader.user.js
// @updateURL    https://raw.githubusercontent.com/13c37/x-media-downloader/main/x-media-downloader.user.js
// @match        https://x.com/*
// @match        https://twitter.com/*
// @exclude      https://x.com/i/flow/*
// @grant        GM_download
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        unsafeWindow
// @sandbox      JavaScript
// @inject-into  page
// @run-at       document-start
// @noframes
// ==/UserScript==

(() => {
  'use strict';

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

  function addTweet(t) {
    const user = t.core?.user_results?.result;
    const items = (t.media_entities2 ?? t.legacy?.extended_entities?.media ?? []).map(toItem).filter(Boolean);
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
  }

  // ── network capture: graphql over fetch + xhr, plus x-web's ssr payloads ──
  const page = typeof unsafeWindow === 'object' ? unsafeWindow : window;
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

  // ── settings ─────────────────────────────────────────────────────────────
  let gifAsMp4 = GM_getValue('gifAsMp4', false);
  let menuId;
  function registerMenu() {
    if (menuId !== undefined) GM_unregisterMenuCommand(menuId);
    menuId = GM_registerMenuCommand(`GIFs: save as ${gifAsMp4 ? '.mp4 (raw)' : '.gif (converted)'} – click to switch`, () => {
      gifAsMp4 = !gifAsMp4;
      GM_setValue('gifAsMp4', gifAsMp4);
      registerMenu();
    });
  }
  registerMenu();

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

  async function mp4ToGif(url) {
    gifEncoder ??= createGifEncoder();
    const src = URL.createObjectURL(await (await fetch(url)).blob());
    try {
      const video = Object.assign(document.createElement('video'), { muted: true, preload: 'auto', src });
      await once(video, 'loadeddata');
      const { videoWidth: w, videoHeight: h, duration } = video;
      const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
      const gif = gifEncoder(w, h);
      const delayCs = 7; // ~15 fps, gif delays are in 1/100 s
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
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
  }

  async function saveUrl(url, name) {
    try {
      await new Promise((onload, onerror) => GM_download({ url, name, onload, onerror, ontimeout: onerror }));
    } catch (err) {
      console.warn('[xmd] GM_download failed, using fetch fallback', err);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      saveBlob(await res.blob(), name);
    }
  }

  async function save({ type, url, ext, name }) {
    if (type === 'gif' && !gifAsMp4) {
      try {
        return saveBlob(await mp4ToGif(url), `${name}.gif`);
      } catch (err) {
        console.warn('[xmd] gif conversion failed, saving the mp4 instead', err);
      }
    }
    await saveUrl(url, `${name}.${ext}`);
  }

  // ── dom ──────────────────────────────────────────────────────────────────
  const STATUS = /\/(\w{1,20})\/status\/(\d+)/;
  const MEDIA_SELECTOR = 'img[src*="//pbs.twimg.com/media/"], img[src*="video_thumb/"], video';
  // old layout: data-testid; x-web: data-engagement-action (see insin/control-panel-for-twitter "xweb:" commits)
  const LIKE_SELECTOR = '[data-testid="like"], [data-testid="unlike"], [data-engagement-action="like"]';

  /** status ids in an article (own, links, quotes) → author handle seen in the dom */
  function tweetIds(article) {
    const ids = new Map();
    const add = (href) => {
      const m = STATUS.exec(href || '');
      if (m && !ids.has(m[2])) ids.set(m[2], m[1]);
    };
    add(article.closest('[data-href]')?.getAttribute('data-href'));
    for (const a of article.querySelectorAll('a[href*="/status/"]')) add(a.getAttribute('href'));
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
    idle: ['Download media', 'M12 4v11m-5-5 5 5 5-5M4 17v3h16v-3'],
    loading: ['Downloading…', 'M12 3a9 9 0 1 0 9 9'],
    done: ['Downloaded', 'M5 12.5l4.5 4.5L19 7'],
    fail: ['Download failed', 'M7 7l10 10M17 7 7 17'],
  };

  function setState(btn, state) {
    const [label, d] = ICONS[state];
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
    const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'xmd-btn' });
    btn.append(svg);
    btn.addEventListener('click', onClick);
    setState(btn, 'idle');
    return btn;
  }

  async function onClick(e) {
    e.preventDefault();
    e.stopPropagation();
    const btn = e.currentTarget;
    if (btn.dataset.state === 'loading') return;
    const jobs = [];
    const seen = new Set();
    for (const [id, domUser] of tweetIds(btn.closest('article'))) {
      const entry = media.get(id);
      entry?.items.forEach((item, i) => {
        if (seen.has(item.url)) return;
        seen.add(item.url);
        jobs.push({ ...item, name: `${entry.user || domUser || 'x'}-${id}-${i + 1}` });
      });
    }
    setState(btn, 'loading');
    try {
      if (!jobs.length) throw new Error('no media captured for this post yet, scroll or reload and retry');
      for (const job of jobs) await save(job);
      setState(btn, 'done');
    } catch (err) {
      console.error('[xmd]', err);
      setState(btn, 'fail');
      setTimeout(() => btn.dataset.state === 'fail' && setState(btn, 'idle'), 3000);
    }
  }

  function process(article) {
    const bar = actionBar(article);
    if (!bar) return;
    const ids = tweetIds(article);
    const show = !!article.querySelector(MEDIA_SELECTOR) || [...ids.keys()].some((id) => media.has(id));
    let btn = bar.querySelector(':scope > .xmd-btn');
    if (!btn) {
      if (!show) return;
      btn = createButton();
      bar.dataset.xmd = '';
      bar.append(btn);
    }
    // x recycles article nodes: reset the button when it now belongs to another post
    const main = ids.keys().next().value || '';
    if (btn.dataset.tweet !== main) {
      btn.dataset.tweet = main;
      setState(btn, 'idle');
    }
    btn.hidden = !show;
  }

  let queued = false;
  function scan() {
    queued = false;
    for (const article of document.querySelectorAll('article')) {
      if (!article.parentElement?.closest('article')) process(article);
    }
  }

  new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.target.nodeName === 'SCRIPT') ingestSsr(m.target);
      for (const node of m.addedNodes) if (node.nodeName === 'SCRIPT') ingestSsr(node);
    }
    if (!queued) {
      queued = true;
      requestAnimationFrame(scan);
    }
  }).observe(document, { childList: true, subtree: true });

  GM_addStyle(`
    .xmd-btn { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center;
      width: 34px; height: 34px; border-radius: 9999px; color: rgb(113, 118, 123); cursor: pointer; flex: none;
      transition: color .2s, background-color .2s; }
    .xmd-btn[hidden] { display: none; }
    .xmd-btn:hover, .xmd-btn:focus-visible { color: rgb(29, 155, 240); background-color: rgba(29, 155, 240, .1); }
    .xmd-btn svg { width: 18.75px; height: 18.75px; fill: none; stroke: currentColor; stroke-width: 2;
      stroke-linecap: round; stroke-linejoin: round; }
    .xmd-btn[data-state="loading"] svg { animation: xmd-spin .8s linear infinite; }
    .xmd-btn[data-state="done"] { color: rgb(0, 186, 124); }
    .xmd-btn[data-state="fail"] { color: rgb(244, 33, 46); }
    @keyframes xmd-spin { to { transform: rotate(360deg); } }
  `);
})();
