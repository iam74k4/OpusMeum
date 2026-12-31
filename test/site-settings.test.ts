import { beforeEach, describe, expect, it } from 'vitest'
import { loadSiteSettings, saveSiteSettings } from '../src/db/queries'
import * as schema from '../src/db/schema'
import {
  AVAILABILITY,
  linkShown,
  linkUrl,
  SITE,
  SITE_SETTING_LIMITS,
  type SiteSettings,
} from '../src/site'
import { ADMIN_BEHAVIOR } from '../src/ui/admin-behavior'
import {
  db,
  form,
  get,
  okText,
  resetDb,
  seedItem,
  seedMember,
  signIn,
  TEST_SITE,
  touch,
} from './helpers'

beforeEach(resetDb)

const configured: SiteSettings = {
  heroLead: '開発したサービスと取り組みを紹介しています。',
  heroRoles: 'System Engineer\niOS Developer',
  contactLead: '開発に関するご相談をお待ちしています。',
  email: 'hello@example.test',
  github: 'https://github.com/opusmeum-example',
  instagram: 'https://www.instagram.com/opusmeum.example',
  x: 'https://x.com/opusmeum_example',
  discord: 'opusmeum_example',
  discordUrl: 'https://discord.com/users/123456789012345678',
  availability: 'open',
  availabilityReply: '2日以内',
  availabilityHours: '平日の夜と土日',
  availabilityFormat: 'オンライン',
}

const plain = (html: string) => html.replace(/<[^>]*>/g, '')

const emptyAvailability = {
  availability: '',
  availabilityReply: '',
  availabilityHours: '',
  availabilityFormat: '',
}

describe('サイト設定', () => {
  it('空の DB は個人データや無効な連絡先リンクを公開しない', async () => {
    await db().delete(schema.settings)
    await touch()
    expect(await loadSiteSettings(db())).toEqual({
      heroLead: SITE.heroLead,
      heroRoles: '',
      contactLead: SITE.contactLead,
      email: '',
      github: '',
      instagram: '',
      x: '',
      discord: '',
      discordUrl: '',
      availability: '',
      availabilityReply: '',
      availabilityHours: '',
      availabilityFormat: '',
    })
    await seedItem()
    for (const path of ['/', '/projects']) {
      const html = await okText(path)
      expect(html).not.toContain('iam74k4')
      expect(html).not.toContain('noctifex.dev')
      expect(html).not.toContain('href="mailto:')
      expect(html).not.toContain('/assets/avatar.png')
      // 連絡の手が無いのに誘うページは作らない（src/blocks.ts の blockShown）
      expect(html).not.toContain('href="/contact"')
    }
    expect((await get('/contact')).status).toBe(404)
  })

  it('ログインと送信元の検査を通ってから編集できる', async () => {
    expect((await get('/admin/site')).status).toBe(303)
    expect((await get('/admin/site', { method: 'POST', body: form(configured) })).status).toBe(303)
    const signed = await signIn()
    expect((await signed('/admin/site')).status).toBe(200)
    expect(await (await signed('/')).text()).toContain('class="admin-link" href="/admin/site"')
    expect(
      (
        await signed('/admin/site', {
          method: 'POST',
          body: form(configured),
          headers: { origin: 'https://other.example' },
        })
      ).status,
    ).toBe(403)
    expect((await loadSiteSettings(db())).email).not.toBe(configured.email)
  })

  it('保存した文言と連絡先をすべての公開ページ・メタデータに反映する', async () => {
    const signed = await signIn()
    const response = await signed('/admin/site', { method: 'POST', body: form(configured) })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/admin/site?saved=1')
    expect(await loadSiteSettings(db())).toEqual(configured)
    const member = await seedMember({ github: configured.github, email: configured.email })
    await seedItem({ slug: 'sample', summary: '作品の説明。' })
    for (const path of ['/', '/projects', `/members/${member.slug}`, '/apps/item/sample']) {
      const html = await okText(path)
      expect(html).toContain(`href="mailto:${configured.email}"`)
      expect(html).toContain(`href="${configured.github}"`)
      expect(html).not.toContain('contact@example.test')
      // 足元の行き先は GitHub → Instagram → X → メール の順
      const foot = html.slice(html.indexOf('<footer class="foot"'))
      const at = (needle: string) => foot.indexOf(needle)
      expect(at(`href="${configured.github}"`), path).toBeGreaterThan(-1)
      expect(at(`href="${configured.instagram}"`), path).toBeGreaterThan(
        at(`href="${configured.github}"`),
      )
      expect(at(`href="${configured.x}"`), path).toBeGreaterThan(
        at(`href="${configured.instagram}"`),
      )
      expect(at(`href="mailto:${configured.email}"`), path).toBeGreaterThan(
        at(`href="${configured.x}"`),
      )
    }
    // 1人のサイトの名乗り（構造化データ）は、Instagram と X も同じ人の別の口として並べる
    expect(await okText('/')).toContain(
      `"sameAs":["${configured.github}","${configured.instagram}","${configured.x}"]`,
    )
    const top = await okText('/')
    expect(plain(top)).toContain(configured.heroLead)
    expect(top).toContain(`"description":"${configured.heroLead}"`)
    const contact = await okText('/contact')
    // 案内文は見出しと表のあいだに出し、説明文にも使う
    expect(plain(contact)).toContain(configured.contactLead)
    expect(contact).toContain(`name="description" content="${configured.contactLead}"`)
    expect((contact.match(/contact-list__link" href="mailto:/g) ?? []).length).toBe(1)
    // 足元と、左の柱（900 以上で足元の代わりに見える。src/ui/Layout.tsx の Pillar）に1つずつ
    expect((await okText(`/members/${member.slug}`)).match(/href="mailto:/g)).toHaveLength(2)
  })

  it('連絡先を消すとリンクと構造化データからも外れる', async () => {
    await saveSiteSettings(db(), configured)
    await touch()
    await okText('/')
    const signed = await signIn()
    expect(
      (
        await signed('/admin/site', {
          method: 'POST',
          body: form({
            ...configured,
            email: '',
            github: '',
            instagram: '',
            x: '',
            discord: '',
            discordUrl: '',
          }),
        })
      ).status,
    ).toBe(303)
    const html = await okText('/')
    expect(html).not.toContain('href="mailto:')
    expect(html).not.toContain('"sameAs"')
    // 連絡の手が無くなったので、Contact のページも目次の行も無くなる
    expect(html).not.toContain('href="/contact"')
    expect((await get('/contact')).status).toBe(404)
  })

  it('入口の紹介文は空にでき、空ならリード文・説明文・構造化データから外れる', async () => {
    await seedMember({ name: '岡崎 昂功', role: 'System Engineer' })
    await saveSiteSettings(db(), configured)
    await touch()
    expect(await okText('/')).toContain('class="hero__lead"')
    const signed = await signIn()
    const response = await signed('/admin/site', {
      method: 'POST',
      body: form({ ...configured, heroLead: '' }),
    })
    expect(response.status).toBe(303)
    expect((await loadSiteSettings(db())).heroLead).toBe('')
    const top = await okText('/')
    expect(top).not.toContain('class="hero__lead"')
    expect(top).not.toContain(configured.heroLead)
    // 説明文は名乗りだけ。「。」で終わり、空の文を足さない
    expect(top).toContain(
      'name="description" content="岡崎 昂功（System Engineer）のポートフォリオ。"',
    )
    // 空の description を名乗らない
    expect(top).not.toMatch(/"@type":"Person"[^}]*"description"/)
  })

  it('不正な URL・メールや長すぎる文は保存せず、入力欄で理由を返す', async () => {
    const signed = await signIn()
    const response = await signed('/admin/site', {
      method: 'POST',
      body: form({
        ...configured,
        contactLead: 'あ'.repeat(SITE_SETTING_LIMITS.contactLead + 1),
        email: 'hello@example.test?bcc=other@example.test',
        github: 'javascript:alert(1)',
        instagram: 'instagram.com/opus meum',
        x: 'http://x.com/opusmeum',
      }),
    })
    expect(response.status).toBe(400)
    const html = await response.text()
    expect(html).toContain('120 字までにしてください')
    expect(html).toContain('メールアドレスを1つ')
    // GitHub・Instagram・X の3欄とも、欄ごとに理由を返す
    for (const key of ['github', 'instagram', 'x']) {
      expect(html, key).toContain(`<span class="field__error" id="field-${key}-error">`)
    }
    // 打った字はそのまま残す（直す所が分からなくなるので、URL に組み直して見せない）
    expect(html).toContain('value="instagram.com/opus meum"')
    expect((await loadSiteSettings(db())).email).toBe('contact@example.test')
  })

  /*
    行き先の欄（src/site.ts の linkUrl / linkShown）。GitHub などは URL の全部を貼らせていて、
    ユーザー名だけを書くと 400 だった。欄には前置き（github.com/）の後ろだけを出し、保存は URL のまま
  */
  it('GitHub・Instagram・X はユーザー名でも URL でも受け取り、同じ URL で保存する', async () => {
    const signed = await signIn()
    for (const typed of [
      { github: 'opusmeum', instagram: '@opusmeum', x: ' opusmeum ' },
      { github: 'github.com/opusmeum/', instagram: 'instagram.com/opusmeum', x: 'x.com/opusmeum' },
      {
        github: 'https://github.com/opusmeum',
        instagram: 'https://www.instagram.com/opusmeum',
        x: 'https://x.com/opusmeum',
      },
    ]) {
      const response = await signed('/admin/site', {
        method: 'POST',
        body: form({ ...configured, ...typed }),
      })
      expect(response.status, JSON.stringify(typed)).toBe(303)
      expect(await loadSiteSettings(db())).toMatchObject({
        github: 'https://github.com/opusmeum',
        instagram: 'https://www.instagram.com/opusmeum',
        x: 'https://x.com/opusmeum',
      })
    }
    const page = await (await signed('/admin/site')).text()
    for (const [key, host] of [
      ['github', 'github.com/'],
      ['instagram', 'instagram.com/'],
      ['x', 'x.com/'],
    ]) {
      expect(page, key).toContain(`id="field-${key}-prefix">${host}</span>`)
      const input = page.match(new RegExp(`<input[^>]* name="${key}"[^>]*>`))?.[0]
      expect(input, key).toContain('value="opusmeum"')
      expect(input, key).toContain(`aria-describedby="field-${key}-prefix`)
    }
  })

  it('欄に出した字をそのまま保存しても、入っていた URL は変わらない', () => {
    /*
      欄は頭を落として見せるので、開いて保存しただけで別の URL になると、直していない行き先が
      黙って動く。前置きに収まらない URL は落とさずに見せる
    */
    for (const [key, url, shown] of [
      ['github', 'https://github.com/opusmeum', 'opusmeum'],
      ['github', 'https://github.com/orgs/opusmeum', 'https://github.com/orgs/opusmeum'],
      ['instagram', 'https://www.instagram.com/opus.meum', 'opus.meum'],
      ['x', 'https://x.com/opusmeum', 'opusmeum'],
      ['x', 'https://twitter.com/opusmeum', 'https://twitter.com/opusmeum'],
      ['discordUrl', 'https://discord.gg/opusmeum', 'discord.gg/opusmeum'],
      ['github', '', ''],
    ] as const) {
      expect(linkShown(key, url), url).toBe(shown)
      expect(linkUrl(key, linkShown(key, url)), url).toBe(url)
    }
  })

  it('手動で入った不正な連絡先も公開時に落とす', async () => {
    await db().delete(schema.settings)
    await db()
      .insert(schema.settings)
      .values([
        { key: 'site.email', value: 'person@example.test?subject=unexpected' },
        { key: 'site.github', value: '//evil.example' },
        { key: 'site.instagram', value: 'javascript:alert(1)' },
        { key: 'site.x', value: '//evil.example/x' },
      ])
    await touch()
    // 形の通らない連絡先は無いものとして数える（src/site.ts の hasContact）。Contact は出ない
    expect((await get('/contact')).status).toBe(404)
    await seedItem()
    for (const path of ['/', '/projects']) {
      const html = await okText(path)
      expect(html).not.toContain('href="mailto:')
      expect(html).not.toContain('evil.example')
      expect(html).not.toContain('javascript:')
    }
  })

  it('メンバーのメールも同じ単一宛先の検査を通す', async () => {
    const signed = await signIn()
    const response = await signed('/admin/members', {
      method: 'POST',
      body: form({
        name: '新しい人',
        slug: 'new-member',
        email: 'person@example.test?bcc=other@example.test',
      }),
    })
    expect(response.status).toBe(400)
    expect(await response.text()).toContain('メールアドレスを1つ')
    expect(await db().query.members.findMany()).toHaveLength(0)
  })
})

/*
  入口で打ち替える言葉（サイト設定の heroRoles。Cavani の入口）。言葉は1行に1つで、
  入口の大見出し（h1）として1字ずつ打っては消す。2つ以上なら下に職種の一覧を並べる。
  改行させずに組むので、言葉の数と長さに上限がある（src/site.ts の HERO_ROLES）。
*/
describe('入口で打ち替える言葉', () => {
  const words = ['System Engineer', 'iOS / macOS Developer', 'AI Workflow Engineer']
  const withRoles = (heroRoles: string) => saveSiteSettings(db(), { ...TEST_SITE, heroRoles })

  it('言葉を1字ずつの列にして入口の大見出し（h1）にし、読み上げには1行で渡す', async () => {
    await seedMember({ headline: 'Live a life you will remember.', location: 'Tokyo, Japan' })
    await withRoles(words.join('\r\n'))
    await touch()
    const html = await okText('/')
    expect(html).toContain('<h1 class="typed" lang="en">')
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1)
    /*
      区切りは「, 」。「 / 」でつないでいたころは、言葉の中の「/」と区別が付かず、
      3つの言葉が「System Engineer / iOS / macOS Developer / …」と4つに読めた
    */
    expect(html).toContain(
      '<span class="sr-only">System Engineer, iOS / macOS Developer, AI Workflow Engineer</span>',
    )
    expect(html).toContain(
      '<span class="typed__words typed__words--3" aria-hidden="true" style="--words: 3">',
    )
    expect(html).toContain('<span class="typed__word" style="--k: 2; --len: 20">')
    /*
      下に職種の一覧。h1 と同じ言葉なので読み上げには渡さない。印は CSS が1つ目から巡らせる
    */
    expect(html).toContain(
      '<ul class="roles roles--3" lang="en" aria-hidden="true" style="--words: 3"><li style="--k: 0">System Engineer</li>',
    )
    // 札（名前・所在地）→ 大見出し → 一覧 → リード文
    expect(html.indexOf('class="eyebrow"')).toBeLessThan(html.indexOf('class="typed"'))
    expect(html.indexOf('class="typed"')).toBeLessThan(html.indexOf('class="roles'))
    expect(html.indexOf('class="roles')).toBeLessThan(html.indexOf('class="hero__lead"'))
    expect(html).toContain(
      '<p class="eyebrow"><span>岡崎 昂功</span><span lang="en">Tokyo, Japan</span></p>',
    )
    // 札から肩書きを外す（大見出しが職種を言う）。その人の一文は入口に出さない（持ち主が外した）
    expect(html).not.toContain('<span lang="en">System Engineer</span>')
    expect(html).not.toContain('Live a life you will remember.')
  })

  it('言葉が無ければ肩書きを打たずに大見出しへ置く。1つなら打ち替えず、一覧も出さない', async () => {
    await seedMember({ headline: 'Live a life you will remember.' })
    const none = await okText('/')
    expect(none).not.toContain('class="typed"')
    expect(plain(none.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? '')).toBe('System Engineer')
    expect(none).toContain('<p class="eyebrow"><span>岡崎 昂功</span></p>')
    expect(none).not.toContain('Live a life you will remember.')

    await withRoles('System Engineer')
    await touch()
    const one = await okText('/')
    expect(one).toContain('<span class="typed__words" aria-hidden="true" style="--words: 1">')
    expect(one).not.toContain('typed__words--')
    expect(one).not.toContain('class="roles')
  })

  it('和文を含む言葉は、読み上げの1行を「、」でつなぐ', async () => {
    await seedMember()
    await withRoles('システムエンジニア\r\niOS / macOS Developer')
    await touch()
    const html = await okText('/')
    expect(html).toContain('<h1 class="typed">')
    expect(html).toContain('<span class="sr-only">システムエンジニア、iOS / macOS Developer</span>')
  })

  it('言葉は4つまで、1つは半角24字（全角12字）まで。管理画面で止めて欄を示す', async () => {
    const signed = await signIn()
    for (const [heroRoles, message] of [
      ['a\nb\nc\nd\ne', '言葉は 4 つまで'],
      ['Senior Software Engineers', '半角 24 字'],
      ['とても長い日本語の肩書きの言葉です', '全角 12 字'],
    ] as const) {
      const response = await signed('/admin/site', {
        method: 'POST',
        body: form({ ...TEST_SITE, heroRoles }),
      })
      expect(response.status, heroRoles).toBe(400)
      expect(await response.text(), heroRoles).toContain(message)
    }
    // 上限ちょうどは通る（4つ・半角24字・全角12字）
    const ok = await signed('/admin/site', {
      method: 'POST',
      body: form({
        ...TEST_SITE,
        heroRoles: 'Senior Software Engineer\r\n日本語の肩書きは十二字迄\r\nC\r\nD',
      }),
    })
    expect(ok.status).toBe(303)
  })
})

/*
  Discord はユーザー名から開ける URL が無い。開く URL（discordUrl。プロフィールか招待リンク）が
  無ければ、Contact の表に名前を字で出し（リンクにしない）、足元の印はその行（/contact#discord）へ
  送る。URL があれば、足元の印と表の行はそこへ外へ出る。Discord だけでも Contact のページを作る
*/
describe('Discord', () => {
  it('Contact に名前を字で出し、足元の印はその行へ送る', async () => {
    await saveSiteSettings(db(), { ...TEST_SITE, discord: 'iam74k4' })
    await touch()
    const contact = await okText('/contact')
    expect(contact).toMatch(
      /<div class="contact-list__row" id="discord"><dt lang="en"><svg[^>]*aria-hidden="true"[^>]*>.*?<\/svg>Discord<\/dt><dd>iam74k4<\/dd><\/div>/,
    )
    // Contact のページの足元には行き先を出さない（表と同じ行き先を2つ置かない）
    expect(contact).not.toContain('href="/contact#discord"')
    const top = await okText('/')
    expect(top).toContain('<a href="/contact#discord" title="Discord: iam74k4">')
    // 足元の並びは GitHub → Instagram → X → Discord → Mail
    const foot = top.slice(top.indexOf('<footer'))
    expect(foot.indexOf('github.com')).toBeLessThan(foot.indexOf('/contact#discord'))
    expect(foot.indexOf('/contact#discord')).toBeLessThan(foot.indexOf('mailto:'))
  })

  it('Discord だけでも Contact のページを作る', async () => {
    await saveSiteSettings(db(), { ...SITE, discord: 'iam74k4' })
    await touch()
    expect(await okText('/')).toContain('href="/contact"')
    expect(await okText('/contact')).toContain('<dd>iam74k4</dd>')
  })

  it('ユーザー名の形でないものは保存せず、理由を返す', async () => {
    const signed = await signIn()
    for (const discord of ['@iam74k4', 'iam74k4#1234', 'https://discord.com/users/1', 'a']) {
      const response = await signed('/admin/site', {
        method: 'POST',
        body: form({ ...configured, discord }),
      })
      expect(response.status, discord).toBe(400)
      expect(await response.text(), discord).toContain('Discord のユーザー名を入れてください')
    }
  })

  it('開く URL があれば、足元の印と Contact の行から Discord を開ける', async () => {
    const url = 'https://discord.com/users/123456789012345678'
    await saveSiteSettings(db(), { ...TEST_SITE, discord: 'iam74k4', discordUrl: url })
    await touch()
    const top = await okText('/')
    const foot = top.slice(top.indexOf('<footer'))
    expect(foot).toContain(`<a href="${url}" rel="me noreferrer" target="_blank" title="Discord">`)
    expect(foot).not.toContain('/contact#discord')
    // 並びは変わらない（GitHub → Instagram → X → Discord → Mail）
    expect(foot.indexOf('github.com')).toBeLessThan(foot.indexOf(url))
    expect(foot.indexOf(url)).toBeLessThan(foot.indexOf('mailto:'))
    // 表の行は、ほかの外の行き先と同じく行ごと押せるリンク。見せる字はユーザー名
    expect(await okText('/contact')).toContain(
      `<a class="contact-list__link" href="${url}" rel="me noreferrer" target="_blank"><span class="contact-list__to">iam74k4</span></a>`,
    )
  })

  it('URL だけでも Contact のページを作り、表には URL の頭を落として出す', async () => {
    await saveSiteSettings(db(), { ...SITE, discordUrl: 'https://discord.gg/opusmeum' })
    await touch()
    expect(await okText('/')).toContain('href="/contact"')
    expect(await okText('/contact')).toContain(
      '<span class="contact-list__to">discord.gg/opusmeum</span>',
    )
  })

  it('Discord のプロフィールか招待リンクでない URL は保存しない', async () => {
    const signed = await signIn()
    for (const discordUrl of [
      'https://example.com/users/123456789012345678',
      'http://discord.com/users/123456789012345678',
      'https://discord.com/users/iam74k4',
      'https://discord.gg/opusmeum?x=1',
      'https://discord.com.evil.test/users/123456789012345678',
    ]) {
      const response = await signed('/admin/site', {
        method: 'POST',
        body: form({ ...configured, discordUrl }),
      })
      expect(response.status, discordUrl).toBe(400)
      expect(await response.text(), discordUrl).toContain('Discord のプロフィール')
    }
    for (const discordUrl of [
      'https://discord.com/users/123456789012345678',
      'https://discord.gg/opusmeum',
      'https://discord.com/invite/opusmeum',
    ]) {
      const response = await signed('/admin/site', {
        method: 'POST',
        body: form({ ...configured, discordUrl }),
      })
      expect(response.status, discordUrl).toBe(303)
    }
  })
})

/*
  Contact の受付状況（Availability）。サイト設定で書いたときだけ出す。受付の状態は選ぶだけで、
  文は src/site.ts の AVAILABILITY が決める。書く口は
  サイト設定の1つだけ（概要にあった受付状況だけの保存は、概要ごと外した）
*/
describe('受付状況', () => {
  it('書いた行だけを、連絡先の表の前に出す', async () => {
    await saveSiteSettings(db(), configured)
    await touch()
    const html = await okText('/contact')
    const at = (needle: string) => html.indexOf(needle)
    expect(html).toContain('<h2 class="side-head" lang="en">Availability</h2>')
    expect(html).toContain(
      `<dt lang="en">Status</dt><dd><span class="availability__dot availability__dot--open" aria-hidden="true"></span>${AVAILABILITY.open.text}</dd>`,
    )
    expect(html).toContain('<dt lang="en">Response</dt><dd>2日以内</dd>')
    expect(html).toContain('<dt lang="en">Hours</dt><dd>平日の夜と土日</dd>')
    expect(html).toContain('<dt lang="en">Format</dt><dd>オンライン</dd>')
    expect(at('class="contact__side"')).toBeLessThan(at('class="availability"'))
    expect(at('class="availability"')).toBeLessThan(at('class="contact-list"'))
    // ページの h1 は1つのまま
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1)
  })

  it('書いていない行は出さず、4つとも空なら受付状況ごと出さない', async () => {
    await saveSiteSettings(db(), {
      ...configured,
      availability: '',
      availabilityHours: '',
      availabilityFormat: '',
    })
    await touch()
    const some = await okText('/contact')
    expect(some).toContain('<dt lang="en">Response</dt>')
    expect(some).not.toContain('<dt lang="en">Status</dt>')
    expect(some).not.toContain('<dt lang="en">Hours</dt>')

    await saveSiteSettings(db(), { ...configured, ...emptyAvailability })
    await touch()
    expect(await okText('/contact')).not.toContain('class="availability"')
  })

  it('状態ごとに点の形と文が決まっている。知らない状態は保存させない', async () => {
    for (const state of Object.keys(AVAILABILITY) as (keyof typeof AVAILABILITY)[]) {
      await saveSiteSettings(db(), { ...configured, availability: state })
      await touch()
      const html = await okText('/contact')
      expect(html, state).toContain(`availability__dot--${state}`)
      expect(html, state).toContain(AVAILABILITY[state].text)
    }
    const signed = await signIn()
    const response = await signed('/admin/site', {
      method: 'POST',
      body: form({ ...configured, availability: 'busy' }),
    })
    expect(response.status).toBe(400)
    expect(await response.text()).toContain('受付を選び直してください')
  })

  it('相談の流れ（How it works）は外した。前に入れた行が D1 に残っていても、出さず、保存も止めない', async () => {
    await saveSiteSettings(db(), configured)
    await db()
      .insert(schema.settings)
      .values({ key: 'site.contactSteps', value: 'ご連絡 | メールで。' })
    await touch()
    const html = await okText('/contact')
    expect(html).not.toContain('How it works')
    expect(html).not.toContain('ご連絡')
    const signed = await signIn()
    const page = await (await signed('/admin/site')).text()
    expect(page).not.toContain('相談の流れ')
    const saved = await signed('/admin/site', {
      method: 'POST',
      body: form({ ...configured, availabilityReply: '3日以内' }),
    })
    expect(saved.status).toBe(303)
    expect((await loadSiteSettings(db())).availabilityReply).toBe('3日以内')
  })

  it('サイト設定の節は、触れると横の完成形をその欄が出る画面へ替える', async () => {
    const signed = await signIn()
    const page = await (await signed('/admin/site')).text()
    // 節は公開ページの画面の順に1枚で並べる（部品の切り替えに分けると、続けて直すのに行き来する）
    expect(
      [...page.matchAll(/data-preview-screen="(\w+)"[\s\S]*?form-section__title">([^<]+)</g)].map(
        (section) => [section[1], section[2]],
      ),
    ).toEqual([
      ['hero', 'トップ'],
      ['contact', 'Contact'],
      ['contact', 'リンク'],
    ])
    expect(page).not.toContain('class="part"')
    // 替えるのは管理画面の補助（許可したハッシュの1本）。補助が動かなければ欄で選ぶ
    expect(ADMIN_BEHAVIOR).toContain("document.querySelectorAll('[data-preview-screen]')")
    // 画面を自分のことで説明する箱（「表示される場所」）と、公開サイトへの重ねた押し手は置かない
    expect(page).not.toContain('placement-hint')
    expect(page).not.toContain('公開中のサイトを見る')
    // たまにしか開かない画面は、ナビではなく足元から
    expect(page).toContain('<a href="/admin/media">画像と容量 →</a>')
    expect(page).toContain('<a href="/admin/account">アカウントと Claude の鍵 →</a>')
  })

  it('受付は4つから選び、公開ページに出る文をそのまま見せる。停止中は送る欄が消えることも言う', async () => {
    const signed = await signIn()
    const page = await (await signed('/admin/site')).text()
    const picks = [...page.matchAll(/<input[^>]* name="availability"[^>]*>/g)].map((m) => m[0])
    expect(picks.map((pick) => pick.match(/ value="([^"]*)"/)?.[1])).toEqual([
      ...Object.keys(AVAILABILITY),
      '',
    ])
    for (const state of Object.values(AVAILABILITY)) expect(page).toContain(state.text)
    const closed = page.slice(page.indexOf('value="closed"'), page.indexOf('出さない'))
    expect(closed).toContain('Contact の送る欄も消えます')
  })

  it('受付状況だけを書く口は無い（書くのはサイト設定の1か所）', async () => {
    await saveSiteSettings(db(), configured)
    const before = await loadSiteSettings(db())
    const signed = await signIn()
    const response = await signed('/admin/site/availability', {
      method: 'POST',
      body: form({ ...emptyAvailability, availability: 'closed' }),
    })
    expect(response.status).toBe(404)
    expect(await loadSiteSettings(db())).toEqual(before)
  })
})
