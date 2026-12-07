// Formatting helpers shared by the UI.
import { RES_INFO, ITEMS, RARITY, CLASSES } from '../sim/data.js';
import { ic } from './icons.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const RES_ICON = { food: 'food', water: 'water', wood: 'wood', scrap: 'scrap', ammo: 'ammo', medicine: 'meds', fuel: 'fuel', parts: 'parts', blueprints: 'blueprints', rp: 'flask' };
export const resIc = (k, s = 14) => ic(RES_ICON[k] || 'crate', s, (RES_INFO[k] || { c: '#c8b8e8' }).c);
export function clock(min) { const m = ((Math.floor(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
export function dur(min) { min = Math.max(0, Math.round(min)); const h = Math.floor(min / 60), m = min % 60; return h ? `${h}h${m ? ' ' + m + 'm' : ''}` : `${m}m`; }
export const n0 = (x) => Math.floor(x + 1e-6).toLocaleString('en-US');
export function cost(st, c, o = {}) {
  if (!c) return '';
  const ks = Object.keys(c).filter((k) => c[k] > 0);
  if (!ks.length) return `<span class="cost"><span class="dim">Free</span></span>`;
  return `<span class="cost">${ks.map((k) => `<span class="${st && (st.res[k] || 0) < c[k] && !o.noCheck ? 'no' : ''}" title="${RES_INFO[k] ? RES_INFO[k].n : k}">${resIc(k, 13)}${n0(c[k])}</span>`).join('')}</span>`;
}
export function stars(n, max = 5) { return `<span class="stars">${'★'.repeat(Math.max(0, Math.min(max, n)))}<span style="opacity:.25">${'★'.repeat(Math.max(0, max - n))}</span></span>`; }
export function itemName(it) { const d = ITEMS[it.k]; return `<span class="rar${it.rar}">${esc((it.rar ? RARITY[it.rar].n + ' ' : '') + d.n)}</span>`; }
export function itemStats(it) {
  const d = ITEMS[it.k], q = RARITY[it.rar].m;
  if (d.slot === 'weapon') return `${Math.round(d.dmg * q)} dmg · ${d.rate}/s · ${Math.round(d.range / 32)}m${d.melee ? ' · silent' : d.noise <= 1 ? ' · quiet' : ''}${d.pellets ? ` · ${d.pellets} pellets` : ''}`;
  if (d.slot === 'armor') return `${Math.round(d.armor * 100 * q)}% armor · ${Math.round(d.bite * 100 * q)}% bite guard${d.spd ? ` · ${Math.round(d.spd * 100)}% speed` : ''}${d.gas ? ' · gas proof' : ''}`;
  return esc(d.d || '');
}
export const clsColor = (cls) => (CLASSES[cls] ? CLASSES[cls].c : '#9a9488');
export function bar(f, col = 'var(--amber)') { return `<div class="bar"><b style="width:${Math.max(0, Math.min(100, f * 100)).toFixed(1)}%;background:${col}"></b></div>`; }
export function hpCol(f) { return f > 0.5 ? 'var(--green)' : f > 0.25 ? '#f2c04a' : 'var(--red)'; }
