# Portfolio tracker 1.3: směr návrhu

Třetí podoba. Michal schválil záhlaví, mapu chtěl jen na kliknutí a pod záhlavím původní
oddíly s daty. Slouží jako podklad pro pravidla
[anti-slop](https://github.com/miqdadbadjuber/anti-slop) (MIT, commit 823aa67).

**Čtení zadání:** osobní přehled portfolia pro jednoho majitele, otevíraný několikrát denně
na mobilu i počítači. ENERGY 2 / RHYTHM 2 / MOTION 1.

**Úkol obrazovky:** kolik mám, jak se to změnilo, které tituly za to mohou a proč.

| Rozhodnutí | Důvod |
|---|---|
| Celé záhlaví je zelené, nebo vínové podle výsledku zvoleného období | Výsledek je vidět dřív, než se přečte číslo. Znaménko a text ho říkají také, barva není jediný nositel. Mimo přehled platí pro denní změnu, která je v liště |
| Graf v záhlaví patří k velkému číslu | Den ukazuje denní změny za sebou, takže je hned vidět, jestli byl den výjimečný. Ostatní období ukazují zhodnocení |
| Celkem srovnává portfolio s S&P 500 při stejných vkladech | Samotný index by byl zavádějící, peníze přibývaly postupně. Index je světle modrý a přerušovaný, takže se pozná i bez barvy; rozdíl v korunách říká věta pod grafem |
| Závěr dne používá závěrečné ceny burz | Noční běh chodí v různou dobu a některé dny chybí, snímek sám by den vynechal nebo smíchal s další seancí |
| Zlatá jen pro právě zvolené (období, záložka, poslední bod grafu) a fokus | Jeden akcent, navazuje na černozlatou ikonu aplikace |
| Živá změna a změna za zvolené období stojí vedle sebe stejně velké | Jako v IBKR je hned vidět, co se děje teď, a vedle toho poslední závěr. Datum závěru říká, proti čemu se srovnává, i o víkendu |
| U období Den řídí barvu záhlaví živá změna | Je to nejčerstvější údaj na obrazovce |
| Cena nese čas obchodu, na mobilu až v detailu | Burzy zavírají různě a německé ceny jsou zpožděné; na úzké obrazovce by čas v tabulce ubral místo číslům |
| Mapa portfolia se otevírá ikonou v záhlaví | Pohled na všechny tituly najednou, když o něj stojím; jinak nezabírá místo. Plocha = hodnota, barva = změna ceny, procento je v každé dlaždici |
| Barva mapy má sedm stupňů a neutrální střed | Malé pohyby nekřičí; krajní stupeň se mění s obdobím (3 % za den, 40 % za rok) a je v legendě |
| Jedna stránka s původními oddíly | Pozice, zůstatky, obchody a ostatní pohyby ve stejném pořadí a se stejnými údaji jako v původní verzi. Odkazy v liště (na mobilu dole u palce) na ně jen posouvají |
| Jeden panel s detailem titulu odkudkoliv | Mapa, hybatelé, zprávy i tabulka vedou na stejné místo, nic se nerozbaluje uprostřed stránky |
| Detail titulu má 7 a 30 dní svíčkami, delší období čárou závěrečných cen | Půl roku denních svíček by na telefonu splynulo; pětiletá historie se stahuje až na klepnutí, aby nezdržela start |
| Na mobilu jsou hybatelé ve dvou sloupcích a zpráva má dva řádky | Oba oddíly se vejdou na jednu obrazovku; celý text i zbytek je na klepnutí |
| Tabulka pozic má všechny původní sloupce | Pod 1000 px jsou údaje pod sebou (den a zisk, kusy a hodnota, nákup a cena), nic se neposouvá do stran; řadí se výběrem nad tabulkou |
| Písmo Archivo, jediná rodina s proměnnou šířkou | Široký řez nese hlavní čísla, úzký drží tabulky čitelné; má české znaky |
| Sekce dělí mezery, ne karty | Rámečky by ubíraly místo číslům |
| Pohyb jen jako odezva na ovládání | U čísel kontrolovaných několikrát denně by animace zdržovala |
| Ikona na ploše: denní sloupce, dnešek zlatě, pod nimi TRACKER v1.3 | Nejvýraznější prvek záhlaví ve dvou barvách, čitelný i v 64 bodech. Předloha je [ikona.svg](ikona.svg), v záložce prohlížeče je bez nápisu |

Paleta je v `:root` v [style.css](style.css). Běžný text má kontrast aspoň 5,6 : 1,
popisky v mapě aspoň 4,8 : 1, v obou režimech.
