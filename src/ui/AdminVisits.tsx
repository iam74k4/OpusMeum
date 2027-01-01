import {
  countryName,
  PREFECTURES,
  type VisitDay,
  type VisitPeriod,
  type VisitTally,
} from '../lib/visits'
import { WORLD_COLUMNS, WORLD_POINTS, WORLD_ROWS } from './world-dots'

/*
  アクセスの画面（src/routes/admin/visits.tsx）の部品。棒グラフ・地図・多い順の並び。どれも JavaScript を
  使わず、棒は CSS の幅と高さで描く。色は墨の1色——棒の大小は長さで、地図の多い少ないは濃さで言う
*/

// 「2026-12-31」→「12月31日」「12/31」
const dayLabel = (day: string) => `${Number(day.slice(5, 7))}月${Number(day.slice(8))}日`
const dayTick = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`

const amount = (count: number) => count.toLocaleString('ja-JP')

// 縦の目盛りの上端。切りのよい整数へ切り上げる（7 件なら 8、12 件なら 15、34 件なら 40）
function scaleTop(max: number): number {
  let step = 1
  while (step * 10 < max) step *= 10
  return (
    [1, 1.5, 2, 3, 4, 5, 6, 8, 10]
      .map((n) => n * step)
      .find((n) => n >= max && Number.isInteger(n)) ?? max
  )
}

// 日付の目盛りを付ける間（日）。右端のきょうから数える
const TICK_EVERY: Record<VisitPeriod, number> = { 7: 1, 30: 7, 90: 14 }

/*
  日ごとの訪問。読み上げと、正確な数を見たい人には下の表がある（棒のほうは飾りとして隠す）。
  棒に重ねるか触れると、図の右上がその日の数に替わる——棒の上に浮かべると、端の日が画面の外へ出る
*/
export const VisitChart = ({ days, period }: { days: VisitDay[]; period: VisitPeriod }) => {
  const most = days.reduce((top, day) => (day.visits > top.visits ? day : top))
  const top = scaleTop(most.visits)
  return (
    <section class="usage" aria-labelledby="visits-days-title">
      <div class="usage__head">
        <h2 id="visits-days-title">日ごとの訪問</h2>
      </div>
      <div class="days" data-period={period} aria-hidden="true">
        <p class="days__top">
          <span>{amount(top)}</span>
          {most.visits > 0 ? (
            <span>
              最多 {dayLabel(most.day)} · {amount(most.visits)}
            </span>
          ) : null}
        </p>
        <ol class="days__plot">
          {days.map(({ day, visits, views }, index) => {
            const left = days.length - 1 - index
            return (
              <li class="days__slot" key={day}>
                <span class="days__cell">
                  <span class="days__bar" style={`height: ${((visits / top) * 100).toFixed(1)}%`} />
                  {left % TICK_EVERY[period] === 0 ? (
                    <span class="days__tick">{dayTick(day)}</span>
                  ) : null}
                </span>
                <span class="days__now">
                  {dayLabel(day)} · 訪問 {amount(visits)} · 表示 {amount(views)}
                </span>
              </li>
            )
          })}
        </ol>
      </div>
      <details class="days-table">
        <summary>日ごとの数を表で見る</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">日付</th>
              <th scope="col">訪問</th>
              <th scope="col">表示</th>
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map(({ day, visits, views }) => (
              <tr key={day}>
                <th scope="row">{dayLabel(day)}</th>
                <td>{amount(visits)}</td>
                <td>{amount(views)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}

// 頭の2つの数
export const VisitTotals = ({ visits, views }: { visits: number; views: number }) => (
  <dl class="visits-sum">
    <div>
      <dt>訪問</dt>
      <dd>{amount(visits)}</dd>
    </div>
    <div>
      <dt>ページの表示</dt>
      <dd>{amount(views)}</dd>
    </div>
  </dl>
)

/*
  地図の濃さ（1〜4。0 は訪問なし）。いちばん多い所を 4 とし、平方根で分ける——そのままの比だと、
  1か所だけ飛び抜けた月に、残りが全部いちばん薄い段へ落ちる
*/
const LEVELS = [1, 2, 3, 4]
const levelOf = (count: number, most: number) =>
  count > 0 ? Math.ceil(LEVELS.length * Math.sqrt(count / most)) : 0

// 読み上げに渡す1文。地図は絵として隠さず、塗った所を全部言う（一覧は多い順の 10 行まで）
const mapLabel = (title: string, rows: VisitTally[]) =>
  `${title}: ${rows.map(({ name, count }) => `${name} ${amount(count)}`).join('、')}`

/*
  点の置き場所（国 → 続いた点の左端・行・数）。1続きを1本の横線にし、破線の切れ目で四角い点に見せる。
  1400 個の四角を1つずつ書くと、それだけで HTML が 90KB ほど増える
*/
const LAND = new Map<string, string>()
WORLD_ROWS.forEach((line, row) => {
  let at = 0
  for (const token of line.split(' ')) {
    const country = token.replace(/\d+/, '')
    const count = Number(token.slice(country.length))
    if (country) LAND.set(country, `${LAND.get(country) ?? ''}M${at} ${row + 0.5}h${count}`)
    at += count
  }
})

/*
  国ごとの訪問。全部の国を薄い点で敷き、訪問のあった国だけを濃さつきで描き直す。点が小さいので、
  重ねて名前を出す的は点より大きく取る（切れ目の無い透明な線）。電話では下の「地域」の一覧で読む
*/
export const VisitWorld = ({ countries }: { countries: VisitTally[] }) => {
  const most = Math.max(1, ...countries.map(({ count }) => count))
  const visited = countries
    .map(({ name, count }) => {
      const [x, y] = WORLD_POINTS[name] ?? []
      const d = x === undefined || y === undefined ? LAND.get(name) : `M${x} ${y + 0.5}h1`
      return { name: countryName(name), count, d, small: !LAND.has(name) }
    })
    .filter(({ d }) => d)
    // 小さな国の1点は、下の国の点に被せる（隣どうしが同じ目なら、多いほうを上に）
    .sort((a, b) => Number(a.small) - Number(b.small) || a.count - b.count)
  return (
    <section class="usage" aria-labelledby="visits-world-title">
      <div class="usage__head">
        <h2 id="visits-world-title">国ごとの訪問</h2>
        <span class="heat-key" aria-hidden="true">
          少ない
          {LEVELS.map((level) => (
            <span data-level={level} key={level} />
          ))}
          多い
        </span>
      </div>
      <svg
        class="world"
        viewBox={`0 0 ${WORLD_COLUMNS} ${WORLD_ROWS.length}`}
        role="img"
        aria-label={mapLabel(
          '国ごとの訪問',
          countries.map((row) => ({ ...row, name: countryName(row.name) })),
        )}
        fill="none"
        stroke-width=".74"
      >
        <path d={[...LAND.values()].join('')} stroke-dasharray=".74 .26" data-level="0" />
        {visited.map(({ name, count, d }) => (
          <g key={name}>
            <title>{`${name} ${amount(count)}`}</title>
            <path d={d} stroke-dasharray=".74 .26" data-level={levelOf(count, most)} />
            <path d={d} stroke="transparent" stroke-width="1" />
          </g>
        ))}
      </svg>
    </section>
  )
}

/*
  都道府県のマスの置き場所 [列, 行]。番号（PREFECTURES）の順。実際の形で塗ると、訪問の多い東京と大阪が
  いちばん小さく見えるので、どの県も同じ大きさの四角にして、隣り合いだけを保つ
*/
// biome-ignore format: 番号の順に 10 県ずつ見比べる
const TILES = [
  [12, 0], [11, 1], [12, 2], [12, 3], [11, 2], [11, 3], [12, 4], [13, 5], [12, 5], [11, 5],
  [11, 6], [13, 6], [12, 6], [12, 7], [11, 4], [10, 4], [9, 4], [8, 5], [10, 6], [10, 5],
  [9, 5], [10, 7], [9, 6], [7, 7], [8, 6], [7, 5], [6, 6], [6, 5], [7, 6], [6, 7],
  [5, 5], [4, 5], [5, 6], [4, 6], [3, 6], [5, 9], [5, 8], [4, 8], [4, 9], [2, 7],
  [1, 7], [0, 7], [1, 8], [2, 8], [2, 9], [1, 9], [0, 10],
] as const

const short = new Intl.NumberFormat('ja-JP', { notation: 'compact', useGrouping: false })

/*
  都道府県ごとの訪問。マスに県名（「県」は省く）と数。マスの狭い電話では県名を出さず、濃さと数だけにする
  （和文は 12px より小さくしない。名前は下の「地域」の一覧で読む）。4桁の数は電話のマスに入らないので、
  広いときだけ
*/
export const VisitJapan = ({ prefectures }: { prefectures: VisitTally[] }) => {
  const counts = new Map(prefectures.map(({ name, count }) => [Number(name), count]))
  const places = PREFECTURES.map((name, index) => ({ name, count: counts.get(index + 1) ?? 0 }))
  const most = Math.max(1, ...places.map(({ count }) => count))
  const visited = places.filter(({ count }) => count > 0).sort((a, b) => b.count - a.count)
  return (
    <section class="usage" aria-labelledby="visits-japan-title">
      <div class="usage__head">
        <h2 id="visits-japan-title">都道府県ごとの訪問</h2>
      </div>
      <div class="tiles" role="img" aria-label={mapLabel('都道府県ごとの訪問', visited)}>
        {places.map(({ name, count }, index) => {
          const [column, row] = TILES[index] ?? [0, 0]
          return (
            <span
              class="tile"
              style={`grid-area: ${row + 1} / ${column + 1}`}
              data-level={levelOf(count, most)}
              title={`${name} ${amount(count)}`}
              key={name}
            >
              <span class="tile__name">{name.replace(/(?<!^北海)[都府県]$/, '')}</span>
              {count > 0 ? (
                <span class={count > 999 ? 'tile__count tile__count--wide' : 'tile__count'}>
                  {short.format(count)}
                </span>
              ) : null}
            </span>
          )
        })}
      </div>
    </section>
  )
}

// 並べる行の数。残りは最後の1行「ほか 2 地域」にまとめる
const ROWS = 10

/*
  多い順の並び（地域・どこから来たか・ページ）。名前と数の下に、いちばん多い行を右端までとした棒。
  名前は記録した字（参照元のホストは相手が書ける）なので、リンクにしない
*/
export const VisitRanking = (props: {
  id: string
  title: string
  // 右の数が何の数か（訪問・表示）
  unit: string
  // 1行が何か（地域・サイト・ページ）。まとめた残りの数え方
  noun: string
  rows: VisitTally[]
}) => {
  const rest = props.rows.slice(ROWS)
  const rows = props.rows.slice(0, ROWS)
  if (rest.length)
    rows.push({
      name: `ほか ${amount(rest.length)} ${props.noun}`,
      count: rest.reduce((sum, { count }) => sum + count, 0),
    })
  const most = Math.max(1, ...rows.map(({ count }) => count))
  return (
    <section class="usage" aria-labelledby={props.id}>
      <div class="usage__head">
        <h2 id={props.id}>{props.title}</h2>
        <span>{props.unit}</span>
      </div>
      <ol class="ranking">
        {rows.map(({ name, count }) => (
          <li class="ranking__row" key={name}>
            <span class="ranking__name">{name}</span>
            <span class="ranking__count">{amount(count)}</span>
            <span class="usage__bar" aria-hidden="true">
              <span style={`width: ${((count / most) * 100).toFixed(1)}%`} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
