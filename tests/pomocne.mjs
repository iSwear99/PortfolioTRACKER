// Společné pomůcky testů stránek: náhražka prohlížeče a malá data, kde se výsledek dá spočítat z hlavy.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export const cti = f => readFileSync(new URL('../docs/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// Podoba, ve které verze čte data: 1.3 má vlastní soubor, starší verze čtou blok ze stránky 1.1
export const zabal = (verze, D) => verze === 'v1.3' ? JSON.stringify(D) : `const D = ${JSON.stringify(D)};\nconst CZK`;
export const text = s => String(s).replace(/<[^>]+>/g, ' ').replace(/[\s  ]+/g, ' ').trim();

// Prohlížeč nahrazuje jen prázdná kostra; grafy si pamatují, co měly vykreslit
export function prostredi(extra = {}) {
  const ids = {}, grafy = [];
  const el = () => {
    const e = { innerHTML: '', textContent: '', className: '', value: '', hidden: false, style: {}, dataset: {}, children: [], options: [{}, {}],
      classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, getAttribute: () => null, addEventListener() {}, append() {}, removeAttribute() {}, focus() {}, showModal() {}, isConnected: true, scrollIntoView() {}, getBoundingClientRect: () => ({ top: 0, bottom: 100, left: 0, right: 900 }), close() {}, clientWidth: 900, clientHeight: 500,
      querySelectorAll: () => [], closest: () => el(), appendChild() {}, insertAdjacentHTML() {}, getContext: () => ({ createLinearGradient: () => ({ addColorStop() {} }) }) };
    const deti = {};
    e.querySelector = q => deti[q] ??= el();
    Object.defineProperty(e, 'parentElement', { get: () => deti.rodic ??= el() });
    Object.defineProperty(e, 'tHead', { get: () => deti.thead ??= el() });
    Object.defineProperty(e, 'tBodies', { get: () => [deti.tbody ??= el()] });
    return e;
  };
  class Chart { constructor(_, cfg) { grafy.push(cfg); } destroy() {} static register() {} }
  const document = { getElementById: i => ids[i] ??= el(), querySelector: q => ids[q] ??= el(), querySelectorAll: () => [],
    createElement: el, addEventListener() {}, documentElement: el(), head: { append: s => setImmediate(() => s.onload?.()) } };
  const ctx = vm.createContext({ document, Chart, console, setTimeout, setInterval() {}, AbortSignal, localStorage: { getItem: () => null, setItem() {} },
    getComputedStyle: () => ({ getPropertyValue: () => '#000' }), matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener() {}, innerWidth: 1280, innerHeight: 800, scrollY: 0, location: { hash: '' }, scrollTo() {}, ResizeObserver: class { observe() {} }, ...extra });
  ctx.window = ctx;
  return { ctx, ids, grafy };
}
// 10 ks AAA, kurz 20 Kč: hodnota = cena × 200. Večerní běh končí až po půlnoci.
export const snimek = (ts, cena, nav = cena * 200) => ({ ts, nav, mv: nav, cash: 0, px: { AAA: cena }, fx: { USD: 20, CZK: 1 }, cashccy: { CZK: 0 } });
export function data(history, flows = []) {
  const h = history.at(-1), cena = h.px.AAA;
  return { history, flows, news: [], series: {}, trades: [], others: [], cash: [{ broker: 'IBKR', ccy: 'CZK', bal: 0, czk: 0 }], fx: h.fx,
    positions: [{ broker: 'IBKR', ticker: 'AAA', ccy: 'USD', qty: 10, avg: 100, price: cena, mv: h.nav, pl: 0, plpct: 0, dch: 0 }],
    meta: { nav: h.nav, mv: h.nav, cash: 0, deposits: 100000, gain: 15800, gainpct: 15.8, irr: 5, asof: h.ts, fx_src: 'x', price_note: 'x' } };
}
export const TYDEN = [
  snimek('2026-12-14T19:00', 99), snimek('2026-12-15T02:00', 100),    // závěr 14. 12. = 100
  snimek('2026-12-15T19:00', 90), snimek('2026-12-16T02:00', 110),    // závěr 15. 12. = 110
  snimek('2026-12-16T19:00', 105), snimek('2026-12-17T02:00', 120),   // závěr 16. 12. = 120
  snimek('2026-12-17T15:45', 130)];                                   // dnes, burza běží

// Závěr dne ze svíček: svíčka má všechny čtyři ceny stejné
export const sv = c => ({ AAA: Object.entries(c).map(([d, x]) => [d, x, x, x, x, 1]) });
export const TYD = [snimek('2026-12-10T10:50', 90), snimek('2026-12-11T01:26', 100), snimek('2026-12-17T15:45', 130)];
