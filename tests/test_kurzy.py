"""Kurzy ČNB a ECB. Spuštění: python -m unittest discover tests"""
import os, sys, unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'scripts'))
import kurzy, update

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


ECB = ("<Cube time='{}'><Cube currency='USD' rate='1.0711'/><Cube currency='CZK' rate='24.495'/><Cube currency='DKK' rate='7.4758'/>"
       "<Cube currency='GBP' rate='0.83848'/><Cube currency='SEK' rate='11.3355'/><Cube currency='HKD' rate='8.3904'/>"
       "<Cube currency='KRW' rate='1440.18'/></Cube>")
CNB = ('17.12.2026 #243\nzemě|měna|množství|kód|kurz\nEMU|euro|1|EUR|24,490\nUSA|dolar|1|USD|22,868\nVelká Británie|libra|1|GBP|29,212\n'
       'Švédsko|koruna|1|SEK|2,160\nDánsko|koruna|1|DKK|3,276\nHongkong|dolar|1|HKD|2,919\nKorejská republika|won|100|KRW|1,700\n')
STARE = {'fx': {'CZK': 1.0, 'USD': 22.546}, 'src': 'ČNB fixing 10.12.2026', 'date': '2026-12-10'}


def zdroje(cnb=None, ecb=None):
    """Náhrada stahování; co chybí, to je nedostupné."""
    def get(url):
        txt = ecb if 'ecb.europa.eu' in url else cnb
        if txt is None: raise OSError('timed out')
        return txt
    return get


class ZalozniKurzy(unittest.TestCase):
    def test_prevod_kurzu_ecb_na_koruny(self):
        den, k = kurzy.z_ecb(ECB.format('2026-12-17'))
        self.assertEqual(den, '2026-12-17')
        self.assertEqual((k['USD'], k['EUR'], k['KRW'], k['CZK']), (22.869, 24.495, 0.017008, 1.0))

    def test_cnb_dostupna(self):
        fx, src, den, varovani = update.fetch_fx(STARE, zdroje(cnb=CNB))
        self.assertEqual((fx['USD'], fx['KRW'], src, den, varovani), (22.868, 0.017, 'ČNB fixing 17.12.2026', '2026-12-17', None))

    def test_vypadek_cnb_nahradi_novejsi_ecb(self):
        fx, src, den, varovani = update.fetch_fx(STARE, zdroje(ecb=ECB.format('2026-12-14')))
        self.assertEqual((fx['USD'], src, den), (22.869, 'ECB 14.12.2026', '2026-12-14'))
        self.assertEqual(varovani, 'Kurzy ČNB se nepodařilo stáhnout, platí kurzy ECB k 14. 12. 2026.')

    def test_vypadek_cnb_o_vikendu_neni_poplach(self):
        self.assertEqual(update.fetch_fx(STARE, zdroje(ecb=ECB.format('2026-12-10'))),
                         (STARE['fx'], 'ČNB fixing 10.12.2026', '2026-12-10', None))

    def test_upozorneni_trva_po_celou_dobu_vypadku(self):
        fx, src, den, _ = update.fetch_fx(STARE, zdroje(ecb=ECB.format('2026-12-14')))
        dalsi = update.fetch_fx({'fx': fx, 'src': src, 'date': den}, zdroje(ecb=ECB.format('2026-12-14')))
        self.assertEqual(dalsi, (fx, 'ECB 14.12.2026', '2026-12-14',
                                 'Kurzy ČNB se nepodařilo stáhnout, platí kurzy ECB k 14. 12. 2026.'))

    def test_vypadek_obou_zdroju(self):
        fx, src, den, varovani = update.fetch_fx(STARE, zdroje())
        self.assertEqual((fx, src, den), (STARE['fx'], 'ČNB fixing 10.12.2026', '2026-12-10'))
        self.assertEqual(varovani, 'Kurzy ČNB ani ECB se nepodařilo stáhnout, platí kurzy k 10. 12. 2026.')

    def test_chybova_stranka_misto_kurzu_je_vypadek(self):
        self.assertIsNotNone(update.fetch_fx(STARE, zdroje(cnb='<html>Údržba</html>', ecb='<html></html>'))[3])

    def test_stary_soubor_bez_data_vezme_datum_z_popisu(self):
        stare = {k: STARE[k] for k in ('fx', 'src')}
        self.assertEqual(update.fetch_fx(stare, zdroje())[2], '2026-12-10')


if __name__ == '__main__':
    unittest.main()
