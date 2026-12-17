"""Kurzy ČNB a ECB. Spuštění: python -m unittest discover tests"""
import os, sys, unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'scripts'))
import kurzy

TAB = {'2026-12-10': {'USD': 22.5}, '2026-12-11': {'USD': 22.6}}


class Kurzy(unittest.TestCase):
    def test_o_vikendu_plati_posledni_fixing(self):
        self.assertEqual(kurzy.kurz(TAB, 'USD', '2026-12-13'), 22.6)

    def test_pred_zacatkem_tabulky_plati_prvni_fixing(self):
        self.assertEqual(kurzy.kurz(TAB, 'USD', '2021-01-01'), 22.5)

    def test_koruna_ma_kurz_jedna(self):
        self.assertEqual(kurzy.kurz(TAB, 'CZK', '2026-12-13'), 1.0)

    def test_rocni_soubor_s_hlavickou_uprostred(self):
        txt = 'Datum|1 USD|100 KRW\n10.12.2026|22,546|1,706\nDatum|100 KRW|1 USD\n11.12.2026|1,709|22,647\n'
        self.assertEqual(kurzy.z_cnb_rok(txt), {'2026-12-10': {'USD': 22.546, 'KRW': 0.01706},
                                                '2026-12-11': {'USD': 22.647, 'KRW': 0.01709}})

    def test_doplneni_stahne_jen_chybejici_roky(self):
        adresy = []
        def get(url):
            adresy.append(url[-4:])
            return 'Datum|1 USD\n17.12.2026|22,868\n'
        tab = kurzy.dopln(TAB, get, rok=2026)
        self.assertEqual(adresy, ['2026'])
        self.assertEqual(sorted(tab), ['2026-12-10', '2026-12-11', '2026-12-17'])


if __name__ == '__main__':
    unittest.main()
