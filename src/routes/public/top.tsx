import { drizzle } from 'drizzle-orm/d1'
import type { Context } from 'hono'
import { BLOCK_KEYS, type BlockKey } from '../../blocks'
import {
  countPublishedByKind,
  listFeaturedItems,
  listPublishedItems,
  listPublishedMembers,
  loadSiteSettings,
} from '../../db/queries'
import * as schema from '../../db/schema'
import { ITEM_KIND_KEYS, type KindCounts } from '../../domain'
import type { AppEnv } from '../../env'
import { fromInside } from '../../lib/page-cache'
import { tableOfContents } from '../../lib/sequence'
import { SITE } from '../../site'
import { SiteSocials } from '../../ui/components'
import { Layout, type NavItem } from '../../ui/Layout'
import { renderBlock } from './blocks'
import { takesMail } from './contact'
import {
  kindsOf,
  NO_FILTER,
  readFilter,
  readFind,
  showMemberOf,
  soloMember,
  type TopData,
} from './data'
import { memberHref } from './member-page'
import { describe, joinParts, nameWithRole, pageTitle, siteDescription, siteJsonLd } from './meta'
import { adminHref, blockAdminPath, movedTo, screenPage } from './page'
import { pageRows, sitePageLinks, sitePages, statusLink } from './site'

/*
  公開ブロックを1つのドキュメントに縦に積んだ「全体ページ」（/all）の描画。

  印刷・Ctrl-F・ブラウザ翻訳の宛先、オーナーが全体を通しで点検する手段、
  そしてページごとの組み立てが効かない環境での退避先を、これ1本でまかなう。
  節を縦に積んだ1本の文書で、表紙の高さも貼り付く帯も持たない（body[data-whole]）。
*/
export async function renderWholePage(c: Context<AppEnv>) {
  const db = drizzle(c.env.DB, { schema })
  const [members, items, site] = await Promise.all([
    listPublishedMembers(db),
    listPublishedItems(db),
    loadSiteSettings(db),
  ])

  /*
    このページだけは絞り込まない。全部を1ページに載せるのが役目なので、
    ?kind= も ?member= も読まない（絞り込みの手はページごとの URL へのリンクとして
    残る）。
  */
  const counts = Object.fromEntries(
    ITEM_KIND_KEYS.map((kind) => [kind, items.filter((item) => item.type === kind).length]),
  ) as KindCounts
  const solo = soloMember(members)
  const data: TopData = {
    site,
    members,
    kinds: kindsOf(counts),
    filter: NO_FILTER,
    showMember: showMemberOf(members),
    projects: { total: items.length, rows: items },
    counts,
    // このページには一覧そのものがすぐ下に並ぶ。送り出す先が無いので帯は置かない
    band: null,
    // 1人のサイトなら、Team の節の代わりにプロフィールを置く
    profile: solo,
  }

  // 中身の無い節は落ちる（whole: 1つの文書の節として）
  const sections = BLOCK_KEYS.map((key) => renderBlock(key, data, true)).filter(
    (section) => section !== null,
  )
  const nav: NavItem[] = sections.flatMap((section) =>
    section.nav === null ? [] : [{ href: `#${section.id}`, label: section.nav }],
  )

  return c.html(
    <Layout
      // 入口と同じ題にしない（履歴と検索結果で、全体版を選び直せるように）
      title={solo ? pageTitle(nameWithRole(solo), '全体') : pageTitle('全体')}
      /*
        中身が全部ある唯一のページなので、説明文もそれを言う。並べるのは
        実際に描いた節の名前——固定の一覧を書くと、中身が無くて節が消えた日にここだけ
        古い名前を出し続ける
      */
      description={describe(
        joinParts(
          nav.length
            ? `${nav.map((item) => item.label).join(' · ')} を1ページにまとめた全体版です`
            : '',
          siteDescription(solo, site),
        ),
      )}
      /*
        正はこのページ自身。ページごとの URL がそれぞれ自分を正と名乗っているので、
        中身が全部ある唯一のページも自分を名乗る（/ を正にすると、完全版を
        「作品を1件も含まないトップの複製」と申告することになる）。
      */
      canonical={`${SITE.origin}/all`}
      jsonLd={siteJsonLd(members, site)}
      nav={nav}
      // 節を縦に積んだ1本の文書。app.css の「ページの外枠」を外す印
      whole
      /*
        足元で名乗る。Hero の h1 は同じページにあるが、印刷した紙の
        終わりや Ctrl-F で飛んだ先では、足元が誰のサイトかを言う
      */
      footer={<SiteSocials site={site} />}
      // 全部の節が並ぶページなので、管理画面の入口へ送る
      admin={await adminHref(c, '/admin')}
    >
      {sections.map((section) => section.node)}
    </Layout>,
  )
}

/*
  /profile。目次の「Profile」の行（1人のサイトのプロフィール）を、その名前のとおりの URL でも
  開けるようにする。行き先は目次の行き先と同じその人のページ（soloMember・memberHref）。

  2人以上のサイトでは 404——目次にも Profile の行が無く、送る先が1つに決まらない。行き先が
  データで変わる（2人目を公開した日に無くなる）ので、ブラウザに覚えさせない（movedTo。
  /team の 301 と同じ）。
*/
export async function renderProfileAlias(c: Context<AppEnv>) {
  const solo = soloMember(await listPublishedMembers(drizzle(c.env.DB, { schema })))
  return solo ? movedTo(c, memberHref(solo.slug)) : c.notFound()
}

/*
  ブロック1つぶんのページの描画。公開ページの本体。

  key は URL の1語（/projects）で、/ と /hero はどちらも入口（canonical は sitePageLinks が
  / を指す）。中身が無くて出ていないブロックは「その URL は無い」（404）。入口だけは
  いつでも出る——サイトの入口まで 404 にすると、中身を入れる前に手詰まりになる。
*/
export async function renderScreen(c: Context<AppEnv>, key: BlockKey) {
  const db = drizzle(c.env.DB, { schema })
  const [members, byKind, site] = await Promise.all([
    listPublishedMembers(db),
    countPublishedByKind(db),
    loadSiteSettings(db),
  ])

  const solo = soloMember(members)
  /*
    1人のサイトに Team のページは無い——その位置にはその人のプロフィールが並ぶ
    （site.ts の pageList）。貼られた /team は死なせずにその人のページへ寄せる。

    2人目を公開した日に /team はまた 200 に戻る。行き先がデータで変わる転送なので、
    ブラウザには覚えさせない（movedTo）——覚えさせていたころは、2人目を公開した
    あとも、一度寄せられた人だけが Team へ着けずにプロフィールへ運ばれ続けた。
  */
  if (key === 'team' && solo) return movedTo(c, memberHref(solo.slug))

  const { filter, memberId } = readFilter(c, kindsOf(byKind), members)
  const { pages, counted } = await sitePages(db, members, filter, byKind, site)
  const links = sitePageLinks(pages, filter, solo)
  /*
    そのページに効かない絞り込みを付けて来た URL（手で打った /contact?kind=work）も
    同じページに当たる（ページは key で引く。目次の行き先には pageQuery が付けない）
  */
  const current = pages.find((page) => page.kind === 'block' && page.key === key)
  const link = links.find((one) => one.key === key)
  if (!link || current?.kind !== 'block') return c.notFound()

  // ここで初めて作品の行を引く（一覧と、入口の押し手を出すかどうか）。ほかのページでは1件も取ってこない
  const listed = await pageRows(db, current, filter, memberId)
  const data: TopData = {
    ...counted,
    projects: { ...counted.projects, ...listed },
    // さがす欄と横の見本は Projects のページだけ（blocks.tsx の projects の live）
    find: key === 'projects' ? readFind(c) : undefined,
    // 入口の作品は、一覧（Projects）への1本を出すときだけ
    featured: key === 'hero' && counted.band ? await listFeaturedItems(db) : [],
  }

  const rendered = renderBlock(key, data, false, { takesMail: takesMail(c.env, site) })
  // sitePages が並べたページなので、ここで null は返らない
  if (!rendered) return c.notFound()

  return screenPage(c, {
    title: link.title,
    canonical: link.canonical,
    nav: tableOfContents(links, link.key),
    node: rendered.node,
    // 説明文はこのページに出ているものから作る（renderBlock が持っている）
    description: rendered.description,
    /*
      サイトの名乗り（構造化データ）は入口にだけ載せる。ほかのページで同じ人・同じ器を
      もう一度名乗らない（CLAUDE.md「1ページ = 1ドキュメント」）
    */
    jsonLd: key === 'hero' ? siteJsonLd(members, site) : undefined,
    // Contact では足元に行き先を出さない（本文の連絡先の表に同じ行き先がある。SiteSocials）
    footer: <SiteSocials site={site} contact={key === 'contact'} />,
    adminPath: blockAdminPath(key),
    // 幕は外から入口へ来たときだけ（サイトの中から戻るたびには待たせない。page-cache.ts の fromInside）
    opening: key === 'hero' && !fromInside((name) => c.req.header(name)),
    owner: solo,
    status: statusLink(links, link.key, site),
  })
}
