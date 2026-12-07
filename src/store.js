// Saves (IndexedDB with a localStorage fallback), meta progress, and the GitHub-backed leaderboard.
import { serialize, deserialize, checksum } from './sim/save.js';
import { LEADERBOARD } from './config.js';

const DB = 'deadacre', OS = 'saves', KEY = 'slot', LS_SAVE = 'deadacre.save', LS_META = 'deadacre.meta', LS_SUM = 'deadacre.summary';

function openDb() {
  return new Promise((res, rej) => {
    if (!('indexedDB' in globalThis)) return rej(new Error('no idb'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(OS);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idb(mode, fn) {
  const d = await openDb();
  return new Promise((res, rej) => {
    const tx = d.transaction(OS, mode), store = tx.objectStore(OS), req = fn(store);
    tx.oncomplete = () => { d.close(); res(req && req.result); };
    tx.onerror = tx.onabort = () => { d.close(); rej(tx.error); };
  });
}

export async function saveGame(st) {
  if (st.over) return deleteSave();
  const json = serialize(st);
  const sum = { day: Math.floor(st.time / 1440) + 1, kills: st.stats.kills, people: st.workers.length + st.soldiers.length, mode: st.mode, at: Date.now(), name: st.name };
  try { await idb('readwrite', (s) => s.put(json, KEY)); localStorage.removeItem(LS_SAVE); }
  catch { try { localStorage.setItem(LS_SAVE, json); } catch { return false; } }
  try { localStorage.setItem(LS_SUM, JSON.stringify(sum)); } catch {}
  return true;
}
export async function loadGame() {
  let json = null;
  try { json = await idb('readonly', (s) => s.get(KEY)); } catch {}
  if (!json) json = localStorage.getItem(LS_SAVE);
  if (!json) return null;
  return deserialize(json);
}
export async function deleteSave() {
  try { await idb('readwrite', (s) => s.delete(KEY)); } catch {}
  localStorage.removeItem(LS_SAVE); localStorage.removeItem(LS_SUM);
}
export function saveSummary() { try { return JSON.parse(localStorage.getItem(LS_SUM)); } catch { return null; } }
export function exportSave(st) { return new Blob([serialize(st)], { type: 'application/json' }); }
export function importSave(text) { return deserialize(text); }

// ---------------------------------------------------------------- meta: legacy points, unlocked perks, settings
const META0 = { lp: 0, unlocked: [], active: [], best: { score: 0, days: 0 }, runs: 0, name: '', settings: { sfx: 0.8, music: 0.5, dayLen: 10, shake: true, plates: true, autoPause: true, tips: true }, seenHowTo: false, dailyDone: {}, tipsSeen: [] };
export function meta() {
  let m;
  try { m = JSON.parse(localStorage.getItem(LS_META)); } catch {}
  m = Object.assign(structuredClone(META0), m || {});
  m.settings = Object.assign({}, META0.settings, m.settings || {});
  return m;
}
export function saveMeta(m) { try { localStorage.setItem(LS_META, JSON.stringify(m)); } catch {} }

// ---------------------------------------------------------------- leaderboard (GitHub, keyless)
// Reading is a plain fetch of leaderboard.json from the repository. Submitting opens a pre-filled
// GitHub issue; a GitHub Action validates it and appends the entry (see .github/workflows/leaderboard.yml).
export const leaderboardReady = () => !!LEADERBOARD.repo;
export async function fetchLeaderboard() {
  const urls = [];
  if (LEADERBOARD.repo) urls.push(`https://raw.githubusercontent.com/${LEADERBOARD.repo}/${LEADERBOARD.branch}/leaderboard.json?t=${Date.now() / 60000 | 0}`);
  urls.push('leaderboard.json');
  for (const u of urls) {
    try { const r = await fetch(u, { cache: 'no-store' }); if (r.ok) { const j = await r.json(); if (Array.isArray(j.entries)) return j; } } catch {}
  }
  return { entries: [], updated: null };
}
export function scoreEntry(st, name) {
  const e = { name: (name || 'Survivor').slice(0, 24), days: st.over.days || st.stats.days, kills: st.stats.kills, score: st.over.score, seed: st.seed, mode: st.mode, daily: st.dailyKey || '', date: new Date().toISOString().slice(0, 10) };
  e.sum = checksum(e);
  return e;
}
export function submitUrl(entry) {
  const title = `score: ${entry.name} — ${entry.days} days, ${entry.score} pts`;
  const body = 'Dead Acre leaderboard entry. Do not edit the block below.\n\n```json\n' + JSON.stringify(entry) + '\n```\n';
  return `https://github.com/${LEADERBOARD.repo}/issues/new?labels=score&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}
