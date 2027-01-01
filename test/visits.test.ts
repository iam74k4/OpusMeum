import { env } from 'cloudflare:test'
import wranglerToml from 'virtual:repo:wrangler.toml'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import app from '../src/index'
import { createSession, HOST_SESSION_COOKIE } from '../src/lib/auth'
import { PREFECTURES, placeName, readPeriod, readVisits } from '../src/lib/visits'
import { WORLD_COLUMNS, WORLD_POINTS, WORLD_ROWS } from '../src/ui/world-dots'
import { db, ensureOwner, resetDb, seedItem, seedMember } from './helpers'

/*
  アクセスの記録（src/lib/visits.ts）と、管理画面の「アクセス」。Analytics Engine は手元に無いので、
  書く口と読む口は差し替える。本物のブラウザのヘッダで数えることは check:site が見る
*/
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
const VISITOR = {
  'user-agent': CHROME,
  'sec-fetch-dest': 'document',
  'sec-fetch-site': 'none',
  'cf-connecting-ip': '203.0.113.7',
}

const context = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext

// 1回開いて、書かれた記録と応答を返す
async function open(
  path: string,
  headers: Record<string, string> = {},
  init: RequestInit & { cf?: Record<string, unknown> } = {},
) {
  const points: AnalyticsEngineDataPoint[] = []
  const response = await app.fetch(
    new Request(`https://opusmeum.dev${path}`, {
      headers: { ...VISITOR, ...headers },
      redirect: 'manual',
      ...init,
      cf: { country: 'JP', region: 'Tokyo', regionCode: '13', city: 'Chiyoda', ...init.cf },
    } as RequestInit),
    { ...env, VISITS: { writeDataPoint: (point) => points.push(point ?? {}) } } as Cloudflare.Env,
    context,
  )
  return { points, response }
}

describe('アクセスの記録', () => {
  beforeEach(async () => {
    await resetDb()
    await seedMember()
    await seedItem({ slug: 'app-mixer' })
  })

  it('外から来た1回を、地域・ページ・参照元のホストだけで残す', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T16:00:00Z'), toFake: ['Date'] })
    const { points } = await open('/projects?kind=app', {
      'sec-fetch-site': 'cross-site',
      referer: 'https://www.google.com/search?q=secret',
    }).finally(() => vi.useRealTimers())
    // 日付は日本時間（UTC の大晦日 16 時は、日本の元日）
    expect(points).toEqual([
      {
        indexes: ['/projects'],
        blobs: ['2027-01-01', '/projects', 'JP', '13', 'google.com'],
        doubles: [1],
      },
    ])
    // 個人をたどれる値と、検索した語は書かない
    expect(JSON.stringify(points)).not.toMatch(/203\.0\.113|Mozilla|secret|Chiyoda|kind=/)
  })

  it('サイトの中の移動は、表示だけを数える', async () => {
    const inside = { 'sec-fetch-site': 'same-origin', referer: 'https://opusmeum.dev/' }
    const { points } = await open('/apps/item/app-mixer', inside)
    expect(points[0]?.doubles).toEqual([0])
    expect(points[0]?.blobs?.[4]).toBe('')
  })

  it('日本のほかは国まで。都道府県にあたる地域は残さない', async () => {
    const { points } = await open('/', {}, { cf: { country: 'US', regionCode: 'CA' } })
    expect(points[0]?.blobs?.slice(2, 4)).toEqual(['US', ''])
  })

  it('写しから返した画面も数える', async () => {
    await open('/contact')
    const { points, response } = await open('/contact')
    expect(response.headers.get('x-opusmeum-cache')).toBe('hit')
    expect(points).toHaveLength(1)
  })

  it('人が開いた公開ページのほかは数えない', async () => {
    const none = async (...args: Parameters<typeof open>) => {
      const { points } = await open(...args)
      expect(points, JSON.stringify(args)).toEqual([])
    }
    await none('/none')
    await none('/apps')
    await none('/sitemap.xml')
    await none('/admin/login')
    await none('/', {}, { method: 'HEAD' })
    await none('/', { 'sec-fetch-dest': 'empty' })
    await none('/', { 'sec-fetch-dest': 'iframe' })
    await none('/', { 'sec-purpose': 'prefetch;prerender' })
    await none('/', { cookie: `${HOST_SESSION_COOKIE}=x` })
    await none('/', { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' })
    await none('/', { 'user-agent': 'Slackbot-LinkExpanding 1.0' })
    // 名乗らないものは、画面を開くブラウザなら必ず付けるヘッダが無い
    const { 'sec-fetch-dest': _dest, ...bare } = VISITOR
    await none('/', {}, { headers: bare })
  })

  it('CUBOT（電話の名前）はロボットではない', async () => {
    const { points } = await open('/', {
      'user-agent': 'Mozilla/5.0 (Linux; Android 14; CUBOT P80)',
    })
    expect(points).toHaveLength(1)
  })

  it('書けなくても画面は出す', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await app.fetch(
      new Request('https://opusmeum.dev/', { headers: VISITOR }),
      {
        ...env,
        VISITS: {
          writeDataPoint: () => {
            throw new Error('書けない')
          },
        },
      } as Cloudflare.Env,
      context,
    )
    expect(response.status).toBe(200)
    expect(quiet).toHaveBeenCalled()
    quiet.mockRestore()
  })
})

const NOW = new Date('2026-12-31T03:00:00Z')

// GROUP BY の列ごとに決めた行を返す、読む口の替わり
const reader = (rows: Record<string, Record<string, unknown>[]>) => {
  const asked: AnalyticsSQLQuery[] = []
  const sql = {
    query: async (request: AnalyticsSQLQuery) => {
      asked.push(request)
      const data = rows[/GROUP BY (.+) LIMIT/.exec(request.query)?.[1] ?? ''] ?? []
      return { data, rows: data.length, statistics: { elapsed_ms: 0, rows_read: 0, bytes_read: 0 } }
    },
  } as AnalyticsSQLBinding
  return { sql, asked }
}

describe('アクセスを数える', () => {
  it('期間の全部の日を並べ、地域を呼び名でまとめて多い順にする', async () => {
    const { sql, asked } = reader({
      blob1: [
        { blob1: '2026-12-31', visits: '3', views: '8' },
        { blob1: '2026-12-29', visits: 1, views: 1 },
      ],
      'blob3, blob4': [
        { blob3: 'JP', blob4: '27', views: 1 },
        { blob3: 'XX', blob4: '', views: 1 },
        { blob3: 'JP', blob4: '13', views: '2' },
        { blob3: 'T1', blob4: '', views: 1 },
      ],
    })
    const report = await readVisits(sql, 7, NOW)
    expect(report?.days.map(({ day, visits }) => `${day} ${visits}`)).toEqual([
      '2026-12-25 0',
      '2026-12-26 0',
      '2026-12-27 0',
      '2026-12-28 0',
      '2026-12-29 1',
      '2026-12-30 0',
      '2026-12-31 3',
    ])
    expect([report?.visits, report?.views]).toEqual([4, 9])
    expect(report?.places).toEqual([
      { name: '不明', count: 2 },
      { name: '東京都', count: 2 },
      { name: '大阪府', count: 1 },
    ])
    // 地図に塗る単位。国は記号で、都道府県は日本の番号だけ
    expect(report?.countries[0]).toEqual({ name: 'JP', count: 3 })
    expect(report?.prefectures).toEqual([
      { name: '13', count: 2 },
      { name: '27', count: 1 },
    ])
    for (const { query, params } of asked) {
      // 書く側と読む側が同じ表を指す（wrangler.toml の dataset）
      const dataset = /^dataset = "(.+)"$/m.exec(wranglerToml)?.[1]
      expect(query).toContain(` FROM events.analyticsEngine.${dataset} WHERE `)
      expect(query).toContain("timestamp >= NOW() - INTERVAL '7' DAY AND blob1 >= $from")
      expect(params).toEqual({ from: '2026-12-25' })
    }
  })

  it('読む口が無い・落ちたときは null（0件とは言わない）', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await readVisits(undefined, 30)).toBeNull()
    const broken = {
      query: async () => {
        throw new Error('no such dataset')
      },
    } as unknown as AnalyticsSQLBinding
    expect(await readVisits(broken, 30)).toBeNull()
    quiet.mockRestore()
  })

  it('地域の呼び名と、選べる期間', () => {
    expect(['01', '13', '47', '', '99'].map((code) => placeName('JP', code))).toEqual([
      '北海道',
      '東京都',
      '沖縄県',
      '日本（都道府県は不明）',
      '日本（都道府県は不明）',
    ])
    expect(['TW', 'T1', 'XX', ''].map((code) => placeName(code, ''))).toEqual([
      '台湾',
      '不明',
      '不明',
      '不明',
    ])
    expect(['7', '90', '8', undefined].map(readPeriod)).toEqual([7, 90, 30, 30])
  })
})

describe('管理画面の「アクセス」', () => {
  let cookie = ''
  beforeEach(async () => {
    await resetDb()
    await seedMember()
    await seedItem({ slug: 'app-mixer', title: 'AppMixer' })
    const { token } = await createSession(db(), (await ensureOwner()).id)
    cookie = `${HOST_SESSION_COOKIE}=${token}`
  })
  const page = async (sql: AnalyticsSQLBinding | undefined, query = '', headers = { cookie }) => {
    const response = await app.fetch(
      new Request(`https://opusmeum.dev/admin/visits${query}`, { headers, redirect: 'manual' }),
      { ...env, VISITS_SQL: sql } as Cloudflare.Env,
      context,
    )
    return { response, html: await response.text() }
  }

  it('ページは題で、いま無いものは path のまま出す。相手が書ける字はリンクにしない', async () => {
    const { sql } = reader({
      blob1: [
        {
          blob1: new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10),
          visits: 1200,
          views: 3400,
        },
      ],
      blob5: [
        { blob5: '', views: 1000 },
        { blob5: '<b>spam.example</b>', views: 200 },
      ],
      blob2: [
        { blob2: '/', views: 3000 },
        { blob2: '/members/okazaki', views: 200 },
        { blob2: '/apps/item/app-mixer', views: 100 },
        { blob2: '/apps/item/app-mixer/privacy', views: 60 },
        { blob2: '/apps/item/gone', views: 40 },
      ],
    })
    const { html } = await page(sql, '?days=7')
    const names = [...html.matchAll(/<span class="ranking__name">(.*?)<\/span>/g)].map((m) => m[1])
    expect(names).toEqual([
      '直接・不明',
      '&lt;b&gt;spam.example&lt;/b&gt;',
      'トップ',
      'Profile',
      'AppMixer',
      'AppMixer · プライバシーポリシー',
      '/apps/item/gone',
    ])
    expect(html).toContain('<dd>1,200</dd>')
    expect(html).toMatch(/href="\/admin\/visits\?days=7" aria-current="page"/)
    expect(html.match(/class="days__slot"/g)).toHaveLength(7)
  })

  it('多い行は10で切り、残りを1行にまとめる', async () => {
    const { sql } = reader({
      blob1: [
        {
          blob1: new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10),
          visits: 12,
          views: 12,
        },
      ],
      'blob3, blob4': Array.from({ length: 12 }, (_, index) => ({
        blob3: 'JP',
        blob4: String(index + 1).padStart(2, '0'),
        views: 1,
      })),
    })
    const { html } = await page(sql)
    expect(html).toContain('<span class="ranking__name">ほか 2 地域</span>')
  })

  it('地図。国は点、都道府県はマスで、濃さは多い所から。点の無い小さな国も1点で出す', async () => {
    const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)
    const { sql } = reader({
      blob1: [{ blob1: today, visits: 1300, views: 1300 }],
      'blob3, blob4': [
        { blob3: 'JP', blob4: '13', views: 1200 },
        { blob3: 'JP', blob4: '01', views: 3 },
        { blob3: 'JP', blob4: '', views: 2 },
        { blob3: 'SG', blob4: '', views: 90 },
        { blob3: 'XX', blob4: '', views: 5 },
      ],
    })
    const { html } = await page(sql)
    const world = /<svg class="world".*?<\/svg>/s.exec(html)?.[0] ?? ''
    const titles = [...world.matchAll(/<title>(.*?)<\/title>/g)].map((m) => m[1])
    // 場所の分からない訪問は塗らない（読み上げと下の一覧には出る）
    expect(titles.sort()).toEqual(['シンガポール 90', '日本 1,205'])
    expect(world).toContain('aria-label="国ごとの訪問: 日本 1,205、シンガポール 90、不明 5"')
    const tiles = [
      ...html.matchAll(/style="grid-area: (\d+) \/ (\d+)" data-level="(\d)" title="(.*?)"/g),
    ]
    expect(tiles.map((m) => m[4]?.split(' ')[0])).toEqual([...PREFECTURES])
    // 同じマスに2つの県を置かない
    expect(new Set(tiles.map((m) => `${m[1]}/${m[2]}`)).size).toBe(47)
    expect(tiles.filter((m) => m[3] !== '0').map((m) => `${m[4]} ${m[3]}`)).toEqual([
      '北海道 3 1',
      '東京都 1,200 4',
    ])
    expect(html).toContain('aria-label="都道府県ごとの訪問: 東京都 1,200、北海道 3"')
    expect(html).toContain('<span class="tile__count tile__count--wide">1200</span>')
    expect(html).toContain('<span class="tile__name">京都</span>')
    expect(html).toContain('<span class="tile__name">北海道</span>')
    // 訪問が無ければ、白い地図を出さない
    expect((await page(reader({}).sql)).html).not.toContain('class="world"')
  })

  it('世界地図の点は、どの行も幅に収まり、国の記号だけを持つ', () => {
    const codes = new Set<string>()
    for (const row of WORLD_ROWS) {
      const tokens = row.split(' ')
      expect(tokens.every((token) => /^([A-Z]{2})?[1-9]\d*$/.test(token))).toBe(true)
      const width = tokens.reduce((sum, token) => sum + Number(token.replace(/^[A-Z]+/, '')), 0)
      expect(width).toBeLessThanOrEqual(WORLD_COLUMNS)
      for (const token of tokens) if (/^[A-Z]/.test(token)) codes.add(token.slice(0, 2))
    }
    for (const code of ['JP', 'US', 'GB', 'CN', 'BR', 'AU', 'ZA']) expect(codes).toContain(code)
    for (const [code, [x, y]] of Object.entries(WORLD_POINTS)) {
      expect(codes.has(code)).toBe(false)
      expect(x < WORLD_COLUMNS && y < WORLD_ROWS.length).toBe(true)
    }
  })

  it('0件と、読めなかったときを言い分ける。壁の外からは開けない', async () => {
    expect((await page(reader({}).sql)).html).toContain('この30日間のアクセスはありません')
    expect((await page(undefined)).html).toContain('記録を読めませんでした')
    expect((await page(reader({}).sql, '', { cookie: '' })).response.status).toBe(303)
  })
})
