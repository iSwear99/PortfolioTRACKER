/* Data zapisuje do téhle složky GitHub Actions (scripts/update.py), zprávy scripts/zpravy.py. */
const ZDROJ = 'data.json';
const HISTORIE = 'historie.json';            // závěry za 5 let, jen pro delší období v detailu titulu
/* Živé ceny dodává služba ve složce worker. Bez adresy stránka ukazuje uložené ceny. */
const SLUZBA = ['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://127.0.0.1:8787/' : '';
const MINUTA = 60e3;
// Symboly, které se na Yahoo jmenují jinak; stejný seznam má scripts/update.py
const YAHOO = { BOSS: 'BOSS.DE', P911: 'P911.DE', NOV: 'NOV.DE', VOW3: 'VOW3.DE', CSPX: 'CSPX.L', WIZZ: 'WIZZ.L', EVO: 'EVO.ST', '4GLD': '4GLD.DE', BTC: 'BTC-USD', '000660': '000660.KS' };

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const num = (n, d = 2) => n.toLocaleString('cs-CZ', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
const int = n => num(Math.round(n) || 0, 0);
const sign = n => (Math.round(n) > 0 ? '+' : '') + int(n);
const pct = (n, d = 2) => (n > 0 ? '+' : '') + num(n, d) + ' %';
const cls = n => n > 0 ? 'up' : n < 0 ? 'dn' : 'mut';
const qty = n => { const a = Math.abs(n); return num(n, Number.isInteger(a) ? 0 : a >= 1 ? 2 : a >= .01 ? 4 : 6); };
const price = n => num(n, Math.abs(n) >= 10000 ? 0 : 2);
const day = s => `${+s.slice(8, 10)}. ${+s.slice(5, 7)}. ${s.slice(0, 4)}`;
const dm = s => `${+s.slice(8, 10)}. ${+s.slice(5, 7)}.`;
const cas = s => `${dm(s)} ${s.slice(11, 16)}`;
const praha = ms => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Europe/Prague' }).slice(0, 16).replace(' ', 'T');
const kdy = s => s.slice(0, 10) === praha(Date.now()).slice(0, 10) ? s.slice(11, 16) : cas(s);     // dnešní čas bez data
const dateOf = snap => snap.ts.slice(0, 10);
const isoBack = (iso, n) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - n); return t.toISOString().slice(0, 10); };
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const total = a => a.reduce((s, x) => s + x, 0);

const FIRMY = { '000660': 'SK Hynix', '4GLD': 'Xetra-Gold', AMZN: 'Amazon', ASML: 'ASML', AVGO: 'Broadcom', BABA: 'Alibaba', BTC: 'Bitcoin',
  BYDDY: 'BYD', CSPX: 'iShares S&P 500', DIDIY: 'DiDi', EEFT: 'Euronet', EVO: 'Evolution', GOOG: 'Alphabet', GRAB: 'Grab', JD: 'JD.com',
  KWEB: 'China Internet ETF', MSFT: 'Microsoft', NICE: 'NICE', NOV: 'Novo Nordisk', NU: 'Nubank', NVDA: 'Nvidia', PYPL: 'PayPal',
  SOFI: 'SoFi', TTD: 'The Trade Desk', UBER: 'Uber', VOW3: 'Volkswagen', WIX: 'Wix', WIZZ: 'Wizz Air',
  AMD: 'AMD', BAYN: 'Bayer', BIDU: 'Baidu', BOSS: 'Hugo Boss', CEZ: 'ČEZ', CRM: 'Salesforce', CVS: 'CVS Health', GOOGL: 'Alphabet',
  HAL: 'Halliburton', KOMB: 'Komerční banka', KSPI: 'Kaspi.kz', META: 'Meta', P911: 'Porsche', PFE: 'Pfizer', RYAAY: 'Ryanair',
  TUI1: 'TUI', VTI: 'Vanguard US ETF', VUAA: 'Vanguard S&P 500', WBD: 'Warner Bros.', ZAL: 'Zalando' };
const jmeno = t => esc(t === '000660' ? 'HYNIX' : t);              // samotné číslo titulu nic neříká
const firma = t => esc(FIRMY[t] || '');
const newsText = s => esc(s).replace(/\s+\u2014\s+/g, ', ');       // news agent píše dlouhé pomlčky

let D, H, Z = [], G = {}, per = 'day';             // Z = závěry obchodních dnů
let U, zive = null, ptano = false;                                 // U = uložený stav, zive = poslední ceny ze služby

/* ---------- Motiv ---------- */
const root = document.documentElement;
const themeLabel = () => { $('themetx').textContent = root.dataset.theme === 'dark' ? 'Světlý režim' : 'Tmavý režim'; };
themeLabel();
$('theme').addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('portfolio12-motiv', root.dataset.theme); } catch (e) { /* bez úložiště platí jen pro tuto návštěvu */ }
  themeLabel();
  if (D) { tone(); drawPerf(); }
});

/* ---------- Horní lišta ---------- */
// Odkazy posouvají na oddíly; lišta zvýrazní ten, který je právě na obrazovce, a po odjetí záhlaví převezme hodnotu
const ODDILY = ['prehled', 'pozice', 'obchody', 'pohyby'];
function drawBar() {
  if (!D) return;
  const dole = innerHeight + scrollY >= root.scrollHeight - 2;
  const akt = dole ? ODDILY.at(-1) : ODDILY.findLast(i => $(i).getBoundingClientRect().top < innerHeight * .35) ?? ODDILY[0];
  $('tabs').querySelectorAll('a').forEach(a => a.hash === '#' + akt ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
  const pryc = $('nav').getBoundingClientRect().bottom < 60;
  $('mini').hidden = !pryc; $('bar').classList.toggle('pryc', pryc);
}
addEventListener('scroll', drawBar, { passive: true });
addEventListener('resize', drawBar);

/* ---------- Načtení ---------- */
const chartLib = new Promise((ok, fail) => {
  const s = document.createElement('script');
  s.src = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js';
  s.integrity = 'sha512-CQBWl4fJHWbryGE+Pc7UAxWMUMNMWzWxF4SQo9CgkJIN1kx6djDQZjh3Y8SZ1d+6I+1zze6Z7kHXO7q3UyZAWw==';
  s.crossOrigin = 'anonymous';
  s.onload = async () => {
    Chart.register(lastClose);
    // Plátno se po načtení písma samo nepřekreslí, proto na něj graf chvíli počká
    await Promise.race([document.fonts?.load('12px Archivo'), new Promise(r => setTimeout(r, 1500))]).catch(() => {});
    ok(Chart);
  };
  s.onerror = () => fail(new Error('knihovna grafů se nenačetla'));
  document.head.append(s);
});
chartLib.catch(() => {});                   // chybu ukáže až graf, který knihovnu potřebuje

let nactene = '';                           // data tak, jak přišla; pozná, jestli se něco změnilo
let stazeno = 0;
async function text(cache, limit) {
  const r = await fetch(ZDROJ, { cache, signal: AbortSignal.timeout(limit) });
  if (!r.ok) throw new Error('server vrátil chybu ' + r.status);
  return r.text();
}
async function stahni() {
  // Na špatném spojení stahování uvázne uprostřed, druhý pokus proto obejde mezipaměť a dostane víc času
  const s = await text('no-cache', 10000).catch(() => text('no-store', 30000));
  stazeno = Date.now();
  if (s === nactene) return false;
  try { D = JSON.parse(s); } catch { throw new Error('soubor s daty je poškozený'); }
  H = D.history || [];
  Z = zavery();
  denPozic();
  U = { H, meta: D.meta, ceny: D.positions.map(({ price, mv, pl, plpct }) => ({ price, mv, pl, plpct })) };
  prepocti();
  nactene = s;
  return true;
}
async function load() {
  $('retry').hidden = true;
  $('statetx').textContent = 'Načítám data portfolia…';
  try {
    await stahni();
  } catch (e) {
    $('statetx').textContent = `Data se nepodařilo načíst (${e.message}). Zkontrolujte připojení a zkuste to znovu.`;
    $('retry').hidden = false;
    return;
  }
  $('state').hidden = true;
  $('app').hidden = $('foot').hidden = $('sum').hidden = false;
  $('mapbtn').disabled = false;
  render();
  setPeriod('day');
  if (ODDILY.includes(location.hash.slice(1))) $(location.hash.slice(1)).scrollIntoView();   // oddíly vznikly až teď
  drawBar();
  await obnov();
}
$('retry').addEventListener('click', load);

/* ---------- Živé ceny ---------- */
// Dosadí živé ceny do uloženého stavu. Závěry dnů (Z) zůstávají z uložených dat, jinak by se
// rozehraná svíčka po 22. hodině počítala jako uzavřený den.
function prepocti() {
  if (zive && praha(zive.kdy) < U.meta.asof) zive = null;           // uložená data jsou novější
  H = U.H; D.meta = U.meta;
  D.positions.forEach((p, i) => {
    const c = zive?.ceny[p.ticker];
    Object.assign(p, U.ceny[i], { cas: c ? praha(c.ts * 1000) : zive ? U.meta.asof : null });
    if (!c) return;
    const r = D.fx[p.ccy];
    Object.assign(p, { price: c.px, mv: Math.round(p.qty * c.px * r), pl: Math.round(p.qty * (c.px - p.avg) * r), plpct: p.avg ? (c.px / p.avg - 1) * 100 : 0 });
  });
  if (zive) {
    const mv = total(D.positions.map(p => p.mv)), nav = mv + U.meta.cash, dep = U.meta.deposits, gain = nav - dep, ts = praha(zive.kdy), b = U.H.at(-1);
    const toky = (D.flows || []).map(f => [f.date, -f.amt]);
    D.meta = { ...U.meta, mv, nav, gain, gainpct: gain / dep * 100, irr: (toky.length ? xirr([...toky, [ts.slice(0, 10), nav]]) : null) ?? U.meta.irr };
    if (b) H = [...U.H, { ...b, ts, nav, mv, fx: D.fx, px: { ...b.px, ...Object.fromEntries(D.positions.map(p => [p.ticker, p.price])) } }];
  }
  skupiny();
}
// Vrátí true, když se některá cena změnila
async function nactiCeny() {
  const symbol = t => YAHOO[t] ?? t, pred = JSON.stringify(zive?.ceny);
  try {
    const r = await fetch(`${SLUZBA}?s=${[...new Set(D.positions.map(p => symbol(p.ticker)))].join()}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('služba vrátila chybu ' + r.status);
    const j = await r.json(), ceny = {};
    D.positions.forEach((p, i) => {
      const c = j[symbol(p.ticker)], pomer = c?.px / U.ceny[i].price;
      if (c?.ccy === p.ccy && pomer > .33 && pomer < 3) ceny[p.ticker] = { px: c.px, ts: c.ts };       // stejné meze má sběr dat
    });
    const n = Object.keys(ceny).length;
    if (!n) throw new Error('žádná použitelná cena');
    zive = { ceny: { ...zive?.ceny, ...ceny }, kdy: Date.now(), n, ok: true };
  } catch (e) {
    if (zive) zive.ok = false;
  }
  ptano = true;
  prepocti();
  return JSON.stringify(zive?.ceny) !== pred;
}
let obnovuje = false;
async function obnov(navrat = false) {
  if (obnovuje || !D || document.visibilityState === 'hidden') return;
  obnovuje = true;
  try {
    // Uložená data přibývají třikrát denně, u otevřené stránky stačí zkontrolovat je po půl hodině
    if ((navrat || Date.now() - stazeno > 30 * MINUTA) && await stahni().catch(() => false)) { render(); setPeriod(per); }
    if (SLUZBA && await nactiCeny()) prekresli();
    drawZive();
  } finally { obnovuje = false; }
}
setInterval(obnov, MINUTA);
// Aplikace na ploše iPhonu nemá tlačítko pro obnovení, nová data si proto vezme při návratu
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (D) obnov(true); else load();
});
// Jen to, co na cenách závisí; tabulky obchodů ani zprávy se kvůli nim nepřekreslují
function prekresli() {
  $('figs').setAttribute('aria-live', 'off');                        // čtečka nemá každou minutu hlásit nové číslo
  const barva = root.dataset.tone;
  drawNav(); tone(); drawFigs(); drawFacts(); drawMap();
  if (per !== 'day' || root.dataset.tone !== barva) drawPerf();       // uzavřené dny se nemění, barvy grafu ano
  sFokusem('movers', drawMovers); sFokusem('pos', drawPos);
  if (dtT && G[dtT]) { $('dt-cisla').innerHTML = detailCisla(dtT); $('dt-brok').innerHTML = detailBrokeri(dtT); }
}
function sFokusem(id, kresli) {
  const a = document.activeElement, t = $(id).contains?.(a) ? a.closest('[data-t]')?.dataset.t : null;
  kresli();
  if (t) { const r = $(id).querySelector(`[data-t="${CSS.escape(t)}"]`); (r?.querySelector('button') ?? r)?.focus({ preventScroll: true }); }
}
// Živá změna = aktuální hodnota proti poslednímu závěru dne
function zivaZmena() {
  const z = Z.at(-1); if (!zive || !z) return null;
  const chg = D.meta.nav - z.s.nav - flowsIn(z.d, dateOf(H.at(-1)));
  return { chg, pct: chg / (z.s.nav || 1) * 100, od: z.d };
}
function drawZive() {
  const r = zivaZmena(), n = Object.keys(G).length, ulozene = `platí uložené z ${cas(D.meta.asof)}.`;
  $('zive').hidden = !SLUZBA;
  const stav = !ptano ? 'Načítám živé ceny…' : !zive ? 'Živé ceny nejsou dostupné, ' + ulozene
    : !zive.ok ? `Živé ceny se nedaří obnovit, platí z ${kdy(praha(zive.kdy))}.` : `ceny z ${kdy(praha(zive.kdy))}${zive.n < n ? `, ${zive.n} z ${n} titulů` : ''}`;
  $('zive').innerHTML = '<p class="t">Živá změna</p>' + (r ? `<p class="chg ${cls(r.chg)}">${sign(r.chg)} Kč <b>${pct(r.pct)}</b></p><p class="what">od závěru ${dm(r.od)}</p>` : '') + `<p class="what">${stav}</p>`;
}

/* ---------- Výpočty období ---------- */
// Závěr obchodního dne = závěrečné ceny burz z denních svíček, hotovost a kurz ze snímku.
// Běhy chodí v různou dobu a některá noc chybí, snímek sám proto závěr spolehlivě nenese.
// Svíčka vzdálená o víc než čtvrtinu ukazuje na split, po kterém Yahoo přepočte celou historii.
const MAX_ODCHYLKA = .25;
// Asijské burzy otevírají dřív, než přijde noční snímek, ten už proto může nést další seanci.
// U ostatních snímek drží poslední závěr, chybějící svíčka tam znamená svátek i zpoždění Yahoo.
const ASIE = new Set(['KRW', 'HKD']);
const pracovni = d => new Date(d + 'T12:00:00Z').getUTCDay() % 6 !== 0;
function zavery() {
  const dny = new Set(), drzim = {};
  H.forEach(x => {
    const h = +x.ts.slice(11, 13);
    if (h < 9 || h >= 22) dny.add(h < 9 ? isoBack(dateOf(x), 1) : dateOf(x));
  });
  // Bitcoin se obchoduje nepřetržitě, obchodní dny proto neurčuje
  for (const [t, s] of Object.entries(D.series || {})) if (t !== 'BTC') s.forEach(([d]) => { if (H.at(-1)?.ts >= d + 'T22:00') dny.add(d); });
  D.positions.forEach(p => { (drzim[p.ticker] ??= { ccy: p.ccy, qty: 0 }).qty += p.qty; });
  return [...dny].filter(pracovni).sort().map(d => ({ d, s: zaver(d, drzim) })).filter(z => z.s);
}
function zaver(d, drzim) {
  const zitra = isoBack(d, -1), b = H.findLast(x => x.ts < zitra + 'T09:00' && x.px);
  if (!b) return null;
  // Fixing vychází ve 14:30, snímek z doby před ním nese ještě včerejší kurz
  const fx = (b.ts >= d + 'T14:45' ? b.fx : H.find(x => x.ts >= d + 'T14:45' && x.ts < zitra + 'T14:30' && x.fx)?.fx) ?? b.fx ?? {};
  const px = { ...b.px }, kurz = (f, c) => f?.[c] ?? D.fx?.[c] ?? 1;
  let nav = b.nav, burza = false;
  for (const [t, { ccy, qty }] of Object.entries(drzim)) {
    const p0 = b.px[t]; if (!p0) continue;
    const s = D.series?.[t] || [], c = s.find(x => x[0] === d) ?? (ASIE.has(ccy) && s.at(-1)?.[0] > d ? s.findLast(x => x[0] < d) : null);
    if (c && Math.abs(c[4] / p0 - 1) <= MAX_ODCHYLKA) { px[t] = c[4]; burza = true; }
    const tehdy = qty - total(D.trades.filter(o => String(o.ticker) === t && o.typ !== 'Option' && o.date > d).map(o => o.qty));
    nav += tehdy * (px[t] * kurz(fx, ccy) - p0 * kurz(b.fx, ccy));
  }
  for (const [c, bal] of Object.entries(b.cashccy || {})) nav += bal * (kurz(fx, c) - kurz(b.fx, c));
  return { ts: b.ts, nav, px, fx, cashccy: b.cashccy, burza };
}
// Denní změna = rozdíl posledních dvou uzavřených obchodních dnů
function lastTradDays() {
  const a = Z.at(-2), b = Z.at(-1);
  return a ? { ref: a.s, cur: b.s, since: a.d, upto: b.d } : null;
}
// Sloupec Den u pozic ze stejných závěrů jako celá denní změna, cena i kurz téhož dne
function denPozic() {
  const w = lastTradDays();
  D.positions.forEach(p => {
    const v = s => s?.px?.[p.ticker] * s?.fx?.[p.ccy], d = p.qty * (v(w?.cur) - v(w?.ref));
    p.dch = Number.isFinite(d) ? d : null;
  });
}
// Začátek a konec období; 7 a 30 dní začíná závěrem dne, snímek téhož data může být dopolední
function span(p) {
  if (!H.length || p === 'all') return null;
  if (p === 'day') return lastTradDays();
  const cur = H.at(-1), cd = dateOf(cur), lim = isoBack(cd, p === '7d' ? 7 : 30);
  const z = p === 'ytd' ? null : Z.findLast(x => x.d <= lim);
  if (z) return { ref: z.s, cur, since: z.d, upto: cd };
  const ref = H.findLast(x => p === 'ytd' ? dateOf(x).slice(0, 4) < cd.slice(0, 4) : dateOf(x) <= lim);
  return ref ? { ref, cur } : null;
}
const flowsIn = (a, b) => total((D.flows || []).filter(f => f.date > a && f.date <= b).map(f => f.amt));
function change(p) {
  const w = span(p); if (!w) return null;
  const { since = dateOf(w.ref), upto = dateOf(w.cur) } = w;
  const chg = w.cur.nav - w.ref.nav - flowsIn(since, upto);
  return { ...w, chg, pct: chg / (w.ref.nav || 1) * 100, since, upto };
}
const vysledek = p => p === 'all' ? { chg: D.meta.gain, pct: D.meta.gainpct } : change(p);
function xirr(cf) {
  const d0 = Date.parse(cf[0][0]);
  const npv = r => total(cf.map(([d, a]) => a / (1 + r) ** ((Date.parse(d) - d0) / 864e5 / 365.25)));
  let lo = -.9999, hi = 50;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (npv(lo) * npv(m) <= 0) hi = m; else lo = m; }
  return (lo + hi) / 2 * 100;
}
// Den a 7 dní by přepočet na rok zkreslil, proto se i u nich bere 30 dní
function irr(p) {
  const w = p === 'all' ? null : span(p === 'ytd' ? 'ytd' : '30d');
  if (!w) return { v: D.meta.irr, lab: 'od února 2022' };
  const a = w.since ?? dateOf(w.ref), cd = dateOf(w.cur);
  return { v: xirr([[a, -w.ref.nav], ...(D.flows || []).filter(f => f.date > a && f.date <= cd).map(f => [f.date, -f.amt]), [cd, D.meta.nav]]),
    lab: p === 'ytd' ? 'od začátku roku' : 'za posledních 30 dní' };
}
// Pozice sloučené přes brokery
function skupiny() {
  G = {};
  D.positions.forEach(p => {
    const x = G[p.ticker] ??= { ticker: p.ticker, ccy: p.ccy, price: p.price, cas: p.cas, qty: 0, cost: 0, mv: 0, pl: 0, dch: null, br: [] };
    x.qty += p.qty; x.cost += p.qty * p.avg; x.mv += p.mv; x.pl += p.pl; x.br.push(p);
    if (p.dch != null) x.dch = (x.dch ?? 0) + p.dch;
  });
  Object.values(G).forEach(x => { x.avg = x.cost / x.qty; x.plpct = x.cost ? (x.price / x.avg - 1) * 100 : 0; x.w = x.mv / (D.meta.nav || 1) * 100; });
}

/* ---------- Období ---------- */
const OBDOBI = { day: 'Poslední uzavřený den', '7d': 'Za 7 dní', '30d': 'Za 30 dní', ytd: 'Od začátku roku' };
function tone() {
  root.dataset.tone = ((per === 'day' && zivaZmena() || vysledek(per))?.chg ?? 0) < 0 ? 'dn' : 'up';
  document.querySelector('meta[name=theme-color]').setAttribute('content', css('--hero'));
}
function setPeriod(p) {
  per = p;
  ['seg', 'mapseg'].forEach(i => $(i).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === p)));
  $('figs').setAttribute('aria-live', 'polite');
  tone(); drawFigs(); drawFacts(); drawPerf(); drawMap(); drawMovers();
}
['seg', 'mapseg'].forEach(i => $(i).addEventListener('click', e => { const b = e.target.closest('button'); if (b) setPeriod(b.dataset.p); }));

function drawFigs() {
  const all = per === 'all', r = vysledek(per), m = per === 'day' && zivaZmena() || r;
  $('mini').innerHTML = `${int(D.meta.nav)} Kč${m ? `<span>${{ day: m === r ? 'den' : 'živě', '7d': '7 dní', '30d': '30 dní', ytd: 'letos', all: 'celkem' }[per]} ${sign(m.chg)} Kč</span>` : ''}`;
  $('figst').textContent = all ? 'Celkový zisk' : per === 'day' && r ? `Závěr ${dm(r.upto)}` : OBDOBI[per];
  $('figs').innerHTML = !r ? '<p class="what">Historie hodnoty tohle období zatím nepokrývá. Doplňuje se každou aktualizací.</p>' : `
    <p class="chg ${cls(r.chg)}">${sign(r.chg)} Kč <b>${pct(r.pct, all ? 1 : 2)}</b></p>
    <p class="what">${all ? 'od února 2022, v procentech vložených peněz' : `<span class="nw">${day(r.since)}</span> až <span class="nw">${day(r.upto)}</span>`}</p>`;
}
// Denní změna tu zůstává stejná při každém období, mění se jen IRR
function drawFacts() {
  const M = D.meta, d = change('day'), i = irr(per);
  $('facts').innerHTML = `<div><dt>Denní změna</dt>${d ? `<dd>${sign(d.chg)} Kč</dd><dd class="note">${pct(d.pct)}, závěr ${dm(d.upto)} proti ${dm(d.since)}<br>${d.cur.burza ? 'závěrečné ceny burz, <br>hotovost' : 'stav'} k ${cas(d.ref.ts)} a ${cas(d.cur.ts)}</dd>` : '<dd class="note">zatím bez historie</dd>'}</div>
    <div><dt>Celkový zisk</dt><dd>${sign(M.gain)} Kč</dd><dd class="note">${pct(M.gainpct, 1)} z vložených peněz</dd></div>
    <div><dt>Vložené peníze</dt><dd>${int(M.deposits)} Kč</dd><dd class="note">vklady po odečtení výběrů</dd></div>
    <div><dt>Roční výnos (IRR)</dt><dd>${i.v == null ? 'nelze spočítat' : pct(i.v, 1)}</dd><dd class="note">${i.lab}</dd></div>`;
}

/* ---------- Mapa portfolia ---------- */
// Rozdělí plochu W × H na obdélníky s obsahem podle hodnoty, co nejblíž čtverci (squarified treemap)
function rozvrh(items, W, H_) {
  const sc = W * H_ / (total(items.map(i => i.v)) || 1), a = items.map(i => i.v * sc), out = [];
  const worst = (row, side) => { const s = total(row); return Math.max(side * side * Math.max(...row) / (s * s), s * s / (side * side * Math.min(...row))); };
  let x = 0, y = 0, w = W, h = H_, i = 0;
  while (i < a.length) {
    const side = Math.min(w, h), row = [a[i]]; let j = i + 1;
    while (j < a.length && worst([...row, a[j]], side) <= worst(row, side)) row.push(a[j++]);
    const t = total(row) / side; let p = 0;
    row.forEach((r, n) => {
      const len = r / t;
      out.push({ ...items[i + n], ...(w >= h ? { x, y: y + p, w: t, h: len } : { x: x + p, y, w: len, h: t }) });
      p += len;
    });
    if (w >= h) { x += t; w -= t; } else { y += t; h -= t; }
    i = j;
  }
  return out;
}
const MEZ = { day: 3, '7d': 8, '30d': 15, ytd: 40, all: 40 };       // od kolika procent je barva nejsilnější
function drawMap() {
  const box = $('map'), W = box.clientWidth, Hh = box.clientHeight, cap = MEZ[per], all = per === 'all', w = span(per);
  $('mapsub').textContent = `Plocha je hodnota pozice, barva ${all ? 'zisk proti nákupní ceně' : 'změna ceny ' + { day: 'za poslední uzavřený den', '7d': 'za 7 dní', '30d': 'za 30 dní', ytd: 'od začátku roku' }[per]}. ${!all && Object.keys(G).some(t => !w?.ref.px?.[t]) ? 'Nové tituly na začátku období v portfoliu nebyly.' : ''}`;
  $('maplegend').innerHTML = [-3, -2, -1, 0, 1, 2, 3].map(k => `<li><i class="${tint(k)}"></i>${k % 3 ? '<span class="sr">mezistupeň</span>' : k ? `${k > 0 ? '+' : '−'}${cap} %` : '0'}</li>`).join('');
  if (!W || !Hh) return;                                             // zavřená mapa, kreslí se až po otevření
  const items = Object.values(G).map(x => {
    const p0 = w?.ref.px?.[x.ticker], p1 = w?.cur.px?.[x.ticker];
    return { t: x.ticker, v: x.mv, p: all ? x.plpct : p0 && p1 ? (p1 / p0 - 1) * 100 : null };
  }).concat(D.meta.cash > 0 ? { cash: true, v: D.meta.cash } : []).filter(i => i.v > 0).sort((a, b) => b.v - a.v);
  box.innerHTML = rozvrh(items, W, Hh).map(r => {
    const k = r.p == null ? 0 : Math.round(Math.max(-1, Math.min(1, r.p / cap)) * 3), val = r.p == null ? (r.cash ? '' : 'nové') : pct(r.p, 1);
    const name = r.cash ? 'Hotovost' : jmeno(r.t), full = r.cash ? 'Hotovost' : `${jmeno(r.t)}${FIRMY[r.t] ? ', ' + firma(r.t) : ''}`;
    return `<button type="button" class="tile" ${r.cash ? 'data-cash' : `data-t="${esc(r.t)}"`} style="left:${r.x / W * 100}%;top:${r.y / Hh * 100}%;width:${r.w / W * 100}%;height:${r.h / Hh * 100}%"
      title="${full}: ${int(r.v)} Kč${val ? ', ' + val : ''}" aria-label="${full}: ${int(r.v)} Kč${val ? ', ' + val : ''}"><span class="${tint(k)}"><span><b>${name}</b><small>${int(r.v / 1000)} tis. Kč</small></span><em>${val}</em></span></button>`;
  }).join('');
}
const tint = k => k ? (k > 0 ? 'kp' : 'kn') + Math.abs(k) : '';
const md = $('mapa');
$('mapbtn').addEventListener('click', () => { md.showModal(); drawMap(); $('h-map').focus(); });
$('map').addEventListener('click', e => {
  const b = e.target.closest('.tile'); if (!b) return;
  if (b.dataset.t) { openDetail(b.dataset.t); return; }
  md.close(); $('zustatky').scrollIntoView();
});
md.addEventListener('click', e => {
  const r = md.getBoundingClientRect(), vedle = e.target === md && e.clientX && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  if (e.target.id === 'mapclose' || vedle) md.close();
});
let mapS = '';
new ResizeObserver(() => { const n = `${$('map').clientWidth}x${$('map').clientHeight}`; if (D && n !== mapS) { mapS = n; drawMap(); } }).observe($('map'));

/* ---------- Kdo změnu způsobil ---------- */
function drawMovers() {
  const box = $('movers'), all = per === 'all';
  $('mvsub').textContent = all ? 'Zisk a ztráta otevřených pozic v Kč' : `Kolik tituly přidaly a ubraly v Kč, ${OBDOBI[per].toLowerCase()}`;
  let rows = [], fx = null, sum;
  if (all) {
    rows = Object.values(G).map(x => [x.ticker, x.pl]);
    sum = Math.round(D.meta.gain);
  } else {
    const r = change(per);
    if (!r?.ref.px || !r.cur.px) { box.innerHTML = '<p class="empty">Pro tohle období zatím chybí historie cen.</p>'; return; }
    fx = 0;
    // Ceny i kurzy se berou ze snímku na konci období, aby řádky daly dohromady změnu celkem
    for (const a of Object.values(G)) {
      const p0 = r.ref.px[a.ticker], p1 = r.cur.px[a.ticker], f0 = r.ref.fx?.[a.ccy], f1 = r.cur.fx?.[a.ccy];
      if (p0 == null || p1 == null) continue;
      rows.push([a.ticker, a.qty * (p1 - p0) * (f1 ?? D.fx[a.ccy] ?? 1)]);
      if (f0 != null && f1 != null) fx += a.qty * p0 * (f1 - f0);
    }
    for (const [c, bal] of Object.entries(r.ref.cashccy || {})) {
      const f0 = r.ref.fx?.[c], f1 = r.cur.fx?.[c];
      if (f0 != null && f1 != null) fx += bal * (f1 - f0);
    }
    fx = Math.round(fx); sum = Math.round(r.chg);
  }
  rows = rows.map(([t, v]) => [t, Math.round(v)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
  const top = [...rows.filter(x => x[1] > 0).slice(0, 5), ...rows.filter(x => x[1] < 0).slice(-5)];
  const rest = rows.filter(x => !top.includes(x)), max = Math.max(...top.map(x => Math.abs(x[1])), 1);
  const other = sum - total(rows.map(x => x[1])) - (fx ?? 0);
  const line = (label, v, c = '') => `<div class="${c}"><dt>${label}</dt><dd class="${cls(v)}">${sign(v)} Kč</dd></div>`;
  box.innerHTML = (top.length ? '<div class="mvs">' + top.map(([t, v], i) => `<button type="button" class="mv ${v > 0 ? 'zisk' : 'ztrata'}" style="--o:${top.length - i}" data-t="${esc(t)}"><b>${jmeno(t)}</b>
      <span class="track" aria-hidden="true"><i class="${v > 0 ? 'plus' : 'minus'}" style="width:${(Math.abs(v) / max * 50).toFixed(1)}%"></i></span><span class="val ${cls(v)}">${sign(v)}</span></button>`).join('') + '</div>'
    : '<p class="empty">Žádný titul se v tomto období nepohnul.</p>')
    + '<dl class="recon">' + (rest.length ? line(`Ostatní tituly (${rest.length})`, total(rest.map(x => x[1]))) : '')
    + (fx == null ? '' : line('Kurzy měn', fx))
    + line(all ? 'Prodané pozice, dividendy, kurzy, poplatky' : 'Obchody, dividendy, poplatky', other)
    + line(all ? 'Zisk celkem' : 'Změna celkem', sum, 'total') + '</dl>';
}
$('movers').addEventListener('click', e => { const t = e.target.closest('.mv')?.dataset.t; if (t) openDetail(t); });

/* ---------- Grafy ---------- */
const FONT = { family: 'Archivo, system-ui, sans-serif', size: 12 };
const tip = (bg = css('--tx'), fg = css('--bg')) => ({ displayColors: false, backgroundColor: bg, titleColor: fg, bodyColor: fg, footerColor: fg, footerFont: { ...FONT, weight: 400 }, titleFont: FONT, bodyFont: { ...FONT, size: 14, weight: 600 }, cornerRadius: 4, padding: 10 });
const chartFail = cv => { if (cv.isConnected) cv.closest('.chart').innerHTML = '<p class="empty">Graf se nepodařilo načíst. Ostatní čísla na stránce platí.</p>'; };
const narrow = () => innerWidth < 640;
const BILA = '#FFFFFF';
let perf;
async function drawPerf() {
  perf?.destroy(); perf = null;
  const p = per, cv = $('perf'); if (!cv) return;
  const cfg = p === 'day' ? grafDnu() : grafObdobi(p);
  $('perft').textContent = cfg?.title ?? 'Historie hodnoty zatím na graf nestačí.';
  cv.parentElement.hidden = !cfg;
  $('perfleg').hidden = $('perfpozn').hidden = !cfg?.leg;
  if (cfg?.leg) { $('perfleg').innerHTML = cfg.leg; $('perfpozn').textContent = cfg.pozn; }
  if (!cfg) return;
  cv.setAttribute('aria-label', cfg.aria);
  let C; try { C = await chartLib; } catch (e) { chartFail(cv); return; }
  if (p !== per) return;
  perf?.destroy();
  const osa = { color: css('--hmut'), font: FONT, maxRotation: 0 };
  perf = new C(cv, { type: cfg.type, data: { labels: cfg.labels, datasets: [cfg.set, ...cfg.dalsi ?? []] },
    options: { responsive: true, maintainAspectRatio: false, parsing: cfg.type === 'bar', animation: false, interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 8 } },
      plugins: { legend: { display: false }, tooltip: { ...tip(BILA, '#101614'), callbacks: cfg.tip } },
      scales: { x: { ...cfg.x, grid: { display: false }, border: { display: false }, ticks: { ...osa, maxTicksLimit: narrow() ? 4 : 9, ...cfg.xticks } },
        y: { position: 'right', border: { display: false }, grid: { color: c => c.tick?.value === 0 ? css('--hmut') : css('--hline') }, ticks: { ...osa, maxTicksLimit: 5, callback: cfg.y } } } } });
}
// Den: sloupce denních změn, poslední je ten, o kterém mluví velké číslo
function grafDnu() {
  const z = Z.slice(narrow() ? -21 : -41);
  const dny = z.slice(1).map((b, i) => { const a = z[i], c = b.s.nav - a.s.nav - flowsIn(a.d, b.d); return { d: b.d, od: a.d, c, p: c / (a.s.nav || 1) * 100 }; });
  if (!dny.length) return null;
  const last = dny.length - 1;
  return { type: 'bar', title: `Denní změny v Kč, posledních ${dny.length} uzavřených dnů`, aria: `Denní změny hodnoty, poslední ${sign(dny[last].c)} Kč`,
    labels: dny.map(x => x.d),
    set: { data: dny.map(x => x.c), backgroundColor: dny.map((_, i) => i === last ? css('--gold') : BILA + '8C'), hoverBackgroundColor: dny.map((_, i) => i === last ? css('--gold') : BILA),
      borderRadius: 3, maxBarThickness: 20, categoryPercentage: .92, barPercentage: .86, minBarLength: 2 },
    x: {}, xticks: { callback(v) { return dm(this.getLabelForValue(v)); } }, y: v => v ? num(v / 1000, 0) + ' tis.' : '0',
    tip: { title: c => `${day(dny[c[0].dataIndex].d)} proti ${dm(dny[c[0].dataIndex].od)}`, label: c => `${sign(dny[c.dataIndex].c)} Kč, ${pct(dny[c.dataIndex].p)}` } };
}
// S&P 500 se stejnými vklady: { data } se stejnými body jako portfolio, hodnoty dodává scripts/srovnani.py
function sp500(S, x) {
  const R = D.srovnani; if (!R?.length) return null;
  const data = S.map((h, i) => {
    const d = +h.ts.slice(11, 13) < 9 ? isoBack(dateOf(h), 1) : dateOf(h), v = R.findLast(r => r[0] <= d), dep = v ? flowsIn('', v[0]) : 0;   // noční běh patří k předchozímu dni
    return { x: x[i], y: dep > 0 ? (v[1] / dep - 1) * 100 : 0 };
  });
  return { data, czk: R.at(-1)[1] };
}
function grafObdobi(p) {
  const w = span(p);
  let S = w ? [w.ref, ...H.filter(x => x.ts > w.ref.ts)] : H;
  if (S.length < 2) return null;
  // Poslední rok má několik snímků denně, na ose za roky by z nich byla změť; stačí poslední v týdnu
  if (p === 'all' && S.length > 200) S = S.filter((h, i) => !i || i === S.length - 1 || tyden(dateOf(h)) !== tyden(dateOf(S[i + 1])));
  const b = S[0], bd = w?.since ?? dateOf(b), ms = s => Date.parse(s.length <= 16 ? s + ':00' : s), t0 = ms(b.ts);
  // Celé období se vztahuje k vloženým penězům (konto začínalo skoro od nuly), ostatní k hodnotě na začátku
  const y = h => {
    if (p === 'all') { const dep = flowsIn('', dateOf(h)); return dep > 0 ? (h.nav / dep - 1) * 100 : 0; }
    return (h.nav - b.nav - flowsIn(bd, dateOf(h))) / (b.nav || 1) * 100;
  };
  const pts = S.map(h => ({ x: (ms(h.ts) - t0) / 864e5, y: y(h) })), end = pts.at(-1), posledni = c => c.dataIndex === pts.length - 1;
  const at = v => new Date(t0 + v * 864e5), roky = end.x > 800 && Array.from({ length: at(end.x).getFullYear() - at(0).getFullYear() }, (_, i) => ({ value: (new Date(at(0).getFullYear() + i + 1, 0, 1) - t0) / 864e5 })),
    lab = v => roky ? String(at(v + .5).getFullYear()) : end.x > 500 ? `${at(v).getMonth() + 1}/${at(v).getFullYear()}` : `${at(v).getDate()}. ${at(v).getMonth() + 1}.`;
  const sp = p === 'all' ? sp500(S, pts.map(b => b.x)) : null, rozdil = sp ? sp.czk - D.meta.nav : 0, sy = sp?.data.at(-1).y;
  return { type: 'line', title: `Zhodnocení v procentech ${p === 'all' ? 'vložených peněz' : 'počáteční hodnoty'}, bez vlivu vkladů a výběrů`, aria: `Zhodnocení portfolia, ${pct(end.y)} na konci období${sp ? `, S&P 500 se stejnými vklady ${pct(sy)}` : ''}`,
    leg: sp && `<span><i aria-hidden="true"></i>Portfolio <b>${pct(end.y, 1)}</b></span> <span class="sp"><i aria-hidden="true"></i>S&amp;P 500 <b>${pct(sy, 1)}</b></span>`,
    pozn: sp && `Stejné vklady ve stejné dny v S&P 500 (fond CSPX včetně dividend) by teď měly hodnotu ${int(sp.czk)} Kč, o ${int(Math.abs(rozdil))} Kč ${rozdil < 0 ? 'méně' : 'víc'} než portfolio.`,
    dalsi: sp ? [{ label: 'S&P 500', data: sp.data, borderColor: css('--srov'), borderWidth: 2, borderDash: [7, 4], borderJoinStyle: 'round', clip: 8, pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: css('--srov') }] : [],
    set: { label: 'Portfolio', data: pts, borderColor: BILA, borderWidth: 2, borderJoinStyle: 'round', clip: 8, fill: { target: 'origin', above: BILA + '24', below: BILA + '24' },
      pointRadius: c => posledni(c) ? 5 : 0, pointHoverRadius: 5, pointBackgroundColor: css('--gold'), pointBorderColor: css('--hero'), pointBorderWidth: 2 },
    x: { type: 'linear', min: 0, max: end.x, ...roky && { afterBuildTicks: s => { s.ticks = roky; } } }, xticks: { callback: lab }, y: v => (v > 0 ? '+' : '') + num(v, Number.isInteger(v) ? 0 : 1) + ' %',
    tip: { title: c => day(new Date(t0 + c[0].parsed.x * 864e5).toISOString()), label: c => (sp ? c.dataset.label + ' ' : '') + pct(c.parsed.y), footer: c => sp && c.length > 1 ? 'Rozdíl ' + pct(c[0].parsed.y - c[1].parsed.y).replace('%', 'p. b.') : '' } };
}

// Čárkovaná linka a štítek s poslední závěrečnou cenou
const lastClose = { id: 'lastClose', afterDatasetsDraw(ch, _, o) {
  if (o.value == null) return;
  const { x, y } = ch.scales, py = y.getPixelForValue(o.value), c = ch.ctx;
  c.save(); c.setLineDash([6, 4]); c.strokeStyle = o.color; c.beginPath(); c.moveTo(x.left, py); c.lineTo(x.right, py); c.stroke(); c.setLineDash([]);
  c.font = '600 12px Archivo, system-ui, sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'left';
  c.fillStyle = o.color; c.fillRect(x.right + 2, py - 9, c.measureText(o.label).width + 8, 18);
  c.fillStyle = o.on; c.fillText(o.label, x.right + 6, py + 1); c.restore();
} };

/* ---------- Panel s detailem titulu ---------- */
const dt = $('detail');
let dtT = null, dtN = '30', dtAll = false, dtCh;
const DOBY = { 7: ['7 dní'], 30: ['30 dní'], '6m': ['6M', '6 měsíců'], ytd: ['YTD', 'Od začátku roku'], '1r': ['1R', '1 rok'], '5r': ['5R', '5 let'] };
const SMER = { BUY: 'Nákup', SELL: 'Prodej', ADJ: 'Úprava' };
const side = t => t.typ === 'Adj' ? 'ADJ' : t.qty > 0 ? 'BUY' : 'SELL';
function openDetail(t) {
  dtT = t; dtN = { '7d': '7', ytd: 'ytd' }[per] ?? '30'; dtAll = false;
  drawDetail();
  dt.showModal(); dt.scrollTop = 0; $('dt-h').focus();
  drawTicker();
}
function detailCisla(t) {
  const x = G[t], f = (lab, v, ...n) => `<div><dt>${lab}</dt><dd>${v}${n.filter(Boolean).map(a => ` <span>${a}</span>`).join('')}</dd></div>`;
  const z = Z.at(-1), p0 = z?.s.px?.[t], od = zive && p0 ? pct((x.price / p0 - 1) * 100) + ' od ' + dm(z.d) : '';
  return `${f('Hodnota', int(x.mv) + ' Kč', num(x.w, 1) + ' % portfolia')}${f('Cena' + (x.cas ? ` (${kdy(x.cas)})` : ''), price(x.price) + ' ' + esc(x.ccy), od)}
      ${f('Zisk', `<span class="${cls(x.pl)}" style="font:inherit">${sign(x.pl)} Kč</span>`, pct(x.plpct, 1))}${f('Průměrný nákup', price(x.avg) + ' ' + esc(x.ccy))}
      ${f('Poslední uzavřený den', x.dch == null ? 'bez dat' : `<span class="${cls(x.dch)}" style="font:inherit">${sign(x.dch)} Kč</span>`)}${f('Kusy', qty(x.qty))}`;
}
function detailBrokeri(t) {
  const x = G[t];
  return x.br.length > 1 ? `<div class="dsec"><h3>Podle brokera</h3><table><thead><tr><th class="l">Broker</th><th>Kusy</th><th class="s">Ø nákup</th><th>Hodnota, Kč</th><th>Zisk, Kč</th><th class="s">Den, Kč</th></tr></thead><tbody>${x.br.map(b =>
      `<tr><td class="l">${esc(b.broker)}</td><td>${qty(b.qty)}</td><td class="s">${price(b.avg)} ${esc(b.ccy)}</td><td>${int(b.mv)}</td><td class="${cls(b.pl)}">${sign(b.pl)}</td><td class="s ${cls(b.dch)}">${b.dch == null ? 'bez dat' : sign(b.dch)}</td></tr>`).join('')}</tbody></table></div>` : '';
}
function drawDetail() {
  const t = dtT, x = G[t], tr = D.trades.filter(a => String(a.ticker) === t).reverse(), news = (D.news || []).filter(n => n.ticker === t).sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 5);
  const shown = dtAll ? tr : tr.slice(0, 10);
  $('dt-h').textContent = FIRMY[t] || t;
  $('dt-sub').textContent = x ? `${t}, ${x.br.map(b => b.broker).join(' a ')}` : `${t}, pozice je prodaná`;
  $('dt-body').innerHTML = (x ? `<dl class="dfig" id="dt-cisla">${detailCisla(t)}</dl>
    <div class="dsec"><h3>Vývoj ceny</h3><div class="dseg" role="group" aria-label="Období grafu">${['7', '30', '6m', 'ytd', '1r', '5r'].map(n => `<button type="button" data-n="${n}" aria-pressed="${n === dtN}"${DOBY[n][1] ? ` aria-label="${DOBY[n][1]}"` : ''}>${DOBY[n][0]}</button>`).join('')}</div><div id="dt-chart"></div></div>` : '')
    + (news.length ? `<div class="dsec"><h3>Zprávy</h3><ul class="dnews">${news.map(n => `<li><b class="${cls(n.chg_pct)}">${pct(n.chg_pct, 1)}</b> <span class="mut small">${zdroj(n)}</span><br>${newsText(n.text)}</li>`).join('')}</ul></div>` : '')
    + '<div id="dt-brok">' + (x ? detailBrokeri(t) : '') + '</div>'
    + `<div class="dsec"><h3>Obchody (${tr.length})</h3>${tr.length ? `<table><thead><tr><th class="l">Datum</th><th class="l">Směr</th><th>Kusy</th><th>Cena</th><th class="s">Poplatek</th></tr></thead><tbody>${shown.map(a =>
      `<tr><td class="l">${day(a.date)}</td><td class="l">${SMER[side(a)]} <span class="br">${esc(a.broker)}</span></td><td>${qty(Math.abs(a.qty))}</td><td>${price(a.price)} ${esc(a.ccy)}</td><td class="s mut">${num(a.fee || 0)}</td></tr>`).join('')}</tbody></table>
      ${shown.length < tr.length ? `<button type="button" class="more" id="dt-all">Zobrazit všech ${tr.length}</button>` : ''}` : '<p class="mut">K titulu není zapsaný žádný obchod.</p>'}</div>`;
}
dt.addEventListener('click', e => {
  const n = e.target.closest('[data-n]'), r = dt.getBoundingClientRect();
  if (n) { dtN = n.dataset.n; dt.querySelectorAll('[data-n]').forEach(b => b.setAttribute('aria-pressed', b === n)); drawTicker(); }
  else if (e.target.id === 'dt-all') { dtAll = true; const y = dt.scrollTop; drawDetail(); drawTicker(); dt.scrollTop = y; }
  else if (e.target.id === 'dt-close' || (e.target === dt && e.clientX && e.clientX < r.left)) dt.close();
});
/* Delší období: závěrečné ceny jako čára, svíčky by se na telefon nevešly */
let hist = null;                             // { asof, data }, stahuje se až na vyžádání a znovu po nových datech
function historie() {
  const asof = D.meta.asof;
  if (hist?.asof !== asof) {
    const h = hist = { asof, data: fetch(HISTORIE, { cache: 'no-cache', signal: AbortSignal.timeout(30000) }).then(r => { if (!r.ok) throw new Error('server vrátil chybu ' + r.status); return r.json(); }) };
    h.data.catch(() => { if (hist === h) hist = null; });
  }
  return hist.data;
}
const mesicuZpet = (iso, n) => {
  const t = new Date(iso + 'T12:00:00Z'), den = t.getUTCDate();
  t.setUTCDate(1); t.setUTCMonth(t.getUTCMonth() - n);
  t.setUTCDate(Math.min(den, new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()));
  return t.toISOString().slice(0, 10);
};
// Období začíná posledním závěrem před ním; nejnovější dny jsou ve svíčkách, úplně poslední může být živá cena
const tyden = d => Math.floor((Date.parse(d) / 864e5 + 3) / 7);
function zaObdobi(h, t, n) {
  const dnes = D.meta.asof.slice(0, 10), nove = (D.series?.[t] || []).map(x => [x[0], x[4]]);
  const od = n === 'ytd' ? `${dnes.slice(0, 4) - 1}-12-31` : mesicuZpet(dnes, { '6m': 6, '1r': 12, '5r': 60 }[n]);
  const c = [...(h[t] || []).filter(x => !nove.length || x[0] < nove[0][0]), ...nove];
  const z = zive?.ceny[t], zd = z && praha(z.ts * 1000).slice(0, 10);
  if (z && !(c.at(-1)?.[0] > zd)) { if (c.at(-1)?.[0] === zd) c.pop(); c.push([zd, z.px]); }
  const v = c.slice(Math.max(c.findLastIndex(x => x[0] <= od), 0));
  return { od, c: n === '5r' ? v.filter((x, i) => !i || i === v.length - 1 || tyden(x[0]) !== tyden(v[i + 1][0])) : v };
}
async function drawHistorie(box, t, n) {
  const plati = () => box.isConnected && dtT === t && dtN === n;
  box.innerHTML = '<p class="mut">Načítám delší historii…</p>';
  let h; try { h = await historie(); } catch {
    if (plati()) box.innerHTML = '<p class="mut">Delší historii se nepodařilo stáhnout. Klepněte na období znovu.</p>';
    return;
  }
  if (!plati()) return;
  const { od, c } = zaObdobi(h, t, n);
  if (c.length < 2) { box.innerHTML = `<p class="mut">${n === 'ytd' && c.length ? 'Letos se s titulem ještě neobchodovalo.' : 'Ceny za toto období zatím nejsou k dispozici.'}</p>`; return; }
  const [d0, p0] = c[0], [d1, p1] = c.at(-1), chg = (p1 / p0 - 1) * 100, ccy = esc(G[t]?.ccy || ''), kratsi = d0 > isoBack(od, -10);
  box.innerHTML = `<p><b class="${cls(chg)}">${pct(chg)}</b> od ${day(d0)}, poslední cena ${price(p1)} ${ccy} z ${dm(d1)}</p>
    <div class="chart"><canvas role="img" aria-label="Vývoj ceny ${jmeno(t)} od ${day(d0)}, změna ${pct(chg)}"></canvas></div>
    <p class="mut small">Závěrečné ceny${n === '5r' ? ' po týdnech' : ''}, bez dividend.${kratsi ? ' Starší ceny nejsou k dispozici.' : ''}</p>`;
  const cv = box.querySelector('canvas');
  let C; try { C = await chartLib; } catch (e) { chartFail(cv); return; }
  if (!cv.isConnected || !plati()) return;
  const t0 = Date.parse(d0), x = d => (Date.parse(d) - t0) / 864e5, pts = c.map(([d, p]) => ({ x: x(d), y: p, d })), konec = pts.at(-1).x;
  // Popisky na začátcích měsíců, u pěti let na začátcích roků
  const roky = konec > 800, krok = roky ? 12 : (konec > 200 ? 2 : 1) * (narrow() ? 2 : 1), znacky = [];
  for (let m = new Date(d0.slice(0, 7) + '-01T00:00:00Z'); +m <= Date.parse(d1); m.setUTCMonth(m.getUTCMonth() + 1)) if (m.getUTCMonth() % krok === 0 && +m >= t0) znacky.push({ value: (m - t0) / 864e5 });
  const barva = css(chg < 0 ? '--dn' : '--up');
  dtCh?.destroy();
  dtCh = new C(cv, { type: 'line',
    data: { datasets: [{ data: pts, borderColor: barva, borderWidth: 2, borderJoinStyle: 'round', pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: barva, fill: 'start', backgroundColor: barva + '1f' }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, lastClose: { value: p1, label: price(p1), color: barva, on: css('--bg') },
        tooltip: { ...tip(), callbacks: { title: i => i.length ? day(i[0].raw.d) : '', label: i => [`Závěr ${price(i.raw.y)} ${G[t]?.ccy || ''}`, `${pct((i.raw.y / p0 - 1) * 100)} od začátku`] } } },
      scales: {
        x: { type: 'linear', min: 0, max: konec, grid: { display: false }, border: { color: css('--ctl') }, afterBuildTicks: s => { s.ticks = znacky; },
          ticks: { color: css('--mut'), font: FONT, maxRotation: 0, callback: v => { const d = new Date(t0 + v * 864e5).toISOString(); return roky ? d.slice(0, 4) : dm(d); } } },
        y: { position: 'right', grace: '6%', border: { display: false }, grid: { color: css('--line') },
          afterFit: s => { s.width = Math.max(s.width, 72); }, ticks: { color: css('--mut'), font: FONT, maxTicksLimit: 5, includeBounds: false, callback: v => price(v) } } } } });
}
dt.addEventListener('close', () => { if (dt.open) return; dtCh?.destroy(); dtCh = null; dtT = null; });

const serie = (t, n) => (D.series?.[t] || []).filter(x => x[0] >= isoBack(D.meta.asof.slice(0, 10), n));
async function drawTicker() {
  const box = $('dt-chart'), t = dtT, n = dtN; if (!box) return;
  dtCh?.destroy(); dtCh = null;
  if (!(n > 0)) return drawHistorie(box, t, n);
  const pts = serie(t, +n);
  if (pts.length < 2 || pts[0].length < 6) { box.innerHTML = '<p class="mut">Denní ceny tohoto titulu zatím nejsou k dispozici.</p>'; return; }
  const z = pts.at(-1), chg = (z[4] / pts[0][4] - 1) * 100, ccy = G[t]?.ccy || '';
  const vol = v => v >= 1e9 ? num(v / 1e9, 1) + ' mld.' : v >= 1e6 ? num(v / 1e6, 1) + ' mil.' : v >= 1e3 ? num(v / 1e3, 0) + ' tis.' : num(v, 0);
  box.innerHTML = `<p><b class="${cls(chg)}">${pct(chg)}</b> za ${n} dní, poslední svíčka ${price(z[4])} ${esc(ccy)} z ${dm(z[0])}</p>
    <div class="chart"><canvas role="img" aria-label="Denní svíčky ${jmeno(t)} za ${n} dní, změna ${pct(chg)}"></canvas></div>
    <p class="mut small">Dutá svíčka značí růst, plná pokles, sloupce dole objem obchodů.</p>`;
  const cv = box.querySelector('canvas');
  let C; try { C = await chartLib; } catch (e) { chartFail(cv); return; }
  if (!cv.isConnected) return;
  const grew = x => x[4] >= x[1], up = css('--up'), dn = css('--dn'), cols = pts.map(x => grew(x) ? up : dn);
  const lo = Math.min(...pts.map(x => x[3])), hi = Math.max(...pts.map(x => x[2])), rg = hi - lo || lo * .02, maxV = Math.max(...pts.map(x => x[5]), 1);
  const bar = { grouped: false, barPercentage: .7, categoryPercentage: .85, maxBarThickness: 14 };
  dtCh = new C(cv, { type: 'bar',
    data: { labels: pts.map(x => x[0]), datasets: [
      { type: 'line', data: pts.map(x => x[4]), borderColor: css('--mut'), borderWidth: 1.5, pointRadius: 0, pointHoverRadius: 0, order: 0 },
      { data: pts.map(x => [x[1], x[4]]), backgroundColor: pts.map(x => grew(x) ? css('--bg') : dn), borderColor: cols, borderWidth: 1.5, borderSkipped: false, minBarLength: 1, order: 1, ...bar },
      { data: pts.map(x => [x[3], x[2]]), backgroundColor: cols, grouped: false, barThickness: 1.5, order: 2 },
      { data: pts.map(x => x[5]), backgroundColor: css('--ctl') + '66', yAxisID: 'vol', order: 3, ...bar }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, lastClose: { value: z[4], label: price(z[4]), color: cols.at(-1), on: css('--bg') },
        tooltip: { ...tip(), filter: i => i.datasetIndex === 1, callbacks: { title: c => c.length ? day(c[0].label) : '',
          label: c => { const x = pts[c.dataIndex]; return [`Otevření ${price(x[1])}`, `Maximum ${price(x[2])}`, `Minimum ${price(x[3])}`, `Závěr ${price(x[4])}`, `Objem ${vol(x[5])}`]; } } } },
      scales: {
        x: { grid: { display: false }, border: { color: css('--ctl') }, ticks: { color: css('--mut'), font: FONT, maxRotation: 0, maxTicksLimit: narrow() ? 4 : 7, callback(v) { return dm(this.getLabelForValue(v)); } } },
        y: { position: 'right', min: lo - rg * .32, max: hi + rg * .06, border: { display: false }, grid: { color: css('--line') },
          afterFit: s => { s.width = Math.max(s.width, 72); }, ticks: { color: css('--mut'), font: FONT, maxTicksLimit: 5, includeBounds: false, callback: v => price(v) } },
        vol: { display: false, min: 0, max: maxV * 4.2 } } } });
}

/* ---------- Řazení ---------- */
function sortable(table, state, redraw) {
  const mark = () => table.querySelectorAll('thead th[data-s]').forEach(th =>
    th.dataset.s === state.k ? th.setAttribute('aria-sort', state.dir > 0 ? 'ascending' : 'descending') : th.removeAttribute('aria-sort'));
  table.tHead.addEventListener('click', e => {
    const k = e.target.closest('button')?.closest('th').dataset.s; if (!k) return;
    state.dir = state.k === k ? -state.dir : k === 'ticker' ? 1 : -1;
    state.k = k; mark(); redraw();
  });
  mark();
}
const by = (s, get = (o, k) => o[k]) => (a, b) => { const x = get(a, s.k) ?? -Infinity, y = get(b, s.k) ?? -Infinity; return (x > y ? 1 : x < y ? -1 : 0) * s.dir; };

/* ---------- Pozice ---------- */
const posS = { k: 'mv', dir: -1 };
function drawPos() {
  const arr = Object.values(G).sort(by(posS)), mv = total(arr.map(x => x.mv)), pl = total(arr.map(x => x.pl)), dch = total(arr.map(x => x.dch || 0)), maxMv = Math.max(...arr.map(x => x.mv));
  $('possort').value = posS.k;
  // .k = řádky pod sebou na úzké obrazovce, .p = samostatné sloupce na široké
  const zisk = (a, b) => `<span class="k ${cls(a)}">${sign(a)}</span><span class="k ${cls(b)}">${pct(b, 1)}</span>`, plp = pl / (mv - pl) * 100;
  $('poslead').textContent = `${arr.length} titulů, ${arr.filter(x => x.pl > 0).length} z nich v zisku. Kliknutí na řádek otevře graf, zprávy a obchody.`;
  $('pos').tBodies[0].innerHTML = arr.map(x => `<tr class="pos" data-t="${esc(x.ticker)}">
      <td class="l"><button type="button" class="tkb" aria-haspopup="dialog"><b>${jmeno(x.ticker)}</b><span class="br">${firma(x.ticker)}</span><span class="br k">${num(x.w, 1)} %</span></button></td>
      <td><span class="${cls(x.dch)}">${x.dch == null ? 'bez dat' : sign(x.dch)}</span>${zisk(x.pl, x.plpct)}</td><td>${qty(x.qty)}<span class="k">${int(x.mv)}</span></td>
      <td><span class="mut">${price(x.avg)} ${esc(x.ccy)}</span><span class="k">${price(x.price)} ${esc(x.ccy)}</span></td><td class="p">${price(x.price)} ${esc(x.ccy)}${x.cas ? `<span class="cas">${kdy(x.cas)}</span>` : ''}</td><td class="p">${int(x.mv)}</td>
      <td class="p ${cls(x.pl)}">${sign(x.pl)}</td><td class="p ${cls(x.plpct)}">${pct(x.plpct, 1)}</td>
      <td class="p"><span class="w"><i aria-hidden="true"><b style="width:${(x.mv / maxMv * 100).toFixed(1)}%"></b></i>${num(x.w, 1)} %</span></td></tr>`).join('')
    + `<tr class="sumrow"><td class="l">Celkem</td><td><span class="${cls(dch)}">${sign(dch)}</span>${zisk(pl, plp)}</td><td><span class="k">&nbsp;</span><span class="k">${int(mv)}</span></td><td></td><td class="p"></td><td class="p">${int(mv)}</td>
      <td class="p ${cls(pl)}">${sign(pl)}</td><td class="p ${cls(pl)}">${pct(plp, 1)}</td><td class="p">${num(mv / (D.meta.nav || 1) * 100, 1)} %</td></tr>`;
}
$('possort').addEventListener('change', e => { posS.k = e.target.value; posS.dir = posS.k === 'ticker' ? 1 : -1; $('pos').querySelectorAll('th[data-s]').forEach(th => th.dataset.s === posS.k ? th.setAttribute('aria-sort', posS.dir > 0 ? 'ascending' : 'descending') : th.removeAttribute('aria-sort')); drawPos(); });
$('pos').tBodies[0].addEventListener('click', e => { const t = e.target.closest('tr.pos')?.dataset.t; if (t) openDetail(t); });

/* ---------- Obchody ---------- */
const trS = { k: 'date', dir: -1 }, KROK = 25;
let trN = 10;
function drawTr() {
  const q = $('fq').value.trim().toUpperCase(), fb = $('fb').value, ft = $('ft').value;
  const hit = D.trades.filter(t => (!q || `${t.ticker} ${FIRMY[t.ticker] || ''}`.toUpperCase().includes(q)) && (!fb || t.broker === fb) && (!ft || side(t) === ft))
    .sort(by(trS, (t, k) => k === 'side' ? t.qty : t[k]));
  const arr = hit.slice(0, trN), left = hit.length - arr.length;
  $('tr').tBodies[0].innerHTML = arr.map(t => `<tr><td class="l">${day(t.date)}</td><td class="l"><b>${jmeno(t.ticker)}</b> <span class="br">${esc(t.broker)}</span></td><td class="l s">${SMER[side(t)]}</td>
    <td><span class="sm">${SMER[side(t)]} </span>${qty(Math.abs(t.qty))}<span class="only-s mut small">po ${price(t.price)} ${esc(t.ccy)}</span></td><td class="s">${price(t.price)} ${esc(t.ccy)}</td><td class="m mut">${num(t.fee || 0)}</td><td class="${cls(t.rplczk)}">${t.rplczk ? sign(t.rplczk) : ''}</td></tr>`).join('');
  $('tr').hidden = !hit.length; $('trempty').hidden = !!hit.length;
  $('trlead').textContent = hit.length === D.trades.length ? `Zobrazeno ${arr.length} z ${int(hit.length)} záznamů.` : `Filtru odpovídá ${int(hit.length)} z ${int(D.trades.length)} záznamů, zobrazeno ${arr.length}.`;
  $('trmore').hidden = !left; $('trmore').textContent = `Zobrazit další (${Math.min(KROK, left)})`;
}
['fq', 'fb', 'ft'].forEach(i => $(i).addEventListener('input', () => { trN = 10; drawTr(); }));
$('trmore').addEventListener('click', () => { trN += KROK; drawTr(); });
$('trclear').addEventListener('click', () => { $('fq').value = $('fb').value = $('ft').value = ''; trN = 10; drawTr(); $('fq').focus(); });

/* ---------- Ostatní pohyby ---------- */
let oN = 10;
function drawOth() {
  const all = [...D.others].sort((a, b) => a.date < b.date ? 1 : -1), left = all.length - oN;
  $('oth').tBodies[0].innerHTML = all.slice(0, oN).map(o => {
    const t = /^([A-Z0-9]+)\(/.exec(o.desc || '')?.[1];             // popisy dividend z IBKR začínají „TICKER(ISIN)"
    return `<tr><td class="l">${day(o.date)}</td><td class="l wr">${esc(o.typ)} <span class="br">${esc(o.broker)}${t ? ', ' + jmeno(t) : ''}</span></td><td class="${cls(o.amt)}">${num(o.amt)} ${esc(o.ccy)}</td><td class="${cls(o.czk)}">${sign(o.czk)}</td></tr>`;
  }).join('');
  $('omore').hidden = left <= 0; $('omore').textContent = `Zobrazit další (${Math.min(KROK, left)})`;
}
$('omore').addEventListener('click', () => { oN += KROK; drawOth(); });

/* ---------- Zprávy ---------- */
const zdroj = n => [dm(n.date), n.source].filter(Boolean).map(esc).join(', ');
let newsAll = false;
function drawNews() {
  const from = isoBack(D.meta.asof.slice(0, 10), 1), fresh = (D.news || []).filter(n => n.date >= from).sort((a, b) => a.date < b.date ? 1 : -1);
  const kolik = narrow() ? 3 : 5, arr = newsAll || fresh.length <= kolik + 1 ? fresh : fresh.slice(0, kolik), left = fresh.length - arr.length;
  $('news').innerHTML = fresh.length ? arr.map(n => `<button type="button" class="item" data-t="${esc(n.ticker)}" aria-haspopup="dialog"><span class="who"><b>${jmeno(n.ticker)}</b><span class="${cls(n.chg_pct)} tn">${pct(n.chg_pct, 1)}</span></span>
      <span class="tx">${newsText(n.text)}</span><span class="src">${zdroj(n)}</span></button>`).join('') + (left ? `<button type="button" class="more" id="newsmore">Zobrazit další zprávy (${left})</button>` : '')
    : '<p class="empty">Žádný titul se nepohnul tak výrazně, aby k němu vznikla zpráva.</p>';
}
$('news').addEventListener('click', e => {
  if (e.target.id === 'newsmore') { newsAll = true; drawNews(); return; }
  const t = e.target.closest('.item')?.dataset.t; if (t) openDetail(t);
});

/* ---------- První vykreslení ---------- */
function drawNav() {
  $('nav').innerHTML = `${int(D.meta.nav)}<small>Kč</small>`;
  $('split').innerHTML = `<span class="nw">Cenné papíry a BTC ${int(D.meta.mv)} Kč</span>, <span class="nw">hotovost ${int(D.meta.cash)} Kč</span>`;
}
function render() {
  const M = D.meta;
  drawNav(); drawZive();
  $('fxwarn').textContent = M.fx_warn ?? '';
  $('fxwarn').hidden = !M.fx_warn;
  if (!$('fb').options[1]) {
    sortable($('pos'), posS, drawPos); sortable($('tr'), trS, drawTr);
    [...new Set(D.trades.map(t => t.broker))].sort().forEach(b => $('fb').append(new Option(b)));
  }
  drawNews(); drawPos(); drawTr(); drawOth();

  const sumRow = (v, mid = '') => `<tr class="sumrow"><td class="l">Celkem</td>${mid}<td class="${mid ? '' : cls(v)}">${mid ? int(v) : sign(v)}</td></tr>`;
  $('cash').tBodies[0].innerHTML = [...D.cash].sort((a, b) => b.czk - a.czk).map(c =>
    `<tr><td class="l">${esc(c.broker)}</td><td class="l">${esc(c.ccy)}</td><td>${num(c.bal)}</td><td>${int(c.czk)}</td></tr>`).join('') + sumRow(M.cash, '<td></td><td></td>');
  const ag = {}; D.others.forEach(o => { ag[o.typ] = (ag[o.typ] || 0) + o.czk; });
  $('oagg').tBodies[0].innerHTML = Object.entries(ag).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([k, v]) =>
    `<tr><td class="l wr">${esc(k)}</td><td class="${cls(v)}">${sign(v)}</td></tr>`).join('') + sumRow(total(Object.values(ag)));
  $('foot').innerHTML = `<p>Verze 1.3. Uložená data z ${day(M.asof)} ${M.asof.slice(11, 16)}, ${esc(M.price_note)}. ${esc(M.fx_src)}. ${SLUZBA ? 'Aktuální ceny jsou z Yahoo Finance, z německých burz asi o čtvrt hodiny zpožděné, na koruny je přepočítává uložený kurz.' : 'Živé ceny zatím nejsou zapnuté, platí uložené.'}</p>
    <p>Starší částky jsou přepočtené kurzem skutečných měnových konverzí. Realizovaný zisk u Patrie vychází z průměrné nákupní ceny.</p>`;
}
load();
