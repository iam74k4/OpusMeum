import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { BLOCK_KEYS } from '../src/blocks'
import { SITE } from '../src/site'
import { SectionHead } from '../src/ui/components'
import { get, okText, resetDb, seedItem, seedMember, signIn, touch } from './helpers'

beforeEach(resetDb)

/*
  節が出た順に id を拾う。並びのテストはこれで見る。

  id が第1属性でなくなると、この正規表現は [] を返す。[] のままだと
  `not.toContain('team')` が素通りして、節が全部消えていても緑になる。
  拾えなかったこと自体をここで落とす。
*/
const sectionIds = (html: string) => {
  const ids = [...html.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1])
  expect(
    ids.length,
    '節の id を1つも拾えていない（<section id="…"> の形が変わった？）',
  ).toBeGreaterThan(0)
  return ids
}

const tocOf = (html: string) =>
  [
    ...(html.split('<nav class="toc"')[1]?.split('</nav>')[0] ?? '').matchAll(/href="([^"]+)"/g),
  ].map((match) => match[1])

/*
  並びを確かめる宛先は `/all`。どのブロックも全部1ページに出る唯一の URL で、
  「この並びで出る」を1回の取得で見られるのはここだけ。
*/
describe('サイトの並び', () => {
  it('入口 → プロフィール（2人以上なら Team）→ Projects → Contact の順。目次も同じ順', async () => {
    await seedMember()
    await seedItem({ type: 'app' })
    await seedItem({ type: 'work', title: '業務の実績' })

    const solo = await okText('/all')
    expect(solo).toContain('class="hero"')
    // 個人開発と業務は Projects の1つの節に並ぶ
    expect(sectionIds(solo)).toEqual(['profile', 'projects', 'contact'])
    expect(tocOf(solo)).toEqual(['#profile', '#projects', '#contact'])
    expect(tocOf(await okText('/'))).toEqual(['/members/okazaki', '/projects', '/contact'])

    // 2人目を公開すると、同じ位置が Team の節になる
    await seedMember({ slug: 'hoshino', name: '星野' })
    expect(sectionIds(await okText('/all'))).toEqual(['team', 'projects', 'contact'])
    expect(tocOf(await okText('/'))).toEqual(['/team', '/projects', '/contact'])
  })

  it('ページごとの URL には、その節だけが出る', async () => {
    await seedMember()
    await seedMember({ slug: 'hoshino', name: '星野' })
    await seedItem()

    for (const key of BLOCK_KEYS.filter((one) => one !== 'hero')) {
      expect(sectionIds(await okText(`/${key}`)), key).toEqual([key])
    }
    // 入口の正は /。種類の名前でも開くが、canonical で / に寄せる
    expect(await okText('/hero')).toContain(`<link rel="canonical" href="${SITE.origin}/"/>`)
  })

  it('中身の無いブロックは、節も URL も目次の行も無い', async () => {
    // 公開なのに開けないページと、開けるのに空のページを、どちらも作らない
    await seedMember({ published: 0 })
    await seedItem({ published: 0 })

    expect(sectionIds(await okText('/all'))).toEqual(['contact'])
    expect(tocOf(await okText('/'))).toEqual(['/contact'])
    expect((await get('/projects')).status).toBe(404)
    expect((await get('/team')).status).toBe(404)
    expect((await get('/contact')).status).toBe(200)
  })
})

/*
  並びを D1 に持っていたころの表（blocks）は、落とすのを次のリリースに回してある（移行は
  deploy より先に流れるので、読まなくする版を先に出す。CLAUDE.md の「移行」）。残っている行が
  サイトを動かさないことと、前の URL が開かないことを、表を落とすまでここで押さえる。
*/
describe('D1 に残っている並びの行', () => {
  const PATHS = ['/', '/projects', '/contact', '/all', '/members/okazaki', '/sitemap.xml']

  it('どんな行があっても、公開ページは変わらない', async () => {
    await seedMember({ skillsText: 'C# | 3年以上', careerText: '2024.03 | 入社 | ある会社' })
    await seedItem({ slug: 'appmixer', body: '背景です。' })
    const before = await Promise.all(PATHS.map((path) => okText(path)))

    await env.DB.batch(
      [
        "INSERT INTO blocks (id, type, title, body, published, sort_order) VALUES (3, 'note', 'メモ', '残った段落です。', 1, 5)",
        "INSERT INTO blocks (id, type, title, body, published, sort_order) VALUES (4, 'projects', '', '', 0, 10)",
        "INSERT INTO blocks (id, type, title, body, published, sort_order) VALUES (5, 'contact', '', '', 1, 1)",
      ].map((sql) => env.DB.prepare(sql)),
    )
    try {
      await touch()
      expect(await Promise.all(PATHS.map((path) => okText(path)))).toEqual(before)
      expect((await get('/block-3')).status).toBe(404)
    } finally {
      await env.DB.prepare('DELETE FROM blocks').run()
    }
  })

  it('ページ構成の画面は無い', async () => {
    const signed = await signIn()
    for (const path of ['/admin/blocks', '/admin/blocks/new', '/admin/preview/blocks/3']) {
      expect((await signed(path)).status, path).toBe(404)
    }
  })
})

/*
  節の名札（字間の広い大文字）は英字の組み方。和文の見出しに掛けると「デ ー タ ベ ー ス」と
  1字ずつ離れるので、英字だけでない見出しには印（.head--ja）を付けて字間を下げる
  （components.tsx の SectionHead。字間は test/theme.test.ts の「見出しの段」）
*/
describe('見出しの字の言語', () => {
  it('和文の見出しには印を付け、英字の見出しには付けない', () => {
    expect(String(SectionHead({ title: 'お知らせ', h1: true }))).toBe(
      '<div class="head head--ja"><h1>お知らせ</h1></div>',
    )
    expect(String(SectionHead({ title: 'Notes' }))).toBe('<div class="head"><h2>Notes</h2></div>')
  })
})
