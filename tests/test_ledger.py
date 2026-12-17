"""Účetnictví nesmí záviset na dnešním kurzu. Spuštění: python -m unittest discover tests"""
import contextlib, io, json, os, sys, tempfile, unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'scripts'))
import ledger

CNB = {'2026-01-05': {'USD': 20}, '2026-02-02': {'USD': 25}, '2026-12-17': {'USD': 23}}


def spust(usd_dnes, cnb=CNB):
    """Nákup 1 ks za 10 USD bez konverze (kurz musí dodat záloha) a prodej za 11 USD."""
    with tempfile.TemporaryDirectory() as r:
        os.mkdir(r + '/data')
        def zapis(n, o):
            with open(f'{r}/data/{n}.json', 'w', encoding='utf-8') as f: json.dump(o, f)
        t = lambda d, q, c: dict(date=d, broker='IBKR', ticker='AAA', typ='Stock', ccy='USD',
                                 qty=q, price=c, mult=1, fee=0, rpl=0)
        zapis('portfolio', dict(trades=[t('2026-01-06', 1, 10), t('2026-02-02', -1, 11)], others=[], flows=[],
                                positions=[], cash=[dict(broker='IBKR', ccy='USD', bal=1)], deposits=0))
        zapis('conversions', []); zapis('prices', {}); zapis('fx', dict(fx=dict(CZK=1, USD=usd_dnes)))
        zapis('cnb', cnb)
        ledger.ROOT = r
        with contextlib.redirect_stdout(io.StringIO()): ledger.run()
        with open(r + '/data/portfolio.json', encoding='utf-8') as f:
            return [(x['kurz_hist'], x['rplczk']) for x in json.load(f)['trades']]


class Ledger(unittest.TestCase):
    def test_zalozni_kurz_je_ze_dne_obchodu(self):
        self.assertEqual(spust(23), [(20, 0), (25, 75)])

    def test_vysledek_nezavisi_na_dnesnim_kurzu(self):
        self.assertEqual(spust(23), spust(30))

    def test_zastarala_tabulka_kurzu_skonci_chybou(self):
        with self.assertRaises(SystemExit): spust(23, {'2026-01-05': {'USD': 20}})


if __name__ == '__main__':
    unittest.main()
