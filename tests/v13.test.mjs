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

// Detail titulu: delší období berou ceny z vlastního souboru, který se stáhne až na vyžádání
const HISTORIE = { AAA: [['2021-12-17', 20], ['2024-06-28', 50], ['2025-12-16', 60], ['2025-12-18', 61], ['2025-12-31', 80], ['2026-01-02', 85], ['2026-06-16', 100], ['2026-06-18', 105], ['2026-12-15', 118]] };
async function detail(historie, n, { D = { ...data(TYDEN), series: sv({ '2026-12-14': 100, '2026-12-15': 110, '2026-12-16': 120 }) } } = {}) {
  const stav = { adresy: [], historie };
  const p = prostredi({ fetch: async u => {
    stav.adresy.push(u);
    if (u === 'data.json') return { ok: true, text: async () => zabal('v1.3', D) };
    if (!stav.historie) throw new Error('výpadek');
    return { ok: true, json: async () => stav.historie };
  } });
  vm.runInContext(cti('v1.3/app.js'), p.ctx);
  const klik = async k => { vm.runInContext(`dtN = '${k}'; drawTicker()`, p.ctx); for (let i = 0; i < 12; i++) await new Promise(setImmediate); };
  for (let i = 0; i < 12; i++) await new Promise(setImmediate);
  vm.runInContext(`openDetail('AAA')`, p.ctx);
  const predtim = stav.adresy.length;
  await klik(n);
  return { stav, klik, predtim, graf: () => text(p.ids['dt-chart'].innerHTML), telo: p.ids['dt-body'].innerHTML, cfg: () => p.grafy.at(-1) };
}
test('detail nabízí 7 dní, 30 dní, 6M, YTD, 1R a 5R', async () => {
  const s = await detail(HISTORIE, '30');
  assert.deepEqual([...s.telo.matchAll(/data-n="[^"]+"[^>]*>([^<]+)</g)].map(m => m[1]), ['7 dní', '30 dní', '6M', 'YTD', '1R', '5R']);
});
test('historie se stáhne až s delším obdobím a jen jednou', async () => {
  const s = await detail(HISTORIE, '6m');
  assert.equal(s.predtim, 1);
  await s.klik('5r');
  assert.deepEqual(s.stav.adresy, ['data.json', 'historie.json']);
});
for (const [n, zmena, od] of [['6m', '+20,00 %', '16. 6. 2026'], ['ytd', '+50,00 %', '31. 12. 2025'], ['1r', '+100,00 %', '16. 12. 2025'], ['5r', '+500,00 %', '17. 12. 2021']])
  test(`období ${n} začíná posledním závěrem před ním a končí nejnovější cenou`, async () => {
    const s = await detail(HISTORIE, n), b = s.cfg().data.datasets[0].data;
    assert.ok(s.graf().startsWith(`${zmena} od ${od}, poslední cena 120,00 USD z 16. 12.`), s.graf());
    assert.equal(b.at(-1).y, 120);
    assert.equal(b[0].x, 0);
  });
test('konec měsíce se při posunu o půl roku nepřelije do dalšího', async () => {
  const s = await detail(HISTORIE, '6m');
  assert.equal(vm.runInNewContext(cti('v1.3/app.js').match(/const mesicuZpet = .*?\n};\n/s)[0] + `mesicuZpet('2026-08-31', 6)`), '2026-02-28');
});
test('titul s kratší historií řekne, že starší ceny chybí', async () => {
  const s = await detail({ AAA: HISTORIE.AAA.slice(4) }, '5r');
  assert.match(s.graf(), /^\+50,00 % od 31\. 12\. 2025, .*Starší ceny nejsou k dispozici\./);
});
test('výpadek historie ohlásí a další klepnutí ji zkusí znovu', async () => {
  const s = await detail(null, '1r');
  assert.match(s.graf(), /Delší historii se nepodařilo stáhnout/);
  s.stav.historie = HISTORIE;
  await s.klik('1r');
  assert.match(s.graf(), /^\+100,00 %/);
});
test('pomalá historie nepřepíše mezitím zvolené kratší období', async () => {
  let pust;
  const s = await detail(new Promise(ok => { pust = ok; }), '6m');
  assert.match(s.graf(), /Načítám delší historii/);
  await s.klik('30');
  pust(HISTORIE);
  for (let i = 0; i < 12; i++) await new Promise(setImmediate);
  assert.match(s.graf(), /za 30 dní/);
});
test('pět let je celé po týdnech, první a poslední den zůstávají', async () => {
  const dny = ['2026-06-15', '2026-06-16', '2026-06-18', '2026-06-22', '2026-06-26'].map((d, i) => [d, 90 + i]);
  const s = await detail({ AAA: [['2021-12-17', 20], ...dny] }, '5r');
  assert.deepEqual([...s.cfg().data.datasets[0].data].map(b => b.d), ['2021-12-17', '2026-06-18', '2026-06-26', '2026-12-16']);
});
test('delší období končí živou cenou, když je k dispozici', async () => {
  const D = { ...data(TYDEN), series: sv({ '2026-12-15': 110, '2026-12-16': 120 }) }, s = await zive(D, { AAA: cena(135) });
  const puvodni = s.ctx.fetch;
  s.ctx.fetch = async u => u === 'historie.json' ? { ok: true, json: async () => HISTORIE } : puvodni(u);
  vm.runInContext(`openDetail('AAA'); dtN = 'ytd'; drawTicker()`, s.ctx);
  for (let i = 0; i < 12; i++) await new Promise(setImmediate);
  assert.match(s.id('dt-chart'), /^\+68,75 % od 31\. 12\. 2025, poslední cena 135,00 USD z 17\. 12\./);
});

// Srovnání s S&P 500: běh dodá hodnotu stejných vkladů v indexu, stránka ji ukáže jen u Celkem
const TOKY = [{ date: '2026-12-10', broker: 'IBKR', amt: 20000 }], SP = [['2026-12-14', 21000], ['2026-12-15', 22000], ['2026-12-16', 24000], ['2026-12-17', 28000]];
const sesp = async (sp = SP, toky = TOKY) => { const D = data(TYDEN, toky); if (sp) D.srovnani = sp; const s = await zive(D, null); await s.obdobi('all'); return s; };
test('Celkem ukáže S&P 500 v procentech stejných vkladů', async () => {
  const s = await sesp(), sady = s.grafy.at(-1).data.datasets;
  assert.deepEqual([...sady].map(d => d.label), ['Portfolio', 'S&P 500']);
  assert.deepEqual([...sady[1].data].map(b => +b.y.toFixed(6)), [5, 5, 10, 10, 20, 20, 40]);
  assert.deepEqual([...sady[1].data].map(b => b.x), [...sady[0].data].map(b => b.x));
  assert.match(s.id('perfleg'), /^Portfolio \+30,0 % S&amp;P 500 \+40,0 %$/);
  assert.equal(s.ids.perfleg.hidden, false);
});
test('pod grafem stojí rozdíl v korunách slovy podle toho, kdo vede', async () => {
  assert.match((await sesp()).id('perfpozn'), /hodnotu 28 000 Kč, o 2 000 Kč víc než portfolio\.$/);
  assert.match((await sesp(SP.with(3, ['2026-12-17', 25000]))).id('perfpozn'), /hodnotu 25 000 Kč, o 1 000 Kč méně než portfolio\.$/);
});
test('bublina v grafu Celkem uvádí obě hodnoty a rozdíl', async () => {
  const g = (await sesp()).grafy.at(-1), cb = g.options.plugins.tooltip.callbacks, body = [...g.data.datasets].map(d => ({ dataset: d, parsed: d.data.at(-1) }));
  assert.deepEqual(body.map(b => text(cb.label(b))), ['Portfolio +30,00 %', 'S&P 500 +40,00 %']);
  assert.equal(text(cb.footer(body)), 'Rozdíl −10,00 p. b.');
});
test('ostatní období srovnání neukazují', async () => {
  const s = await sesp();
  for (const o of ['day', '7d', '30d', 'ytd']) {
    await s.obdobi(o);
    assert.ok(s.ids.perfleg.hidden && s.ids.perfpozn.hidden, o);
    assert.equal(s.grafy.at(-1).data.datasets.length, 1, o);
  }
});
test('bez srovnání v datech zůstane graf Celkem jako dřív', async () => {
  for (const sp of [null, []]) {
    const s = await sesp(sp);
    assert.equal(s.grafy.at(-1).data.datasets.length, 1);
    assert.ok(s.ids.perfleg.hidden && s.ids.perfpozn.hidden);
  }
});
test('dlouhá historie se u Celkem kreslí po týdnech s roky na ose', async () => {
  const h = Array.from({ length: 1000 }, (_, i) => snimek(new Date(Date.UTC(2024, 0, 10 + i, 17)).toISOString().slice(0, 16), 100 + i % 7)), D = data(h, [{ date: '2024-01-10', amt: 20000 }]);
  D.srovnani = h.map(x => [x.ts.slice(0, 10), 21000]);
  const s = await zive(D, null); await s.obdobi('all');
  const g = s.grafy.at(-1), b = g.data.datasets[0].data, osa = { ticks: [] };
  assert.ok(b.length > 140 && b.length < 146, String(b.length));
  assert.equal(Math.round(b.at(-1).x), 999); assert.equal(g.data.datasets[1].data.length, b.length);
  g.options.scales.x.afterBuildTicks(osa);
  assert.deepEqual([...osa.ticks].map(t => g.options.scales.x.ticks.callback(t.value)), ['2025', '2026']);
  await s.obdobi('ytd');
  assert.ok(s.grafy.at(-1).data.datasets[0].data.length > 200);
});
async function sDetailem(D, h) {
  const p = prostredi({ fetch: async u => u === 'data.json' ? { ok: true, text: async () => zabal('v1.3', D) } : { ok: true, json: async () => h } }), udalosti = {};
  const dt = p.ctx.document.getElementById('detail');
  dt.addEventListener = (u, f) => { udalosti[u] = f; };
  dt.showModal = () => { dt.open = true; };
  vm.runInContext(cti('v1.3/app.js'), p.ctx);
  const pockej = async () => { for (let i = 0; i < 12; i++) await new Promise(setImmediate); };
  await pockej();
  return { dt, udalosti, graf: () => text(p.ids['dt-chart'].innerHTML), spust: async k => { vm.runInContext(k, p.ctx); await pockej(); } };
}
test('opožděné zavření minulého detailu nesmaže právě otevřený titul', async () => {
  const s = await sDetailem({ ...data(TYDEN), series: sv({ '2026-12-15': 110, '2026-12-16': 120 }) }, HISTORIE);
  await s.spust(`openDetail('AAA')`);
  s.dt.open = false;                                   // zavření, událost ale ještě nepřišla
  await s.spust(`openDetail('AAA')`);
  s.udalosti.close();
  await s.spust(`dtN = '5r'; drawTicker()`);
  assert.match(s.graf(), /^\+500,00 % od 17\. 12\. 2021/);
});
test('YTD před prvním obchodním dnem roku řekne proč je prázdné', async () => {
  const D = data([...TYDEN, snimek('2027-01-01T16:58', 130)]);
  const s = await sDetailem({ ...D, series: sv({ '2026-12-30': 110, '2026-12-31': 120 }) }, HISTORIE);
  await s.spust(`openDetail('AAA'); dtN = 'ytd'; drawTicker()`);
  assert.equal(s.graf(), 'Letos se s titulem ještě neobchodovalo.');
});
