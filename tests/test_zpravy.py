"""Zápis zpráv od news agenta. Spuštění: python -m unittest discover tests"""
import json, os, sys, tempfile, unittest

KOREN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(KOREN, 'scripts'))
import zpravy

ALERTY = [{'ticker': 'NU', 'ts': '2026-12-17T01:23'}, {'ticker': 'WIX', 'ts': '2026-12-17T01:23'}]
NU = {'ticker': 'NU', 'date': '2026-12-17', 'chg_pct': 3.1, 'text': 'Zpráva s "uvozovkami" a \\ lomítkem.',
      'source': None, 'source_time': None}
STARA = dict(NU, date='2026-11-01', text='Starší zpráva.')
DATA = '{"meta": {"nav": 1}, "news": []}'
STRANKA = '<script>\nconst D = {"meta": {"nav": 1}, "news": []};\nconst CZK = 1;\n</script>'


def cti(*cesta):
    with open(os.path.join(*cesta), encoding='utf-8', newline='') as f: return f.read()


class Zpravy(unittest.TestCase):
    def test_titul_bez_zpravy_se_ohlasi(self):
        self.assertEqual(zpravy.chybejici(ALERTY, [], [NU]), ['WIX'])

    def test_prazdny_text_neni_zprava(self):
        self.assertEqual(zpravy.chybejici(ALERTY, [], [dict(NU, text=' ')]), ['NU', 'WIX'])

    def test_dopoledni_zprava_nevyridi_vecerni_pohyb(self):
        self.assertEqual(zpravy.chybejici(ALERTY[:1], [NU], [NU]), ['NU'])
        self.assertEqual(zpravy.chybejici(ALERTY[:1], [NU], [dict(NU, chg_pct=5.2, text='Nový pohyb.')]), [])

    def test_smazana_historie_neprojde(self):
        with self.assertRaises(ValueError): zpravy.zkontroluj([STARA], [NU])

    def test_poskozeny_zaznam_neprojde(self):
        for vada in ([{'ticker': 'NU'}], [dict(NU, chg_pct='3 %')], [dict(NU, date='17. 12.')], {'NU': 1}, ['NU']):
            with self.subTest(vada=vada), self.assertRaises(ValueError): zpravy.zkontroluj([], vada)

    def test_html_ve_zprave_neprojde(self):
        """v1.1 vkládá zprávy do stránky bez ošetření, agent je přitom skládá z cizích webů."""
        for pole in ('ticker', 'text', 'source', 'source_time'):
            with self.subTest(pole=pole), self.assertRaises(ValueError):
                zpravy.zkontroluj([], [dict(NU, **{pole: '</script><img src=x onerror=alert(1)>'})])

    def test_zmena_musi_byt_skutecne_cislo(self):
        with self.assertRaises(ValueError): zpravy.zkontroluj([], [dict(NU, chg_pct=float('nan'))])

    def test_stranka_se_zmeni_jen_ve_zpravach(self):
        html = cti(KOREN, 'docs', 'index.html')
        stare = json.loads(html.split('const D = ', 1)[1].split(';\nconst CZK')[0].split(';\r\nconst CZK')[0])['news']
        self.assertEqual(zpravy.vloz(html, stare), html)
        nova = zpravy.vloz(html, stare + [NU])
        self.assertIn(json.dumps(NU, ensure_ascii=False), nova)
        self.assertEqual(zpravy.vloz(nova, stare), html)


class Zapis(unittest.TestCase):
    def zapis(self, nove):
        """Spustí celý zápis nad dočasným repozitářem; vrátí (kód, složka, výstup pro workflow)."""
        r = tempfile.TemporaryDirectory(); self.addCleanup(r.cleanup); r = r.name
        os.mkdir(r + '/data'); os.mkdir(r + '/docs')
        def uloz(cesta, txt):
            with open(f'{r}/{cesta}', 'w', encoding='utf-8', newline='') as f: f.write(txt)
        uloz('data/news.json', json.dumps([STARA])); uloz('data/alerts_pending.json', json.dumps(ALERTY))
        os.mkdir(r + '/docs/v1.3'); uloz('docs/v1.3/data.json', DATA)
        uloz('docs/index.html', STRANKA); uloz('nove.json', nove); uloz('vystup', '')
        return zpravy.main(r + '/nove.json', koren=r, vystup=r + '/vystup'), r, cti(r, 'vystup')

    def test_ulozi_zpravy_a_ohlasi_chybejici(self):
        kod, r, vystup = self.zapis(json.dumps([STARA, NU], ensure_ascii=False))
        self.assertEqual((kod, vystup), (0, 'chybi=WIX\n'))
        self.assertEqual(json.loads(cti(r, 'data', 'news.json')), [STARA, NU])
        self.assertEqual(json.loads(cti(r, 'data', 'alerts_pending.json')), ALERTY[1:])
        self.assertIn('Zpráva s', cti(r, 'docs', 'index.html'))
        self.assertEqual(json.loads(cti(r, 'docs', 'v1.3', 'data.json')), {'meta': {'nav': 1}, 'news': [STARA, NU]})

    def test_poskozeny_soubor_nic_neprepise(self):
        for nove in ('[{"ticker": "NU"', json.dumps([NU])):
            with self.subTest(nove=nove[:20]):
                kod, r, _ = self.zapis(nove)
                self.assertEqual(kod, 2)
                self.assertEqual(json.loads(cti(r, 'data', 'news.json')), [STARA])
                self.assertEqual(cti(r, 'docs', 'index.html'), STRANKA)
                self.assertEqual(cti(r, 'docs', 'v1.3', 'data.json'), DATA)


class Workflow(unittest.TestCase):
    def test_oba_behy_ukladaji_data_verze_13(self):
        for f in ('news.yml', 'update.yml'):
            with self.subTest(f=f): self.assertRegex(cti(KOREN, '.github', 'workflows', f), r'git add .*docs/v1\.3/data\.json')

    def test_agent_dostane_jen_token_pro_cteni(self):
        """Bez github_token si akce vymění přihlášení za token aplikace s právem zápisu."""
        uloha = cti(KOREN, '.github', 'workflows', 'news.yml').split('\n  zapis:')[0]
        self.assertIn('contents: read', uloha)
        self.assertIn('github_token: ${{ github.token }}', uloha)


if __name__ == '__main__':
    unittest.main()
