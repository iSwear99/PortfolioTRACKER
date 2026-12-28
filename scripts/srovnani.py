# -*- coding: utf-8 -*-
"""Srovnání s S&P 500: kolik by dnes měly stejné vklady ve stejné dny v indexu.

Index zastupuje fond CSPX (USD, dividendy zůstávají v ceně). Každý vklad za něj „nakoupí“ kusy
závěrečnou cenou a fixingem ČNB toho dne, výběr je „prodá“.
"""
import json, os
from datetime import date, timedelta
import kurzy

TITUL, MENA = 'CSPX', 'USD'


def den(ts):
    """Obchodní den snímku; noční běh patří ještě k předchozímu dni."""
    return ts[:10] if int(ts[11:13]) >= 9 else (date.fromisoformat(ts[:10]) - timedelta(days=1)).isoformat()


def dopln(ceny, nove):
    """Přidá nové závěry [[den, cena]] k uloženým. Yahoo vydá jen 5 let, starší dny proto zůstávají z dřívějška.
    Po splitu přepočte Yahoo celou řadu, starší ceny se podle společného dne přepočtou také."""
    if not nove: return dict(ceny)
    d0, p0 = nove[0]
    pomer = p0 / ceny[d0] if ceny.get(d0) else 1
    if abs(pomer - 1) < .01: pomer = 1
    ven = {d: round(p * pomer, 4) if pomer != 1 else p for d, p in ceny.items() if d < d0}
    ven.update(map(tuple, nove))
    return dict(sorted(ven.items()))


def hodnoty(toky, dny, ceny, fixingy):
    """[[den, hodnota v Kč]] pro každý z dnů."""
    toky = sorted((f for f in toky if f['amt']), key=lambda f: f['date'])
    if not ceny or (toky and toky[0]['date'] < min(ceny)):
        raise ValueError(f'chybí cena {TITUL} ke dni prvního vkladu')
    rada = sorted(ceny)
    def kus(d):                                      # cena jednoho kusu v Kč
        return ceny[max(x for x in rada if x <= d)] * kurzy.kurz(fixingy, MENA, d)
    nakup = [(f['date'], f['amt'] / kus(f['date'])) for f in toky]
    return [[d, round(sum(k for f, k in nakup if f <= d) * kus(d))] for d in sorted(set(dny)) if d >= rada[0]]


def pro_web(cesta, nove, toky, dny, fixingy):
    """Doplní uložené ceny a vrátí řadu pro graf."""
    ceny = {}
    if os.path.exists(cesta):
        with open(cesta, encoding='utf-8') as f: ceny = json.load(f)
    if nove:
        ceny = dopln(ceny, nove)
        with open(cesta, 'w', encoding='utf-8') as f: json.dump(ceny, f, separators=(',', ':'))
    return hodnoty(toky, dny, ceny, fixingy)
