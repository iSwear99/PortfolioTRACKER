// Testy verze 1.3: nejdřív společné výpočty, potom samostatnost a živé ceny.
// Spuštění: node --test tests/v13.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { cti, zabal, text, prostredi, snimek, data, TYDEN, TYD, sv } from './pomocne.mjs';

globalThis.VERZE = 'v1.3';
await import('./spolecne.mjs');

const TED = Date.parse('2026-12-17T16:20:00+01:00'), sek = s => Date.parse(s + '+01:00') / 1000;
const cena = (px, cas = '2026-12-17T16:15', ccy = 'USD') => ({ px, ccy, ts: sek(cas) });
async function zive(D, ceny, { host = 'localhost', ted = TED } = {}) {
  const stav = { ceny, D, ted, dotazy: [] }, udalosti = {};
  class Cas extends Date { constructor(...a) { a.length ? super(...a) : super(stav.ted); } static now() { return stav.ted; } }
  let minuta;
  const p = prostredi({ Date: Cas, AbortSignal, location: { hash: '', hostname: host }, setInterval: f => { minuta = f; },
    fetch: async url => {
      if (!url.startsWith('http')) return { ok: true, text: async () => zabal('v1.3', stav.D) };
      stav.dotazy.push(url);
      if (!stav.ceny) throw new Error('výpadek');
      return { ok: true, json: async () => stav.ceny };
    } });
  p.ctx.document.addEventListener = (u, f) => { udalosti[u] = f; };
  p.ctx.document.visibilityState = 'visible';
  vm.runInContext(cti('v1.3/app.js'), p.ctx);
  const pockej = async () => { for (let i = 0; i < 12; i++) await new Promise(setImmediate); };
  await pockej();
  const id = i => text(p.ids[i].innerHTML || p.ids[i].textContent);
  return { stav, id, ids: p.ids, ctx: p.ctx, grafy: p.grafy, pozice: () => text(p.ids.pos.tBodies[0].innerHTML),
    obdobi: async o => { vm.runInContext(`setPeriod('${o}')`, p.ctx); await pockej(); },
    minuta: async () => { stav.ted += 60_000; await minuta(); await pockej(); },
    vrat: async () => { udalosti.visibilitychange(); await pockej(); } };
}

test('verze 1.3 nesahá mimo vlastní složku a nezná verzi 1.1', async () => {
  for (const f of ['app.js', 'index.html', 'style.css', 'manifest.webmanifest']) assert.doesNotMatch(cti('v1.3/' + f), /\.\.\/|verz[ie] 1\.1/, f);
  const adresy = [], p = prostredi({ fetch: async u => { adresy.push(u); return { ok: true, text: async () => zabal('v1.3', data(TYDEN)) }; } });
  vm.runInContext(cti('v1.3/app.js'), p.ctx);
  for (let i = 0; i < 5; i++) await new Promise(setImmediate);
  assert.deepEqual(adresy, ['data.json']);
});
test('neúplný soubor s daty ohlásí srozumitelně', async () => {
  const p = prostredi({ fetch: async () => ({ ok: true, text: async () => '{"meta": {' }) });
  vm.runInContext(cti('v1.3/app.js'), p.ctx);
  for (let i = 0; i < 5; i++) await new Promise(setImmediate);
  assert.match(p.ids.statetx.textContent, /soubor s daty je poškozený/);
});
test('když stahování dat uvázne, stránka to zkusí znovu', async () => {
  const pokusy = [], html = zabal('v1.3', data(TYDEN));
  const p = prostredi({ location: { hash: '' }, AbortSignal: { timeout: () => AbortSignal.timeout(5) },
    fetch: async (u, i) => { pokusy.push(i.cache); return { ok: true, text: () => pokusy.length > 1 ? html : new Promise((_, ne) => { const t = setTimeout(ne, 900, new Error('bez limitu')); i.signal?.addEventListener('abort', () => { clearTimeout(t); ne(i.signal.reason); }); }) }; } });
  vm.runInContext(cti('v1.3/app.js'), p.ctx);
  await new Promise(r => setTimeout(r, 60));
  assert.match(text(p.ids.nav?.innerHTML ?? ''), /^26 000 Kč/);
  assert.deepEqual(pokusy, ['no-cache', 'no-store']);
});
test('hodnota portfolia se přepočte živou cenou a uloženým kurzem', async () => {
  const s = await zive(data(TYDEN), { AAA: cena(135) });
  assert.match(s.id('nav'), /^27 000 Kč/);
  assert.match(s.id('split'), /BTC 27 000 Kč/);
  assert.match(s.id('facts'), /Celkový zisk −73 000 Kč −73,0 %/);
});
test('ukáže, o kolik se portfolio pohnulo od posledního závěru a kdy se ceny načetly', async () => {
  const s = await zive(data(TYDEN), { AAA: cena(135) });
  assert.equal(s.id('zive'), 'Živá změna +3 000 Kč +12,50 % od závěru 16. 12. ceny z 16:20');
});
test('vedle živé změny je popsané zvolené období, uzavřený den datem závěru', async () => {
  const s = await zive(data(TYDEN), { AAA: cena(135) });
  assert.equal(s.id('figst'), 'Závěr 16. 12.');
  await s.obdobi('7d');
  assert.equal(s.id('figst'), 'Za 7 dní');
  assert.match(s.id('zive'), /^Živá změna/);
});
test('u dne řídí barvu záhlaví živá změna, u delšího období jeho výsledek', async () => {
  const s = await zive(data(TYDEN), { AAA: cena(115) }), barva = () => s.ctx.document.documentElement.dataset.tone;
  assert.match(s.id('figs'), /^\+2 000 Kč/);
  assert.match(s.id('zive'), /−1 000 Kč/);
  assert.equal(barva(), 'dn');
  assert.match(s.id('mini'), /živě −1 000 Kč/);
  await s.obdobi('all');
  vm.runInContext('D.meta.gain = 5; tone()', s.ctx);
  assert.equal(barva(), 'up');
});
test('když živá změna otočí barvu záhlaví, graf se překreslí v nových barvách', async () => {
  const s = await zive(data(TYDEN), { AAA: cena(125) }), pred = s.grafy.length;
  s.stav.ceny = { AAA: cena(126) };
  await s.minuta();
  assert.equal(s.grafy.length, pred);                     // barva stejná, sloupce uzavřených dnů se nemění
  s.stav.ceny = { AAA: cena(115) };
  await s.minuta();
  assert.equal(s.grafy.length, pred + 1);
});
test('živá změna a změna za den mají stejně velké písmo', () => {
  const css = cti('v1.3/style.css'), js = cti('v1.3/app.js');
  assert.equal([...js.matchAll(/<p class="chg /g)].length, 2);
  assert.doesNotMatch(css, /#(zive|figs) \.chg[^{]*\{[^}]*font-size/);
});
test('vklad po posledním závěru není zisk', async () => {
  const D = data(TYDEN, [{ date: '2026-12-17', broker: 'IBKR', amt: 1000 }]);
  assert.match((await zive(D, { AAA: cena(135) })).id('zive'), /\+2 000 Kč/);
});
test('poslední uzavřený den se živou cenou nemění', async () => {
  const s = await zive(data(TYDEN), { AAA: cena(135) });
  assert.match(s.id('figs'), /^\+2 000 Kč .*15\. 12\. 2026 až 16\. 12\. 2026/);
  assert.match(s.pozice(), /Celkem \+2 000/);
});
test('živá cena po 22. hodině nevyrobí uzavřený den z rozehrané svíčky', async () => {
  const D = { ...data(TYDEN), series: sv({ '2026-12-14': 100, '2026-12-15': 110, '2026-12-16': 120, '2026-12-17': 130 }) };
  const s = await zive(D, { AAA: cena(135, '2026-12-17T22:00') }, { ted: Date.parse('2026-12-17T22:10:00+01:00') });
  assert.match(s.id('figs'), /15\. 12\. 2026 až 16\. 12\. 2026/);
});
test('delší období končí živou cenou a hybatelé dají dohromady stejnou změnu', async () => {
  const s = await zive(data(TYD), { AAA: cena(135) });
  await s.obdobi('7d');
  assert.equal(s.grafy.at(-1).data.datasets[0].data.at(-1).y, 35);
  assert.match(s.id('figs'), /^\+7 000 Kč/);
  assert.match(s.id('movers'), /Obchody, dividendy, poplatky 0 Kč Změna celkem \+7 000 Kč/);
});
test('u ceny je čas obchodu, u starší i datum', async () => {
  assert.match((await zive(data(TYDEN), { AAA: cena(135) })).pozice(), /135,00 USD 16:15/);
  assert.match((await zive(data(TYDEN), { AAA: cena(135, '2026-12-16T22:00') })).pozice(), /135,00 USD 16\. 12\. 22:00/);
});
test('když služba neodpovídá, platí uložené ceny a stránka to řekne', async () => {
  const s = await zive(data(TYDEN), null);
  assert.match(s.id('nav'), /^26 000 Kč/);
  assert.equal(s.id('zive'), 'Živá změna Živé ceny nejsou dostupné, platí uložené z 17. 12. 15:45.');
});
test('než služba poprvé odpoví, je vidět, že se ceny načítají', async () => {
  const s = await zive(data(TYDEN), new Promise(() => {}));
  assert.match(s.id('nav'), /^26 000 Kč/);
  assert.equal(s.id('zive'), 'Živá změna Načítám živé ceny…');
});
test('když služba vypadne později, zůstanou poslední živé ceny i s časem', async () => {
  const s = await zive(data(TYDEN), { AAA: cena(135) });
  s.stav.ceny = null;
  await s.minuta();
  assert.match(s.id('nav'), /^27 000 Kč/);
  assert.match(s.id('zive'), /\+3 000 Kč .*Živé ceny se nedaří obnovit, platí z 16:20\.$/);
});
test('novější uložená data mají při výpadku přednost před starší živou cenou', async () => {
  const s = await zive(data(TYDEN), { AAA: cena(135) });
  s.stav.ceny = null; s.stav.ted += 5 * 3600e3;
  s.stav.D = data([...TYDEN, snimek('2026-12-17T19:00', 140)]);
  await s.vrat();
  assert.match(s.id('nav'), /^28 000 Kč/);
  assert.match(s.id('zive'), /platí uložené z 17\. 12\. 19:00/);
});
const dva = () => {
  const D = data(TYDEN);
  D.positions.push({ ...D.positions[0], ticker: 'BBB', price: 5, mv: 1000 });
  D.meta.nav = D.meta.mv = 27000;
  return D;
};
test('titul bez živé ceny zůstane na uložené a je vidět, kolik jich chybí', async () => {
  const s = await zive(dva(), { AAA: cena(135) });
  assert.match(s.id('nav'), /^28 000 Kč/);
  assert.match(s.id('zive'), /ceny z 16:20, 1 z 2 titulů$/);
  assert.match(s.pozice(), / 5,00 USD 15:45/);
});
test('cena v jiné měně nebo mimo rozumné meze se nepoužije', async () => {
  for (const c of [cena(135, undefined, 'EUR'), cena(1300), cena(13)])
    assert.match((await zive(data(TYDEN), { AAA: c })).id('nav'), /^26 000 Kč/, JSON.stringify(c));
});
test('služba dostane jen symboly, každý jednou', async () => {
  const D = data(TYDEN); D.positions.push({ ...D.positions[0], broker: 'Patria' }, { ...D.positions[0], ticker: 'NOV', ccy: 'EUR' });
  D.fx.EUR = 25;
  assert.deepEqual((await zive(D, { AAA: cena(135) })).stav.dotazy, ['http://127.0.0.1:8787/?s=AAA,NOV.DE']);
});
test('symboly pro Yahoo jsou stejné jako ve sběru dat', async () => {
  const py = readFileSync(new URL('../scripts/update.py', import.meta.url), 'utf8').match(/^YAHOO = \{[\s\S]*?\}/m)[0];
  const cekane = Object.fromEntries([...py.matchAll(/'(\w+)': \('([^']+)', \d+\)/g)].map(m => [m[1], m[2]]));
  const s = await zive(data(TYDEN), null);
  assert.deepEqual({ ...vm.runInContext('YAHOO', s.ctx) }, cekane);
});
test('ceny se obnovují každou minutu, na pozadí ne', async () => {
  const s = await zive(data(TYDEN), { AAA: cena(135) });
  s.stav.ceny = { AAA: cena(140, '2026-12-17T16:16') };
  await s.minuta();
  assert.match(s.id('nav'), /^28 000 Kč/);
  s.ctx.document.visibilityState = 'hidden';
  await s.minuta();
  assert.equal(s.stav.dotazy.length, 2);
});
test('dokud služba nemá adresu, web se nikoho neptá a sloupec živé změny schová', async () => {
  const s = await zive(data(TYDEN), { AAA: cena(135) }, { host: 'iswear99.github.io' });
  if (vm.runInContext('SLUZBA', s.ctx)) return;             // po zveřejnění služby už adresu má
  assert.equal(s.stav.dotazy.length, 0);
  assert.match(s.id('nav'), /^26 000 Kč/);
  assert.equal(s.ids.zive.hidden, true);
  assert.match(s.id('foot'), /Živé ceny zatím nejsou zapnuté/);
});
test('kvůli jediné další zprávě se tlačítko neukazuje', async () => {
  const D = data(TYDEN); D.news = Array.from({ length: 4 }, (_, i) => ({ ticker: 'AAA', date: '2026-12-17', chg_pct: 3, text: 'Zpráva ' + i, source: 'x' }));
  const p = prostredi({ innerWidth: 402, fetch: async () => ({ ok: true, text: async () => zabal('v1.3', D) }) });
  vm.runInContext(cti('v1.3/app.js'), p.ctx);
  for (let i = 0; i < 5; i++) await new Promise(setImmediate);
  assert.equal(p.ids.news.innerHTML.match(/class="item"/g).length, 4);
  assert.doesNotMatch(p.ids.news.innerHTML, /newsmore/);
});
test('na mobilu jsou napřed tři zprávy, na počítači pět', async () => {
  const D = data(TYDEN); D.news = Array.from({ length: 8 }, (_, i) => ({ ticker: 'AAA', date: '2026-12-17', chg_pct: 3, text: 'Zpráva ' + i, source: 'x' }));
  for (const [innerWidth, n] of [[402, 3], [1280, 5]]) {
    const p = prostredi({ innerWidth, fetch: async () => ({ ok: true, text: async () => zabal('v1.3', D) }) });
    vm.runInContext(cti('v1.3/app.js'), p.ctx);
    for (let i = 0; i < 5; i++) await new Promise(setImmediate);
    assert.equal(p.ids.news.innerHTML.match(/class="item"/g).length, n);
    assert.match(p.ids.news.innerHTML, new RegExp(`další zprávy \\(${8 - n}\\)`));
  }
});
