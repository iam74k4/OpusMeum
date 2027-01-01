import { Hono } from 'hono'
import * as schema from '../../db/schema'
import { ITEM_DOCUMENTS } from '../../domain'
import type { AppEnv } from '../../env'
import {
  readPeriod,
  readVisits,
  VISIT_PERIODS,
  type VisitPeriod,
  type VisitReport,
} from '../../lib/visits'
import { AdminLayout, EditHead } from '../../ui/AdminLayout'
import { VisitChart, VisitJapan, VisitRanking, VisitTotals, VisitWorld } from '../../ui/AdminVisits'
import { itemDocumentHref, itemHref } from '../../ui/components'
import { db } from './request'

/*
  アクセス。公開ページの記録（src/lib/visits.ts）を、期間を選んで数で見る。見るだけの画面で、
  消す手も書き出す手も持たない。入口はサイト設定の足元（目次は毎回使う3つだけ）
*/
export const visitRoutes = new Hono<AppEnv>()

/*
  ページの呼び名。記録にあるのは URL の path だけなので、いまの題から引く。消したもの・slug を
  変える前のものは path のまま出す（前の URL がまだ見られていることも分かる）
*/
async function pageNames(database: ReturnType<typeof db>): Promise<Map<string, string>> {
  const [members, items] = await Promise.all([
    database.select({ slug: schema.members.slug, name: schema.members.name }).from(schema.members),
    database
      .select({ type: schema.items.type, slug: schema.items.slug, title: schema.items.title })
      .from(schema.items),
  ])
  const names = new Map([
    ['/', 'トップ'],
    ['/projects', 'Projects'],
    ['/team', 'Team'],
    ['/contact', 'Contact'],
  ])
  for (const { slug, name } of members) {
    names.set(`/members/${slug}`, members.length === 1 ? 'Profile' : name)
  }
  for (const item of items) {
    const href = itemHref(item)
    if (href) names.set(href, item.title)
    for (const doc of ITEM_DOCUMENTS) {
      const at = itemDocumentHref(item, doc.key)
      if (at) names.set(at, `${item.title} · ${doc.label}`)
    }
  }
  return names
}

const Report = (props: {
  report: VisitReport
  period: VisitPeriod
  names: Map<string, string>
}) => (
  <>
    <VisitTotals visits={props.report.visits} views={props.report.views} />
    <VisitChart days={props.report.days} period={props.period} />
    {props.report.visits > 0 ? (
      <div class="visit-maps">
        <div class="visit-maps__pair">
          <VisitWorld countries={props.report.countries} />
          <VisitJapan prefectures={props.report.prefectures} />
        </div>
      </div>
    ) : null}
    <div class="rankings">
      <VisitRanking
        id="visits-places"
        title="地域"
        unit="訪問"
        noun="地域"
        rows={props.report.places}
      />
      <VisitRanking
        id="visits-sources"
        title="どこから来たか"
        unit="訪問"
        noun="サイト"
        rows={props.report.sources.map((row) => ({ ...row, name: row.name || '直接・不明' }))}
      />
      <VisitRanking
        id="visits-pages"
        title="見られたページ"
        unit="表示"
        noun="ページ"
        rows={props.report.pages.map((row) => ({
          ...row,
          name: props.names.get(row.name) ?? row.name,
        }))}
      />
    </div>
  </>
)

visitRoutes.get('/visits', async (c) => {
  const period = readPeriod(c.req.query('days'))
  const [report, names] = await Promise.all([
    readVisits(c.env.VISITS_SQL, period),
    pageNames(db(c)),
  ])
  return c.html(
    <AdminLayout title="アクセス" active="site" account={c.get('account')}>
      <EditHead title="アクセス" back={{ href: '/admin/site', label: 'サイト設定' }} />
      <nav class="tabs tabs--edge" aria-label="期間">
        {VISIT_PERIODS.map((days) => (
          <a
            key={days}
            href={`/admin/visits?days=${days}`}
            aria-current={days === period ? 'page' : undefined}
          >
            {days}日
          </a>
        ))}
      </nav>
      {report === null ? (
        <div class="empty-state">
          <p>記録を読めませんでした。まだ1件も無いあいだも、この表示になります。</p>
        </div>
      ) : report.views === 0 ? (
        <div class="empty-state">
          <p>この{period}日間のアクセスはありません</p>
        </div>
      ) : (
        <Report report={report} period={period} names={names} />
      )}
      <p class="usage__note">
        「訪問」は外からサイトに入ってきた回数、「表示」はページが開かれた回数です。検索ロボットと、ログイン中の自分は数えません。IP
        アドレスは残していません。記録は3か月で消えます。
      </p>
    </AdminLayout>,
  )
})
