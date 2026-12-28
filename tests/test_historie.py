"""Pětiletá historie cen pro graf v detailu titulu. Spuštění: python -m unittest discover tests"""
import json, os, sys, tempfile, unittest
from datetime import date, datetime, timedelta, timezone

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'scripts'))
import update

DNES = date(2026, 12, 28)


def yahoo(dni, cena=lambda i: 100 + i):
    """Odpověď Yahoo: denní svíčky za posledních `dni` dní, poslední z nich dnes."""
    cas = [int(datetime(DNES.year, DNES.month, DNES.day, 15, tzinfo=timezone.utc).timestamp()) - 86400 * i for i in range(dni)][::-1]
    c = [cena(i) for i in range(dni)]
    return json.dumps({'chart': {'result': [{'timestamp': cas, 'indicators': {'quote': [
        {'open': c, 'high': c, 'low': c, 'close': c, 'volume': [1] * dni}]}}]}})


class Historie(unittest.TestCase):
    def test_jeden_dotaz_da_svicky_i_pet_let_zaveru(self):
        adresy = []
        def get(url): adresy.append(url); return yahoo(1800)
        svicky, zavery = update.fetch_series([{'ticker': 'AAA'}, {'ticker': 'AAA'}], get, DNES.isoformat())
        self.assertEqual(len(adresy), 1)
        self.assertIn('range=5y', adresy[0])
        self.assertEqual(len(svicky['AAA']), 70)
        self.assertEqual(svicky['AAA'][-1], ['2026-12-28', 1899, 1899, 1899, 1899, 1])
        self.assertEqual(len(zavery['AAA']), 1800)
        self.assertEqual(zavery['AAA'][-1], ['2026-12-28', 1899])

    def test_svicky_nesahaji_dal_nez_tri_mesice(self):
        tydny = json.loads(yahoo(700)); r = tydny['chart']['result'][0]
        r['timestamp'] = r['timestamp'][::-7][::-1]
        for k, v in r['indicators']['quote'][0].items(): r['indicators']['quote'][0][k] = v[::-7][::-1]
        svicky, _ = update.fetch_series([{'ticker': 'AAA'}], lambda u: json.dumps(tydny), DNES.isoformat())
        self.assertGreaterEqual(svicky['AAA'][0][0], (DNES - timedelta(days=92)).isoformat())

    def test_starsi_ceny_zustanou_po_tydnech_a_prvni_den_se_neztrati(self):
        dny = [(DNES - timedelta(days=i)).isoformat() for i in range(1800)][::-1]
        ven = update.ztenci([[d, 1] for d in dny], DNES.isoformat())
        self.assertEqual(ven[0][0], dny[0])
        mez = (DNES - timedelta(days=400)).isoformat()
        self.assertEqual([d for d, _ in ven if d >= mez], [d for d in dny if d >= mez])
        stare = [date.fromisoformat(d) for d, _ in ven[1:] if d < mez]
        self.assertTrue(all((b - a).days == 7 for a, b in zip(stare, stare[1:-1])))

    def test_vypadek_titulu_ponecha_starou_historii_a_prodany_zmizi(self):
        with tempfile.TemporaryDirectory() as r:
            os.makedirs(r + '/docs/v1.3')
            update.zapis_historii({'AAA': [['2026-12-27', 1]], 'BBB': [['2026-12-27', 2]], 'CCC': [['2026-12-27', 3]]}, {'AAA', 'BBB', 'CCC'}, '2026-12-27', r)
            update.zapis_historii({'AAA': [['2026-12-28', 5]]}, {'AAA', 'BBB'}, '2026-12-28', r)
            with open(r + '/docs/v1.3/historie.json', encoding='utf-8') as f: h = json.load(f)
        self.assertEqual(h, {'AAA': [['2026-12-28', 5]], 'BBB': [['2026-12-27', 2]]})

    def test_robot_historii_ulozi_do_repozitare(self):
        koren = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(koren, '.github', 'workflows', 'update.yml'), encoding='utf-8') as f:
            self.assertRegex(f.read(), r'git add .*docs/v1\.3/historie\.json')


if __name__ == '__main__':
    unittest.main()
