/*
  ブラウザの検査（check:admin・check:site・check:fit）が立てる Worker の入口。中身は本物の
  src/index.tsx そのままで、差し替えるのはアクセスの記録（src/lib/visits.ts）の2つの口だけ——手元には
  どちらの実装も無く、書いたものは捨てられ、管理画面の「アクセス」は「読めない」の姿しか測れない。

  - 書く口（VISITS）: ためておき、/__check/visits で返す（返したら空にする）
  - 読む口（VISITS_SQL）: 見本の数を返す。どの日にも、長い名前・知らないページ・多い行を混ぜる
*/
import app from '../../src/index'

let points = []
const VISITS = {
  writeDataPoint: (point) => {
    points.push(point)
  },
}

const day = (back) =>
  new Date(Date.now() + 9 * 3_600_000 - back * 86_400_000).toISOString().slice(0, 10)

const PLACES = [
  ['JP', '13', 41],
  ['JP', '27', 17],
  ['JP', '14', 12],
  ['US', '', 9],
  ['JP', '40', 6],
  ['JP', '', 5],
  ['GB', '', 3],
  ['XX', '', 2],
  ['JP', '01', 2],
  ['TW', '', 1],
  ['DE', '', 1],
  ['SG', '', 1],
]
const SOURCES = [
  ['', 52],
  ['google.com', 24],
  ['github.com', 11],
  ['l.instagram.com', 8],
  ['a-very-long-host-name-that-does-not-fit-in-one-line.example.co.jp', 5],
]
const PAGES = [
  ['/', 88],
  ['/members/mihon', 61],
  ['/projects', 47],
  ['/contact', 12],
  ['/apps/item/a-page-that-no-longer-exists-with-a-long-name', 4],
]

const VISITS_SQL = {
  query: async ({ query }) => {
    const days = Number(/INTERVAL '(\d+)' DAY/.exec(query)?.[1])
    const group = /GROUP BY (.+) LIMIT/.exec(query)?.[1]
    const data = {
      blob1: Array.from({ length: days }, (_, back) => ({
        blob1: day(back),
        visits: (back * 7) % 13,
        views: String(((back * 7) % 13) * 2 + 1),
      })),
      'blob3, blob4': PLACES.map(([blob3, blob4, views]) => ({ blob3, blob4, views })),
      blob5: SOURCES.map(([blob5, views]) => ({ blob5, views })),
      blob2: PAGES.map(([blob2, views]) => ({ blob2, views })),
    }[group]
    if (!data) throw new Error(`見本の無い問い合わせ: ${query}`)
    return { data, rows: data.length, statistics: { elapsed_ms: 0, rows_read: 0, bytes_read: 0 } }
  },
}

export default {
  fetch: (request, env, ctx) => {
    if (new URL(request.url).pathname === '/__check/visits') {
      const seen = points
      points = []
      return Response.json(seen)
    }
    return app.fetch(request, { ...env, VISITS, VISITS_SQL }, ctx)
  },
}
