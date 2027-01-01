import { getCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import type { AppEnv } from '../env'
import { sessionCookie } from './auth'
import { timeInJapan } from './format'
import { fromInside } from './page-cache'

/*
  公開ページのアクセスの記録。地域（日本は都道府県、ほかは国）・見たページ・どこから来たかを
  Workers Analytics Engine に1件ずつ書き、管理画面の「アクセス」（src/routes/admin/visits.tsx）が
  期間を区切って数える。3か月で Cloudflare が消す。

  **残すのは下の Visit の6つだけ。** IP アドレス・UA の全文・query・参照元の URL の続きは
  書かない——誰が来たかではなく、どこから何を見に来たかを知るための記録で、個人をたどれる値を
  持つと、消す手と守る手が要る。クッキーも置かないので、同じ人かどうかは分からない。だから数えるのは
  人数ではなく、訪問（外からサイトに入ってきた回数）とページの表示の2つ。

  書く先が無い環境（VISITS）と、書けなかったときは黙って何もしない。訪問者の画面は、記録より大事
*/

// 日本時間の日付（YYYY-MM-DD）
const dayInJapan = (now: Date) => timeInJapan(now.toISOString()).slice(0, 10)

/*
  画面を持たない要求の名乗り。検索・要約・死活監視のロボットは自分から名乗る。名乗らないものは、
  ブラウザなら必ず付ける Sec-Fetch-Dest が無いことで落ちる（下の shownInBrowser）。CUBOT は電話の名前
*/
const ROBOT =
  /(?<!cu)bot\b|bot[/;_-]|crawl|spider|slurp|preview|headless|lighthouse|monitor|facebookexternal/i

/*
  人がブラウザの画面として開いた要求か。Sec-Fetch-Dest: document は、いまのブラウザが画面の移動にだけ
  付ける（画像・枠・fetch には付かない）。先読み（Sec-Purpose: prefetch）は、まだ見られていない
*/
const shownInBrowser = (headers: Headers) =>
  headers.get('sec-fetch-dest') === 'document' &&
  !/prefetch|prerender/i.test(headers.get('sec-purpose') ?? headers.get('purpose') ?? '') &&
  !ROBOT.test(headers.get('user-agent') ?? 'bot')

// 参照元はホストまで（続きの URL には、検索した語や相手のサイトの利用者の名前が入りうる）
function sourceOf(referer: string | null, own: string): string {
  if (!referer) return ''
  try {
    const host = new URL(referer).hostname.replace(/^www\./, '')
    return host === own ? '' : host.slice(0, 100)
  } catch {
    return ''
  }
}

type Visit = {
  day: string
  path: string
  // 国（ISO 3166-1 の2文字。分からなければ XX）
  country: string
  // 都道府県の番号（JIS の 01〜47）。日本からの要求だけで、ほかの国では地域を残さない
  region: string
  // どこから来たか（参照元のホスト）。直接・分からないときは空
  source: string
  // 外から入ってきた1回目か。サイトの中の移動は false
  entry: boolean
}

export function visitOf(request: Request, now: Date): Visit {
  const url = new URL(request.url)
  const cf = request.cf as IncomingRequestCfProperties | undefined
  const country = cf?.country ?? 'XX'
  const inside =
    fromInside((name) => request.headers.get(name) ?? undefined) ||
    URL.parse(request.headers.get('referer') ?? '')?.host === url.host
  return {
    day: dayInJapan(now),
    // /hero は入口と同じページ（canonical も /）
    path: url.pathname === '/hero' ? '/' : url.pathname,
    country,
    region: country === 'JP' ? (cf?.regionCode ?? '') : '',
    source: inside ? '' : sourceOf(request.headers.get('referer'), url.hostname),
    entry: !inside,
  }
}

/*
  写し（page-cache.ts）より外側に置く——写しから返した応答も1回見られている。数えるのは、公開ページの
  HTML を 200 で返したときだけ（探し回る要求の 404・転送・sitemap・画像は数えない）。ログインの
  クッキーを持つ要求も数えない（持ち主が自分のサイトを確かめるたびに増える）
*/
export const recordVisits = createMiddleware<AppEnv>(async (c, next) => {
  await next()
  if (
    !c.env.VISITS ||
    c.req.method !== 'GET' ||
    c.res.status !== 200 ||
    !/^text\/html/.test(c.res.headers.get('content-type') ?? '') ||
    /^\/admin(\/|$)/.test(c.req.path) ||
    getCookie(c, sessionCookie(c.req.url)) !== undefined ||
    !shownInBrowser(c.req.raw.headers)
  ) {
    return
  }
  try {
    const visit = visitOf(c.req.raw, new Date())
    // 並びは下の列の名前（COLUMN）と組。替えるなら、前に書いた3か月ぶんが読めなくなる
    c.env.VISITS.writeDataPoint({
      // 数が多い日に間引かれるときの単位。ページごとにすると、見られることの少ないページも残る
      indexes: [visit.path.slice(0, 96)],
      blobs: [visit.day, visit.path, visit.country, visit.region, visit.source],
      doubles: [visit.entry ? 1 : 0],
    })
  } catch (error) {
    console.error('アクセスを記録できませんでした', error)
  }
})

const COLUMN = {
  day: 'blob1',
  path: 'blob2',
  country: 'blob3',
  region: 'blob4',
  source: 'blob5',
  entry: 'double1',
} as const

// wrangler.toml の [[analytics_engine_datasets]] の dataset と同じ名前
const TABLE = 'events.analyticsEngine.opusmeum_visits'

// 見る期間（日）。いちばん長いものも、記録の残る3か月に収める
export const VISIT_PERIODS = [7, 30, 90] as const
export type VisitPeriod = (typeof VISIT_PERIODS)[number]

export const readPeriod = (value: string | undefined): VisitPeriod =>
  VISIT_PERIODS.find((days) => String(days) === value) ?? 30

// 都道府県。番号（JIS X 0401 = ISO 3166-2:JP）の順
export const PREFECTURES =
  '北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(
    ' ',
  )

const countryNames = new Intl.DisplayNames('ja', { type: 'region', fallback: 'none' })

// 国の呼び名。T1 は Tor（出口の場所は、来た人の場所ではない）
export function countryName(country: string): string {
  if (country === 'T1' || country === 'XX' || !/^[A-Z]{2}$/.test(country)) return '不明'
  return countryNames.of(country) ?? country
}

// 地域の呼び名。日本は都道府県、ほかは国
export const placeName = (country: string, region: string): string =>
  country === 'JP'
    ? (PREFECTURES[Number(region) - 1] ?? '日本（都道府県は不明）')
    : countryName(country)

export type VisitTally = { name: string; count: number }
export type VisitDay = { day: string; visits: number; views: number }
export type VisitReport = {
  // 期間の全部の日（訪問の無い日も 0 で並ぶ）。古い順
  days: VisitDay[]
  visits: number
  views: number
  // 訪問を地域ごと・どこから来たかごとに。多い順。source の name が空なら直接
  places: VisitTally[]
  // 同じ訪問を、地図に塗る単位で。name は国の記号（JP）と、都道府県の番号（13）
  countries: VisitTally[]
  prefectures: VisitTally[]
  sources: VisitTally[]
  // 表示をページごとに。name は path
  pages: VisitTally[]
}

const DAY_MS = 86_400_000

type Row = Record<string, unknown>

const tally = (rows: Row[], name: (row: Row) => string): VisitTally[] => {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const key = name(row)
    // 件数は字で返ることもある（64 ビットの整数）
    counts.set(key, (counts.get(key) ?? 0) + Number(row.views))
  }
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
}

/*
  期間ぶんを数える。間引かれた記録の重みは COUNT と SUM が自分で掛ける。日は書くときに日本時間で
  付けてあるので、時刻から数え直さない。timestamp の条件は、この読み方が必ず求める下限。

  読めなければ null（画面はその旨を出す）。まだ1件も書かれていないあいだは表が無く、同じく読めない
*/
export async function readVisits(
  sql: AnalyticsSQLBinding | undefined,
  period: VisitPeriod,
  now: Date = new Date(),
): Promise<VisitReport | null> {
  if (!sql) return null
  const days = Array.from({ length: period }, (_, index) =>
    dayInJapan(new Date(now.getTime() - (period - 1 - index) * DAY_MS)),
  )
  const ask = async (columns: string, sums = '', where = '') => {
    const { data } = await sql.query({
      query: `SELECT ${columns}, ${sums}COUNT(*) AS views FROM ${TABLE} WHERE timestamp >= NOW() - INTERVAL '${period}' DAY AND ${COLUMN.day} >= $from${where} GROUP BY ${columns} LIMIT 5000`,
      params: { from: days[0] ?? '' },
    })
    return data
  }
  const entered = ` AND ${COLUMN.entry} = 1`
  try {
    const [daily, places, sources, pages] = await Promise.all([
      ask(COLUMN.day, `SUM(${COLUMN.entry}) AS visits, `),
      ask(`${COLUMN.country}, ${COLUMN.region}`, '', entered),
      ask(COLUMN.source, '', entered),
      ask(COLUMN.path),
    ])
    const byDay = new Map(daily.map((row) => [String(row[COLUMN.day]), row]))
    const filled = days.map((day) => ({
      day,
      visits: Number(byDay.get(day)?.visits ?? 0),
      views: Number(byDay.get(day)?.views ?? 0),
    }))
    return {
      days: filled,
      visits: filled.reduce((sum, { visits }) => sum + visits, 0),
      views: filled.reduce((sum, { views }) => sum + views, 0),
      places: tally(places, (row) =>
        placeName(String(row[COLUMN.country]), String(row[COLUMN.region])),
      ),
      countries: tally(places, (row) => String(row[COLUMN.country])),
      prefectures: tally(
        places.filter((row) => row[COLUMN.country] === 'JP'),
        (row) => String(row[COLUMN.region]),
      ),
      sources: tally(sources, (row) => String(row[COLUMN.source])),
      pages: tally(pages, (row) => String(row[COLUMN.path])),
    }
  } catch (error) {
    console.error('アクセスの記録を読めませんでした', error)
    return null
  }
}
