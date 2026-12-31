import { beforeEach, describe, expect, it } from 'vitest'
import * as schema from '../src/db/schema'
import { db, form, get, okText, resetDb, seedItem, seedMember, signIn } from './helpers'

/*
  導線。あるページから次のページへ（目次とページの中のリンクで）、行き止まらずに進めるか。
*/

beforeEach(resetDb)

const bandOf = (html: string) => {
  const from = html.indexOf('class="band"')
  return from < 0 ? '' : html.slice(from, html.indexOf('</a>', from))
}

const tocOf = (html: string) => html.split('<nav class="toc"')[1]?.split('</nav>')[0] ?? ''

describe('ページの目次', () => {
  it('どの公開ページからでも、ほかのページへ行ける。入口はロゴから', async () => {
    const member = await seedMember()
    await seedItem({ memberId: member.id, slug: 'appmixer' })
    for (const path of ['/', '/projects', '/contact', '/apps/item/appmixer', '/members/okazaki']) {
      const html = await okText(path)
      const toc = tocOf(html)
      for (const href of ['/members/okazaki', '/projects', '/contact']) {
        expect(toc, path).toContain(`href="${href}"`)
      }
      expect(toc, path).not.toContain('href="/"')
      expect(html, path).toContain('class="brand" href="/"')
    }
  })
})

describe('個人ページ → 一覧', () => {
  it('その人の作品が無ければ、一覧へは案内しない', async () => {
    await seedMember()
    // 2人のサイト。1人のサイトのプロフィールには帯を置かない（入口の1本と重なる）
    await seedMember({ slug: 'hoshino', name: '星野' })
    await seedItem({ title: '担当の無いアプリ' })

    expect(bandOf(await okText('/members/okazaki'))).toBe('')
  })

  it('帯の件数は区分ごと。その人に項目の無い区分は数えない', async () => {
    const member = await seedMember()
    await seedMember({ slug: 'hoshino', name: '星野' })
    await seedItem({ type: 'app', memberId: member.id })
    await seedItem({ type: 'work', title: '業務の実績' })

    const band = bandOf(await okText('/members/okazaki'))
    expect(band).toContain('href="/projects?member=okazaki"')
    expect(band).toContain('Personal 1')
    // 業務はほかの人のもの。その人の帯で「業務 1」と出すと、どこにも無い1件になる
    expect(band).not.toContain('Work')
    /*
      題は Projects の説明文（つくったもの N 件）と同じ言葉で、誰のものかを足す。
      「このメンバーの Projects」のころは、節の名前（英語）を札の題に使っていた
    */
    expect(band).toContain('<strong>このメンバーのつくったもの</strong>')
  })

  it('入口は、個人開発と業務を区分を問わず1つの一覧へ送る。件数の帯は置かない', async () => {
    await seedItem({ type: 'app' })
    await seedItem({ type: 'work', title: '業務の実績' })

    const html = await okText('/')
    expect(html).toContain('<a class="cta" href="/projects" lang="en">')
    // 件数（07 Projects・Since 2024）は数の少なさを目立たせるだけだった（components.tsx の Hero）
    expect(html).not.toContain('class="tally')
  })
})

describe('1人のサイトの ?member=', () => {
  it('URL に付いていても絞り込まない。絞り込みの手を置かずに全件を出す', async () => {
    const member = await seedMember()
    await seedItem({ title: '本人のアプリ', memberId: member.id })
    await seedItem({ title: '担当の無いアプリ', sortOrder: 20 })

    /*
      名前の絞り込みが無いので、効かせると「All」にも名前にも印が付かなくなる。区分も
      1つなので、並ぶ手は「All」だけ——絞り込みごと置かない
    */
    const html = await okText('/projects?member=okazaki')
    expect(html).toContain('担当の無いアプリ')
    expect(html).not.toContain('class="filters"')
  })
})

describe('トップ → 個人ページ', () => {
  it('2人以上なら、一覧の行と作品のページの担当者名から個人ページへ行ける', async () => {
    const member = await seedMember()
    await seedMember({ slug: 'hoshino', name: '星野' })
    await seedItem({ slug: 'appmixer', memberId: member.id })

    expect(await okText('/projects')).toContain('class="entry__member" href="/members/okazaki"')
    expect(await okText('/apps/item/appmixer')).toContain('href="/members/okazaki"')
  })

  it('メンバーが1人なら、一覧の行には名前を出さない', async () => {
    const member = await seedMember()
    await seedItem({ memberId: member.id })

    expect(await okText('/projects')).not.toContain('entry__member')
  })
})

/* ------------------------------------------------------------- 管理側 */

describe('ログインの戻り先', () => {
  it('弾かれた画面は、ログイン画面の提供元のリンクへ持ち回される', async () => {
    const bounced = await get('/admin/site')
    expect(bounced.headers.get('location')).toBe('/admin/login?next=%2Fadmin%2Fsite')

    // ログイン画面はフォームではなく、提供元ごとの GET のリンク。戻り先はその query に乗る
    const page = await okText('/admin/login?next=%2Fadmin%2Fsite')
    expect(page).toContain('href="/admin/auth/github/start?next=%2Fadmin%2Fsite"')
    expect(page).toContain('href="/admin/auth/google/start?next=%2Fadmin%2Fsite"')
    // 往復のあとで実際にそこへ戻ることは test/oauth.test.ts（next の安全化）
  })

  it('管理画面の外やログインの往復そのものは、リンクに持ち回さない', async () => {
    for (const next of [
      'https://evil.example',
      '//evil.example',
      '/admin/../..//evil',
      '/members/okazaki',
      '/admin/logout',
      '/admin/auth/github/start',
    ]) {
      const page = await okText(`/admin/login?next=${encodeURIComponent(next)}`)
      expect(page, next).toContain('href="/admin/auth/github/start"')
      expect(page, next).not.toContain('start?next=')
    }
  })
})

describe('管理画面からサイトへ', () => {
  it('公開中のメンバーは、一覧からそのページを開ける', async () => {
    await seedMember()
    await seedMember({ slug: 'draft', name: '非公開の人', published: 0 })
    const signed = await signIn()

    const html = await (await signed('/admin/members')).text()
    expect(html).toContain('href="/members/okazaki"')
    // 非公開の人のページは 404 なので、リンクを出さない
    expect(html).not.toContain('href="/members/draft"')
  })

  it('どの画面からも公開サイトへ出られる（同じ姿を見せる「サイトのプレビュー」は並べない）', async () => {
    const signed = await signIn()
    for (const path of ['/admin/members', '/admin/items', '/admin/media', '/admin/site']) {
      const html = await (await signed(path)).text()
      expect(html, path).toContain('公開サイト ↗')
      expect(html, path).not.toContain('href="/admin/preview"')
    }
  })
})

describe('非公開の扱い', () => {
  it('非公開で保存したら、サイトにまだ出ていないと知らせる', async () => {
    const signed = await signIn()
    const response = await signed('/admin/items', {
      method: 'POST',
      body: form({ type: 'app', title: '寝かせておくアプリ' }),
    })
    // 保存のあとは作った作品の編集画面へ戻る（一覧の頭へ戻すと、続けて直すたびにたどり直す）
    const [item] = await db().select().from(schema.items)
    expect(response.headers.get('location')).toBe(`/admin/items/${item?.id}/edit?saved=draft`)
    expect(await (await signed(response.headers.get('location') ?? '')).text()).toContain(
      'サイトには出ていません',
    )
  })
})

describe('削除の確認から戻る', () => {
  it('編集画面から来たなら、キャンセルで編集画面へ戻る', async () => {
    const member = await seedMember()
    const item = await seedItem()
    const signed = await signIn()

    const fromEdit = await (await signed(`/admin/members/${member.id}/delete?from=edit`)).text()
    expect(fromEdit).toContain(`href="/admin/members/${member.id}/edit"`)
    // 左のメニューと同じ「作品」で数える（前は「項目」で、何のことか分からなかった）
    expect(fromEdit).toContain('担当している作品 0 件は消えず')
    const itemFromEdit = await (await signed(`/admin/items/${item.id}/delete?from=edit`)).text()
    expect(itemFromEdit).toContain(`href="/admin/items/${item.id}/edit"`)

    // 一覧から来たなら一覧へ
    const fromList = await (await signed(`/admin/members/${member.id}/delete`)).text()
    expect(fromList).not.toContain(`href="/admin/members/${member.id}/edit"`)
  })
})
