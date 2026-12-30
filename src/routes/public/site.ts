import { BLOCK_KEYS, type BlockKey } from '../../blocks'
import { countPublishedByKind, type Db, listPublishedItems } from '../../db/queries'
import { type ItemFilter, type KindCounts, type PublicMember, totalOf } from '../../domain'
import type { Page } from '../../lib/sequence'
import { isAvailabilityState, type SiteSettings } from '../../site'
import { filterQuery } from '../../ui/components'
import { renderBlock } from './blocks'
import {
  bandOf,
  filterApplies,
  type ItemListData,
  kindsOf,
  scopeOf,
  showMemberOf,
  soloMember,
  type TopData,
} from './data'
import { memberHref } from './member-page'
import { nameWithLatin, pageTitle, siteTitle } from './meta'

/*
  サイトのページの並び——ブロック（src/blocks.ts の BLOCK_KEYS）を1つずつページに
  したもの。トップ（top.tsx）・作品のページ（item.tsx）・個人ページ（member.tsx）・
  sitemap（crawl.ts）が同じこの並びを読む。作品のページや個人ページに出る目次は、
  トップの目次そのものでなければならない——別に組むと、節が1つ増えた日に片方
  だけ古い並びを出し続ける。
*/

/*
  ブロック1つのページ。独立ページは見出しの有無に関わらず目次に載せる。
  先頭の Hero への行き先はロゴが持つ。
*/
export type BlockPage = {
  kind: 'block'
  // ブロックの種類。URL の1語（/projects）でもある
  key: BlockKey
  nav: string | null
  // <title> のページの部分（Rendered の title）
  title: string | null
}

/*
  1人のサイトのプロフィール（data.ts の soloMember）。Team のブロックの位置に、
  その人のページがそのまま並ぶ。URL は /members/<slug> のままで、描くのも
  個人ページの経路（member.tsx）。サイトの並びに入っているのは、目次に
  「Profile」の1行を持たせるため。

  帯（このメンバーのつくったもの）は付けない——入口の「Projects →」と同じ
  行き先・同じ件数になり、同じ手がサイトに2度出る。
*/
export type ProfilePage = {
  kind: 'profile'
  member: PublicMember
}

export type SitePage = BlockPage | ProfilePage

function pageList(data: TopData): SitePage[] {
  const pages: SitePage[] = []
  for (const key of BLOCK_KEYS) {
    // 1人のサイトの Team は、その人のページに置き換わる
    if (key === 'team' && data.profile) {
      pages.push({ kind: 'profile', member: data.profile })
      continue
    }
    /*
      描いて、そのブロックが出るかと名前を聞く。中身が無ければ null が返り、
      ページは生まれない——0件のブロックに URL が無いのは、renderBlock の
      「節ごと出さない」がそのまま伸びた結果。描いた節は捨てる
    */
    const rendered = renderBlock(key, data, false)
    if (!rendered) continue
    pages.push({ kind: 'block', key, nav: rendered.nav, title: rendered.title })
  }
  return pages
}

/*
  そのページに効く絞り込みだけを URL に残す（data.ts の filterApplies）。
  Projects を絞り込んだまま目次の「Projects」を押しても絞り込みが外れないように、
  目次の行き先にも付ける（test/public.test.ts の「絞り込みは、目次の行き先にも
  残る。一覧の無いページには付けて回らない」）。落とすのは、そのページでは何の
  意味も持たない項目だけ。
*/
const pageQuery = (key: string, filter: ItemFilter): string =>
  filterApplies(key) ? filterQuery(filter) : ''

/*
  いま出すページの行を引く。一覧（Projects）だけが絞り込みを効かせて行を引き、
  ほかのページでは1件も引かない——そのページに作品は出ない。
*/
export async function pageRows(
  db: Db,
  page: BlockPage,
  filter: ItemFilter,
  memberId: number | null,
): Promise<Pick<ItemListData, 'rows'>> {
  if (!filterApplies(page.key)) return { rows: [] }
  const scope = scopeOf(filter, memberId)
  return { rows: await listPublishedItems(db, scope.kind || scope.memberId ? scope : {}) }
}

/*
  サイトのページの並びと、それを組むのに使った数。

  ここで引くのは数だけ。一覧の行そのものは、どのページを出すかが決まってから
  引く（pageRows）。
*/
export async function sitePages(
  db: Db,
  members: PublicMember[],
  filter: ItemFilter,
  // 区分ごとの件数。呼ぶ側が絞り込みを読むのに先に引いていれば渡す（二度引かない）
  byKind: KindCounts | undefined,
  /*
    サイト設定。必須——Contact を出すか（連絡先があるか）がこれで決まる。既定値を置いて
    いたころは、sitemap だけが設定を渡さずに数え、連絡先のあるサイトでも /contact を落とした
  */
  site: SiteSettings,
): Promise<{ pages: SitePage[]; counted: TopData }> {
  const counts = byKind ?? (await countPublishedByKind(db))

  const counted: TopData = {
    site,
    members,
    kinds: kindsOf(counts),
    filter,
    showMember: showMemberOf(members),
    projects: { total: totalOf(counts), rows: [] },
    counts,
    band: bandOf(counts),
    profile: soloMember(members),
  }

  return { pages: pageList(counted), counted }
}

/*
  サイトのページの並びを、目次の1行ずつ（Page）に写す。

  入口（並びの先頭の Hero）は / と /hero の2つの URL で開けるので、href も canonical も
  / にそろえる（入口と同じ中身の URL を、リンクから辿れる場所に増やさない）。/hero を
  直接開いた人のためのルートは残してある（top.tsx の renderScreen で読み替える）。
  ほかのページは、そのページの URL が正。canonical に絞り込みは付けない——同じ中身の
  取り出し方なので、絞り込みの組み合わせのぶんだけ URL が数えられると、どれが本体か
  分からなくなる。

  1人のサイトのプロフィール（ProfilePage）は key を 'profile'、名前を「Profile」に
  する。描くのは個人ページの経路（member.tsx）。
*/
export const sitePageLinks = (pages: SitePage[], filter: ItemFilter, solo?: PublicMember): Page[] =>
  pages.map((page) => {
    if (page.kind === 'profile') {
      const href = memberHref(page.member.slug)
      return {
        key: PROFILE_KEY,
        nav: 'Profile',
        href,
        canonical: href,
        title: pageTitle(nameWithLatin(page.member)),
      }
    }
    const at = page.key === 'hero' ? '/' : `/${page.key}`
    return {
      key: page.key,
      nav: page.nav,
      href: `${at}${pageQuery(page.key, filter)}`,
      canonical: at,
      title: page.title === null ? siteTitle(solo) : pageTitle(page.title),
    }
  })

/*
  上の帯の受付状況（Layout の status）。状態を選んであり、Contact のページが並びにあるときだけ。
  Contact のページ自身には出さない（同じことが本文の Availability にある）
*/
export function statusLink(links: Page[], here: string | null, site: SiteSettings) {
  const contact = links.find((link) => link.key === 'contact')
  return contact && here !== 'contact' && isAvailabilityState(site.availability)
    ? { href: contact.href, state: site.availability }
    : undefined
}

// 1人のサイトのプロフィールの目次の単位（個人ページはこの行に印を付ける）
export const PROFILE_KEY = 'profile'
