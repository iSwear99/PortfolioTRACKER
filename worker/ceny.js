// Služba živých cen pro tracker (Cloudflare Worker). Prohlížeč se Yahoo zeptat nemůže,
// protože mu Yahoo nepovolí odpověď přečíst. Služba dostane jen symboly a vrátí
// {symbol: {px, ccy, ts}}; počty kusů ani hotovost se k ní nedostanou.
const YAHOO = 'https://query1.finance.yahoo.com/v7/finance/spark?range=1d&interval=1d&symbols=';
const DAVKA = 20;                  // víc symbolů Yahoo v jednom dotazu nebere
const NEJVIC = 60;
const PAMET_MS = 30_000;           // telefon a počítač otevřené současně neptají Yahoo dvakrát
const POVOLENE = /^(https:\/\/iswear99\.github\.io|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
const SYMBOL = /^[A-Z0-9][A-Z0-9.^=-]{0,14}$/;

async function davka(symboly, stahni) {
  const r = await stahni(YAHOO + encodeURIComponent(symboly.join(',')),
    { headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) portfolio' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('Yahoo ' + r.status);
  const ceny = {};
  for (const { symbol, response } of (await r.json()).spark?.result ?? []) {
    const m = response?.[0]?.meta, pence = m?.currency === 'GBp';
    if (!(m?.regularMarketPrice > 0) || !m.regularMarketTime) continue;
    ceny[symbol] = { px: +(m.regularMarketPrice / (pence ? 100 : 1)).toFixed(6), ccy: pence ? 'GBP' : m.currency, ts: m.regularMarketTime };
  }
  return ceny;
}

export async function obsluz(req, { stahni, pamet, ted }) {
  const origin = req.headers.get('Origin') ?? '';
  if (!POVOLENE.test(origin)) return new Response('Služba živých cen odpovídá jen trackeru.', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const odpoved = (telo, status = 200) => Response.json(telo, { status, headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Cache-Control': 'no-store' } });
  if (req.method !== 'GET') return odpoved({ chyba: 'jen GET' }, 405);
  const klic = new URL(req.url).searchParams.get('s') ?? '', symboly = [...new Set(klic.split(','))];
  if (symboly.length > NEJVIC || !symboly.every(s => SYMBOL.test(s))) return odpoved({ chyba: 'neplatné symboly' }, 400);

  const drive = pamet.get(klic);
  if (drive && ted() - drive.kdy < PAMET_MS) return odpoved(drive.ceny);
  const casti = [];
  for (let i = 0; i < symboly.length; i += DAVKA) casti.push(davka(symboly.slice(i, i + DAVKA), stahni));
  const hotove = await Promise.allSettled(casti), ceny = Object.assign({}, ...hotove.map(h => h.value));
  if (!Object.keys(ceny).length) {
    const e = hotove.find(h => h.reason)?.reason;
    return odpoved({ chyba: 'Yahoo neodpovídá', duvod: e ? [e.message, e.cause?.code].filter(Boolean).join(', ') : 'žádná cena' }, 502);
  }
  if (hotove.every(h => h.status === 'fulfilled')) {        // neúplná odpověď se příště zkusí znovu
    if (pamet.size > 20) pamet.clear();
    pamet.set(klic, { kdy: ted(), ceny });
  }
  return odpoved(ceny);
}

const pamet = new Map();
export default { fetch: req => obsluz(req, { stahni: (u, i) => fetch(u, i), pamet, ted: Date.now }) };
