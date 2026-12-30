import type { Child } from 'hono/jsx'
import { type BlockKey, blockShown } from '../../blocks'
import { KIND_LABEL, KIND_NAME } from '../../domain'
import { findHit, findWords, parsePairs } from '../../lib/format'
import { heroRoleWords, SITE } from '../../site'
import {
  Contact,
  Cta,
  Eyebrow,
  Featured,
  FilterLinks,
  Finder,
  Hero,
  HeroRoles,
  ItemRow,
  itemFindText,
  langOf,
  MemberCardCompact,
  MemberCardWide,
  Peek,
  Phrases,
  Screen,
  ScreenSection,
  SectionHead,
  TypedWords,
} from '../../ui/components'
import { FIND_FROM, siteCountsOf, soloMember, type TopData } from './data'
import { memberHref } from './member-page'
import { describe, joinParts, metricDigest, nameWithRole, siteDescription } from './meta'

/*
  ブロック1つを描いた結果。

  id は節の印（#projects）。ページの URL の1語（/projects）と同じ名前。

  description はこのページの説明文（<head> に載る）。中身を持っているここで
  作る——呼ぶ側はブロックの中を知らないので、ここで作らないと「サイトの説明」
  しか書けない。
*/
export type Rendered = {
  id: string
  // 目次に出す名前。null は入口（ロゴがその役目を持つ）
  nav: string | null
  // <title> のうち、このページの名前の部分（pageTitle に渡す）。null は入口（サイトの題を使う）
  title: string | null
  description: string
  node: Child
}

/*
  ブロック1つを1ページ（= 1ドキュメント）の節に描く。節の見出しがそのページの h1。
  中身が無ければ null を返し、ページごと出さない（見出しだけ残さない）。種類（id）が
  そのまま /projects という URL の1語になる。

  Projects の行は、呼ぶ側が絞り込んで渡す（ここでは切らない）。ページの並びを
  組むためだけに呼ぶとき（site.ts の pageList）は行が空で、描いた節はそのまま
  捨てられる。節を出すかどうかは blockShown が決める——別々に決めると「節は
  出ないのに URL だけある」ページができる。

  takesMail は Contact に送る欄を出すか（contact.ts の takesMail）。
*/
export function renderBlock(
  id: BlockKey,
  data: TopData,
  options: { projectsBase?: string; takesMail?: boolean } = {},
): Rendered | null {
  if (!blockShown(id, siteCountsOf(data))) return null
  const { members, projects, kinds, filter, showMember, band } = data
  const site = data.site ?? SITE

  switch (id) {
    case 'hero': {
      const solo = soloMember(members)
      /*
        入口。札・大見出し・職種の一覧・リード文（書いたときだけ）・押し手を左の軸に積む。件数の
        帯は置かない——件数（「07 Projects」「Since 2024」）は数の少なさを目立たせるだけだった。
        右下の作品1件（Featured）は、広い枠でだけ余白に出る（CSS が決める。app.css の .featured）。

        大見出しは打ち替える言葉（サイト設定の heroRoles。何をする人か）。言葉が2つ以上なら、
        下に職種の一覧を並べ、いま打っている言葉に印を付ける（待たずに全部を読める）。その人の
        一文（members.headline）は入口に出さない（持ち主が外した）。言葉が無ければ、1人のサイトは
        その人の肩書き（無ければ名前）、2人以上なら既定の一文（SITE.tagline）を、打たずに置く。名前を真ん中に
        据えた前の入口は、持ち主が「ださい。Profile で出る」と外した——名前は大見出しの上の札
        （「名前・所在地」）が受ける。札は採る側が最初に探すもの。

        一覧への1本は、一覧（Projects）のページがあって作品があるときだけ（data.ts の
        bandOf。0件の知らせだけのページへ送らない）。プロフィールへの1本は、1人のサイトで
        その人のページが並びにあるときだけ（data.profile）。一覧が主で、プロフィールは
        枠線だけの2本目（Cta の quiet）。
      */
      const typed = heroRoleWords(site)
      const statement = solo ? solo.role || solo.name : SITE.tagline
      // 札に肩書きは出さない（大見出しが職種を言う）。名前が大見出しになるときは名前も外す
      const eyebrow = solo
        ? [typed.length || solo.role ? solo.name : '', solo.location].filter(Boolean)
        : []
      const profile = data.profile
      return {
        id,
        nav: null,
        title: null,
        // 入口はサイトそのもののページ。名乗りと同じ文をそのまま出す
        description: describe(siteDescription(solo, site)),
        node: (
          <Hero cover>
            {eyebrow.length ? <Eyebrow parts={eyebrow} /> : null}
            {typed.length ? (
              <TypedWords words={typed} />
            ) : (
              <h1 lang={langOf(statement)}>
                <Phrases text={statement} />
              </h1>
            )}
            {typed.length > 1 ? <HeroRoles words={typed} /> : null}
            {/* リード文はサイト設定で書いたときだけ（空なら大見出しの下はすぐ押し手） */}
            {site.heroLead ? (
              <p class="hero__lead">
                <Phrases text={site.heroLead} />
              </p>
            ) : null}
            {band || profile ? (
              <div class="hero__actions">
                {band ? <Cta href={band.href}>Projects</Cta> : null}
                {profile ? (
                  <Cta href={memberHref(profile.slug)} quiet={Boolean(band)}>
                    Profile
                  </Cta>
                ) : null}
              </div>
            ) : null}
            {data.featured ? <Featured items={data.featured} /> : null}
          </Hero>
        ),
      }
    }

    case 'projects': {
      /*
        個人開発（app）と業務（work）を1つの一覧に並べる。並びは新しい順
        （src/db/queries.ts の itemOrder）。区分は行の札（プラットフォーム /
        業界・区分）と絞り込みで見分ける。

        公開中の項目が1件も無ければ節ごと出さない。絞り込んで0件になっただけの
        ときは出す（blockShown）——絞り込みごと消えると、それを外す手がページから
        無くなる
      */
      // 公開中の項目がある区分が1つだけなら、その区分（見出しの添えになる）
      const soleKind = kinds.length === 1 ? kinds[0] : undefined
      /*
        Projects のページ（find を渡されたとき）だけが、さがす欄と横の見本を持つ。管理画面の
        プレビューは素の一覧のまま（find を渡さない）。行は全部描き、語に当たらない行を
        隠す——補助（src/ui/site-behavior.ts）が語を消したら、その場で戻せるように。
        さがす欄は作品が FIND_FROM 件に届いたサイトにだけ出す（貼られた ?q= の URL では件数に
        かかわらず出す——語を消す手が無くなる）
      */
      const live = data.find !== undefined
      const find = live ? (data.find ?? '') : ''
      const words = findWords(find)
      const shown = projects.rows.filter((item) => findHit(itemFindText(item), words)).length
      const finder = live && (projects.total >= FIND_FROM || find !== '')
      return {
        id,
        nav: 'Projects',
        title: 'Projects',
        /*
          件数と区分は、このページに出ている絞り込みそのもの。そのあとに、
          行の名前を並べる。実績値のある行は実績値まで入れる（行の .metric に
          しか無い一文を、検索結果と共有カードにも出す）。
        */
        description: describe(
          joinParts(
            `つくったもの ${projects.total} 件`,
            kinds.map((kind) => KIND_LABEL[kind]).join(' / '),
            projects.rows.map((row) => `${row.title}${metricDigest(row)}`).join('、'),
          ),
        ),
        node: (
          <ScreenSection
            id={id}
            label="Projects"
            head={
              <>
                {/*
                  添えは、区分の絞り込みが無いときだけ。区分が2つあるサイトでは
                  隣の絞り込み（All / Personal / Work）が同じ言葉を並べる。
                  区分が1つのサイトでは絞り込みが並ばない（FilterLinks）ので、何の
                  一覧かを言うのはこの添えだけになる。見出しのすぐ後ろには、
                  いま並んでいる行の数（count。さがす欄で減っていれば「02 / 07」。of）
                */}
                <SectionHead
                  title="Projects"
                  note={soleKind ? KIND_NAME[soleKind] : undefined}
                  count={shown}
                  of={live ? projects.rows.length : undefined}
                  h1
                />
                <div class="screen-tools">
                  <FilterLinks
                    base={options.projectsBase ?? `/${id}`}
                    kinds={kinds}
                    members={members.map((member) => ({ slug: member.slug, name: member.name }))}
                    filter={filter}
                    counts={data.counts}
                    find={find}
                  />
                  {finder ? <Finder action={`/${id}`} filter={filter} find={find} /> : null}
                </div>
              </>
            }
          >
            {projects.rows.length ? (
              /*
                行を縦に並べる（索引）。並びは新しい順（src/db/queries.ts の itemOrder）。
                Projects のページでは、行の横に見本の枠を置く（Peek。補助が動くまで出ない）
              */
              <div class="listing" data-listing={live ? '' : undefined}>
                <div class="entries">
                  {projects.rows.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      showMember={showMember}
                      showKind={!soleKind}
                      live={live ? { hidden: !findHit(itemFindText(item), words) } : undefined}
                    />
                  ))}
                </div>
                {live ? <Peek /> : null}
              </div>
            ) : null}
            {/*
              絞り込みにもさがす欄の語にも当たる行が無いとき。行があるあいだも置いておく
              （hidden。補助が打つたびに出し入れし、role="status" で読み上げに伝える）
            */}
            {shown && !live ? null : (
              <p
                class="filter-empty"
                role="status"
                data-find-none=""
                hidden={shown > 0 || undefined}
              >
                この条件に当てはまるものはまだありません
              </p>
            )}
          </ScreenSection>
        ),
      }
    }

    case 'team': {
      /*
        1人のサイトでは Team を描かない——その位置には、その人のページ（/members/<slug>）が
        並ぶ（site.ts の pageList）
      */
      if (data.profile) return null
      return {
        id,
        nav: 'Team',
        title: 'Team',
        // 人数は数えない（「1 member」と数えて告知しない）。名前と職種を並べる
        description: describe(joinParts('メンバー', members.map(nameWithRole).join('、'))),
        node: (
          <Screen id={id} label="Team">
            {/* 添えは置かない。「メンバー」は Team の訳語で、見出しを2度言うだけ */}
            <SectionHead title="Team" h1 />
            {/*
              2人なら横長、3人以上でグリッド。人数で決める、画面幅では決めない
              （1人のときは上の data.profile に分かれていて、ここへは来ない）
            */}
            {members.length <= 2 ? (
              <div class="team-list">
                {members.map((member) => (
                  <MemberCardWide key={member.id} member={member} />
                ))}
              </div>
            ) : (
              <div class="team-grid">
                {members.map((member) => (
                  <MemberCardCompact key={member.id} member={member} />
                ))}
              </div>
            )}
          </Screen>
        ),
      }
    }

    case 'contact':
      return {
        id,
        nav: 'Contact',
        title: 'Contact',
        description: describe(site.contactLead),
        node: (
          <Contact
            lead={site.contactLead}
            email={site.email}
            github={site.github}
            x={site.x}
            instagram={site.instagram}
            discord={site.discord}
            discordUrl={site.discordUrl}
            availability={site}
            steps={parsePairs(site.contactSteps)}
            form={options.takesMail}
          />
        ),
      }
  }
}
