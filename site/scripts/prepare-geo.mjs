// One-off: turn Natural Earth 110m admin-0 countries into the small map asset.
//
//   curl -LO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_admin_0_countries.geojson
//   node scripts/prepare-geo.mjs ne_110m_admin_0_countries.geojson public/geo/countries-110m.json
//
// Keeps only { iso3, name, cp } per feature and rounds coordinates to 3 decimals.
// iso3 = ISO_A3_EH, or ADM0_A3 when ISO_A3_EH is -99 (Natural Earth leaves ISO_A3 at -99
// for e.g. France and Norway); Kosovo KOS -> XKX to match the pipeline.
import { readFileSync, writeFileSync } from 'node:fs'

const [input, output] = process.argv.slice(2)
if (!input || !output) {
  console.error('usage: node scripts/prepare-geo.mjs <input.geojson> <output.json>')
  process.exit(1)
}

const ISO_OVERRIDES = { KOS: 'XKX' }
const round = (n) => Math.round(n * 1000) / 1000

/** Round a ring and drop consecutive duplicate points created by rounding. */
function ring(points) {
  const out = []
  for (const [x, y] of points) {
    const p = [round(x), round(y)]
    const last = out[out.length - 1]
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p)
  }
  return out
}

function geometry(g) {
  if (g.type === 'Polygon') return { type: g.type, coordinates: g.coordinates.map(ring) }
  if (g.type === 'MultiPolygon') {
    return { type: g.type, coordinates: g.coordinates.map((poly) => poly.map(ring)) }
  }
  throw new Error(`unexpected geometry ${g.type}`)
}

const source = JSON.parse(readFileSync(input, 'utf8'))
const features = source.features
  .map((f) => {
    const p = f.properties
    const code = p.ISO_A3_EH !== '-99' ? p.ISO_A3_EH : p.ADM0_A3
    const iso3 = ISO_OVERRIDES[code] ?? code
    return {
      type: 'Feature',
      properties: { iso3, name: p.NAME, cp: [round(p.LABEL_X), round(p.LABEL_Y)] },
      geometry: geometry(f.geometry),
    }
  })
  .sort((a, b) => a.properties.iso3.localeCompare(b.properties.iso3))

const codes = features.map((f) => f.properties.iso3)
const dupes = codes.filter((c, i) => codes.indexOf(c) !== i)
if (dupes.length) throw new Error(`duplicate iso3: ${dupes.join(', ')}`)

writeFileSync(output, JSON.stringify({ type: 'FeatureCollection', features }) + '\n')
console.log(`${features.length} features -> ${output}`)
