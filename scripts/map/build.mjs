/*
  アクセスの画面の世界地図（src/ui/world-dots.ts）を組み直す。`node scripts/map/build.mjs`

  国の形を、四角い点の格子に落とす。点は「どの国か」だけを持ち、色は画面が訪問の数で決める。

  - 元の形は world-atlas（Natural Earth。パブリックドメイン）。ふだんの開発・テスト・デプロイには
    要らないので依存に入れず、リポジトリの外に入れて MAP_MODULES で渡す
    （docs/development.md の「世界地図を組み直す」）
  - 太平洋を真ん中に置く（日本が端に寄らない）。継ぎ目は大西洋の上
  - 格子に点が1つも載らない小さな国・地域（シンガポール・香港など）は、いちばん近い1点を別に
    持つ（WORLD_POINTS）。訪問があったときだけ、下の点に被せて描く
*/

import { writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ROOT } from '../lib/dev-server.mjs'

const from = process.env.MAP_MODULES
if (!from) {
  console.error(
    'MAP_MODULES に、地図の部品を入れた場所を渡す（docs/development.md の「世界地図を組み直す」）',
  )
  process.exit(1)
}
const require = createRequire(join(from, 'package.json'))
const load = async (name) => import(pathToFileURL(require.resolve(name)).href)
const { geoBounds, geoCentroid, geoContains, geoNaturalEarth1 } = await load('d3-geo')
const { feature } = require('topojson-client')
const iso = require('i18n-iso-countries')

// 格子の1目（投影した面の単位）と、地図の真ん中の経度
const STEP = 8
const CENTER = 155
const projection = geoNaturalEarth1().scale(160).translate([500, 250]).rotate([-CENTER, 0])

// 元のデータで番号の無い所と、別の国に含めてある所を、国の記号（ISO 3166-1）に直す
const NAMED = { Kosovo: 'XK', 'N. Cyprus': 'CY', Somaliland: 'SO' }
const codeOf = ({ id, properties }) =>
  NAMED[properties.name] ?? (id && iso.numericToAlpha2(String(id).padStart(3, '0')))
const fix = (code, [lon, lat]) => {
  if (code === 'NO' && lat > 74) return 'SJ'
  if (code === 'RU' && lon > 32.4 && lon < 36.7 && lat > 44.3 && lat < 46.2) return 'UA'
  return code
}

const countries = (file) => {
  const world = require(`world-atlas/${file}`)
  return feature(world, world.objects.countries)
    .features.map((shape) => ({ shape, code: codeOf(shape), box: geoBounds(shape) }))
    .filter(({ code }) => code && code !== 'AQ')
}
const coarse = countries('countries-110m.json')
const countryAt = (point) => {
  const hit = coarse.find(
    ({ shape, box }) => point[1] >= box[0][1] && point[1] <= box[1][1] && geoContains(shape, point),
  )
  return hit && fix(hit.code, point)
}

// 点の載る目を全部調べる
const cells = []
for (let row = 0; row * STEP < 500; row += 1) {
  for (let col = 0; col * STEP < 1000; col += 1) {
    const at = [col * STEP, row * STEP]
    const point = projection.invert(at)
    // 投影の外の目は、戻すと別の場所になる
    const back = point && projection(point)
    if (!back || Math.hypot(back[0] - at[0], back[1] - at[1]) > 1 || Math.abs(point[1]) > 80)
      continue
    const code = countryAt(point)
    if (code) cells.push({ row, col, code })
  }
}
const left = Math.min(...cells.map(({ col }) => col))
const top = Math.min(...cells.map(({ row }) => row))
const columns = Math.max(...cells.map(({ col }) => col)) - left + 1
const rows = Math.max(...cells.map(({ row }) => row)) - top + 1

// 1行ずつ、「空ける数」と「国の記号＋続く数」の並びに縮める
const lines = Array.from({ length: rows }, (_, row) => {
  const out = []
  let end = 0
  for (const { col, code } of cells.filter((cell) => cell.row - top === row)) {
    const x = col - left
    const last = out.at(-1)
    if (x === end && last?.code === code) last.count += 1
    else {
      if (x > end) out.push({ count: x - end })
      out.push({ code, count: 1 })
    }
    end = x + 1
  }
  return out.map(({ code = '', count }) => `${code}${count}`).join(' ')
})

const drawn = new Set(cells.map(({ code }) => code))
const points = new Map()
for (const { shape, code } of countries('countries-50m.json')) {
  if (drawn.has(code) || points.has(code)) continue
  const [x, y] = projection(geoCentroid(shape))
  const at = [Math.round(x / STEP) - left, Math.round(y / STEP) - top]
  if (at[0] < 0 || at[0] >= columns || at[1] < 0 || at[1] >= rows) continue
  points.set(code, at)
}

await writeFile(
  `${ROOT}src/ui/world-dots.ts`,
  `/*
  世界地図の点。scripts/map/build.mjs が書く（手で直さない）。元の形は Natural Earth（パブリックドメイン）。

  WORLD_ROWS は上からの1行ずつで、数字だけなら空ける目の数、国の記号（ISO 3166-1）が付けば、その国の
  点が続く数。「3 JP2」は3目空けて日本の点が2つ。WORLD_POINTS は、格子に1つも点の載らない小さな
  国・地域の場所 [左からの目, 上からの目]
*/
export const WORLD_COLUMNS = ${columns}

export const WORLD_ROWS = [
${lines.map((line) => `  '${line}',`).join('\n')}
]

export const WORLD_POINTS: Record<string, [number, number]> = {
${[...points]
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([code, [x, y]]) => `  ${code}: [${x}, ${y}],`)
  .join('\n')}
}
`,
)
console.log(
  `✓ ${columns} × ${rows} 目、点 ${cells.length}、国 ${drawn.size}、1点だけの国・地域 ${points.size}`,
)
