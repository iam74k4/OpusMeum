import { drizzle } from 'drizzle-orm/d1'
import type { Context } from 'hono'
import type { BlockKey } from '../../blocks'
import {
  countPublishedByKind,
  listFeaturedItems,
  listPublishedMembers,
  loadSiteSettings,
} from '../../db/queries'
import * as schema from '../../db/schema'
import type { AppEnv } from '../../env'
import { fromInside } from '../../lib/page-cache'
import { tableOfContents } from '../../lib/sequence'
import { SiteSocials } from '../../ui/components'
import { renderBlock } from './blocks'
import { takesMail } from './contact'
import { kindsOf, readFilter, readFind, soloMember, type TopData } from './data'
import { memberHref } from './member-page'
import { siteJsonLd } from './meta'
import { blockAdminPath, movedTo, screenPage } from './page'
import { pageRows, sitePageLinks, sitePages, statusLink } from './site'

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

  const rendered = renderBlock(key, data, { takesMail: takesMail(c.env, site) })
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
