# -*- coding: utf-8 -*-
"""Aktualizace portfolia: Twelve Data + záloha Yahoo Finance + kurzy ČNB."""
import json, os, re, sys, time, urllib.request, urllib.parse
from datetime import datetime, timezone
try:
    from zoneinfo import ZoneInfo
    PRAGUE = ZoneInfo('Europe/Prague')
except Exception:  # fallback, kdyby chyběla tzdata
    PRAGUE = None
import kurzy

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

def fetch_cnb_prev(old_fx):
    """Předchozí ČNB fixing (předposlední vyhlášený den) — pro denní změnu s kurzem.
    Na přelomu roku dotáhne i loňský soubor. Když se nepodaří, vrátí old_fx
    (kurzová složka denní změny pak vyjde ~0)."""
    prev = dict(old_fx)
    try:
        yr = datetime.now(timezone.utc).astimezone(PRAGUE or timezone.utc).year
        days = []                                          # [(datum, {code: rate})] chronologicky
        for y in (yr - 1, yr):                             # loni + letos (kvůli přelomu roku)
            try:
                txt = http_get('https://www.cnb.cz/cs/financni-trhy/devizovy-trh/'
                               f'kurzy-devizoveho-trhu/kurzy-devizoveho-trhu/rok.txt?rok={y}')
                lines = [l for l in txt.strip().split('\n') if '|' in l]
                if len(lines) < 2: continue
                cols = [(float(h.split(' ')[0]), h.split(' ')[1]) for h in lines[0].split('|')[1:]]
                for ln in lines[1:]:                       # každý rok s vlastní hlavičkou
                    parts = ln.split('|')
                    if len(parts) != len(cols) + 1: continue
                    rec = {'CZK': 1.0}
                    for (qty, code), val in zip(cols, parts[1:]):
                        try: rec[code] = round(float(val.replace(',', '.')) / qty, 4)
                        except ValueError: pass
                    days.append((parts[0], rec))
            except Exception:
                pass
        if len(days) >= 2:
            prev.update(days[-2][1])                       # předposlední vyhlášený den
    except Exception as e:
        print(f'[WARN] ČNB předchozí fixing nedostupný ({e}).', file=sys.stderr)
    return prev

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

def fetch_prev_close(positions):
    """Poslední DVĚ uzavřené denní close (svíčky přede dneškem) pro denní změnu:
    včerejší close vs předvčerejší close. Dnešní rozpracovaná svíčka se ignoruje.
    Zároveň vrací denní svíčky OHLCV za ~3 měsíce (vč. dnešní rozehrané) pro
    grafy tickerů 7D/30D v rozbaleném řádku pozice: [datum, open, high, low, close, volume]."""
    out, series = {}, {}
    tz = PRAGUE or timezone.utc
    today = datetime.now(timezone.utc).astimezone(tz).strftime('%Y-%m-%d')
    for i, tk in enumerate(sorted({pos['ticker'] for pos in positions})):
        sym, div = YAHOO.get(tk, (tk, 1))
        if i: time.sleep(1.3)
        try:
            res = json.loads(http_get(
                f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}'
                '?range=3mo&interval=1d'))['chart']['result'][0]
            closes, ser = [], []
            q = res['indicators']['quote'][0]
            n = len(res.get('timestamp') or [])
            col = lambda k: (q.get(k) or [None] * n)
            for t_, o, h, l, c, v in zip(res.get('timestamp') or [], col('open'), col('high'),
                                         col('low'), col('close'), col('volume')):
                if c is None: continue
                d = datetime.fromtimestamp(t_, tz=timezone.utc).astimezone(tz).strftime('%Y-%m-%d')
                if d < today: closes.append(float(c))
                if c > 0:
                    r4 = lambda x: round(float(x if x is not None else c) / div, 4)
                    ser.append([d, r4(o), r4(h), r4(l), r4(c), int(v or 0)])
            if len(closes) >= 2 and closes[-1] > 0 and closes[-2] > 0:
                out[tk] = (round(closes[-1] / div, 4), round(closes[-2] / div, 4))
            if ser: series[tk] = ser[-70:]
        except Exception as e:
            print(f'[WARN] prev-close {tk} ({sym}): {e}', file=sys.stderr)
    return out, series

def compute(static, prices, fx, prev_px, fx_prev):
    positions = []
    for pos in static['positions']:
        px = prices[pos['ticker']]['px']; r = fx[pos['ccy']]
        mv = pos['qty'] * px * r
        pl = pos['qty'] * (px - pos['avg']) * r
        # denní změna (varianta C na uzavřených cenách): rozdíl posledních dvou
        # uzavřených close — včerejší close × dnešní fixing − předvčerejší close
        # × včerejší fixing (ČNB mid, bez poplatku)
        pcs = prev_px.get(pos['ticker']); rp = fx_prev.get(pos['ccy'], r)
        dch = round(pos['qty'] * (pcs[0] * r - pcs[1] * rp)) if pcs else None
        positions.append(dict(pos, price=px, mv=round(mv), pl=round(pl),
                              plpct=round((px - pos['avg']) / pos['avg'] * 100, 1) if pos['avg'] else 0,
                              dch=dch))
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
    fx_prev = fetch_cnb_prev(fxold['fx'])
    prices, ok, failed = fetch_prices(seed)
    rec = fetch_yahoo(prices, failed)
    prev_px, series = fetch_prev_close(static['positions'])
    if series: jsave(p('data', 'series.json'), series)          # při výpadku Yahoo ponechat minulé
    elif os.path.exists(p('data', 'series.json')): series = jload(p('data', 'series.json'))

    positions, cash, meta = compute(static, prices, fx, prev_px, fx_prev)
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
    held = {pos['ticker'] for pos in static['positions']}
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

    payload = dict(meta=meta, fx=fx, history=hist, positions=positions, cash=cash,
                   trades=static['trades'], others=static['others'], flows=static['flows'],
                   news=news, series=series)

    tpl = open(p('docs', 'template.html'), encoding='utf-8').read()
    html = tpl.replace('__DATA__', json.dumps(payload, ensure_ascii=False))
    open(p('docs', 'index.html'), 'w', encoding='utf-8').write(html)
    print(f'OK: NAV {meta["nav"]:,} Kč | {note} | {fx_src}')

if __name__ == '__main__':
    main()
