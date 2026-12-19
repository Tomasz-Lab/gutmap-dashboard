# Map geometry

`countries-110m.json` holds the country shapes for the world map.

- **Source:** [Natural Earth](https://www.naturalearthdata.com/) 1:110m Cultural Vectors, Admin 0 – Countries, version 5.1.2 (`geojson/ne_110m_admin_0_countries.geojson` in [nvkelso/natural-earth-vector](https://github.com/nvkelso/natural-earth-vector)).
- **Licence:** public domain ([Natural Earth terms of use](https://www.naturalearthdata.com/about/terms-of-use/)). No attribution required; credited here anyway.
- **Processing:** `site/scripts/prepare-geo.mjs` (plain Node). It keeps `{ iso3, name, cp }` per feature (`cp` is Natural Earth's label point) and rounds coordinates to 3 decimals. The result is about 200 kB (70 kB gzipped).
- **ISO3 join:** `ISO_A3_EH`, or `ADM0_A3` where Natural Earth has `-99`; Kosovo `KOS` becomes `XKX` to match `pipeline/src/pipeline/vocab/countries.csv`. N. Cyprus (`CYN`) and Somaliland (`SOL`) keep Natural Earth's own codes, so samples coded `CYP` / `SOM` colour only Cyprus / Somalia proper.
- **Not in 110m:** small countries and territories (e.g. Singapore, Malta, Bahrain) have no shape at this scale. They still count in the totals and filters; they just do not appear on the map. The list is in `src/components/map/geometry.test.ts`.
