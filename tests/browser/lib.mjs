/*
 * Bantuan untuk tes browser: menyalakan server Mathfia di port acak, membuka Chrome tanpa layar (headless),
 * dan mengendalikannya lewat Chrome DevTools Protocol. Tanpa library tambahan, hanya Node 22 ke atas
 * (memakai WebSocket dan fetch bawaan).
 *
 * Variabel lingkungan:
 *   CHROME_PATH   lokasi Chrome atau Edge kalau tidak ketemu otomatis
 *   SHOT_DIR      folder hasil foto layar (bawaan tests/browser/out, tidak ikut git)
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function until(fn, ms = 8000, step = 100) {
  const t0 = Date.now();
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(step); }
}

function freePort() {
  return new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
}

export function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const c = [];
  if (process.platform === 'win32') {
    for (const base of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) {
      if (!base) continue;
      c.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    }
  } else if (process.platform === 'darwin') {
    c.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
  } else {
    for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
      const r = spawnSync('which', [n], { encoding: 'utf8' });
      if (r.status === 0 && r.stdout.trim()) c.push(r.stdout.trim());
    }
  }
  const hit = c.find((p) => existsSync(p));
  if (!hit) throw new Error('Chrome tidak ketemu. Atur CHROME_PATH ke chrome.exe atau msedge.exe.');
  return hit;
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else { try { child.kill('SIGKILL'); } catch (e) { /* sudah mati */ } }
}

/** Nyalakan server + Chrome. opts.env = variabel lingkungan tambahan untuk server. */
export async function boot(opts = {}) {
  const SP = await freePort(), PORT = await freePort();
  const S = process.env.SHOT_DIR || path.join(HERE, 'out');
  mkdirSync(S, { recursive: true });
  const env = { ...process.env, PORT: String(SP) };
  for (const k of ['HOST', 'RENDER', 'TRUST_PROXY', 'FEEDBACK_WEBHOOK_URL', 'FEEDBACK_FILE', 'DEV_PAGE']) delete env[k];
  // The 3 second delays (before round 1, before the accusation) are off by default in tests, so they do not wait.
  // A test of the delays passes opts.env = { READY_MS: '3000', LOCK_MS: '3000' } and opts.delays = true.
  env.READY_MS = '0'; env.LOCK_MS = '0';
  Object.assign(env, opts.env || {});
  const srv = spawn(process.execPath, ['index.js'], { cwd: path.join(ROOT, 'server'), env, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${SP}/healthz`); if (r.ok) break; } catch (e) { /* belum siap */ } await sleep(100); }
  const prof = mkdtempSync(path.join(tmpdir(), 'mathfia-chrome-'));
  const flags = ['--headless=new', '--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof];
  if (process.env.CI || process.platform === 'linux') flags.push('--no-sandbox');
  const chrome = spawn(findChrome(), [...flags, 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { /* belum siap */ } await sleep(200); }

  const tabs = [];
  async function openTab(url, w = 1000, h = 1000, mobile = false, dpr = 1, opts = {}) {
    // Chrome's debug port can drop a request on a busy CI machine ("fetch failed"). Try a few times before giving up.
    let info = null;
    for (let tryN = 0; tryN < 4 && !info; tryN++) {
      try { info = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json(); }
      catch (e) { if (tryN === 3) throw e; await sleep(500 * (tryN + 1)); }
    }
    const ws = new WebSocket(info.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const pend = new Map(); const errors = [], csp = [];
    ws.addEventListener('message', (m) => {
      const d = JSON.parse(m.data);
      if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
      else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
      else if (d.method === 'Log.entryAdded' && /Content Security Policy/i.test(d.params.entry.text || '')) csp.push(d.params.entry.text);
    });
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: !!mobile });
    // The game now starts in English. Most tests check Indonesian text, so every new page starts with g24_lang = id
    // unless the test chose a language itself. A test of the real default passes defaultLang = true.
    if (!opts.defaultLang) await send('Page.addScriptToEvaluateOnNewDocument', { source: `try{if(!localStorage.getItem('g24_lang'))localStorage.setItem('g24_lang','id')}catch(e){}` });
    // Solo delays are off in tests too, unless the test asks for them (opts.delays).
    if (!opts.delays) await send('Page.addScriptToEvaluateOnNewDocument', { source: `globalThis.G24 = globalThis.G24 || {}; globalThis.G24.DELAYS = { lock: 0 };` });
    await send('Page.reload');
    const tab = {
      errors, csp,
      async ev(expr) {
        const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
        if (r.result.exceptionDetails) throw new Error('eval: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text) + ' <- ' + expr.slice(0, 90));
        return r.result.result.value;
      },
      wait(expr, ms) { return until(() => tab.ev(expr).catch(() => false), ms); },
      click(sel) { return tab.ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e||e.disabled)return false;e.click();return true})()`); },
      text(sel) { return tab.ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});return e?e.textContent:null})()`); },
      type(sel, v) { return tab.ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`); },
      async shot(name) { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(S, name + '.png'), Buffer.from(r.result.data, 'base64')); },
      visible(id) { return tab.ev(`!document.getElementById(${JSON.stringify(id)}).classList.contains('hidden')`); },
      async ready() {
        const r = await until(() => tab.ev(`document.readyState==='complete' && !!document.getElementById('menu')`).catch(() => false), 10000, 200);
        if (!r) throw new Error('halaman tidak siap');
        await sleep(300);
      },
      close() { try { ws.close(); } catch (e) { /* sudah tutup */ } }
    };
    await tab.ready();
    tabs.push(tab);
    return tab;
  }

  const handle = {
    SP, PORT, S, srv, chrome, openTab, BASE: `http://127.0.0.1:${SP}/`,
    kill() {
      tabs.forEach((t) => t.close());
      killTree(chrome); killTree(srv);
      try { rmSync(prof, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { /* Chrome masih menutup */ }
    }
  };
  // Pastikan proses anak ikut mati walau tes berhenti mendadak.
  process.on('exit', () => { killTree(chrome); killTree(srv); });
  return handle;
}

// --- helpers for the room settings sheet
export const OPEN_RS = `(function(){var o=document.getElementById('overlay');if(o.classList.contains('hidden'))document.getElementById('openRoomSet').click();return true})()`;
export const CLOSE_RS = `(function(){var c=document.querySelector('#sheet [data-close]');if(c)c.click();return true})()`;
export const RS_SET = (k, v) => `(function(){var o=document.getElementById('overlay');if(o.classList.contains('hidden'))document.getElementById('openRoomSet').click();document.querySelector('#sheet [data-set="${k}"][data-val="${v}"]').click();return true})()`;

