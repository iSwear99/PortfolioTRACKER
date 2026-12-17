// Testy výpočtů testovací verze 1.2. Pouští skutečný docs/v1.2/app.js nad malými daty,
// kde se výsledek dá spočítat z hlavy.   Spuštění: node --test tests/v12.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const cti = f => readFileSync(new URL('../docs/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const text = s => String(s).replace(/<[^>]+>/g, ' ').replace(/[\s  ]+/g, ' ').trim();

// Prohlížeč nahrazuje jen prázdná kostra; grafy si pamatují, co měly vykreslit
function prostredi(extra = {}) {
  const ids = {}, grafy = [];
  const el = () => {
    const e = { innerHTML: '', textContent: '', className: '', value: '', hidden: false, style: {}, dataset: {}, children: [], options: [{}, {}],
      classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, getAttribute: () => null, addEventListener() {}, append() {}, removeAttribute() {}, focus() {}, showModal() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ top: 0, bottom: 100, left: 0, right: 900 }), close() {}, clientWidth: 900, clientHeight: 500,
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
  const ctx = vm.createContext({ document, Chart, console, setTimeout, localStorage: { getItem: () => null, setItem() {} },
    getComputedStyle: () => ({ getPropertyValue: () => '#000' }), matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener() {}, innerWidth: 1280, innerHeight: 800, scrollY: 0, location: { hash: '' }, scrollTo() {}, ResizeObserver: class { observe() {} }, ...extra });
  ctx.window = ctx;
  return { ctx, ids, grafy };
}
const v12 = D => stranka(cti('template.html').replace('__DATA__', () => JSON.stringify(D)));
async function stranka(html) {
  const p = prostredi({ fetch: async () => ({ ok: true, text: async () => html }) });
  vm.runInContext(cti('v1.2/app.js'), p.ctx);
  for (let i = 0; i < 5; i++) await new Promise(setImmediate);
  return { nav: text(p.ids.nav.innerHTML), varovani: p.ids.fxwarn?.textContent ?? '', firmy: vm.runInContext('FIRMY', p.ctx),
    vse: Object.values(p.ids).map(e => text(`${e.innerHTML} ${e.textContent} ${e.tBodies[0].innerHTML}`)).join(' '),
    zahlavi: text(p.ids.facts.innerHTML), figs: text(p.ids.figs.innerHTML), hybatele: text(p.ids.movers.innerHTML),
    grafy: p.grafy, figsTed: () => text(p.ids.figs.innerHTML), zahlaviTed: () => text(p.ids.facts.innerHTML), rozvrh: (...a) => p.ctx.rozvrh(...a),
    pozice: text(p.ids.pos.tBodies[0].innerHTML),
    graf: async o => { vm.runInContext(`setPeriod('${o}')`, p.ctx); await new Promise(setImmediate); return p.grafy.at(-1).data.datasets[0].data.at(-1).y; } };
}

// 10 ks AAA, kurz 20 Kč: hodnota = cena × 200. Večerní běh končí až po půlnoci.
const snimek = (ts, cena, nav = cena * 200) => ({ ts, nav, mv: nav, cash: 0, px: { AAA: cena }, fx: { USD: 20, CZK: 1 }, cashccy: { CZK: 0 } });
function data(history, flows = []) {
  const h = history.at(-1), cena = h.px.AAA;
  return { history, flows, news: [], series: {}, trades: [], others: [], cash: [{ broker: 'IBKR', ccy: 'CZK', bal: 0, czk: 0 }], fx: h.fx,
    positions: [{ broker: 'IBKR', ticker: 'AAA', ccy: 'USD', qty: 10, avg: 100, price: cena, mv: h.nav, pl: 0, plpct: 0, dch: 0 }],
    meta: { nav: h.nav, mv: h.nav, cash: 0, deposits: 100000, gain: 15800, gainpct: 15.8, irr: 5, asof: h.ts, fx_src: 'x', price_note: 'x' } };
}
const TYDEN = [
  snimek('2026-12-14T19:00', 99), snimek('2026-12-15T02:00', 100),    // závěr 14. 12. = 100
  snimek('2026-12-15T19:00', 90), snimek('2026-12-16T02:00', 110),    // závěr 15. 12. = 110
  snimek('2026-12-16T19:00', 105), snimek('2026-12-17T02:00', 120),   // závěr 16. 12. = 120
  snimek('2026-12-17T15:45', 130)];                                   // dnes, burza běží

test('denní změna porovnává závěrečné ceny, ne snímky z průběhu obchodování', async () => {
  const s = await v12(data(TYDEN));
  assert.match(s.zahlavi, /Denní změna \+2 000 Kč/);
  assert.match(s.figs, /^\+2 000 Kč .*15\. 12\. 2026 až 16\. 12\. 2026/);
});
test('u denní změny je skutečný čas obou porovnávaných stavů', async () => {
  const s = await v12(data(TYDEN));
  assert.match(s.zahlavi, /stav k 17\. 12\. 02:00/);
  assert.match(s.figs, /Stav k 16\. 12\. 02:00 a 17\. 12\. 02:00/);
});
test('hybatelé za den dají dohromady denní změnu', async () => {
  assert.match((await v12(data(TYDEN))).hybatele, /Obchody, dividendy, poplatky 0 Kč Změna celkem \+2 000 Kč/);
});
test('sloupec Den u pozic vychází ze stejných závěrů jako denní změna, ne ze skriptu v1.1', async () => {
  const D = data(TYDEN); D.positions[0].dch = -777;
  const s = await v12(D);
  assert.match(s.pozice, /Celkem \+2 000/);
  assert.doesNotMatch(s.pozice, /777/);
});
test('sloupec Den počítá každý závěr kurzem téhož dne', async () => {
  const h = structuredClone(TYDEN); h[5].fx.USD = 21; h[6].fx.USD = 30;
  assert.match((await v12(data(h))).pozice, /Celkem \+3 200/);       // 10 × (120 × 21 − 110 × 20)
});
test('po nočním běhu platí právě skončený den, i když je v datech už další datum', async () => {
  assert.match((await v12(data(TYDEN.slice(0, 6)))).figs, /^\+2 000 Kč .*15\. 12\. 2026 až 16\. 12\. 2026/);
});
test('v pondělí se porovnává pátek se čtvrtkem, víkend se nepočítá', async () => {
  const s = await v12(data([snimek('2026-12-11T02:00', 100), snimek('2026-12-12T02:00', 103),
    snimek('2026-12-13T02:00', 150), snimek('2026-12-14T02:00', 160), snimek('2026-12-14T10:00', 170)]));
  assert.match(s.figs, /^\+600 Kč .*10\. 12\. 2026 až 11\. 12\. 2026/);
});
test('vklad v uzavřeném dni se do denní změny nepočítá', async () => {
  const h = [...TYDEN.slice(0, 5), snimek('2026-12-17T02:00', 120, 29000), snimek('2026-12-17T15:45', 130, 31000)];
  assert.match((await v12(data(h, [{ date: '2026-12-16', broker: 'IBKR', amt: 5000 }]))).figs, /^\+2 000 Kč/);
});
test('graf za celou dobu končí na celkovém zisku z vložených peněz', async () => {
  const h = [snimek('2022-02-28T17:00', 5), snimek('2026-12-16T02:00', 570), snimek('2026-12-17T15:45', 579)];
  const toky = [{ date: '2022-02-01', broker: 'IBKR', amt: 1000 }, { date: '2024-01-02', broker: 'IBKR', amt: 99000 }];
  assert.ok(Math.abs(await (await v12(data(h, toky))).graf('all') - 15.8) < 0.001);
});
test('denní změna v záhlaví zůstává stejná při každém zvoleném období', async () => {
  const s = await v12(data(TYDEN));
  for (const o of ['7d', '30d', 'ytd', 'all']) { await s.graf(o).catch(() => {}); assert.match(s.zahlaviTed(), /Denní změna \+2 000 Kč/, o); }
});
test('graf dne ukazuje změny mezi po sobě jdoucími závěry', async () => {
  const s = await v12(data(TYDEN));
  assert.deepEqual([...s.grafy.at(-1).data.datasets[0].data], [2000, 2000]);   // 100 → 110 → 120, vždy × 200 Kč
});
test('mapa dá každému titulu plochu podle jeho hodnoty a vyplní celý obdélník', async () => {
  const s = await v12(data(TYDEN));
  const r = s.rozvrh([{ v: 500 }, { v: 300 }, { v: 150 }, { v: 50 }], 400, 250);   // 100 000 px² na 1000
  assert.deepEqual([...r.map(x => Math.round(x.w * x.h))], [50000, 30000, 15000, 5000]);
  for (const x of r) assert.ok(x.x >= -1e-6 && x.y >= -1e-6 && x.x + x.w <= 400 + 1e-6 && x.y + x.h <= 250 + 1e-6);
  for (const [i, a] of r.entries()) for (const b of r.slice(i + 1))
    assert.ok(a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6, 'dlaždice se překrývají');
});

// Závěr dne ze svíček: svíčka má všechny čtyři ceny stejné
const sv = c => ({ AAA: Object.entries(c).map(([d, x]) => [d, x, x, x, x, 1]) });
const CENY = { '2026-12-14': 100, '2026-12-15': 110, '2026-12-16': 120 };
const POSUN = TYDEN.with(3, snimek('2026-12-16T02:00', 111)).with(5, snimek('2026-12-17T02:00', 118));
const sloupce = s => [...s.grafy.at(-1).data.datasets[0].data];

test('závěr dne bere cenu ze svíčky, ne z nočního snímku', async () => {
  const s = await v12({ ...data(POSUN), series: sv(CENY) });
  assert.match(s.figs, /^\+2 000 Kč/);
  assert.match(s.figs, /Závěrečné ceny burz, hotovost k 16\. 12\. 02:00 a 17\. 12\. 02:00/);
});
test('chybějící noční běh den nevynechá', async () => {
  const s = await v12({ ...data(TYDEN.toSpliced(3, 1)), series: sv(CENY) });
  assert.match(s.figs, /^\+2 000 Kč .*15\. 12\. 2026 až 16\. 12\. 2026/);
  assert.deepEqual(sloupce(s), [2000, 2000]);
});
test('kurz chybějícího závěru je fixing téhož dne z příštího snímku', async () => {
  const k = (ts, c, nav, usd) => ({ ...snimek(ts, c, nav), fx: { USD: usd, CZK: 1 } });
  const h = [k('2026-12-15T10:00', 90, 18000, 20), k('2026-12-16T10:00', 112, 23520, 21), k('2026-12-17T02:00', 120, 25200, 21)];
  assert.match((await v12({ ...data(h), series: sv(CENY) })).figs, /^\+2 100 Kč/);
});
test('svátek v Koreji znamená nulovou změnu, i když noční snímek už nese cenu z další seance', async () => {
  const D = { ...data(TYDEN), series: sv({ '2026-12-14': 100, '2026-12-16': 120 }) };
  D.positions[0].ccy = 'KRW'; D.history = TYDEN.map(x => ({ ...x, fx: { KRW: 20, CZK: 1 } })); D.fx = { KRW: 20, CZK: 1 };
  assert.deepEqual(sloupce(await v12(D)), [0, 4000]);
});
test('když Yahoo zatím nemá včerejší svíčku, platí noční snímek, ne předvčerejší cena', async () => {
  const s = await v12({ ...data(TYDEN), series: sv({ '2026-12-14': 100, '2026-12-16': 120 }) });
  assert.deepEqual(sloupce(s), [2000, 2000]);
});
test('když svíčky končí dřív, platí cena ze snímku', async () => {
  const s = await v12({ ...data(TYDEN), series: sv({ '2026-12-14': 100, '2026-12-15': 110 }) });
  assert.match(s.figs, /^\+2 000 Kč/);
});
test('svíčky přepočtené splitem se nepoužijí', async () => {
  const s = await v12({ ...data(TYDEN), series: sv({ '2026-12-14': 10, '2026-12-15': 11, '2026-12-16': 12 }) });
  assert.match(s.figs, /^\+2 000 Kč/);
});
test('závěr se opravuje tehdejším počtem kusů', async () => {
  const h = POSUN.map(x => x.ts < '2026-12-17T09' ? { ...x, nav: x.nav / 2 } : x);
  const D = { ...data(h), series: sv(CENY) };
  D.trades = [{ date: '2026-12-17', broker: 'IBKR', ticker: 'AAA', typ: 'Stock', ccy: 'USD', qty: 5, price: 130, mult: 1, fee: 0, rpl: 0, rplczk: 0 }];
  assert.match((await v12(D)).figs, /^\+1 000 Kč/);
});

const TYD = [snimek('2026-12-10T10:50', 90), snimek('2026-12-11T01:26', 100), snimek('2026-12-17T15:45', 130)];
test('7 dní začíná závěrem dne, ne dopoledním snímkem', async () => {
  const s = await v12(data(TYD));
  assert.equal(await s.graf('7d'), 30);
  assert.match(s.figsTed(), /^\+6 000 Kč .*10\. 12\. 2026 až 17\. 12\. 2026/);
});
test('vklad den po začátku období se ze 7denní změny odečte', async () => {
  const h = TYD.with(2, snimek('2026-12-17T15:45', 130, 31000));
  const s = await v12(data(h, [{ date: '2026-12-11', broker: 'IBKR', amt: 5000 }]));
  assert.equal(await s.graf('7d'), 30);
  assert.match(s.figsTed(), /^\+6 000 Kč/);
});
test('když období začíná o víkendu, platí páteční závěr', async () => {
  const s = await v12(data([snimek('2026-12-05T02:00', 100), snimek('2026-12-06T17:00', 104), snimek('2026-12-13T10:00', 130)]));
  await s.graf('7d');
  assert.match(s.figsTed(), /^\+6 000 Kč .*4\. 12\. 2026 až 13\. 12\. 2026/);
});
test('v1.2 přečte skutečnou stránku 1.1 a nic v ní nechybí', async () => {
  const html = cti('index.html'), s = await stranka(html);
  const D = JSON.parse(html.match(/const D = (.*);\nconst CZK/)[1]);
  assert.equal(s.nav.replace(/\D/g, ''), String(D.meta.nav));
  assert.doesNotMatch(s.vse, /NaN|undefined|Infinity/);
  assert.deepEqual(D.positions.map(p => p.ticker).filter(t => !s.firmy[t]), []);
});
test('výpadek kurzů je vidět u hodnoty portfolia', async () => {
  const D = data(TYDEN), klid = await v12(D);
  assert.equal(klid.varovani, '');
  D.meta.fx_warn = 'Kurzy ČNB se nepodařilo stáhnout, platí kurzy ECB k 14. 12. 2026.';
  assert.equal((await v12(D)).varovani, D.meta.fx_warn);
});
test('každý držený titul má v prices.json název pro news agenta', () => {
  const json = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'));
  const ceny = json('prices.json');
  assert.deepEqual(json('portfolio.json').positions.map(p => p.ticker).filter(t => !ceny[t]?.name), []);
  assert.match(ceny.NOV.name, /Novo Nordisk/);
});
test('pruhy u hybatelů neschová pravidlo pro sloupce tabulek', () => {
  const skryte = [...cti('v1.2/style.css').matchAll(/([^{}]+)\{display:none\}/g)].flatMap(m => m[1].split(',').map(s => s.trim()));
  const pruhy = cti('v1.2/app.js').match(/class="track"[^`]*?<i class="\$\{v > 0 \? '(\w+)' : '(\w+)'\}/).slice(1);
  assert.deepEqual(pruhy.filter(c => skryte.includes('.' + c)), []);
});
// Aplikace na ploše iPhonu nemá tlačítko pro obnovení stránky
async function otevrena(D) {
  const stav = { html: cti('template.html').replace('__DATA__', () => JSON.stringify(D)), spojeni: true }, udalosti = {};
  const p = prostredi({ fetch: async () => { if (!stav.spojeni) throw new Error('offline'); return { ok: true, text: async () => stav.html }; } });
  p.ctx.document.addEventListener = (u, f) => { udalosti[u] = f; };
  p.ctx.document.visibilityState = 'visible';
  vm.runInContext(cti('v1.2/app.js'), p.ctx);
  const pockej = async () => { for (let i = 0; i < 5; i++) await new Promise(setImmediate); };
  await pockej();
  return { stav, ids: p.ids, ctx: p.ctx, vrat: async () => { udalosti.visibilitychange?.(); await pockej(); }, nav: () => text(p.ids.nav.innerHTML) };
}
test('po návratu do aplikace se načtou nová data a zvolené období zůstane', async () => {
  const a = await otevrena(data(TYDEN));
  vm.runInContext("setPeriod('7d')", a.ctx);
  a.stav.html = cti('template.html').replace('__DATA__', () => JSON.stringify(data([...TYDEN, snimek('2026-12-17T19:00', 140)])));
  await a.vrat();
  assert.match(a.nav(), /^28 000/);
  assert.equal(vm.runInContext('per', a.ctx), '7d');
});
test('bez připojení zůstanou po návratu poslední data', async () => {
  const a = await otevrena(data(TYDEN)), pred = a.nav();
  a.stav.spojeni = false;
  await a.vrat();
  assert.equal(a.nav(), pred);
  assert.equal(a.ids.state.hidden, true);
});
test('ikona a nastavení pro plochu iPhonu vedou na existující soubory', () => {
  const html = cti('v1.2/index.html'), m = JSON.parse(cti('v1.2/manifest.webmanifest'));
  const soubory = [...html.matchAll(/<link rel="(?:apple-touch-icon|icon|manifest)"[^>]*href="([^"]+)"/g)].map(x => x[1]).concat(m.icons.map(i => i.src));
  assert.equal(soubory.length, 5);
  soubory.forEach(f => readFileSync(new URL('../docs/v1.2/' + f, import.meta.url)));
  assert.match(html, /apple-mobile-web-app-capable" content="yes"/);
});
