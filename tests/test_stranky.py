"""Zápis dat do stránek. Spuštění: python -m unittest discover tests"""
import json, os, sys, tempfile, unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'scripts'))
import update


class ZapisStranek(unittest.TestCase):
    def test_verze_13_dostane_vlastni_data_a_starsi_verze_stranku(self):
        with tempfile.TemporaryDirectory() as r:
            os.makedirs(r + '/docs/v1.3')
            with open(r + '/docs/template.html', 'w', encoding='utf-8') as f: f.write('const D = __DATA__;')
            D = {'meta': {'nav': 1}, 'news': [{'text': 'Příčina'}]}
            update.zapis_stranky(D, r)
            with open(r + '/docs/v1.3/data.json', encoding='utf-8') as f: data = f.read()
            with open(r + '/docs/index.html', encoding='utf-8') as f: html = f.read()
        self.assertEqual(json.loads(data), D)
        self.assertEqual(html, f'const D = {data};')


if __name__ == '__main__':
    unittest.main()
