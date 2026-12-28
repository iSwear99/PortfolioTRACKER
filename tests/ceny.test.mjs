// Testy služby živých cen (worker/ceny.js). Yahoo nahrazuje malá náhražka se stejným tvarem odpovědi.
// Spuštění: node --test tests/ceny.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { obsluz } from '../worker/ceny.js';

const WEB = 'https://iswear99.github.io';
const CENIK = { AMZN: ['USD', 274.21], 'WIZZ.L': ['GBp', 1123], 'BTC-USD': ['USD', 48294.88] };
function yahoo(cenik = CENIK) {
  const dotazy = [];
  return { dotazy, stahni: async url => {
    const symboly = new URL(url).searchParams.get('symbols').split(',');
    dotazy.push(symboly);
    const result = symboly.filter(s => cenik[s]).map(symbol => ({ symbol, response: [{ meta: { currency: cenik[symbol][0], regularMarketPrice: cenik[symbol][1], regularMarketTime: 1798135200 } }] }));
    return new Response(JSON.stringify({ spark: { result, error: null } }));
  } };
}
const dotaz = (symboly, origin = WEB, init = {}) => new Request('https://ceny.example/?s=' + symboly, { headers: origin ? { Origin: origin } : {}, ...init });
const zeptej = (req, y = yahoo(), pamet = new Map(), ted = 0) => obsluz(req, { stahni: y.stahni, pamet, ted: () => ted });

test('vrátí cenu, měnu a čas obchodu pro každý titul', async () => {
  const r = await zeptej(dotaz('AMZN,BTC-USD'));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { AMZN: { px: 274.21, ccy: 'USD', ts: 1798135200 }, 'BTC-USD': { px: 48294.88, ccy: 'USD', ts: 1798135200 } });
});
test('ceny v pencích převede na libry', async () => {
  assert.deepEqual((await (await zeptej(dotaz('WIZZ.L'))).json())['WIZZ.L'], { px: 11.23, ccy: 'GBP', ts: 1798135200 });
});
test('neznámý titul ani nesmyslná cena nezkazí ostatní', async () => {
  const y = yahoo({ ...CENIK, NULA: ['USD', 0], NIC: ['USD', null] });
  assert.deepEqual(Object.keys(await (await zeptej(dotaz('NEEXISTUJE,NULA,NIC,AMZN'), y)).json()), ['AMZN']);
});
test('víc než dvacet titulů rozdělí do více dotazů na Yahoo', async () => {
  const s = Array.from({ length: 28 }, (_, i) => 'T' + i), y = yahoo(Object.fromEntries(s.map(x => [x, ['USD', 1]])));
  assert.equal(Object.keys(await (await zeptej(dotaz(s.join()), y)).json()).length, 28);
  assert.deepEqual(y.dotazy.map(d => d.length), [20, 8]);
});
test('když spadne jen jeden ze dvou dotazů, druhá polovina cen dorazí', async () => {
  const s = Array.from({ length: 28 }, (_, i) => 'T' + i), y = yahoo(Object.fromEntries(s.map(x => [x, ['USD', 1]])));
  const stahni = url => url.includes('T0%2C') || url.includes('T0,') ? Promise.reject(new Error('spojení')) : y.stahni(url);
  assert.equal(Object.keys(await (await obsluz(dotaz(s.join()), { stahni, pamet: new Map(), ted: () => 0 })).json()).length, 8);
});
test('při výpadku Yahoo vrátí chybu, kterou stránka smí přečíst', async () => {
  const r = await zeptej(dotaz('AMZN'), { stahni: async () => new Response('Too Many Requests', { status: 429 }) });
  assert.equal(r.status, 502);
  assert.match((await r.clone().json()).duvod, /429/);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), WEB);
});
test('dvě zařízení během půl minuty stojí jen jeden dotaz na Yahoo', async () => {
  const y = yahoo(), pamet = new Map();
  await zeptej(dotaz('AMZN'), y, pamet, 0);
  await zeptej(dotaz('AMZN'), y, pamet, 29_000);
  assert.equal(y.dotazy.length, 1);
  await zeptej(dotaz('AMZN'), y, pamet, 31_000);
  assert.equal(y.dotazy.length, 2);
});
test('výpadek si nepamatuje', async () => {
  const y = yahoo(), pamet = new Map();
  await zeptej(dotaz('AMZN'), { stahni: async () => { throw new Error('spojení'); } }, pamet, 0);
  assert.equal((await zeptej(dotaz('AMZN'), y, pamet, 1000)).status, 200);
});
test('odpovídá jen trackeru a místnímu náhledu', async () => {
  for (const o of [WEB, 'http://localhost:8765', 'http://127.0.0.1:8765']) {
    const r = await zeptej(dotaz('AMZN', o));
    assert.equal(r.status, 200, o);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), o);
  }
  for (const o of ['https://example.com', 'https://iswear99.github.io.example.com', 'http://localhost.example.com', null]) {
    const y = yahoo();
    assert.equal((await zeptej(dotaz('AMZN', o), y)).status, 403, String(o));
    assert.equal(y.dotazy.length, 0);
  }
});
test('odmítne nesmyslný dotaz dřív, než se zeptá Yahoo', async () => {
  const y = yahoo(), moc = Array.from({ length: 61 }, (_, i) => 'T' + i).join();
  for (const s of ['', 'A%20B', '..%2Fx', 'A%26range%3Dmax', moc]) assert.equal((await zeptej(dotaz(s), y)).status, 400, s);
  assert.equal((await zeptej(dotaz('AMZN', WEB, { method: 'POST' }), y)).status, 405);
  assert.equal(y.dotazy.length, 0);
});
