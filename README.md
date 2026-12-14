# Where the water will arrive first

An open, reproducible **exposure screen** for 1,114 UNESCO World Heritage properties. Three
open proxies — distance to coast, distance to a major river, and elevation — are combined into one
0–100 index that ranks a property's exposure to coastal and riverine flooding. Every dot on the map
is a real inscribed property, and the whole screen can be rebuilt from the data in this repository.

**Live:** https://caoqyqianyi.github.io/water-arrives-first/

![The screen](docs/screenshots/screen.png)

## Why this exists

Heritage risk work tends to live in two places that never meet: a long PDF listing sites, and a
single case study with beautiful satellite imagery. The first is complete but unreadable; the second
is precise but says nothing about the other 1,113 properties.

This project is the missing middle. It does not claim to know which site will flood next. It does
one narrow, checkable thing: it puts every inscribed property on the same three axes, so you can see
where exposure concentrates, which properties are the extremes, and where the data itself runs thin.
Four of those properties — Mohenjo-daro, Chan Chan, Timbuktu and Djenné — carry a second, deeper
treatment with satellite imagery and 3D, in the companion repository
[Heritage Sentinel](https://caoqyqianyi.github.io/heritage-sentinel/).

## The screen, in one formula

Three decay terms, each measured in kilometres or metres from an open dataset:

```
coastal   = exp(-d_coast / 40)  ·  (0.25 + 0.75 · exp(-elev / 25))
riverine  = exp(-d_river / 15)
low       = exp(-elev / 90)

index     = 100 · max(coastal, riverine) · (0.45 + 0.55 · low)
```

`d_coast` and `d_river` are great-circle distances to the nearest Natural Earth coastline and river;
`elev` is the property's Copernicus DEM GLO-30 elevation. The `low` term is a multiplier, not a third
hazard: it lets low ground amplify an already-close hazard, and stops a hilltop site 2 km from a
river from scoring like a site on the bank. The index is a **screen, not a forecast** — it is
deliberately monotone and boring, so that any rank can be checked by hand.

## Reading the map

- **Colour** is the archetype, not the score: a property is classified by which term dominates and
  how low it sits. Five classes, from coastal lowland to upland interior.
- **Size** is the index. A big amber dot is a low coastal property; a small grey one is high ground
  far from water.
- **Hover** for a name, **click** to open the record; the map flies to it and the panel holds the
  numbers. Drag to pan, scroll to zoom, and reset when you lose your place.
- **Filter** by name, by archetype, or with the minimum-index slider. The count in the rail is
  always the count under the current filter — nothing is hidden behind a stale total.
- **The table** is the same 1,114 rows, sortable and exportable. If you want to argue with the
  screen, argue with the table.

![A property selected](docs/screenshots/selected.png)

![The table view](docs/screenshots/table.png)

## Reproduce the numbers

The index is small enough to re-derive from scratch. `pipeline/verify_index.py` reads
`data/atlas.json`, recomputes the formula above for every property, and compares it with the value
stored in the file. Standard library only, no dependencies:

```bash
python3 pipeline/verify_index.py
```

```
1114 properties in data/atlas.json
reproduced to 0.1: 1114/1114   worst gap: 0.10

where the screen is thin: 323 at index 0, 513 at the 900 km river cap,
375 sampling 0 m elevation
```

The `Δ` is non-zero only because the stored values are rounded to one decimal. To rebuild
`atlas.json` itself you need the three source layers below; the build scripts live in the companion
repository, this one carries the finished product and its check.

## Data and provenance

| Layer | Source | Licence |
|---|---|---|
| Heritage inventory and coordinates | Wikidata, `P1435 = Q9259` via QLever | CC0 |
| Elevation | Copernicus DEM GLO-30 | free, open |
| Coastline and rivers | Natural Earth 1:110m | public domain |
| Interface type | Inter 400/500/600/700, self-hosted | SIL OFL 1.1 |

No API keys, no paid tier, no tile server. The map is drawn from `data/land.json`, a 60 KB
simplified land polygon file, so the page works offline and never calls out to a third party.

**One honest gap.** The inventory is a *filtered sample*, not the official UNESCO register: the
official list endpoint sits behind a bot challenge, so the rows come from Wikidata and only
properties with machine-readable criteria survive the filter. The visible consequence is that
Pakistan's entries stop at five and Mohenjo-daro is not among them, even though the 3D chapter in
the companion repository is built around it. On the map, Mohenjo-daro is drawn as a hollow diamond
with `index = —` and a note saying so. That gap is a property of the source, not evidence that the
site is safe.

## What this cannot see

- **Hazard, not risk.** Exposure to water is not damage: no sea wall, drainage, slope, soil or
  maintenance is in the model.
- **Present-day geometry.** Coastlines and rivers are modern; a site that flooded in 1900 may sit
  behind a levee today.
- **Return periods.** Nothing here knows how often water arrives, only how close it already is.
- **The 10 m problem.** Elevation at a point is not elevation of a walled compound; a coastal pixel
  may resolve to sea level, which is why 375 properties read `elev = 0`.

## Layout

```
index.html                 single page, no build step
assets/css/app.css         all styling, five breakpoints (1280 / 1100 / 1000 / 760 / 620)
assets/js/atlas.js         the map: projection, dots, labels, hover, zoom, fly-to
assets/js/app.js           the page: filters, table, exports, URL state, keyboard
assets/fonts/              Inter 400–700, self-hosted
data/atlas.json            1,114 properties, 220 KB
data/land.json             simplified land polygons, 60 KB
data/sites.json            the four instrumented properties
pipeline/verify_index.py   recomputes the index, standard library only
docs/screenshots/          figures used above
```

Narrow screens keep the map first and stack the controls under it — the map is the argument, the
filters are the tool.

![Narrow layout](docs/screenshots/narrow.png)

## Relationship to Heritage Sentinel

This is the screening layer of [Heritage Sentinel](https://caoqyqianyi.github.io/heritage-sentinel/)
extracted as its own project, because a screen of 1,114 properties and a deep dive into four of them
are read by different people for different reasons. The four instrumented properties link back to
their chapters there, including the satellite before/during/after sequence and the 3D scene.

## Licence

Code MIT. Data as stated per layer above; the compiled `atlas.json` is released under CC BY 4.0 with
attribution to Wikidata, Copernicus DEM and Natural Earth.

Built by [Qianyi Cao](https://github.com/caoqyqianyi).
