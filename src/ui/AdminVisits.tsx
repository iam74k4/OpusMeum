import type { VisitDay, VisitPeriod, VisitTally } from '../lib/visits'

/*
  アクセスの画面（src/routes/admin/visits.tsx）の部品。棒グラフと、多い順の並び。どちらも JavaScript を
  使わず、棒は CSS の幅と高さで描く。色は墨の1色——数の大小は長さだけで言う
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
