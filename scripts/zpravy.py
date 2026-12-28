# -*- coding: utf-8 -*-
"""Zápis zpráv od news agenta: python scripts/zpravy.py CESTA_K_NOVEMU_news.json

Agent soubor jen napíše. Tady se zkontroluje a vloží do dat i do stránek, ceny se
přitom nestahují. Poškozený vstup nic nepřepíše (kód 2). Tituly, ke kterým zpráva
chybí, jdou do GITHUB_OUTPUT jako `chybi` a zůstanou v alerts_pending.json.
"""
import json, math, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def chybejici(alerty, stare, nove):
    """Tituly bez nové zprávy. Nezměněný záznam z téhož dne vysvětluje dřívější pohyb, ne tenhle."""
    mam = {(z['ticker'], z['date']) for z in nove if z['text'].strip() and z not in stare}
    return [a['ticker'] for a in alerty if (a['ticker'], a['ts'][:10]) not in mam]


def zkontroluj(stare, nove):
    if not isinstance(nove, list): raise ValueError('zprávy nejsou seznam')
    for z in nove:
        if not (isinstance(z, dict) and all(isinstance(z.get(k), str) for k in ('ticker', 'date', 'text'))
                and re.fullmatch(r'\d{4}-\d\d-\d\d', z['date'])
                and isinstance(z.get('chg_pct'), (int, float)) and math.isfinite(z['chg_pct'])):
            raise ValueError(f'poškozený záznam: {z}')
    # stránky zprávy ošetřují samy, tohle je pojistka: agent je skládá z cizích webů
    s_html = [z['ticker'] for z in nove if '<' in json.dumps(z)]
    if s_html: raise ValueError(f'zpráva obsahuje HTML: {s_html}')
    ztracene = {(z['ticker'], z['date']) for z in stare} - {(z['ticker'], z['date']) for z in nove}
    if ztracene: raise ValueError(f'chybí starší zprávy: {sorted(ztracene)}')


def vloz(html, zpravy):
    """Vymění zprávy v bloku `const D = …`, zbytek stránky nechá na bajt stejný."""
    m = re.search(r'const D = (.*);\r?\nconst CZK', html)
    if not m: raise ValueError('ve stránce chybí blok s daty')
    D = json.loads(m[1])
    D['news'] = zpravy
    return html[:m.start(1)] + json.dumps(D, ensure_ascii=False) + html[m.end(1):]


def cti(*cesta):
    with open(os.path.join(*cesta), encoding='utf-8', newline='') as f: return f.read()


def uloz(txt, *cesta):
    with open(os.path.join(*cesta), 'w', encoding='utf-8', newline='') as f: f.write(txt)


def main(cesta, koren=ROOT, vystup=None):
    try:
        nove = json.loads(cti(cesta))
        stare = json.loads(cti(koren, 'data', 'news.json'))
        zkontroluj(stare, nove)
        html = vloz(cti(koren, 'docs', 'index.html'), nove)
        data = dict(json.loads(cti(koren, 'docs', 'v1.3', 'data.json')), news=nove)
    except (OSError, ValueError) as e:
        print(f'::error::Zprávy se neuložily: {e}')
        return 2
    alerty = json.loads(cti(koren, 'data', 'alerts_pending.json'))
    chybi = chybejici(alerty, stare, nove)
    uloz(json.dumps(nove, ensure_ascii=False, indent=1), koren, 'data', 'news.json')
    uloz(json.dumps([a for a in alerty if a['ticker'] in chybi], ensure_ascii=False, indent=1),
         koren, 'data', 'alerts_pending.json')
    uloz(html, koren, 'docs', 'index.html')
    uloz(json.dumps(data, ensure_ascii=False), koren, 'docs', 'v1.3', 'data.json')
    if vystup:
        with open(vystup, 'a', encoding='utf-8', newline='') as f: f.write(f'chybi={",".join(chybi)}\n')
    print(f'OK: {len(alerty) - len(chybi)} z {len(alerty)} titulů má zprávu')
    return 0


if __name__ == '__main__':
    if len(sys.argv) != 2: sys.exit(__doc__)
    sys.exit(main(sys.argv[1], vystup=os.environ.get('GITHUB_OUTPUT')))
