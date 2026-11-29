# Dílenský sešit

Malý sešit příjmů a výdajů pro autodílnu. Funguje v telefonu i na Macu, bez účtu a bez serveru. Po prvním načtení jde používat i bez internetu.

Veřejná adresa: https://ilkotoroni.github.io/dilensky-sesit/

Sešit je v podsložce `/dilensky-sesit/` (GitHub Pages u projektu). Odkazy v manifestu, service workeru i stránce jsou relativní, takže stejné soubory fungují i v kořeni jiného webu.

## Data jsou jen ve vašem zařízení

Každý zápis zůstane v prohlížeči, ve kterém sešit otevřete (v úložišti IndexedDB). Nikam se neposílá a na jiném telefonu, počítači ani v jiném prohlížeči se sám neobjeví.

Když vymažete data prohlížeče, sešit zmizí. Na iPhonu Safari navíc maže data obyčejných stránek, které dlouho neotevřete. Proto:

1. Přidejte sešit na plochu a spouštějte ho z ikony.
2. Občas si stáhněte zálohu: **Data → Stáhnout JSON zálohu**. Stejný soubor umí sešit znovu načíst (**Obnovit ze JSON zálohy**). Obnovení přepíše to, co v sešitu právě je.
3. **Stáhnout CSV pro Excel** je tabulka pro člověka (středník, UTF-8, aby to český Excel otevřel). Zpět do sešitu patří JSON, ne CSV.

V sešitu je taky tlačítko **Povolit trvalé uložení**. Prohlížeč pak slíbí, že data nesmaže sám, když dojde místo. I tak je záloha jistota.

## iPhone (Safari)

1. Otevřete stránku v Safari. Prohlížeč uvnitř jiné aplikace (Facebook, Gmail) instalaci neumí.
2. Klepněte na **Sdílet** (čtverec se šipkou nahoru).
3. Sjeďte a zvolte **Přidat na plochu**.
4. Potvrďte **Přidat**.
5. Sešit pak otvírejte z nové ikony. Po prvním úplném načtení funguje i bez signálu.

## Android (Chrome)

1. Otevřete stránku v Chrome.
2. Klepněte na menu (tři tečky).
3. Zvolte **Nainstalovat aplikaci** nebo **Přidat na plochu**.
4. Potvrďte. Ikona se objeví mezi aplikacemi.

Když Chrome nabídne instalaci samo, je v sešitu pod **Data** tlačítko **Nainstalovat**.

## Mac

Otevřete stejnou adresu v Chrome nebo Safari. Měsíc přepnete šipkami na obrazovce nebo šipkami na klávesnici. Data z Macu a z telefonu se nesdílejí — přenesete je jen JSON zálohou.

## Spuštění u vás na počítači

Soubor nestačí otevřít poklepáním. Prohlížeč by zablokoval ukládání i režim offline. Z adresáře se sešitem:

```bash
python3 -m http.server 8741
```

Pak otevřete http://127.0.0.1:8741

Kontrola výpočtů, CSV a zálohy je jen ve vývojové kopii (`node test/format.test.js`). Na web se ten soubor nedává.

## Co vystavit na web

Na GitHubu nahrajte soubory do **kořene** repozitáře `dilensky-sesit`, ne do další složky. GitHub z toho sám udělá adresu `/dilensky-sesit/`. V kořeni nechte i prázdný soubor `.nojekyll`, aby Pages soubory nezpracovávaly jako Jekyll. V nastavení repozitáře zapněte Pages z větve `main` a složky `/` (root).

Stačí statické soubory přes HTTPS (v kořeni webu i v podsložce):

- `index.html`
- `manifest.webmanifest`
- `sw.js`
- `.nojekyll`
- `css/app.css`
- `js/format.js`
- `js/db.js`
- `js/app.js`
- `icons/favicon-32.png`
- `icons/apple-touch-icon.png`
- `icons/icon-192.png`
- `icons/icon-512.png`
- `icons/icon-maskable-512.png`

Soubor `sw.js` by server neměl držet v cache dlouho, jinak se nová verze sešitu nedostane do telefonu. U `manifest.webmanifest` je správný typ `application/manifest+json`.

Bez HTTPS (kromě adresy localhost) nejde sešit nainstalovat ani spolehlivě používat offline.
