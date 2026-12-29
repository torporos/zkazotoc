# Zkázotoč

**Zkázotoč** je osobní, minimalistická offline-first progresivní webová aplikace (PWA) v češtině, která funguje jako klidná scrollovatelná učebnice s průběžnými kvízy, schématy, osobními poznámkami a přehlednými statistikami — s obsahem synchronizovaným přímo z GitHub repozitáře.

## Funkce

- **Klasická akademická sazba:** Teplý papírový světlý režim a klidný tmavý režim, patkové písmo, zarovnání odstavců do bloku (`justify`) s českým dělením slov, přísně ostré rohy (`border-radius: 0`), žádná gamifikace.
- **Synchronizace z GitHubu:** Načítá složky předmětů (`deck.json` + lokální obrázky) přes GitHub REST API, včetně podpory soukromých repozitářů (přes fine-grained Personal Access Token).
- **Offline úložiště (IndexedDB):** Ukládá balíčky, obrázky jako Bloby (`URL.createObjectURL`), postup čtení, kvízové statistiky i osobní poznámky lokálně.
- **Formátování studijních textů:** Lehký Markdown (odstavce, tučné, kurzíva, seznamy, kód), LaTeX vzorce (`$...$` a `$$...$$` přes KaTeX) a horní/dolní indexy (`~sub~`, `^sup^`, `<sub>`, `<sup>`).
- **Ovládání feedu:** Zapínání/vypínání předmětů, řazení `Podle předmětu` vs. `Prokládaně` (střídavě), filtr `Vše` vs. `Nepřečtené` (bez poskakování scrollu + tlačítko *Přejít na první nepřečtené*), volitelné automatické označení po odscrollování.
- **Statistiky předmětů (Anki-lite):** Přehled přečtených položek, úspěšnosti kvízů, úspěšnosti napoprvé a počtu poznámek v okně *Předměty*.
- **Osobní poznámky u každé položky:** Komentářové vlákno pod každým odstavcem i otázkou (přidání, úprava, smazání) — přežije opětovnou synchronizaci i vynulování postupu.
- **Zvětšovací lightbox pro schémata:** Klepnutím na libovolný obrázek jej otevřete přes celou obrazovku s možností přiblížení.

---

## Nastavení GitHub repozitáře s obsahem

Kód aplikace a studijní poznámky můžete mít ve dvou oddělených repozitářích (aplikace veřejně na GitHub Pages, poznámky v soukromém repozitáři).

### 1. Struktura repozitáře

```text
decks/
  organicka-chemie/
    deck.json
    images/
      schema-1.png
      graf-2.svg
  linearni-algebra/
    deck.json
    images/
      vlastni-cisla.svg
```

### 2. Volitelně: Fine-grained PAT pro soukromý repozitář

1. Na GitHubu otevřete **Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
2. Vytvořte token omezený jen na váš repozitář s poznámkami s oprávněním **Contents: Read-only**.
3. V aplikaci Zkázotoč otevřete **Nastavení**, vyplňte `Vlastník`, `Repozitář`, `Větev`, `Složka s obsahem`, vložte token a klikněte na **Synchronizovat z GitHubu**.

Po první úspěšné synchronizaci se vestavěný ukázkový balíček automaticky nahradí vašimi předměty.

---

## Lokální vývoj a nasazení na GitHub Pages

```bash
npm install
npm run dev
npm run build
```

`vite.config.ts` používá výchozí `base: './'`, takže build funguje bez úprav na GitHub Pages (`https://<uzivatel>.github.io/zkazotoc/`). Případně lze nastavit vlastní cestu:

```bash
VITE_BASE_PATH=/zkazotoc/ npm run build
```

---

## AI prompt pro převod studijních poznámek do `deck.json`

Zkopírujte následující prompt spolu se svými poznámkami do libovolného AI asistenta:

```text
Převeď následující studijní poznámky do platného souboru JSON přesně podle schématu `deck.json` pro aplikaci Zkázotoč.

Požadavky:
1. Vypiš POUZE platný JSON (bez okolních markdown bloků ani komentářů).
2. Rozděl látku na stručné, srozumitelné čtecí položky `segment` v logickém pořadí (1–3 krátké odstavce na položku).
3. Průběžně vkládej kvízové otázky `quiz` na ověření pochopení předchozích pojmů (4 věrohodné možnosti, `correctIndex` od 0 a stručné 1–2věté vysvětlení `explanation`).
4. Používej stabilní kebab-case ID (např. "seg-1", "seg-2", "quiz-1"), aby při aktualizaci zůstaly zachovány postup i osobní poznámky.
5. Podporované formátování v `body`, `question`, `options` a `explanation`:
   - Základní Markdown: **tučné**, *kurzíva*, odrážky (`- `), číslované seznamy (`1. `), inline `kód` a bloky kódu.
   - LaTeX vzorce: `$...$` pro inline a `$$...$$` pro samostatné rovnice (zpětná lomítka v JSONu zdvojuj jako `\\`).
   - Dolní a horní indexy: `H~2~O`, `sp^3^`, nebo `<sub>`/`<sup>`.
6. Objekt `image` přidávej jen tehdy, když poznámky odkazují na schéma (relativní cesta např. `"images/schema-1.png"`).

Přesné schéma:
{
  "id": "nazev-predmetu-1",
  "title": "Název předmětu",
  "items": [
    {
      "id": "seg-1",
      "type": "segment",
      "heading": "Volitelný krátký nadpis",
      "body": "Stručné učebnicové vysvětlení s **tučným textem**, *kurzívou*, $E = mc^2$ nebo H~2~O.",
      "image": {
        "src": "images/schema-1.png",
        "alt": "Popis schématu",
        "caption": "Volitelný popisek pod obrázkem"
      }
    },
    {
      "id": "quiz-1",
      "type": "quiz",
      "question": "Jasná otázka s výběrem odpovědi?",
      "options": ["Možnost A", "Možnost B", "Možnost C", "Možnost D"],
      "correctIndex": 1,
      "explanation": "Stručné 1–2věté vysvětlení zobrazené po zodpovězení."
    }
  ]
}

Studijní poznámky k převodu:
[SEM VLOŽTE SVÉ POZNÁMKY]
```
