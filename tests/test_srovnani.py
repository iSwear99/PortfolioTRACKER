"""Srovnání s S&P 500 se stejnými vklady. Spuštění: python -m unittest discover tests"""
import json, os, sys, tempfile, unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'scripts'))
import srovnani

KURZY = {'2026-01-02': {'USD': 20.0}, '2026-02-02': {'USD': 25.0}}
CENY = {'2026-01-02': 100, '2026-01-30': 110, '2026-02-02': 120, '2026-02-10': 150}


class Srovnani(unittest.TestCase):
    def test_vklad_nakoupi_index_kurzem_a_cenou_dne(self):
        toky = [{'date': '2026-01-02', 'amt': 2000}, {'date': '2026-02-02', 'amt': 3000}]
        # 2000 Kč / 20 / 100 = 1 ks, 3000 / 25 / 120 = 1 ks
        ven = srovnani.hodnoty(toky, ['2026-01-02', '2026-02-02', '2026-02-10'], CENY, KURZY)
        self.assertEqual(ven, [['2026-01-02', 2000], ['2026-02-02', 6000], ['2026-02-10', 7500]])

    def test_nocni_beh_patri_k_predchozimu_dni(self):
        self.assertEqual([srovnani.den('2026-02-03T02:10'), srovnani.den('2026-02-03T09:20')], ['2026-02-02', '2026-02-03'])

    def test_vyber_kusy_proda(self):
        toky = [{'date': '2026-01-02', 'amt': 4000}, {'date': '2026-02-02', 'amt': -3000}]
        self.assertEqual(srovnani.hodnoty(toky, ['2026-02-10'], CENY, KURZY), [['2026-02-10', 3750]])

    def test_o_vikendu_plati_posledni_cena(self):
        toky = [{'date': '2026-02-01', 'amt': 2200}]
        self.assertEqual(srovnani.hodnoty(toky, ['2026-02-01'], CENY, KURZY), [['2026-02-01', 2200]])

    def test_vklad_pred_prvni_cenou_je_chyba_ne_tiche_zkresleni(self):
        with self.assertRaises(ValueError):
            srovnani.hodnoty([{'date': '2025-12-31', 'amt': 1000}], ['2026-02-10'], CENY, KURZY)

    def test_stare_ceny_zustanou_i_kdyz_uz_je_yahoo_nevyda(self):
        self.assertEqual(srovnani.dopln({'2021-12-28': 90, '2026-01-02': 100}, [['2026-01-02', 100], ['2026-01-05', 101]]),
                         {'2021-12-28': 90, '2026-01-02': 100, '2026-01-05': 101})

    def test_split_prepocte_i_starsi_ceny(self):
        self.assertEqual(srovnani.dopln({'2021-12-28': 90, '2026-01-02': 100}, [['2026-01-02', 10], ['2026-01-05', 11]]),
                         {'2021-12-28': 9, '2026-01-02': 10, '2026-01-05': 11})

    def test_mezera_mezi_starymi_a_novymi_cenami_nic_nerozbije(self):
        self.assertEqual(srovnani.dopln({'2021-12-28': 90}, [['2026-01-05', 101]]), {'2021-12-28': 90, '2026-01-05': 101})

    def test_vypadek_yahoo_pocita_z_ulozenych_cen(self):
        with tempfile.TemporaryDirectory() as r:
            c = os.path.join(r, 'sp500.json')
            toky, dny = [{'date': '2026-01-02', 'amt': 2000}], ['2026-02-10', '2026-02-10', '2026-01-02']
            prvni = srovnani.pro_web(c, list(map(list, CENY.items())), toky, dny, KURZY)
            druhe = srovnani.pro_web(c, None, toky, dny, KURZY)
            with open(c, encoding='utf-8') as f: self.assertEqual(json.load(f), CENY)
        self.assertEqual(prvni, [['2026-01-02', 2000], ['2026-02-10', 3750]])
        self.assertEqual(druhe, prvni)


if __name__ == '__main__':
    unittest.main()
