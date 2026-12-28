# -*- coding: utf-8 -*-
"""Aktualizace portfolia: Twelve Data + záloha Yahoo Finance + kurzy ČNB."""
import json, os, re, sys, time, urllib.request, urllib.parse
from datetime import date, datetime, timedelta, timezone
try:
    from zoneinfo import ZoneInfo
    PRAGUE = ZoneInfo('Europe/Prague')
except Exception:  # fallback, kdyby chyběla tzdata
    PRAGUE = None
import kurzy, srovnani

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def p(*a): return os.path.join(ROOT, *a)

def jload(path):
    with open(path, encoding='utf-8') as f: return json.load(f)
def jsave(path, obj):
    with open(path, 'w', encoding='utf-8') as f: json.dump(obj, f, ensure_ascii=False, indent=1)

def http_get(url, timeout=25):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) portfolio'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode('utf-8')

def z_cnb_den(txt):
    """Denní kurzovní lístek ČNB -> (den, {měna: Kč za jednotku}). Neúplný lístek je chyba."""
    radky = txt.strip().split('\n')
    d, m, r = radky[0].split(' ')[0].split('.')
    fx = {'CZK': 1.0}
    for line in radky[2:]:
        parts = line.split('|')
        if len(parts) != 5 or parts[3] not in kurzy.MENY: continue
        rate = float(parts[4].replace(',', '.')) / float(parts[2])
        fx[parts[3]] = round(rate, 6 if rate < 0.1 else 4)
    chybi = set(kurzy.MENY) - set(fx)
    if chybi: raise ValueError(f'v lístku chybí {", ".join(sorted(chybi))}')
    return f'{r}-{m}-{d}', fx

def fetch_fx(old, get=http_get):
    """Kurzy ČNB, při výpadku ECB, jinak poslední známé. `old` je obsah data/fx.json.
    Vrací (kurzy, popis zdroje, den kurzů, varování pro web nebo None)."""
    den_old = old.get('date') or '-'.join(reversed((re.findall(r'(\d+)\.(\d+)\.(\d{4})', old.get('src', '')) or [()])[0]))
    tecky = lambda den, mezera='': f'{mezera}'.join(f'{int(x)}.' for x in den.split('-')[:0:-1]) + mezera + den[:4]
    try:
        den, fx = z_cnb_den(get('https://www.cnb.cz/cs/financni-trhy/devizovy-trh/'
                                'kurzy-devizoveho-trhu/kurzy-devizoveho-trhu/denni_kurz.txt'))
        return {**old['fx'], **fx}, f'ČNB fixing {tecky(den)}', den, None
    except Exception as e:
        print(f'[WARN] ČNB nedostupná ({e}).', file=sys.stderr)
    ecb = lambda den: f'Kurzy ČNB se nepodařilo stáhnout, platí kurzy ECB k {tecky(den, " ")}.'
    try:
        den, fx = kurzy.z_ecb(get(kurzy.ECB_DEN))
        if den <= den_old:      # nic novějšího není (např. víkend); kurzy ECB z dřívějška ale dál znamenají výpadek
            return dict(old['fx']), old['src'], den_old, ecb(den_old) if old['src'].startswith('ECB') else None
        return {**old['fx'], **fx}, f'ECB {tecky(den)}', den, ecb(den)
    except Exception as e:
        print(f'[WARN] ECB nedostupná ({e}).', file=sys.stderr)
    k_datu = f'kurzy k {tecky(den_old, " ")}' if den_old else 'poslední známé kurzy'
    return dict(old['fx']), old['src'], den_old, f'Kurzy ČNB ani ECB se nepodařilo stáhnout, platí {k_datu}.'

def fetch_prices(seed):
    key = os.environ.get('TWELVE_DATA_KEY', '').strip()
    prices = {t: dict(v) for t, v in seed.items()}
    fetched, failed = [], []
    if not key:
        return prices, fetched, list(prices)
    waited429, first = False, True
    for t, cfg in prices.items():
        if t in YAHOO:                      # TD tyto tituly trvale nezná (404) → rovnou Yahoo
            failed.append(t); continue
        if not first: time.sleep(8.5)      # free tier: 8 požadavků/min
        first = False
        for attempt in (1, 2):
            try:
                params = {'symbol': cfg['q'], 'apikey': key}
                if cfg.get('exchange'): params['exchange'] = cfg['exchange']
                raw = json.loads(http_get('https://api.twelvedata.com/price?'
                                          + urllib.parse.urlencode(params)))
                if isinstance(raw, dict) and raw.get('code') == 429:
                    if attempt == 1 and not waited429:   # jednou za běh počkat, pak rovnou Yahoo
                        waited429 = True; time.sleep(61); continue
                    raise RuntimeError('rate limit')
                px = float(raw['price'])
                if cfg.get('divide'): px /= cfg['divide']
                if px > 0:
                    cfg['px'] = round(px, 4); fetched.append(t)
                else:
                    failed.append(t)
                break
            except Exception as e:
                if attempt == 2:
                    failed.append(t)
                    print(f'[WARN] TD {t}: {e}', file=sys.stderr)
    return prices, fetched, failed

# ---------- Yahoo Finance záloha ----------
YAHOO = {'BOSS': ('BOSS.DE', 1), 'P911': ('P911.DE', 1), 'NOV': ('NOV.DE', 1),
         'VOW3': ('VOW3.DE', 1), 'CSPX': ('CSPX.L', 1), 'WIZZ': ('WIZZ.L', 100),
         'EVO': ('EVO.ST', 1), '4GLD': ('4GLD.DE', 1), 'BTC': ('BTC-USD', 1),
         '000660': ('000660.KS', 1)}

# práh pro breaking-news alert v % (výchozí 2.5; krypto se hýbe běžně, proto výš)
ALERT_TH = {'BTC': 5.0}

def fetch_yahoo(prices, failed):
    recovered = []
    for t in list(failed):
        sym, div = YAHOO.get(t, (t, 1))
        try:
            time.sleep(1.5)
            raw = json.loads(http_get(
                f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}'
                '?range=1d&interval=1d'))
            px = raw['chart']['result'][0]['meta']['regularMarketPrice'] / div
            last = prices[t]['px']
            if px > 0 and (last <= 0 or 0.33 < px / last < 3):
                prices[t]['px'] = round(px, 4)
                recovered.append(t); failed.remove(t)
            else:
                print(f'[WARN] Yahoo {t}: {px} neprošlo kontrolou vs {last}', file=sys.stderr)
        except Exception as e:
            print(f'[WARN] Yahoo {t} ({sym}): {e}', file=sys.stderr)
    return recovered

def ztenci(ceny, dnes):
    """Posledních 400 dní nechá denně, starší ceny jednu za týden. První den zůstane, měří se od něj 5 let."""
    mez = (date.fromisoformat(dnes) - timedelta(days=400)).isoformat()
    tydny = {date.fromisoformat(c[0]).isocalendar()[:2]: c for c in ceny if c[0] < mez}
    stare = list(tydny.values())
    if stare and stare[0] != ceny[0]: stare.insert(0, ceny[0])
    return stare + [c for c in ceny if c[0] >= mez]

def fetch_series(positions, get=http_get, dnes=None):
    """Z jednoho dotazu na titul vrátí dvojici:
    denní svíčky za ~3 měsíce (vč. dnešní rozehrané) [datum, open, high, low, close, volume],
    ze kterých stránky berou závěry obchodních dnů, a závěry za 5 let [datum, close] pro delší grafy."""
    series, zavery = {}, {}
    dnes = dnes or datetime.now(PRAGUE or timezone.utc).date().isoformat()
    od = (date.fromisoformat(dnes) - timedelta(days=92)).isoformat()
    tz = PRAGUE or timezone.utc
    for i, tk in enumerate(sorted({pos['ticker'] for pos in positions})):
        sym, div = YAHOO.get(tk, (tk, 1))
        if i: time.sleep(1.3)
        try:
            res = json.loads(get(
                f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}'
                '?range=5y&interval=1d'))['chart']['result'][0]
            ser = []
            q = res['indicators']['quote'][0]
            n = len(res.get('timestamp') or [])
            col = lambda k: (q.get(k) or [None] * n)
            for t_, o, h, l, c, v in zip(res.get('timestamp') or [], col('open'), col('high'),
                                         col('low'), col('close'), col('volume')):
                if c is None: continue
                d = datetime.fromtimestamp(t_, tz=timezone.utc).astimezone(tz).strftime('%Y-%m-%d')
                if c > 0:
                    r4 = lambda x: round(float(x if x is not None else c) / div, 4)
                    ser.append([d, r4(o), r4(h), r4(l), r4(c), int(v or 0)])
            if ser:
                zavery[tk] = [[x[0], x[4]] for x in ser]
                svicky = [x for x in ser[-70:] if x[0] >= od]
                if svicky: series[tk] = svicky
        except Exception as e:
            print(f'[WARN] svíčky {tk} ({sym}): {e}', file=sys.stderr)
    return series, zavery

def compute(static, prices, fx):
    positions = []
    for pos in static['positions']:
        px = prices[pos['ticker']]['px']; r = fx[pos['ccy']]
        mv = pos['qty'] * px * r
        pl = pos['qty'] * (px - pos['avg']) * r
        positions.append(dict(pos, price=px, mv=round(mv), pl=round(pl),
                              plpct=round((px - pos['avg']) / pos['avg'] * 100, 1) if pos['avg'] else 0))
    cash = [dict(c, czk=round(c['bal'] * fx[c['ccy']])) for c in static['cash']]
    mv = sum(x['mv'] for x in positions); csh = sum(x['czk'] for x in cash)
    nav = mv + csh; dep = static['deposits']
    return positions, cash, dict(nav=round(nav), mv=round(mv), cash=round(csh),
                                 deposits=dep, gain=round(nav - dep),
                                 gainpct=round((nav - dep) / dep * 100, 1))

def thin_history(hist, today):
    """Ředění historie NAV (idempotentní): posledních 120 dní vše (3–5 bodů/den),
    starší dny roku 2026+ jeden bod/den (poslední snapshot), roky před 2026 jen
    poslední bod měsíce. Tvrdý ořez by po čase smazal backfill 2022–2025."""
    from datetime import date, timedelta
    y, m, d = map(int, today.split('-'))
    cut = (date(y, m, d) - timedelta(days=120)).isoformat()
    keep, recent = {}, []
    for h in hist:                                   # hist je chronologicky
        ds = h['ts'][:10]
        if ds >= cut: recent.append(h); continue
        keep[ds if ds >= '2026-01-01' else ds[:7]] = h
    out = list(keep.values()) + recent
    out.sort(key=lambda h: h['ts'])
    return out

def xirr(flows, nav, asof):
    from datetime import date
    def d(s): y, m, dd = map(int, s.split('-')); return date(y, m, dd)
    cf = [(d(f['date']), -f['amt']) for f in flows] + [(d(asof), nav)]
    t0 = cf[0][0]
    def npv(r):
        return sum(a / (1 + r) ** ((dt - t0).days / 365.25) for dt, a in cf)
    lo, hi = -0.95, 5.0
    for _ in range(120):
        mid = (lo + hi) / 2
        if npv(lo) * npv(mid) <= 0: hi = mid
        else: lo = mid
    return round((lo + hi) / 2 * 100, 1)

def zapis_stranky(payload, koren=ROOT):
    """Data pro verzi 1.3 do jejího souboru, pro starší verze 1.1 a 1.2 do stránky z šablony."""
    data = json.dumps(payload, ensure_ascii=False)
    with open(os.path.join(koren, 'docs', 'v1.3', 'data.json'), 'w', encoding='utf-8') as f: f.write(data)
    with open(os.path.join(koren, 'docs', 'template.html'), encoding='utf-8') as f: tpl = f.read()
    with open(os.path.join(koren, 'docs', 'index.html'), 'w', encoding='utf-8') as f: f.write(tpl.replace('__DATA__', data))

def zapis_historii(zavery, drzene, dnes, koren=ROOT):
    """Závěry za 5 let do vlastního souboru, stránka si ho stáhne až s delším obdobím.
    Titul, který se tentokrát nestáhl, si nechá minulé ceny."""
    cesta = os.path.join(koren, 'docs', 'v1.3', 'historie.json')
    stare = jload(cesta) if os.path.exists(cesta) else {}
    h = {t: ztenci(zavery[t], dnes) if t in zavery else stare[t] for t in sorted(drzene) if t in zavery or t in stare}
    radky = [f'{json.dumps(t)}: {json.dumps(c, separators=(",", ":"))}' for t, c in h.items()]
    with open(cesta, 'w', encoding='utf-8') as f: f.write('{\n' + ',\n'.join(radky) + '\n}\n')

def main():
    static = jload(p('data', 'portfolio.json'))
    seed = jload(p('data', 'prices.json'))
    fxold = jload(p('data', 'fx.json'))

    fx, fx_src, fx_den, fx_warn = fetch_fx(fxold)
    if fx_warn: print(f'::warning::{fx_warn}')
    try:                                    # historické fixingy pro ledger.py, dny z výpadku se doplní samy
        cnb = p('data', 'cnb.json')
        kurzy.uloz(cnb, kurzy.dopln(kurzy.nacti(cnb), http_get))
    except Exception as e:
        print(f'[WARN] historické kurzy ČNB nedoplněny ({e}).', file=sys.stderr)
    prices, ok, failed = fetch_prices(seed)
    rec = fetch_yahoo(prices, failed)
    held = {pos['ticker'] for pos in static['positions']}
    series, zavery = fetch_series(static['positions'] + [{'ticker': srovnani.TITUL}])   # srovnání potřebuje fond i po prodeji
    series = {t: s for t, s in series.items() if t in held}
    if series: jsave(p('data', 'series.json'), series)          # při výpadku Yahoo ponechat minulé
    elif os.path.exists(p('data', 'series.json')): series = jload(p('data', 'series.json'))

    positions, cash, meta = compute(static, prices, fx)
    tz = PRAGUE or timezone.utc
    now = datetime.now(timezone.utc).astimezone(tz).strftime('%Y-%m-%dT%H:%M')
    meta['asof'] = now
    meta['irr'] = xirr(static['flows'], meta['nav'], now[:10])
    meta['fx_src'] = fx_src
    meta['fx_warn'] = fx_warn
    note = f'{len(ok)}/{len(prices)} cen z Twelve Data'
    if rec: note += f'; {len(rec)} z Yahoo ({", ".join(rec)})'
    if failed: note += f'; bez aktualizace: {", ".join(failed)}'
    meta['price_note'] = note

    hist = jload(p('data', 'nav_history.json'))

    # detekce pohybů >= 2,5 % vs poslední snapshot s cenami -> alerty pro news agenta
    prev_snap = next((h['px'] for h in reversed(hist) if h.get('px')), None)
    alerts = []
    if prev_snap:
        for t, cfg in prices.items():
            if t not in held: continue                    # prodané tituly news agenta nezajímají
            p0 = prev_snap.get(t); p1 = cfg['px']
            if p0 and p1 and p0 > 0:
                chg = (p1 / p0 - 1) * 100
                if abs(chg) >= ALERT_TH.get(t, 2.5):
                    alerts.append(dict(ticker=t, chg_pct=round(chg, 2),
                                       px_prev=p0, px_now=p1, ts=now))
    jsave(p('data', 'alerts_pending.json'), alerts)   # vždy přepsat celý (staré zahodit)

    cashccy = {}
    for c in static['cash']:
        cashccy[c['ccy']] = round(cashccy.get(c['ccy'], 0) + c['bal'], 2)
    hist.append(dict(ts=now, nav=meta['nav'], mv=meta['mv'], cash=meta['cash'],
                     px={t: v['px'] for t, v in prices.items()},
                     fx=dict(fx), cashccy=cashccy))
    hist = thin_history(hist, now[:10])

    jsave(p('data', 'prices.json'), prices)
    jsave(p('data', 'fx.json'), dict(fx=fx, src=fx_src, date=fx_den))
    jsave(p('data', 'nav_history.json'), hist)

    news_path = p('data', 'news.json')
    news = jload(news_path) if os.path.exists(news_path) else []

    try:
        sp = srovnani.pro_web(p('data', 'sp500.json'), zavery.get(srovnani.TITUL), static['flows'],
                              [srovnani.den(h['ts']) for h in hist], kurzy.nacti(p('data', 'cnb.json')))
    except Exception as e:                  # bez srovnání zůstane graf jen s portfoliem
        sp = []
        print(f'::warning::Srovnání s S&P 500 se nespočítalo: {e}')

    payload = dict(meta=meta, fx=fx, history=hist, positions=positions, cash=cash,
                   trades=static['trades'], others=static['others'], flows=static['flows'],
                   news=news, series=series, srovnani=sp)

    zapis_stranky(payload)
    zapis_historii(zavery, held, now[:10])
    print(f'OK: NAV {meta["nav"]:,} Kč | {note} | {fx_src}')

if __name__ == '__main__':
    main()
