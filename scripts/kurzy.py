# -*- coding: utf-8 -*-
"""Kurzy měn: historické fixingy ČNB v data/cnb.json.

Ledger z nich bere kurz ke dni obchodu, výsledek proto nezávisí na dnešním kurzu.
Doplnění chybějících dní: python scripts/kurzy.py (update.py to dělá sám).
"""
import json, os, re
from datetime import date

MENY = ('USD', 'EUR', 'GBP', 'SEK', 'DKK', 'HKD', 'KRW')
CNB_ROK = ('https://www.cnb.cz/cs/financni-trhy/devizovy-trh/kurzy-devizoveho-trhu/'
           'kurzy-devizoveho-trhu/rok.txt?rok=')
PRVNI_ROK = 2022
ECB_DEN = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'


def z_cnb_rok(txt):
    """Roční soubor ČNB -> {den: {měna: Kč za jednotku}}. Sada měn se může uprostřed
    roku změnit, soubor pak opakuje hlavičku s jinými sloupci."""
    tab, sloupce = {}, []
    for radek in txt.strip().splitlines():
        pole = radek.split('|')
        if not radek[:1].isdigit():
            sloupce = [(float(x.split(' ')[0]), x.split(' ')[1]) for x in pole[1:]]
            continue
        d, m, r = pole[0].split('.')
        tab[f'{r}-{m}-{d}'] = {mena: round(float(v.replace(',', '.')) / mnozstvi, 6)
                               for (mnozstvi, mena), v in zip(sloupce, pole[1:]) if mena in MENY and v.strip()}
    return tab


def z_ecb(xml):
    """Denní kurzy ECB (jednotek měny za euro) -> (den, {měna: Kč za jednotku})."""
    den = re.search(r"time=['\"]([\d-]+)", xml)[1]
    za_euro = {m: float(k) for m, k in re.findall(r"currency=['\"](\w+)['\"] rate=['\"]([\d.]+)", xml)}
    za_euro['EUR'] = 1.0
    fx = {'CZK': 1.0}
    for m in MENY:
        k = za_euro['CZK'] / za_euro[m]
        fx[m] = round(k, 6 if k < 0.1 else 4)
    return den, fx


def kurz(tab, mena, den):
    """Poslední fixing do dne včetně; před začátkem tabulky první známý."""
    if mena == 'CZK': return 1.0
    dny = [d for d in tab if mena in tab[d]]
    return tab[max((d for d in dny if d <= den), default=min(dny))][mena]


def dopln(tab, get, rok=None):
    """Stáhne roky od posledního známého dne a vrátí doplněnou tabulku."""
    od = int(max(tab)[:4]) if tab else PRVNI_ROK
    nova = dict(tab)
    for r in range(od, (rok or date.today().year) + 1):
        nova.update(z_cnb_rok(get(f'{CNB_ROK}{r}')))
    return dict(sorted(nova.items()))


def nacti(cesta):
    if not os.path.exists(cesta): return {}
    with open(cesta, encoding='utf-8') as f: return json.load(f)


def uloz(cesta, tab):
    with open(cesta, 'w', encoding='utf-8') as f: json.dump(tab, f, separators=(',', ':'))


if __name__ == '__main__':
    from update import http_get
    cesta = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'cnb.json')
    tab = dopln(nacti(cesta), http_get)
    uloz(cesta, tab)
    print(f'OK: {len(tab)} fixingů ČNB, {min(tab)} až {max(tab)}')
