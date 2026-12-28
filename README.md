# Portfolio tracker

Statický investiční tracker publikovaný přes GitHub Pages
a přegenerovaný GitHub Actions **3× denně** (crony 7:20 / 18:20 / 21:20 UTC —
ráno, večer a po závěru US seance). Vše v CZK bázi, tři účty: IBKR, Patria
a Anycoin (BTC). Ceny: Twelve Data (free tier) se zálohou Yahoo Finance;
evropské tituly jdou na Yahoo rovnou. Kurzy: ČNB denní fixing, při výpadku ČNB
kurzy ECB.

Hlavní adresa otevírá verzi 1.3 (`docs/v1.3/`), která má vlastní data a na starších verzích
nezávisí. Verze 1.1 a 1.2 jsou určené ke smazání.

## Co dělá každý běh (`scripts/update.py`)

- stáhne ČNB fixing; když ČNB nejde stáhnout, vezme kurzy ECB, a když nejdou ani ty, poslední známé.
  Výpadek hlásí varováním v běhu i na stránce,
- doplní historické fixingy ČNB do `data/cnb.json` (`scripts/kurzy.py`), ze kterých
  `ledger.py` bere záložní kurz ke dni obchodu,
- stáhne ceny držených titulů a z Yahoo jejich denní ceny za 5 let: poslední 3 měsíce jako svíčky,
  celé období jako závěry do `docs/v1.3/historie.json` (posledních 400 dní denně, starší po týdnech),
- přepočte pozice, hotovost, NAV, zisk a IRR (XIRR z toků),
- spočítá, kolik by měly stejné vklady ve stejné dny v S&P 500 (`scripts/srovnani.py`, fond CSPX
  včetně dividend, kurzy ČNB). Ceny fondu ukládá do `data/sp500.json`, protože Yahoo vydá jen 5 let,
- připíše snapshot do `data/nav_history.json` (NAV, ceny, kurzy, cash per měna)
  a historii ředí: posledních 120 dní vše, starší dny 2026 jeden bod/den,
  před 2026 jen konce měsíců (backfill 2022–2025 se nikdy nemaže),
- zjistí pohyby ≥ 2,5 % (BTC ≥ 5 %) vs předchozí snapshot u **držených**
  titulů → `data/alerts_pending.json`,
- zapíše data do `docs/v1.3/data.json`, vygeneruje stránku 1.1 (`docs/index.html`) a commitne.

Po úspěšném běhu se spustí workflow **Breaking news**: pokud čekají alerty,
Claude agent (předplatné přes `CLAUDE_CODE_OAUTH_TOKEN`, model Opus 5)
dohledá na webu příčinu pohybu a napíše ji do `data/news.json`. Do repozitáře
ji uloží až druhá úloha `zapis` (`scripts/zpravy.py`): soubor zkontroluje, vloží
do webu, vyřízené alerty odebere a commitne. Ceny přitom nestahuje. Když k některému
titulu zpráva chybí nebo je soubor poškozený, běh skončí červeně. Zprávy se zobrazují v pruhu
BREAKING (24 h) a u hybatelů období (podtržený ticker → klik).

## Verze 1.3 (`docs/v1.3/`), hlavní

Data čte z `docs/v1.3/data.json`, který zapisuje každý běh. Delší grafy
v detailu titulu (6M, YTD, 1R, 5R) berou ceny z `docs/v1.3/historie.json`, který se stáhne až
na klepnutí. Mimo svou složku stránka nic nepotřebuje.
Záměr návrhu je v [docs/v1.3/DESIGN.md](docs/v1.3/DESIGN.md).

Navíc umí živé ceny. Při otevření a pak každou minutu si je vezme ze služby
`worker/ceny.js` (Cloudflare Worker, který se ptá Yahoo Finance) a přepočte hodnotu,
zisk a delší období. Závěry dnů, kurzy ČNB, účetnictví i zprávy zůstávají z běhů
GitHub Actions. Když služba neodpovídá, platí uložené ceny a stránka to napíše.

Služba dostává jen symboly titulů. Její adresa patří do `SLUZBA` v `docs/v1.3/app.js`;
dokud tam není, stránka na webu ukazuje uložené ceny a sloupec „Živá změna“ schová.

Vyzkoušení na počítači, potom otevřít http://localhost:8765/v1.3/ :

```
node --use-system-ca worker/mistni.mjs
```

## Starší verze

- **1.1** (`docs/template.html`, adresa `/?v=1.1`): data tečou přes zástupný text
  `__DATA__`, šablonu kvůli datům needitovat. První skript v hlavičce přesměruje hlavní
  adresu na verzi 1.3; odstraněním toho skriptu se 1.1 stane znovu hlavní.
- **1.2** (`docs/v1.2/`, adresa `/v1.2/`): vzhled verze 1.3 bez živých cen, data čte
  z `docs/index.html`.

## Denní změna a období

Všechny verze počítají stejně, shodu nad skutečnými daty hlídá `tests/v11.test.mjs`:

- závěr dne = závěrečné ceny burz z denních svíček, hotovost ze snímku a fixing ČNB
  z téhož dne; nezáleží na tom, v kolik hodin GitHub běh spustí,
- když svíčka chybí nebo se od snímku liší o víc než 25 % (split), platí cena ze snímku;
  jen u asijských burz se chybějící den bere jako svátek,
- obchody po závěru dne se odečtou, 7 a 30 dní začíná závěrem dne,
- graf za celou dobu ukazuje zisk v % vložených peněz.

## Testy

```
node --test tests/v11.test.mjs tests/v12.test.mjs tests/v13.test.mjs tests/ceny.test.mjs
python -m unittest discover tests
```

## Data a údržba

Zdroj pravdy je `data/portfolio.json` (+ `conversions.json`, `prices.json`).
Postup při každé změně dat, formát záznamů a pravidla zápisu obchodů jsou
v `CLAUDE.md` (ledger.py → update.py → commit). `scripts/ledger.py` přepočítá
historické CZK hodnoty metodou skutečných konverzí a selže při nesouladu
zůstatků (tolerance 2 jednotky / 0,2 %) nebo kusů. `scripts/backfill_nav.py`
je jednorázová rekonstrukce historie NAV (konce měsíců 2022–2025, denně 2026).

Zápis obchodů lze zadat i GitHub issue s `@claude …` (workflow
`claude.yml`, stejné předplatné jako news agent).

## Zprovoznění

1. Secrets (Settings → Secrets → Actions): `TWELVE_DATA_KEY` (zdarma,
   twelvedata.com), `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`).
2. Pages: Deploy from a branch → `main`, folder `/docs`.
3. Actions → „Aktualizace portfolia" → Run workflow.

## Omezení

- Free tier Twelve Data = zpožděná data; snapshoty 3× denně to nevadí.
- GitHub cron neumí časové zóny — v zimě běhy o hodinu dřív (8:20 / 19:20 /
  22:20 Prahy), US závěr 22:00 je stále pokrytý.
  Běhy navíc chodí i o hodiny později, denní změně to nevadí.
- Svátky v pracovních dnech ukáží denní změnu ~0 (kalendář burz se nevede).
- Nákup měny bez zapsané konverze ocení `ledger.py` fixingem ČNB ke dni obchodu,
  ne skutečným kurzem směny.
- Repozitář je veřejný — čísla účtů a citlivé údaje do něj nepatří.
