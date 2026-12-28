// Testy verze 1.1 (docs/template.html) a společné kontroly, že všechny verze počítají stejně.
// Spuštění: node --test tests/v11.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { cti, zabal, text, prostredi, snimek, data, TYDEN, TYD, sv } from './pomocne.mjs';

const vloz = D => cti('template.html').replace('__DATA__', () => JSON.stringify(D));
function v11(html) {
  const p = prostredi(), i = s => text(p.ids[s].innerHTML || p.ids[s].textContent);
  vm.runInContext(html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>')), p.ctx);
  const spust = kod => vm.runInContext(kod, p.ctx);
  return { id: i, spust, denni: i('k_gain'), popis: i('k_gainpct'), box: i('nav24sub'), hybatele: i('movers'), sedm: i('nav7val'), sedmPopis: i('nav7sub'),
    obdobi: o => { spust(`setPeriod('${o}')`); return p.grafy.at(-1).data.datasets[0].data.at(-1).y; } };
}
const stranka = D => v11(vloz(D));
const CENY = { '2026-12-14': 100, '2026-12-15': 110, '2026-12-16': 120 };

test('denní změna porovnává závěrečné ceny, ne snímky z průběhu obchodování', () => {
  const s = stranka(data(TYDEN));
  assert.equal(s.denni, '+2 000 Kč');
  assert.match(s.popis, /16\.12\.2026 vs 15\.12\.2026/);
});
test('u denní změny je skutečný čas obou porovnávaných stavů', () => {
  const s = stranka(data(TYDEN));
  for (const t of [s.popis, s.box]) assert.match(t, /stav k 17\.12\. 02:00 vs 16\.12\. 02:00/);
});
test('hybatelé za den dají dohromady denní změnu', () => {
  assert.match(stranka(data(TYDEN)).hybatele, /AAA \+2 000 .*ostatní 0 = Δ NAV \+2 000/);
});
test('sloupec Denní změna vychází ze stejných závěrů, ne ze skriptu', () => {
  const D = data(TYDEN); D.positions[0].dch = -777;
  assert.equal(stranka(D).spust('D.positions[0].dch'), 2000);
});
test('v pondělí se porovnává pátek se čtvrtkem, víkend se nepočítá', () => {
  const s = stranka(data([snimek('2026-12-11T02:00', 100), snimek('2026-12-12T02:00', 103),
    snimek('2026-12-13T02:00', 150), snimek('2026-12-14T02:00', 160), snimek('2026-12-14T10:00', 170)]));
  assert.equal(s.denni, '+600 Kč');
  assert.match(s.popis, /11\.12\.2026 vs 10\.12\.2026/);
});
test('vklad v uzavřeném dni se do denní změny nepočítá', () => {
  const h = [...TYDEN.slice(0, 5), snimek('2026-12-17T02:00', 120, 29000), snimek('2026-12-17T15:45', 130, 31000)];
  assert.equal(stranka(data(h, [{ date: '2026-12-16', broker: 'IBKR', amt: 5000 }])).denni, '+2 000 Kč');
});
test('chybějící noční běh den nevynechá, závěr nese svíčka', () => {
  const s = stranka({ ...data(TYDEN.toSpliced(3, 1)), series: sv(CENY) });
  assert.equal(s.denni, '+2 000 Kč');
  assert.match(s.popis, /16\.12\.2026 vs 15\.12\.2026/);
});
test('7 dní začíná závěrem dne v obou boxech i v grafu', () => {
  const s = stranka(data(TYD));
  assert.equal(s.sedm, '+6 000 Kč');
  assert.match(s.sedmPopis, /vs 10\.12\.2026/);
  assert.equal(s.obdobi('7d'), 30);
  assert.equal(s.id('nav24val'), '+6 000 Kč');
  assert.match(s.id('movers'), /ostatní 0 = Δ NAV \+6 000/);
});
test('graf za celou dobu končí na celkovém zisku z vložených peněz', () => {
  const h = [snimek('2022-02-28T17:00', 5), snimek('2026-12-16T02:00', 570), snimek('2026-12-17T15:45', 579)];
  const toky = [{ date: '2022-02-01', broker: 'IBKR', amt: 1000 }, { date: '2024-01-02', broker: 'IBKR', amt: 99000 }];
  assert.ok(Math.abs(stranka(data(h, toky)).obdobi('all') - 15.8) < 0.001);
});
test('výpadek kurzů je vidět pod hodnotou portfolia', () => {
  const D = data(TYDEN);
  assert.equal(stranka(D).id('fxwarn'), '');
  D.meta.fx_warn = 'Kurzy ČNB se nepodařilo stáhnout.';
  assert.equal(stranka(D).id('fxwarn'), D.meta.fx_warn);
});
test('text zprávy se nevloží jako kód stránky', () => {
  const D = data(TYDEN); D.news = [{ ticker: 'AAA', date: '2026-12-17', chg_pct: 3, text: '<img src=x onerror=alert(1)>', source: 'x' }];
  const s = stranka(D);
  assert.doesNotMatch(s.spust("document.getElementById('breakingB').innerHTML"), /<img/);
});
test('verze 1.1, 1.2 a 1.3 ukazují nad skutečnými daty stejná čísla', async () => {
  const html = cti('index.html'), D = JSON.parse(html.match(/const D = (.*);\nconst CZK/)[1]);
  const cisla = [stranka(D).spust("JSON.stringify([...['day','7d','30d','ytd'].map(p => Math.round(periodChange(p).chg)), ...D.positions.map(p => Math.round(p.dch))])")];
  for (const v of ['v1.2', 'v1.3']) {
    const p = prostredi({ fetch: async () => ({ ok: true, text: async () => zabal(v, D) }) });
    vm.runInContext(cti(v + '/app.js'), p.ctx);
    for (let i = 0; i < 8; i++) await new Promise(setImmediate);
    cisla.push(vm.runInContext("JSON.stringify([...['day','7d','30d','ytd'].map(p => Math.round(change(p).chg)), ...D.positions.map(p => Math.round(p.dch))])", p.ctx));
  }
  assert.equal(cisla[0], cisla[1]);
  assert.equal(cisla[1], cisla[2]);
});
test('hlavní adresa otevře verzi 1.3, verze 1.1 zůstane na ?v=1.1', () => {
  for (const f of ['template.html', 'index.html']) {
    const skript = cti(f).match(/<head>[\s\S]*?<script>([\s\S]*?)<\/script>/)[1];
    const kam = search => { let cil = null; vm.runInNewContext(skript, { location: { search, replace: u => { cil = u; } } }); return cil; };
    assert.equal(kam(''), 'v1.3/', f);
    assert.equal(kam('?utm=x'), 'v1.3/', f);
    assert.equal(kam('?v=1.1'), null, f);
  }
});
test('odkazy na verzi 1.1 se nevracejí zpátky na 1.3', () => {
  for (const f of ['index.html', 'app.js']) {
    const cile = [...cti('v1.2/' + f).matchAll(/href="(\.\.\/index\.html[^"]*)"/g)].map(m => m[1]);
    assert.deepEqual(cile, ['../index.html?v=1.1'], f);
  }
});
test('datový soubor verze 1.3 nese totéž co stránka 1.1', () => {
  assert.equal(cti('v1.3/data.json'), cti('index.html').match(/const D = (.*);\nconst CZK/)[1]);
});
test('stránka 1.1 je vygenerovaná z aktuální šablony', () => {
  const html = cti('index.html'), D = html.match(/const D = (.*);\nconst CZK/)[1];
  assert.equal(html, cti('template.html').replace('__DATA__', () => D));
});
