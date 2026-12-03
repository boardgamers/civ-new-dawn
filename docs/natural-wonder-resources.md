# Natural Wonder resource symbols

Natural Wonders supply the **resource type printed on their token**, once per turn. They remain with their controller; unlike ordinary resource tokens, using them does not return them to supply. A nonmatching Natural Wonder contributes nothing to a World Wonder.

The base game has four double-sided Natural Wonder tokens; Terra Incognita adds two double-sided tokens. Their twelve named faces are catalogued in `packages/engine/src/content/natural-wonders.ts`.

| Token face        | Resource | Set             |
| ----------------- | -------- | --------------- |
| Cliffs of Dover   | Marble   | Base            |
| Crater Lake       | Mercury  | Base            |
| Galapagos Islands | Mercury  | Base            |
| Grand Mesa        | Diamond  | Base            |
| Mt. Everest       | Oil      | Base            |
| Mt. Kilimanjaro   | Oil      | Base            |
| Pantanal          | Marble   | Base            |
| Torres del Paine  | Diamond  | Base            |
| The Dead Sea      | Marble   | Terra Incognita |
| Gobustan          | Oil      | Terra Incognita |
| Ha Long Bay       | Diamond  | Terra Incognita |
| Mato Tipila       | Mercury  | Terra Incognita |

The code spells “Mt.” as “Mount”. Names are not used to infer resource types from geography.

## Evidence

- [FFG base rulebook](https://cdn.1j1ju.com/medias/a1/83/5a-sid-meiers-civilization-a-new-dawn-rulebook.pdf): p. 2 lists four double-sided tokens; p. 4 illustrates Grand Mesa (diamond); p. 7 illustrates Crater Lake (mercury), labels all four resource symbols, and explains reusable-resource behavior.
- [FFG Terra Incognita rulebook](https://images-cdn.fantasyflightgames.com/filer_public/b0/f0/b0f0f980-a6fc-480a-a711-8ee599d21501/civ02_rulebook-for-web.pdf), also available in the [publisher PDF's archived copy](https://web.archive.org/web/20230303101047id_/https://images-cdn.fantasyflightgames.com/filer_public/b0/f0/b0f0f980-a6fc-480a-a711-8ee599d21501/civ02_rulebook-for-web.pdf): p. 3 lists two additional double-sided tokens; p. 6 illustrates The Dead Sea (marble).
- The remaining mappings were checked against named component scans referenced by the public [Terra Incognita Workshop implementation](https://steamcommunity.com/sharedfiles/filedetails/?id=2268859068), which credits [the base-game image source](https://steamcommunity.com/sharedfiles/filedetails/?id=1295894585). Its [public save](https://cdn.steamusercontent.com/ugc/2020478008824682196/C1FFA19074965A0EACA5C8881DAC3EFCBD7417B7/) contains the individual token-image URLs. Printed captions and resource glyphs, not bag-description order, establish the pairings. Bag-description order is inconsistent with object/state order.

These scans are third-party research references, not publisher-hosted or publisher-licensed assets. No scanned artwork is included in this repository.

## Scope of the content correction

The existing abstract tile layouts are unchanged. Four unsupported placeholder names were replaced: Yosemite → Grand Mesa; Great Barrier Reef → Cliffs of Dover; Tsingy de Bemaraha → Mato Tipila; Piopiotahi → Ha Long Bay. “Dead Sea” was normalized to “The Dead Sea”. All Natural Wonder spaces now receive their verified resource metadata through the catalog. Gobustan is catalogued but is not placed by the current tile layouts; this resource correction does not claim to reconstruct the physical map-tile artwork/layouts.
