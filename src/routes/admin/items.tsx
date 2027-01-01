import { and, asc, eq, inArray, ne, type SQL, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import { type Context, Hono } from 'hono'
import { itemDocument, MAX_CHARS, publishErrors } from '../../blocks'
import { EDIT_CONFLICT, editMatches, guardEdit, isEditConflict, nextUpdatedAt } from '../../db/edit'
import { type Db, itemOrder, loadSiteSettings } from '../../db/queries'
import * as schema from '../../db/schema'
import {
  ITEM_DOCUMENTS,
  ITEM_KINDS,
  ITEM_STATUSES,
  type ItemDocumentKey,
  type ItemKind,
  isItemStatus,
  KIND_LABEL,
  readKind,
  STORY_SECTIONS,
  type StoryColumn,
} from '../../domain'
import type { AppEnv } from '../../env'
import { newToken } from '../../lib/auth'
import {
  bool,
  chunk,
  halfWidthDigits,
  int,
  isSafeUrl,
  parseTags,
  str,
  yearFrom,
  yearInJapan,
} from '../../lib/format'
import { isVideoUrl } from '../../lib/image'
import { DOCUMENT_GUIDE, MARKDOWN_GUIDE } from '../../lib/markdown'
import { isContactEmail, SITE } from '../../site'
import {
  AddRow,
  Confirm,
  DeleteLink,
  FormActions,
  FormDetails,
  FormKey,
  FormPart,
  FormParts,
  FormVersion,
  LineArea,
  LineField,
  LineSelect,
  LineSet,
  Lines,
  LineText,
  ListSearch,
  PreviewView,
  PublishSwitch,
  PublishToggle,
  type See,
  SlugRedirects,
} from '../../ui/AdminForm'
import { IMAGE_ERROR_FIELDS, type ImageRow, ImageRows, LineImage } from '../../ui/AdminImages'
import { AdminLayout, EditHead } from '../../ui/AdminLayout'
import { itemDocumentHref, itemHref } from '../../ui/components'
import { ExternalIcon, GripIcon } from '../../ui/icons'
import {
  commitWithImage,
  discardImages,
  IMAGE_LIMITS,
  imageNotKept,
  pickImage,
  quotaErrors,
  SHOT_LIMIT_NOTE,
} from './images'
import {
  imageFields,
  leadColumns,
  MAX_IMAGES,
  placeItemImages,
  readItemImages,
  shotWrites,
  unusedImages,
} from './item-images'
import {
  nextPlatformOrder,
  PLATFORM_LABEL_MAX,
  platformKeyFor,
  platformLabelError,
  samePlatform,
} from './platforms'
import {
  cameFromEdit,
  db,
  flashFor,
  formKeyOf,
  mergeErrors,
  newFormKey,
  PUBLISH_BLOCKED,
  parseId,
  readSlug,
  readSortOrder,
  SLUG_MOVED,
  SLUG_TAKEN,
  savedParam,
  uniqueViolation,
} from './request'

export const itemRoutes = new Hono<AppEnv>()

/*
  管理画面の呼び名は公開ページにそろえる（src/domain.ts の ITEM_KINDS。
  「個人開発 / 業務」）。公開ページでは1つの一覧（Projects）なので、ここも区分で分けない
  1つの一覧——区分は行の札で言う。入力欄の一部だけが区分ごとに違う（個人開発はプラット
  フォーム、業務は業界）ので、区分は追加と編集のフォームの中で選ぶ。
*/
itemRoutes.get('/items', async (c) => {
  /*
    並びは公開ページと同じ（年の新しい順 → 並び順 → 作った順。queries.ts の
    itemOrder）。並び順だけで並べていたころは、ここで先頭に見えている作品が
    公開ページでは年に負けて後ろにいて、公開の並びをどこでも確かめられなかった。

    同じ年の中の順は、行を長押しして動かすか（order-behavior.ts → POST /items/order）、編集画面の
    「並び順」の数で決める。行ごとの ↑↓ は置かない（押し手が2つずつ増え、1つずつしか動かない）
  */
  const rows = await db(c).query.items.findMany({
    orderBy: itemOrder,
    // tags は、さがす欄が行の技術の名前でも当たるように（ListSearch。行には出さない）
    with: { member: true, platform: true, tags: true, shots: { orderBy: shotOrder, limit: 1 } },
  })
  const live = rows.filter((row) => row.published === 1).length
  // 担当が2人以上に分かれているか（1人のサイトでは、どの行も同じ名前が並ぶだけ）
  const shared = new Set(rows.map((row) => row.memberId)).size > 1
  /*
    見本はアイコンを先に（作品の印。画像を持つ作品と持たない作品で、行ごとに見本の種類が変わらない）。
    アイコンが無ければ絵——動画は <img> に描けないので、ほかの画像の先頭が動画なら次の絵
  */
  const thumbOf = (item: (typeof rows)[number]) =>
    item.iconUrl ?? item.imageUrl ?? item.shots.find((shot) => !isVideoUrl(shot.url))?.url
  const framed = rows.some(thumbOf)
  // 同じ年の行が2つ以上あるか（1つずつなら、動かせる行が無い）。年が分かれていれば、動ける範囲も言う
  const years = new Set(rows.map((row) => row.yearFrom))
  const movable = years.size < rows.length
  const alone = (item: (typeof rows)[number]) =>
    !rows.some((row) => row !== item && row.yearFrom === item.yearFrom)

  return c.html(
    <AdminLayout title="作品" active="items" account={c.get('account')} flash={flashFor(c)}>
      <div class="admin-head admin-head--list">
        <h1>作品</h1>
        <span class="crumbs">
          公開 {live} · 非公開 {rows.length - live}
        </span>
        {/* 押す手の言葉は日本語（CLAUDE.md「文言」）。区分はフォームの中で選ぶ */}
        <a class="btn btn--primary" href="/admin/items/new" aria-label="作品を追加">
          ＋ 追加
        </a>
      </div>

      {/*
        行が増えたら、さがす欄を出す（AdminForm.tsx の ListSearch。動かすのは form-behavior.ts で、
        補助が動くまで出ない）。数行のあいだは目で足りるので置かない——一覧は件数で形を変える
      */}
      {rows.length >= SEARCH_FROM ? <ListSearch label="作品をさがす" rows=".row--project" /> : null}

      {/* 補助が動いてから出す。移したあとは、同じ所で何番目に置いたかを言う */}
      {movable ? (
        <p class="order-note" role="status" data-reorder-note="" hidden>
          {years.size > 1 ? '長押しで、同じ年の中を並べ替えられます' : '長押しで並べ替えられます'}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <div class="empty-state">
          <p>作品はまだありません</p>
          <a class="btn btn--primary" href="/admin/items/new">
            ＋ 最初の作品を追加
          </a>
        </div>
      ) : (
        <ul class="rows" data-reorder={movable ? '/admin/items/order' : undefined}>
          {rows.map((item) => {
            const thumb = thumbOf(item)
            // 公開ページの行の札と同じ順。担当は2人以上で分かれているときだけ
            const facts = [
              KIND_LABEL[item.type],
              item.platform?.label ?? item.category,
              item.year,
              shared ? item.member?.name : null,
            ].filter(Boolean)
            return (
              <li
                class="row row--project"
                key={item.id}
                id={`item-row-${item.id}`}
                data-year={item.yearFrom ?? ''}
                // さがす欄が当てる字（行に出ている札と、行に出していない説明・技術）
                data-search={[
                  item.title,
                  item.summary,
                  ...facts,
                  item.published ? '公開' : '非公開',
                  ...item.tags.map(({ tag }) => tag),
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {/*
                  つかむ所。キーボードで動かす口でもある。CSS が、補助の動いた一覧（data-movable）の、
                  マウスのある画面でだけ出す（指は行のどこでも長押しできる）。hidden で置かないのは、
                  スイッチを押すたびにサーバーの行へ描き直すため
                */}
                {movable && alone(item) ? (
                  // 動かせない行（その年に1つだけ）は、題の頭をそろえる空きだけ
                  <span class="row__grip" aria-hidden="true" />
                ) : movable ? (
                  <button
                    type="button"
                    class="row__grip"
                    aria-label={`${item.title} を並べ替える（上下の矢印キーで動かす）`}
                  >
                    <GripIcon />
                  </button>
                ) : null}
                {thumb ? (
                  <img
                    class={item.iconUrl ? 'row__thumb' : 'row__thumb row__thumb--picture'}
                    src={thumb}
                    alt=""
                    width={40}
                    height={40}
                    loading="lazy"
                  />
                ) : framed ? (
                  // 見本のある行と題の頭をそろえる空の枠（どの行にも見本が無ければ置かない）
                  <span class="row__thumb" aria-hidden="true" />
                ) : null}
                <span class="row__main">
                  {/* 名前を押すと編集へ */}
                  <a class="row__title" href={`/admin/items/${item.id}/edit`}>
                    {item.title}
                  </a>
                  <span class="row__sub">
                    {/* 恒久リンクが無いこと（列より前からある作品）は、言わないと気づけない */}
                    {itemHref(item) ? facts.join(' · ') : '恒久リンクなし（保存すると付く）'}
                  </span>
                </span>
                <span class="row__actions">
                  {/*
                    見る手は1つ——公開中は公開ページ、非公開は保存済みのプレビュー（2つ並べると、
                    公開中の行では同じものが2回開いた）。編集は題のリンク、削除は編集画面の足元。
                    狭い画面では出さない（行が2段で済む。編集画面の頭と保存の帯に同じ手がある）
                  */}
                  {item.published && itemHref(item) ? (
                    <a
                      class="icon-btn row__see"
                      href={itemHref(item) ?? ''}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${item.title} の公開ページを見る`}
                    >
                      <ExternalIcon />
                      <span class="icon-btn__text">公開ページ</span>
                    </a>
                  ) : (
                    <a
                      class="icon-btn row__see"
                      href={`/admin/preview/items/${item.id}`}
                      data-saved-preview=""
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${item.title} の保存済み内容をプレビュー`}
                    >
                      <ExternalIcon />
                      <span class="icon-btn__text">プレビュー</span>
                    </a>
                  )}
                  {/*
                    公開と非公開を、編集フォームを開かずに切り替える（メンバーの一覧と同じ手）。
                    公開にするほうは編集フォームと同じ関門を通る（止めたらその作品の編集画面へ）
                  */}
                  <PublishSwitch
                    action={`/admin/items/${item.id}/publish`}
                    name={item.title}
                    published={item.published}
                  />
                </span>
              </li>
            )
          })}
        </ul>
      )}
      <nav class="more-links" aria-label="作品の設定">
        <a href="/admin/platforms">プラットフォームの選択肢 →</a>
      </nav>
    </AdminLayout>,
  )
})

/*
  一覧の行を動かした（order-behavior.ts）。「id の作品を、before の作品の前へ」（空なら、その年のいちばん
  後ろ）を受け取り、同じ年の並び順を 10 刻みで振り直す。書くのは数の変わった行だけ。

  全部の順を受け取る形にしない——ほかの画面で変えたばかりの順を、古い一覧の順で上書きする。前に置く
  相手がもう同じ年に居なければ 409（一覧が古い。補助は読み直して、いまの順を出す）。

  updated_at も進める。進めないと、開いたままの編集画面を保存したときに、前の並び順へ黙って戻る
*/
itemRoutes.post('/items/order', async (c) => {
  const form = await c.req.formData()
  const id = parseId(str(form.get('id')))
  const before = str(form.get('before'))
  if (!id) return c.notFound()
  const database = db(c)
  const rows = await database.query.items.findMany({
    columns: { id: true, yearFrom: true, sortOrder: true, updatedAt: true },
    orderBy: itemOrder,
  })
  const item = rows.find((row) => row.id === id)
  if (!item) return c.notFound()
  const others = rows.filter((row) => row !== item && row.yearFrom === item.yearFrom)
  const at = before ? others.findIndex((row) => row.id === parseId(before)) : others.length
  if (at < 0) return c.text('一覧が古くなっています。読み直してください', 409)
  const writes = others
    .toSpliced(at, 0, item)
    .map((row, index) => ({ ...row, next: (index + 1) * 10 }))
    .filter((row) => row.sortOrder !== row.next)
    .map((row) =>
      database
        .update(schema.items)
        .set({ sortOrder: row.next, updatedAt: nextUpdatedAt(row.updatedAt) })
        .where(eq(schema.items.id, row.id)),
    )
  const [first, ...rest] = writes
  if (first) await database.batch([first, ...rest])
  return c.redirect(`/admin/items?saved=1#item-row-${id}`, 303)
})

/*
  一覧から公開と非公開を切り替える。非公開にするほうは無条件（長い中身でも引っ込められる）、
  公開にするほうは編集フォームと同じ関門（publishErrors）を通し、止めたらその作品の編集画面へ
  送って理由を出す（GET /items/:id/edit の publish=blocked）
*/
itemRoutes.post('/items/:id/publish', async (c) => {
  const id = parseId(c.req.param('id'))
  if (!id) return c.notFound()
  const database = db(c)
  const item = await database.query.items.findFirst({
    where: eq(schema.items.id, id),
    with: { shots: { orderBy: shotOrder } },
  })
  if (!item) return c.notFound()
  const form = await c.req.formData()
  const published = bool(form.get('published'))
  if (published && itemPublishBlock(item)) {
    return c.redirect(`/admin/items/${id}/edit?publish=blocked`, 303)
  }
  await database
    .update(schema.items)
    .set({ published, updatedAt: nextUpdatedAt(item.updatedAt) })
    .where(eq(schema.items.id, id))
  // 押した行へ戻す
  return c.redirect(`/admin/items?saved=${savedParam(published)}#item-row-${id}`, 303)
})

// 保存済みの作品が、いま公開の関門を通るか（一覧のスイッチと、止めたあとの編集画面が読む）
const itemPublishBlock = (item: schema.Item & { shots: schema.ItemShot[] }) =>
  publishErrors({
    kind: 'item',
    title: item.title,
    summary: item.summary,
    images: [...(item.imageUrl ? [item.imageAlt] : []), ...item.shots.map((shot) => shot.alt)].map(
      (alt, index) => ({ alt, name: `${index + 1} 枚目` }),
    ),
  })

type ItemFormData = {
  account: string
  type: ItemKind
  members: schema.Member[]
  platforms: schema.Platform[]
  // サポートのページに出るサイト設定のメールアドレス（formContext。無ければ null）
  contactEmail: string | null
  item?: schema.Item & {
    tags: { tag: string }[]
    links: { label: string; url: string }[]
    shots: schema.ItemShot[]
  }
  // 追加のフォームの一度きりの札（newFormKey）。編集では持たない
  formKey?: string | null
  // 追加のフォームが初めに出す値（newItemDefaults）。編集と、弾いたあとの描き直しでは使わない
  defaults?: ItemDefaults
  // この作品の前の slug（転送の行。itemRedirects）。編集でだけ渡す
  redirects?: string[]
  // 一覧のスイッチを関門が止めて来た（理由は errors。「公開する」に印を付けて描く）
  publishBlocked?: boolean
  // 入力エラーで描き直すとき、送られてきた内容をそのまま返すために使う
  submitted?: Record<string, string>
  version?: string
  errors?: Record<string, string>
  // 保存のあとの知らせ（保存は編集画面へ戻る。itemSavedTo・flashFor）
  flash?: string | null
}

/*
  追加のフォームが初めに出す値。空の年・固定の並び順・担当なしで始めていたころは、題だけで保存した
  作品が「年が無いので一覧の最後」「並び順が既にある作品と同じ 10」「担当なし」で出来上がり、
  どれも畳んだ欄を開いて直すまで気づけなかった。

  - 年は今年（日本の年。足元の著作権表示と同じ数え方）
  - 並び順はいちばん後ろ（いまの最大 + 10。区分をまたいだ1つの並び）
  - 担当は、メンバーがちょうど1人ならその人（1人のサイト。選ぶ相手がほかに居ない）
*/
type ItemDefaults = { year: string; sortOrder: string; memberId: string }

async function newItemDefaults(database: Db, members: schema.Member[]): Promise<ItemDefaults> {
  const [last] = await database
    .select({ value: sql<number | null>`max(${schema.items.sortOrder})` })
    .from(schema.items)
  const only = members.length === 1 ? members[0] : undefined
  return {
    year: String(yearInJapan()),
    sortOrder: String((last?.value ?? 0) + 10),
    memberId: only ? String(only.id) : '',
  }
}

// 本文のテンプレートの欄の値を、列ごとに読む（DB の行・送られた欄・弾いたあとの描き直し）
const storyOf = (read: (column: StoryColumn) => string) =>
  Object.fromEntries(STORY_SECTIONS.map(({ column }) => [column, read(column)])) as Record<
    StoryColumn,
    string
  >

// 作品の文書の欄の値を、文書ごとに読む（storyOf と同じ3つの出どころ）
const documentsOf = (read: (key: ItemDocumentKey) => string) =>
  Object.fromEntries(ITEM_DOCUMENTS.map(({ key }) => [key, read(key)])) as Record<
    ItemDocumentKey,
    string
  >

/*
  画像の並びの行。いまの先頭（items の image_*）・ほかの画像（item_shots）の順で、並び順の数は
  10 刻みに振り直して出す（行の順どおり）。

  弾いたあとの描き直しでは、送られてきた値を採って、送られた順に並べる。足そうとしたファイルは
  描き直せないので、説明だけの行を残す（選び直してもらう）
*/
function imageRows(item?: ItemFormData['item'], submitted?: Record<string, string>): ImageRow[] {
  const said = (name: string, saved: string) => submitted?.[name] ?? saved
  const saved: ImageRow[] = [
    ...(item?.imageUrl
      ? [
          {
            key: 'main' as const,
            url: item.imageUrl,
            alt: said('imageAlt', item.imageAlt),
            order: said('imageOrder', ''),
            remove: submitted?.removeImage === '1',
          },
        ]
      : []),
    ...(item?.shots ?? []).map((shot) => ({
      key: shot.id,
      url: shot.url,
      alt: said(`shotAlt-${shot.id}`, shot.alt),
      order: said(`shotOrder-${shot.id}`, ''),
      remove: submitted?.[`shotRemove-${shot.id}`] === '1',
    })),
  ]
  const alts: string[] = submitted?.newShotAlts ? JSON.parse(submitted.newShotAlts) : []
  const orders: string[] = submitted?.newShotOrders ? JSON.parse(submitted.newShotOrders) : []
  const lost: ImageRow[] = alts.flatMap((alt, index) =>
    alt ? [{ key: 'new', url: null, alt, order: orders[index] ?? '', remove: false }] : [],
  )
  // 数で読めた行だけを並べ直す（読めない行は、いまの場所に打った字のまま返す）
  const rows = [...saved, ...lost].map((row, index) => ({
    row,
    at: (row.order ? int(row.order) : null) ?? 10 * (index + 1),
  }))
  return rows
    .sort((a, b) => a.at - b.at)
    .map(({ row }, index) => ({
      ...row,
      order: row.order && int(row.order) === null ? row.order : String(10 * (index + 1)),
    }))
}

/*
  フォームが描く値は、DB の行から来ることも、送信されて弾かれた内容から
  来ることもある。どちらも同じ形にしてから渡す。入力エラーのたびに
  打った内容が消えるのは、ここを分けていないと起きる。
*/
function itemDraft(
  item?: ItemFormData['item'],
  submitted?: Record<string, string>,
  defaults?: ItemDefaults,
): ItemDraft {
  if (submitted) {
    return {
      title: submitted.title ?? '',
      slug: submitted.slug ?? '',
      memberId: submitted.memberId ?? '',
      platformKey: submitted.platformKey ?? '',
      platformNew: submitted.platformNew ?? '',
      category: submitted.category ?? '',
      year: submitted.year ?? '',
      status: submitted.status ?? '',
      summary: submitted.summary ?? '',
      body: submitted.body ?? '',
      story: storyOf((column) => submitted[column] ?? ''),
      documents: documentsOf((key) => submitted[key] ?? ''),
      images: imageRows(item, submitted),
      removeIcon: submitted.removeIcon === '1',
      tags: submitted.tags ?? '',
      sortOrder: submitted.sortOrder ?? '10',
      published: submitted.published === '1' ? 1 : 0,
      metricValue: submitted.metricValue ?? '',
      metricUnit: submitted.metricUnit ?? '',
      metricNote: submitted.metricNote ?? '',
      links: submitted.links ? JSON.parse(submitted.links) : [],
      leadLink: submitted.leadLink === '1',
    }
  }
  return {
    title: item?.title ?? '',
    slug: item?.slug ?? '',
    memberId: item ? (item.memberId ? String(item.memberId) : '') : (defaults?.memberId ?? ''),
    platformKey: item?.platformKey ?? '',
    platformNew: '',
    category: item?.category ?? '',
    year: item ? item.year : (defaults?.year ?? ''),
    status: item?.status ?? '',
    summary: item?.summary ?? '',
    body: item?.body ?? '',
    story: storyOf((column) => item?.[column] ?? ''),
    documents: documentsOf((key) => item?.[key] ?? ''),
    images: imageRows(item),
    removeIcon: false,
    tags: (item?.tags ?? []).map((tag) => tag.tag).join(', '),
    sortOrder: item ? String(item.sortOrder) : (defaults?.sortOrder ?? '10'),
    published: item?.published ?? 0,
    metricValue: item?.metricValue ?? '',
    metricUnit: item?.metricUnit ?? '',
    metricNote: item?.metricNote ?? '',
    links: item?.links ?? [],
    leadLink: item?.leadLink === 1,
  }
}

type ItemDraft = {
  title: string
  slug: string
  memberId: string
  platformKey: string
  // 選択肢に無いプラットフォームの名前（書いて保存すると選択肢に足す。readItemForm）
  platformNew: string
  category: string
  year: string
  // 作品の状態（ITEM_STATUSES の鍵か空）
  status: string
  summary: string
  // テンプレートより前に書いた本文（中身があるときだけ欄を出す。StoryFields）
  body: string
  // 本文のテンプレートの欄（STORY_SECTIONS の列ごと）
  story: Record<StoryColumn, string>
  // 作品の文書の欄（ITEM_DOCUMENTS の文書ごと）
  documents: Record<ItemDocumentKey, string>
  // 画像の並び（1枚目がメインの画像。item-images.ts）
  images: ImageRow[]
  removeIcon: boolean
  tags: string
  sortOrder: string
  published: number
  metricValue: string
  metricUnit: string
  metricNote: string
  links: { label: string; url: string }[]
  leadLink: boolean
}

/*
  実績値の添えのヒント。添えは一覧の行でも作品のページでも説明文でも、値と単位の
  すぐあとに続けて出る（components.tsx の Metric、src/routes/public/meta.ts の metricDigest）。
  「見込み 40人日 → 実績」と書くと、→ が値より前を指して「20 人日 見込み
  40人日 → 実績」と逆に読める。続けて読んで意味が通る形を例で見せる。
*/
const METRIC_NOTE_HINT = '値・単位・添えの順に続けて読まれる（例: 20 人日 見込み 40人日から半減）'

/*
  実績値の欄の例（placeholder）。欄はどちらの区分も同じだが、例は区分らしい数にする——
  個人開発の欄に「人日」の例を出すと、業務の数しか書けない欄に見える
*/
const METRIC_EXAMPLE: Record<ItemKind, { value: string; unit: string; note: string }> = {
  app: { value: '1,200', unit: 'DL', note: '半年で' },
  work: { value: '20', unit: '人日', note: '見込み 40人日から半減' },
}

// リンクの欄を空けて出す行の数（ItemForm）。上限ではない
const LINK_ROWS = 3

// 作品の一覧にさがす欄を出しはじめる行の数（1画面に収まらなくなるあたり）
const SEARCH_FROM = 8

/*
  作品の本文（Story）のテンプレート。個人開発も業務も同じ欄（src/domain.ts の
  STORY_SECTIONS。背景・取り組み・工夫・成果）で、作品のページにはこの順で小見出し
  （BACKGROUND …）を付けて出る。中身の無い欄は出ない。欄ごとの手がかりは、何を書くかの
  問い（「なぜつくったか」）——区分が違っても同じ問いに答えれば、同じ形の本文になる。

  テンプレートより前に書いた本文（items.body）の欄は、中身があるときだけ出す。Story の頭に
  見出しの無い段落で出たまま残るので、欄へ移して空にすれば次から欄ごと消える。新しく書く
  本文はテンプレートの欄にだけ入る。
*/
const STORY_GUIDE = [['文末', '「です・ます」でそろえる'], ...MARKDOWN_GUIDE] as const

const StoryFields = ({ story, body }: { story: ItemDraft['story']; body: string }) => (
  <>
    {body ? (
      <LineText
        label="前の本文（見出しなし）"
        name="body"
        value={body}
        rows={6}
        hint="Story の頭に見出しの無い段落で出ます。下の欄へ移して空にすると、この欄は次から出ません"
      />
    ) : null}
    {STORY_SECTIONS.map((section, index) => (
      <LineText
        key={section.column}
        // 作品のページの見出し（英語）を添える——どの欄がどの見出しになるかを、開かずに言う
        label={`${section.label}（${section.heading}）`}
        name={section.column}
        value={story[section.column]}
        rows={2}
        placeholder={section.hint}
        // 書き方は4つとも同じなので、頭の欄にだけ置く
        guide={index === 0 ? STORY_GUIDE : undefined}
      />
    ))}
  </>
)

/*
  作品の文書（src/domain.ts の ITEM_DOCUMENTS。プライバシーポリシーとサポート）の欄。書いた
  文書ごとに、作品の URL の下に1ページ（/apps/item/<slug>/privacy）ができ、作品のページの
  行き先にも並ぶ。空ならページは無い（404）。どの作品にも書ける（販売するアプリごとに）。

  欄の下には公開の URL を絶対 URL で出す——アプリのバイナリと App Store Connect に貼る値で、
  ここから写す。slug を変えても前の URL は転送で届く（item_slug_redirects）が、貼る値は
  いまの URL にする。

  サポートのページは、本文の下にサイト設定の連絡先の表（メール…）を必ず置く。App Store の
  審査は、サポートの URL に連絡手段があることを求める。サイト設定にメールが無いまま
  サポートを書いたら、保存は止めずにその場で知らせる（保存の関門はサイト設定を見ない）。
*/
const DocumentFields = ({
  documents,
  type,
  slug,
  contactEmail,
}: {
  documents: ItemDraft['documents']
  type: ItemKind
  slug: string | null
  contactEmail: string | null
}) => (
  <>
    {ITEM_DOCUMENTS.map((doc) => {
      const url = `${SITE.origin}${itemDocumentHref({ type, slug: slug || '<slug>' }, doc.key)}`
      return (
        <LineText
          key={doc.key}
          label={doc.label}
          name={doc.key}
          value={documents[doc.key]}
          rows={doc.key === 'privacy' ? 12 : 6}
          see={{ name: doc.title, view: doc.key }}
          guide={
            doc.key === 'support'
              ? [
                  [
                    '連絡先',
                    `書かなくても、サイト設定の連絡先${contactEmail ? `（${contactEmail} など）` : ''}が本文の下に出る`,
                  ],
                  ...DOCUMENT_GUIDE,
                ]
              : DOCUMENT_GUIDE
          }
          warning={
            doc.key === 'support' && !contactEmail && documents.support
              ? 'サイト設定にメールアドレスがありません。サポートのページに連絡先のメールが出ません（App Store の審査は、サポートの URL に連絡手段を求めます）'
              : undefined
          }
          hint={`${url} に出ます。空ならページはありません`}
        />
      )
    })}
  </>
)

const ItemForm = (props: ItemFormData) => {
  const item = props.item
  const d = itemDraft(item, props.submitted, props.defaults)
  /*
    担当を選ぶ欄は、選ぶ相手が居るとき（メンバーが2人以上）だけ出す。1人のサイトでは担当の名前は
    どこにも出ない（showMemberOf）ので、値だけを送り返す——新しい作品はその1人が担当で始まる
    （newItemDefaults）ので、2人目を足した日にもそのまま正しい。消えた担当を選び直すときは出す
  */
  const picksMember = props.members.length > 1 || Boolean(props.errors?.memberId)
  if (props.publishBlocked) d.published = 1
  /*
    リンクの欄は、持っている行を全部と、空いた行を足して出す（LINK_ROWS まで。
    持っている行が LINK_ROWS 以上なら空いた行を1つ）。もっと足すのは「＋ 行を足す」
    （AdminForm.tsx の AddRow。JavaScript が無ければ、保存して開き直すと次の空いた行が出る）。
    持っている行を切って出すと、出なかった行が保存の総入れ替えで黙って消える
    （3行で切っていたころ、4本目から先がそうなった）
  */
  const blank = { label: '', url: '' }
  const links = [
    ...d.links,
    ...Array.from({ length: Math.max(1, LINK_ROWS - d.links.length) }, () => blank),
  ]
  // 年の欄の頭が数字4桁でなければ、並びに使われない（保存は止めない）
  const unordered = d.year !== '' && yearFrom(d.year) === null
  // 部品の切り替えと畳んだ欄の頭に出す数（いま保存されているもの。打っている途中の数ではない）
  const imageCount = (item?.imageUrl ? 1 : 0) + (item?.shots.length ?? 0)
  // 横の完成形で見せる所（AdminForm.tsx の See）。画像が1枚の作品は、頭の右の絵
  const page: See = { name: '作品のページ' }
  // URL の末尾の前に出す、動かない部分（/apps/item/）
  const base = (itemHref({ type: props.type, slug: '-' }) ?? '-').slice(0, -1)
  const storyCount =
    STORY_SECTIONS.filter(({ column }) => d.story[column].trim()).length + (d.body.trim() ? 1 : 0)
  const linkCount = d.links.filter((link) => link.label || link.url).length
  const documentCount = ITEM_DOCUMENTS.filter(
    (doc) => itemDocument(d.documents, doc.key).length,
  ).length

  return (
    <AdminLayout
      title={item ? item.title : '新しい作品'}
      active="items"
      account={props.account}
      errors={props.errors}
      flash={props.flash}
      latestHref={item ? `/admin/items/${item.id}/edit` : undefined}
      live
    >
      {/*
        見る手は公開ページだけ。保存済みの内容は、開いた直後の横の完成形と「プレビュー」が同じものを
        描くので、押し手を別に持たない
      */}
      <EditHead
        title={item ? item.title : '新しい作品'}
        back={{ href: item ? `/admin/items#item-row-${item.id}` : '/admin/items', label: '作品' }}
        publicHref={item?.published ? itemHref(item) : null}
      />
      {props.publishBlocked ? <p class="banner banner--error">{PUBLISH_BLOCKED}</p> : null}
      {/*
        区分は追加のときにここで選ぶ（欄の一部が区分で変わるので、選ぶと欄ごと描き直す）。
        編集では「設定」の部品で変えられる
      */}
      {item ? null : (
        <nav class="tabs" aria-label="区分">
          {/* 下に部品の切り替えが並ぶので、こちらが何の選択かを頭で言う */}
          <span class="tabs__label">区分</span>
          {ITEM_KINDS.map((kind) => (
            <a
              key={kind.key}
              href={`/admin/items/new?type=${kind.key}`}
              aria-current={props.type === kind.key ? 'page' : undefined}
            >
              {kind.label}
            </a>
          ))}
        </nav>
      )}

      {/* 画像を受け取るので multipart。アバターのフォーム（MemberForm）と同じ */}
      <form
        method="post"
        action={item ? `/admin/items/${item.id}` : '/admin/items'}
        enctype="multipart/form-data"
        class="form"
      >
        {item ? null : <input type="hidden" name="type" value={props.type} />}
        <FormKey value={props.formKey} />
        <FormVersion value={props.version ?? item?.updatedAt ?? 'new'} />
        <PreviewView />
        {/*
          部品の切り替え（AdminForm.tsx の FormParts）。数は、その部品にいま入っているもの——開かなくても
          どこに何があるか分かる。補助が動かなければ切り替えは出ず、下の部品が上から順に全部並ぶ
        */}
        <FormParts
          label="編集する内容"
          parts={[
            { id: 'basic', label: '基本', see: page },
            {
              id: 'images',
              label: '画像',
              count: imageCount,
              see: { name: 'Screenshots', at: '#screenshots, .detail--shot .shot' },
            },
            {
              id: 'story',
              label: '本文',
              count: storyCount ? `${storyCount}/${STORY_SECTIONS.length}` : null,
              see: { name: 'Story', at: '#story' },
            },
            {
              id: 'links',
              label: 'リンク',
              count: linkCount,
              see: { ...page, at: '.detail__text' },
            },
            {
              id: 'documents',
              label: '規約',
              count: documentCount,
              see: { name: ITEM_DOCUMENTS[0].title, view: ITEM_DOCUMENTS[0].key },
            },
            { id: 'settings', label: '設定', see: page },
          ]}
        />
        <FormPart id="basic">
          <Lines>
            {/*
              作品名は一覧の行の題・作品のページの見出しに出る。長さは公開する
              ときにだけ見る（MAX_CHARS.itemTitle。理由は src/blocks.ts）
            */}
            <LineField
              label="タイトル"
              name="title"
              value={d.title}
              required
              maxlength={MAX_CHARS.itemTitle}
              count
              error={props.errors?.title}
            />
            <LineArea
              label="説明文"
              name="summary"
              value={d.summary}
              rows={3}
              /*
                一覧の行は説明を行数で切らずに全部出す。長いと一覧が縦に伸びるので、
                目録の2文ぶん（MAX_CHARS.itemSummary）で止める。

                説明は目録の文なので常体（〜する。〜した。）。本文（「本文」の部品）は
                「です・ます」。作品のページでは説明のすぐ下に本文の小節（Story）が
                続けて読まれるので、文体で目録と本文を分ける（CLAUDE.md「文言」）
              */
              placeholder="何であるか。何をしたか。"
              hint="常体の2文。公開するときは必須"
              maxlength={MAX_CHARS.itemSummary}
              count
              error={props.errors?.summary}
            />
            {props.type === 'app' ? (
              <LineSelect
                label="プラットフォーム"
                name="platformKey"
                value={d.platformKey}
                error={props.errors?.platformKey}
                options={[
                  { value: '', label: '（なし）' },
                  ...props.platforms.map((platform) => ({
                    value: platform.key,
                    label: platform.label,
                  })),
                ]}
              />
            ) : (
              <LineField
                label="業界"
                name="category"
                value={d.category}
                placeholder="金融系基幹システム"
              />
            )}
            {/*
              選択肢に無い種類は、ここに書いて保存すれば選択肢に足して付ける（readItemForm）。
              別の画面で足してから戻ると、開いたままのフォームの選択肢には出ず、打った内容を
              捨てて開き直すことになる。たまにしか使わないので畳んでおき、書いてあるとき・
              弾いたときは開いて返す
            */}
            {props.type === 'app' ? (
              <details class="more" open={Boolean(props.errors?.platformNew || d.platformNew)}>
                <summary class="more__summary">選択肢に無いとき</summary>
                <LineField
                  label="新しい選択肢"
                  name="platformNew"
                  value={d.platformNew}
                  maxlength={PLATFORM_LABEL_MAX}
                  placeholder="例: VS Code"
                  hint="保存すると選択肢に足して、この作品に付けます"
                  error={props.errors?.platformNew}
                />
              </details>
            ) : null}
            {/*
              年の書き方は経歴（「2024.03 — 現在」）とそろえる。「2024 —」と書いて
              いたころは、ダッシュの先が空いたまま書きかけに見えた。一覧の並び
              （新しい順）は頭の数字4桁だけで決まる（items.year_from。DB が year から
              作る列で、知らせは同じ規則の src/lib/format.ts の yearFrom）ので、
              「2024 — 現在」でも 2024 として並ぶ。

              頭が数字4桁でない年（「令和6」「FY2024」）は保存を止めない（表示の
              書き方は自由）が、並びに使われないことをその場で言う——言わないと、
              一覧の最後に回った理由がどこにも見えない
            */}
            <LineField
              label="年"
              name="year"
              value={d.year}
              placeholder="2026 / 2024 — 現在"
              warning={
                unordered
                  ? '頭が数字4桁ではないので、並びに使われません（一覧では年の無い作品と一緒に最後に並びます）'
                  : undefined
              }
              hint="続いているものは「2024 — 現在」。新しい年ほど先に並びます"
            />
            {/*
              状態は説明文に書かず、ここで選ぶ（説明文に書くと、発売や公開のたびに文を直すことになる）。
              札は英語で出るので、選択肢に札の言葉を添える（src/domain.ts の ITEM_STATUSES）
            */}
            <LineSelect
              label="状態"
              name="status"
              value={d.status}
              error={props.errors?.status}
              options={[
                { value: '', label: '（なし）' },
                ...ITEM_STATUSES.map((status) => ({
                  value: status.key,
                  label: `${status.label}（${status.name}）`,
                })),
              ]}
            />
            <LineField
              label="タグ"
              name="tags"
              value={d.tags}
              error={props.errors?.tags}
              placeholder="Swift, SwiftUI"
              hint="技術の名前をカンマ区切りで"
            />
            {/*
              実績値はどちらの区分も同じ欄（個人開発ならダウンロード数・利用者数など）。
              業務にだけ出していたころは、同じ一覧の中で個人開発の行だけ成果の数字を持てなかった
            */}
            <LineSet label="実績値">
              <span class="line__cells">
                <input
                  class="line__input"
                  type="text"
                  name="metricValue"
                  value={d.metricValue}
                  placeholder={METRIC_EXAMPLE[props.type].value}
                  aria-label="実績値の値"
                />
                <input
                  class="line__input"
                  type="text"
                  name="metricUnit"
                  value={d.metricUnit}
                  placeholder={METRIC_EXAMPLE[props.type].unit}
                  aria-label="実績値の単位"
                />
                <input
                  class="line__input"
                  type="text"
                  name="metricNote"
                  value={d.metricNote}
                  placeholder={METRIC_EXAMPLE[props.type].note}
                  aria-label="実績値の添え"
                />
              </span>
              {/* 添えは値のあとに続けて読まれる（METRIC_NOTE_HINT を見ること） */}
              <span class="field__hint">{METRIC_NOTE_HINT}</span>
            </LineSet>
          </Lines>
        </FormPart>
        <FormPart id="images">
          <FormDetails
            title="画像"
            status={imageCount ? `${imageCount} 枚` : undefined}
            errors={props.errors}
            fields={['icon', ...IMAGE_ERROR_FIELDS]}
          >
            <ImageRows
              rows={d.images}
              max={MAX_IMAGES}
              limits={IMAGE_LIMITS}
              limitNote={`${MAX_IMAGES} 枚まで。1枚ずつ ${SHOT_LIMIT_NOTE}`}
              errors={props.errors}
            />
            {/*
              アイコンは題の左に小さく出る飾り（代替テキストは持たない。名前は隣の題が言う）。
              正方形で描くので、正方形の画像を勧める
            */}
            <LineImage
              label="アイコン"
              name="icon"
              src={item?.iconUrl ?? null}
              remove={{ name: 'removeIcon', checked: d.removeIcon }}
              hint="正方形の画像。題の左に出ます"
              error={props.errors?.icon}
            />
          </FormDetails>
        </FormPart>
        <FormPart id="story">
          <FormDetails
            title="本文"
            status={storyCount ? `${storyCount}/${STORY_SECTIONS.length}` : undefined}
            note="作品のページの「Story」"
            errors={props.errors}
            fields={['body', ...STORY_SECTIONS.map(({ column }) => column)]}
          >
            {/*
              本文は作品のページの説明の下に、小節「Story」として出る（一覧には
              出ない）。空なら小節は作らない。長さに上限は無い（ページは縦に読む）
            */}
            <StoryFields story={d.story} body={d.body} />
          </FormDetails>
        </FormPart>
        <FormPart id="links">
          <FormDetails
            title="リンク"
            status={linkCount ? `${linkCount} 本` : undefined}
            errors={props.errors}
            fields={['links']}
          >
            {/*
              行ごとの検査は readLinks。知らせは何行目かで言うので、行の順は
              送った順のまま描き直す（submittedItem）
            */}
            {links.map((link, index) => {
              // 弾いたあとの描き直しでだけ、通らなかった行に印を付ける
              const bad = props.errors?.links ? linkProblem(link.label, link.url) : null
              return (
                <div class={bad ? 'line link-row line--error' : 'line link-row'} key={index}>
                  <input
                    class="line__input"
                    type="text"
                    name="linkLabel"
                    value={link.label}
                    placeholder="Repository"
                    aria-label={`リンク ${index + 1} のラベル`}
                    aria-invalid={bad ? 'true' : undefined}
                  />
                  {/* type=url は / で始まるサイト内 URL を送信前に弾く。許可する URL は readLinks が見る */}
                  <input
                    class="line__input"
                    type="text"
                    inputmode="url"
                    name="linkUrl"
                    value={link.url}
                    placeholder="https://"
                    aria-label={`リンク ${index + 1} の URL`}
                    aria-invalid={bad ? 'true' : undefined}
                    autocapitalize="none"
                    spellcheck={false}
                  />
                </div>
              )
            })}
            <div class="line line--foot">
              {props.errors?.links ? (
                <span class="field__error" id="field-links-error">
                  {props.errors.links}
                </span>
              ) : null}
              <AddRow rows=".link-row" />
            </div>
            {/*
              押し手にするのは1本目だけ（並びで選ぶ。作品に1本。schema の items.lead_link）。
              一覧の行と作品のページで墨の四角になる（components.tsx の LinkRow）
            */}
            <LineSet label="押し手">
              <label class="check">
                <input type="checkbox" name="leadLink" value="1" checked={d.leadLink} />
                1本目のリンクを墨のボタンにする
              </label>
              <span class="field__hint">ラベルは英語の短い動詞で（Buy・Download・Install）</span>
            </LineSet>
          </FormDetails>
        </FormPart>
        <FormPart id="documents">
          <FormDetails
            title="規約とサポート"
            status={documentCount ? `${documentCount} ページ` : undefined}
            errors={props.errors}
            fields={ITEM_DOCUMENTS.map(({ key }) => key)}
          >
            <DocumentFields
              documents={d.documents}
              type={props.type}
              slug={item?.slug ?? null}
              contactEmail={props.contactEmail}
            />
          </FormDetails>
        </FormPart>
        <FormPart id="settings">
          <FormDetails
            title="設定"
            note={[picksMember ? '担当' : '', 'ページの URL', '並び順', item ? '区分' : '']
              .filter(Boolean)
              .join('・')}
            errors={props.errors}
            fields={['memberId', 'slug', 'sortOrder']}
          >
            {picksMember ? (
              <LineSelect
                label="担当メンバー"
                name="memberId"
                value={d.memberId}
                error={props.errors?.memberId}
                options={[
                  { value: '', label: '（なし）' },
                  ...props.members.map((member) => ({
                    value: String(member.id),
                    label: member.name,
                  })),
                ]}
              />
            ) : (
              <input type="hidden" name="memberId" value={d.memberId} />
            )}
            {/*
              この作品だけを指す URL。変えてよい——前の URL は新しい URL へ 301 で送る
              （item_slug_redirects）。それを書く前に言っておく
            */}
            <LineField
              label="URL"
              name="slug"
              value={d.slug}
              prefix={base}
              inputmode="url"
              error={props.errors?.slug}
              hint={item?.slug ? '変えても、前の URL から転送します' : '空なら作品名から作ります'}
            />
            {/*
              並びは年が先に効き、同じ年の中でこの数。個人開発と業務は公開ページで
              1つの一覧に混ざるので、この数も区分をまたいで比べる（queries.ts の
              itemOrder）。「小さいほど先」とだけ書いていたころは、1 を付けても年が
              古い作品は後ろのままで、理由が分からなかった
            */}
            <LineField
              label="並び順"
              name="sortOrder"
              value={d.sortOrder}
              inputmode="numeric"
              error={props.errors?.sortOrder}
              hint="同じ年の中で、小さいほど先（10刻み）"
            />
            <SlugRedirects
              redirects={(props.redirects ?? []).map((slug) => ({
                slug,
                href: itemHref({ type: props.type, slug }) ?? slug,
              }))}
              dropped={
                props.submitted?.dropRedirect ? JSON.parse(props.submitted.dropRedirect) : []
              }
              others="ほかの作品"
            />
            {/*
              区分（個人開発 / 業務）を変える。前の区分の URL は公開ページが 301 で寄せる。
              区分ごとの欄（プラットフォーム / 業界）は、保存したあとの画面で入れ替わる
            */}
            {item ? (
              <LineSelect
                label="区分"
                name="type"
                value={props.type}
                options={ITEM_KINDS.map((kind) => ({ value: kind.key, label: kind.label }))}
                hint="変えて保存すると、プラットフォームと業界の欄が入れ替わります"
              />
            ) : null}
          </FormDetails>
          {/* 削除は保存の帯に置かない（保存の隣にあると押し間違える）。いちばん後ろの部品の足元 */}
          {item ? (
            <div class="part-foot">
              <DeleteLink
                href={`/admin/items/${item.id}/delete?from=edit`}
                label="この作品を削除…"
              />
            </div>
          ) : null}
        </FormPart>

        <div class="form-foot">
          <PublishToggle published={d.published} />
          <FormActions
            previewAction={item ? `/admin/preview/items/${item.id}` : '/admin/preview/items'}
          />
        </div>
      </form>
    </AdminLayout>
  )
}

export async function formContext(c: { env: { DB: D1Database } }) {
  const database = db(c)
  const [members, platforms, site] = await Promise.all([
    database.query.members.findMany({ orderBy: [asc(schema.members.sortOrder)] }),
    database.query.platforms.findMany({ orderBy: [asc(schema.platforms.sortOrder)] }),
    loadSiteSettings(database),
  ])
  // サポートのページに出る連絡先のメール（DocumentFields の知らせ）
  return { members, platforms, contactEmail: isContactEmail(site.email) ? site.email : null }
}

itemRoutes.get('/items/new', async (c) => {
  const type = readKind(c.req.query('type'))
  const { members, platforms, contactEmail } = await formContext(c)
  return c.html(
    <ItemForm
      account={c.get('account')}
      type={type}
      members={members}
      platforms={platforms}
      contactEmail={contactEmail}
      formKey={newFormKey()}
      defaults={await newItemDefaults(db(c), members)}
    />,
  )
})

itemRoutes.get('/items/:id/edit', async (c) => {
  const editId = parseId(c.req.param('id'))
  if (!editId) return c.notFound()
  const item = await db(c).query.items.findFirst({
    where: eq(schema.items.id, editId),
    with: {
      tags: { orderBy: [asc(schema.itemTags.sortOrder)] },
      links: { orderBy: [asc(schema.itemLinks.sortOrder)] },
      shots: { orderBy: shotOrder },
    },
  })
  if (!item) return c.notFound()
  const { members, platforms, contactEmail } = await formContext(c)
  // 一覧のスイッチを関門が止めて来た。理由がもう無ければ（別のタブで直した）ふつうの編集画面
  const blocked = c.req.query('publish') === 'blocked' ? itemPublishBlock(item) : null
  return c.html(
    <ItemForm
      account={c.get('account')}
      type={item.type}
      members={members}
      platforms={platforms}
      contactEmail={contactEmail}
      item={item}
      redirects={await itemRedirects(db(c), item.id)}
      flash={flashFor(c)}
      errors={blocked ?? undefined}
      publishBlocked={Boolean(blocked)}
    />,
  )
})

/*
  フォームの値を行の形にする。読めなかった値は errors に入れて返す
  （非公開でも止める、受け取れない値）。

  担当メンバーとプラットフォームは、フォームを描いたときの選択肢（formContext）に
  在るものだけを受ける。別のタブでメンバーを消したあとで、古いフォームのまま
  保存すると、以前は外部キーで 500 になり、打った内容も消えていた。いまは
  選び直してもらう（400。打った内容は残す）。
*/
export function readItemForm(
  form: FormData,
  context: { members: schema.Member[]; platforms: schema.Platform[] },
  existing?: schema.Item,
) {
  // 区分の欄の無い送信は、いまの区分のまま（欄が無いだけで業務の作品を個人開発に変えない）
  const type = form.has('type') || !existing ? readKind(str(form.get('type'))) : existing.type
  const title = str(form.get('title'))
  // 全角の数字は半角に直す。並べるための年（year_from）は DB がこの字から作る
  const year = halfWidthDigits(str(form.get('year')))
  const sortOrder = readSortOrder(form, existing?.sortOrder)
  const errors: Record<string, string> = { ...sortOrder.error }

  const memberText = str(form.get('memberId'))
  const memberId = memberText ? int(memberText) : null
  if (memberText && !context.members.some((member) => member.id === memberId)) {
    errors.memberId =
      '担当メンバーが見つかりません（削除された可能性があります）。選び直してください'
  }
  const platformKey = type === 'app' ? str(form.get('platformKey')) : ''
  if (platformKey && !context.platforms.some((platform) => platform.key === platformKey)) {
    errors.platformKey = 'プラットフォームが見つかりません。選び直してください'
  }
  /*
    状態。欄の無い送信（この欄より前に開いたままの編集画面）は、いまの状態のまま——空として
    読むと、古い画面から保存しただけで札が消える。選択肢に無い値は保存させない
  */
  const status = form.has('status') || !existing ? str(form.get('status')) : existing.status
  if (status && !isItemStatus(status)) {
    errors.status = '状態が選択肢にありません。選び直してください'
  }
  /*
    「選択肢に無いとき」に名前を書いた保存。同じ名前の選択肢がもうあればそれを付け、無ければ
    選択肢に足して付ける（newPlatform。保存の batch が作品より先に書く。platformWrites）。
    書いてあれば、上の選択より優先する——わざわざ名前を打つほうが強い意思表示
  */
  const platformNew = type === 'app' ? str(form.get('platformNew')) : ''
  let newPlatform: schema.Platform | null = null
  let chosenPlatform = platformKey || null
  if (platformNew) {
    const problem = platformLabelError(platformNew)
    const same = samePlatform(context.platforms, platformNew)
    if (problem) errors.platformNew = problem
    else if (same) chosenPlatform = same.key
    else {
      newPlatform = {
        key: platformKeyFor(platformNew, context.platforms),
        label: platformNew,
        sortOrder: nextPlatformOrder(context.platforms),
      }
      chosenPlatform = newPlatform.key
    }
  }

  return {
    errors: Object.keys(errors).length ? errors : null,
    tags: parseTags(str(form.get('tags'))),
    newPlatform,
    values: {
      type,
      memberId,
      platformKey: chosenPlatform,
      category: type === 'work' ? str(form.get('category')) : '',
      title,
      /*
        恒久リンクの3語目（readSlug）。空なら、編集ではいまの slug のまま、まだ
        持たない行では作品名から作る。

        題が日本語だけだと toSlug は空を返すので、そのときは読めない代わりに
        重ならない名前にする。空のまま保存させないのは、恒久リンクの無い作品を
        作らないため——この列より前からある行だけが「まだ無い」側で、
        ここを通った行は必ず名指しできる。
      */
      slug: readSlug(str(form.get('slug')), existing?.slug, title) ?? `item-${newToken(3)}`,
      year,
      status,
      summary: str(form.get('summary')),
      /*
        前の本文の欄は、中身があるときだけフォームに出る（StoryFields）。欄の無い送信は
        空として読む——欄が無いのは中身が空だったときだけなので、書き換わらない
      */
      body: str(form.get('body')),
      ...storyOf((column) => str(form.get(column))),
      // 作品の文書。空ならそのページは無い（src/blocks.ts の itemDocument）
      ...documentsOf((key) => str(form.get(key))),
      metricValue: str(form.get('metricValue')) || null,
      metricUnit: str(form.get('metricUnit')) || null,
      metricNote: str(form.get('metricNote')) || null,
      leadLink: bool(form.get('leadLink')),
      sortOrder: sortOrder.value,
      published: bool(form.get('published')),
      updatedAt: existing ? nextUpdatedAt(existing.updatedAt) : new Date().toISOString(),
    },
  }
}

/*
  作品の、非公開でも止める値。いまは題だけ（空の題の作品は一覧でも名指しできない）。

  説明文・本文の長さ、タグの数・リンクの本数、画像の代替テキストは、公開する
  ときにだけ見る（src/blocks.ts の publishErrors）。見ると、上限より前に保存された
  長い中身を持つ作品が「公開を外すことすらできない」行き止まりになる
  （CLAUDE.md「非公開に戻す保存では長さを見ない」）。
*/
export function itemValueErrors(values: { title: string }): Record<string, string> | null {
  return values.title ? null : { title: 'タイトルは必須です' }
}

// slug の重なり。いまの slug と、ほかの作品の前の slug（memberSlugTaken と同じ規則）
export async function itemSlugTaken(
  database: Db,
  slug: string,
  exceptId: number | null,
): Promise<Record<string, string> | null> {
  const [live, moved] = await Promise.all([
    database.query.items.findFirst({
      where: exceptId
        ? and(eq(schema.items.slug, slug), ne(schema.items.id, exceptId))
        : eq(schema.items.slug, slug),
    }),
    database.query.itemSlugRedirects.findFirst({
      where: exceptId
        ? and(
            eq(schema.itemSlugRedirects.oldSlug, slug),
            ne(schema.itemSlugRedirects.itemId, exceptId),
          )
        : eq(schema.itemSlugRedirects.oldSlug, slug),
    }),
  ])
  if (live) return { slug: SLUG_TAKEN }
  if (moved) return { slug: SLUG_MOVED('別の作品') }
  return null
}

// 弾いたときに、打った内容をそのままフォームへ返すための形
function submittedItem(form: FormData): Record<string, string> {
  const labels = form.getAll('linkLabel').map((value) => str(value))
  const urls = form.getAll('linkUrl').map((value) => str(value))
  return {
    title: str(form.get('title')),
    slug: str(form.get('slug')),
    memberId: str(form.get('memberId')),
    platformKey: str(form.get('platformKey')),
    platformNew: str(form.get('platformNew')),
    category: str(form.get('category')),
    // 保存と同じく半角に直して返す（年の欄の知らせが、保存したときと同じ答えを出す）
    year: halfWidthDigits(str(form.get('year'))),
    status: str(form.get('status')),
    summary: str(form.get('summary')),
    body: str(form.get('body')),
    ...storyOf((column) => str(form.get(column))),
    ...documentsOf((key) => str(form.get(key))),
    // 画像の行の欄（imageAlt・shotOrder-<id> など）はそのままの名前で返す（imageRows が引く）
    ...Object.fromEntries(
      [...form.keys()]
        .filter((key) => /^(image(Alt|Order)|shot(Alt|Order)-\d+)$/.test(key))
        .map((key) => [key, str(form.get(key))]),
    ),
    ...Object.fromEntries(
      [...form.keys()]
        .filter((key) => /^(removeI(mage|con)|shotRemove-\d+)$/.test(key))
        .map((key) => [key, bool(form.get(key)) ? '1' : '']),
    ),
    newShotAlts: JSON.stringify(form.getAll('newShotAlt').map((value) => str(value))),
    newShotOrders: JSON.stringify(form.getAll('newShotOrder').map((value) => str(value))),
    tags: str(form.get('tags')),
    sortOrder: str(form.get('sortOrder')),
    published: bool(form.get('published')) ? '1' : '',
    metricValue: str(form.get('metricValue')),
    metricUnit: str(form.get('metricUnit')),
    metricNote: str(form.get('metricNote')),
    links: JSON.stringify(labels.map((label, index) => ({ label, url: urls[index] ?? '' }))),
    leadLink: bool(form.get('leadLink')) ? '1' : '',
    dropRedirect: JSON.stringify(form.getAll('dropRedirect').map((value) => str(value))),
  }
}

/*
  作品のリンク（行き先）。フォームはラベルと URL の欄を行ごとに並べて送る。

  1行ずつ見て、通らない行は保存させない（400 で何行目かを示す）。黙って落とすと、
  「保存しました」と出たのにサイトにリンクが無い、になる（CLAUDE.md「公開ページで
  落とす中身は、管理画面でも保存させない」）。

  - URL は isSafeUrl（https:// か http:// か mailto: か / で始まる）。公開ページの
    LinkRow も同じ検査で落とす。javascript: は同じオリジンの href に載り、
    頭を省いた「github.com/…」は相対 URL になって 404 になる
  - ラベルと URL は両方要る。片方だけの行は、以前は知らせなしに捨てていた
  - 両方空の行（フォームが用意した空き）は数えない

  非公開でも見る。長さではなく、受け取れない値なので（画像の種類と同じ）。
*/
type ItemLink = { label: string; url: string }

// 1行の検査。通らなければ「N 行目」に続ける言葉を返す（フォームも行の印に同じものを使う）
function linkProblem(label: string, url: string): string | null {
  if (!label && !url) return null
  if (!label || !url) return 'はラベルと URL の両方を入れてください'
  if (!isSafeUrl(url)) return 'の URL は https:// か mailto: か / で始めてください'
  return null
}

export function readLinks(form: FormData): { links: ItemLink[]; error?: string } {
  const labels = form.getAll('linkLabel').map((value) => str(value))
  const urls = form.getAll('linkUrl').map((value) => str(value))
  const links: ItemLink[] = []
  const problems: string[] = []
  for (let index = 0; index < Math.max(labels.length, urls.length); index += 1) {
    const label = labels[index] ?? ''
    const url = urls[index] ?? ''
    const problem = linkProblem(label, url)
    if (problem) problems.push(`${index + 1} 行目${problem}`)
    else if (label && url) links.push({ label, url })
  }
  return problems.length ? { links, error: `${problems.join('。')}。` } : { links }
}

// ほかの画像の並び（公開ページと同じ。src/db/queries.ts の itemWith）
const shotOrder = [asc(schema.itemShots.sortOrder), asc(schema.itemShots.id)]

/*
  作品の保存は、行・タグ・リンク・転送表の書き込みを全部1つの batch に入れる
  （D1 の batch は1つのトランザクション。途中で落ちれば何も書かれない）。

  1本ずつ await すると、途中で落ちたときに半分だけ書かれる——子の総入れ替えは
  DELETE が先なので、INSERT が落ちると前のタグとリンクだけが消える（束縛変数の
  上限でタグの INSERT が落ちて、実際にそうなった）。

  新しく作るときは親の id がまだ無い。そこで子の行は親を slug で引く
  （INSERT … VALUES ((SELECT id FROM items WHERE slug = ?), …)）。slug は保存の前に
  決まっていて unique なので、同じ batch の中の先の INSERT が作った行を指せる。

  タグとリンクの総入れ替えはそのまま（差分を取るより、消して入れ直すほうが読める）。
  複数行の INSERT は、1文の束縛変数が D1 の上限（100）を超えないように分ける。
*/
const D1_MAX_VARIABLES = 100
// 1行ぶんの束縛変数の数（item_id か親を引く slug・残りの列）から、1文に入る行数
const rowsPerInsert = (variablesPerRow: number) => Math.floor(D1_MAX_VARIABLES / variablesPerRow)

function childWrites(
  database: Db,
  // 既にある作品なら id、同じ batch で作る作品なら slug
  owner: number | string,
  tags: string[],
  links: ItemLink[],
): BatchItem<'sqlite'>[] {
  const itemId: number | SQL =
    typeof owner === 'number'
      ? owner
      : sql`(select ${schema.items.id} from ${schema.items} where ${schema.items.slug} = ${owner})`
  return [
    // 新しく作る作品には、消す子がまだ無い
    ...(typeof owner === 'number'
      ? [
          database.delete(schema.itemTags).where(eq(schema.itemTags.itemId, owner)),
          database.delete(schema.itemLinks).where(eq(schema.itemLinks.itemId, owner)),
        ]
      : []),
    // item_id・tag・sort_order
    ...chunk(
      tags.map((tag, index) => ({ itemId, tag, sortOrder: index })),
      rowsPerInsert(3),
    ).map((rows) => database.insert(schema.itemTags).values(rows)),
    // item_id・label・url・sort_order（id は自動なので変数を使わない）
    ...chunk(
      links.map((link, index) => ({ itemId, ...link, sortOrder: index })),
      rowsPerInsert(4),
    ).map((rows) => database.insert(schema.itemLinks).values(rows)),
  ]
}

// この作品の前の slug（転送の行）。新しい順
const itemRedirects = async (database: Db, id: number) =>
  (
    await database.query.itemSlugRedirects.findMany({
      where: eq(schema.itemSlugRedirects.itemId, id),
      orderBy: (table, { desc }) => [desc(table.createdAt), asc(table.oldSlug)],
    })
  ).map((row) => row.oldSlug)

/*
  「転送をやめる」に印を付けた前の slug を消す1文（AdminForm.tsx の SlugRedirects）。消すのは
  この作品の転送だけ——フォームの値をそのまま信じず、いまある行（redirects）と突き合わせる
*/
function redirectDrops(database: Db, id: number, form: FormData, redirects: readonly string[]) {
  const dropped = form
    .getAll('dropRedirect')
    .map((value) => str(value))
    .filter((slug) => redirects.includes(slug))
  return dropped.length
    ? [
        database
          .delete(schema.itemSlugRedirects)
          .where(
            and(
              eq(schema.itemSlugRedirects.itemId, id),
              inArray(schema.itemSlugRedirects.oldSlug, dropped),
            ),
          ),
      ]
    : []
}

// slug を変えた保存に足す2文。メンバーの memberSlugMoves と同じ（前の slug が無い行は何も残さない）
function itemSlugMoves(
  database: Db,
  id: number,
  before: string | null,
  after: string,
): BatchItem<'sqlite'>[] {
  if (!before || before === after) return []
  return [
    database.delete(schema.itemSlugRedirects).where(eq(schema.itemSlugRedirects.oldSlug, after)),
    database
      .insert(schema.itemSlugRedirects)
      .values({ oldSlug: before, itemId: id })
      .onConflictDoUpdate({ target: schema.itemSlugRedirects.oldSlug, set: { itemId: id } }),
  ]
}

/*
  「選択肢に無いとき」に書いたプラットフォームを、選択肢に足す1文（readItemForm の newPlatform）。
  作品の行より先に流す——作品の platform_key はこの行を指す（外部キー）。足すものが無ければ空
*/
const platformWrites = (database: Db, platform: schema.Platform | null) =>
  platform ? [database.insert(schema.platforms).values(platform).onConflictDoNothing()] : []

itemRoutes.post('/items', async (c) => {
  const database = db(c)
  const form = await c.req.formData()
  const context = await formContext(c)
  // 同じ札で書いた行（newFormKey の注記）
  const twinOf = (key: string | null) =>
    key ? database.query.items.findFirst({ where: eq(schema.items.formKey, key) }) : undefined
  /*
    同じフォームの2度目の送信。1度目が作った行への保存として扱う——中身が同じなら
    同じ値を書き直すだけ、違えば（「戻る」で開き直して直した・公開に印を付けた）
    その行の編集として反映し、公開の関門も通す。黙って捨てて「保存しました」と言わない
  */
  const sent = formKeyOf(form)
  const twin = await twinOf(sent)
  if (twin) return saveItem(c, twin, form, context, true)

  const { values, tags, newPlatform, errors: unreadable } = readItemForm(form, context)
  // 作った行の編集画面へ（itemSavedTo の注記）。挿入は id を返さないので slug で引く（一意）
  const saved = async () => {
    const created = await database.query.items.findFirst({
      where: eq(schema.items.slug, values.slug),
      columns: { id: true },
    })
    return created
      ? c.redirect(itemSavedTo(created.id, values.published), 303)
      : c.redirect(`/admin/items?type=${values.type}&saved=${savedParam(values.published)}`, 303)
  }
  const back = (errors: Record<string, string>) =>
    c.html(
      <ItemForm
        account={c.get('account')}
        type={values.type}
        members={context.members}
        platforms={context.platforms}
        contactEmail={context.contactEmail}
        formKey={sent}
        submitted={submittedItem(form)}
        errors={imageNotKept(form, imageFields(form), errors)}
      />,
      400,
    )

  // 画像の種類と大きさ、リンクの形は非公開でも見る。長さの話ではなく、受け取れない値
  const images = await readItemImages(form, null, [])
  const icon = await pickImage(form, 'icon')
  const links = readLinks(form)
  const errors = mergeErrors(
    images.errors,
    icon.error ? { icon: icon.error } : null,
    links.error ? { links: links.error } : null,
    unreadable,
    itemValueErrors(values),
    values.published
      ? publishErrors({
          kind: 'item',
          title: values.title,
          summary: values.summary,
          images: images.named,
        })
      : null,
    await itemSlugTaken(database, values.slug, null),
  )
  if (errors) return back(errors)
  const full = await quotaErrors(c.env.MEDIA, [
    ...images.picks.map(({ field, image }) => [field, image] as const),
    ['icon', icon.image],
  ])
  if (full) return back(full)

  // 検査が全部通ってから KV に置き、D1 が落ちたら置いた画像を消す（commitWithImage）
  const { iconUrl, placed } = await placeItemImages(c.env.MEDIA, images, icon.image, values.slug)
  // 足す選択肢（あれば）は作品より先に流す。作品の platform_key が指す（platformWrites）
  const insertItem = database.insert(schema.items).values({
    ...values,
    createdAt: values.updatedAt,
    ...leadColumns(images),
    iconUrl,
    formKey: sent,
  })
  const children = [
    ...childWrites(database, values.slug, tags, links.links),
    ...shotWrites(database, values.slug, images),
  ]
  const [addPlatform] = platformWrites(database, newPlatform)
  try {
    await commitWithImage(c.env.MEDIA, placed, () =>
      database.batch(
        addPlatform ? [addPlatform, insertItem, ...children] : [insertItem, ...children],
      ),
    )
  } catch (error) {
    /*
      検査のあとに同じ札か同じ slug が先に書かれた（同時に来た2本の送信）。
      同じ札の行があれば、それは1度目の送信——英字の題なら slug も同じなので、
      どちらの制約が先に当たっても、その行への保存に寄せる
    */
    if (uniqueViolation(error, 'items.')) {
      const first = await twinOf(sent)
      if (first) return saveItem(c, first, form, context, true)
      if (uniqueViolation(error, 'items.slug')) return back({ slug: SLUG_TAKEN })
    }
    throw error
  }
  return saved()
})

itemRoutes.post('/items/:id', async (c) => {
  const id = parseId(c.req.param('id'))
  if (!id) return c.notFound()
  // 先に存在を確かめる。無い id のまま進むと、タグの差し替えが外部キーで
  // 落ちて 500 になるか、何も変わっていないのに「保存しました」と出る
  const existing = await db(c).query.items.findFirst({ where: eq(schema.items.id, id) })
  if (!existing) return c.notFound()
  return saveItem(c, existing, await c.req.formData(), await formContext(c), false)
})

/*
  既にある作品への保存。編集フォームの送信と、追加のフォームの2度目の送信
  （again。同じ札で1度目が作った行）の両方がここを通る。again のときは、知らせで
  「1度目に作った行に書いた」ことまで言う（request.ts の flashFor）。
*/
async function saveItem(
  c: Context<AppEnv>,
  existing: schema.Item,
  form: FormData,
  context: Awaited<ReturnType<typeof formContext>>,
  again: boolean,
) {
  const id = existing.id
  const database = db(c)
  const { values, tags, newPlatform, errors: unreadable } = readItemForm(form, context, existing)
  const existingShots = await database.query.itemShots.findMany({
    where: eq(schema.itemShots.itemId, id),
    orderBy: shotOrder,
  })
  const redirects = await itemRedirects(database, id)
  const back = (errors: Record<string, string>, status: 400 | 409 = 400) =>
    c.html(
      <ItemForm
        account={c.get('account')}
        type={values.type}
        members={context.members}
        platforms={context.platforms}
        contactEmail={context.contactEmail}
        redirects={redirects}
        item={{ ...existing, tags: [], links: [], shots: existingShots }}
        version={String(form.get('_version') ?? '')}
        submitted={submittedItem(form)}
        errors={imageNotKept(form, imageFields(form), errors)}
      />,
      status,
    )

  if (!editMatches(form, existing, again)) return back({ _version: EDIT_CONFLICT }, 409)
  const images = await readItemImages(form, existing, existingShots, again)
  const icon = await pickImage(form, 'icon')
  // アイコンは、選べば差し替え、「外す」なら無し、どちらでもなければいまのまま
  const keepsIcon = bool(form.get('removeIcon')) !== 1 && existing.iconUrl !== null
  const links = readLinks(form)
  const errors = mergeErrors(
    images.errors,
    icon.error ? { icon: icon.error } : null,
    links.error ? { links: links.error } : null,
    unreadable,
    itemValueErrors(values),
    values.published
      ? publishErrors({
          kind: 'item',
          title: values.title,
          summary: values.summary,
          images: images.named,
        })
      : null,
    await itemSlugTaken(database, values.slug, id),
  )
  if (errors) return back(errors)
  const full = await quotaErrors(c.env.MEDIA, [
    ...images.picks.map(({ field, image }) => [field, image] as const),
    ['icon', icon.image],
  ])
  if (full) return back(full)

  // 新しい画像を置く → D1 → 通ってから前の画像を消す（commitWithImage の順序）
  const { iconUrl, placed } = await placeItemImages(c.env.MEDIA, images, icon.image, values.slug)
  const iconColumn = iconUrl ? { iconUrl } : keepsIcon ? {} : { iconUrl: null }
  try {
    await commitWithImage(c.env.MEDIA, placed, () =>
      database.batch([
        guardEdit(
          database,
          sql`EXISTS (SELECT 1 FROM items WHERE id = ${id} AND updated_at = ${existing.updatedAt})`,
        ),
        ...platformWrites(database, newPlatform),
        database
          .update(schema.items)
          .set({ ...values, ...leadColumns(images), ...iconColumn })
          .where(eq(schema.items.id, id)),
        // 転送をやめる → slug の付け替え、の順（やめた slug をこの保存でいまの slug に戻してもよい）
        ...redirectDrops(database, id, form, redirects),
        ...itemSlugMoves(database, id, existing.slug, values.slug),
        ...childWrites(database, id, tags, links.links),
        ...shotWrites(database, id, images),
      ]),
    )
  } catch (error) {
    if (isEditConflict(error)) return back({ _version: EDIT_CONFLICT }, 409)
    if (uniqueViolation(error, 'items.slug')) return back({ slug: SLUG_TAKEN })
    throw error
  }
  // 差し替えた・外した画像は KV から消す（removeImage の注記。消し損ねても保存は済んでいる）
  await discardImages(c.env.MEDIA, [
    ...unusedImages(images),
    iconUrl || !keepsIcon ? existing.iconUrl : null,
  ])
  /*
    前の URL が変わったか。slug を変えたときと、区分を変えたとき（1語目の
    apps / works が変わる。公開ページが前の区分の URL を 301 で寄せる）
  */
  const moved =
    existing.slug !== null && (existing.slug !== values.slug || existing.type !== values.type)
  return c.redirect(itemSavedTo(existing.id, values.published, { moved, again }), 303)
}

/*
  保存のあとは、その作品の編集画面へ戻す（知らせは flashFor）。一覧へ戻すと、続けて直すたびに
  行を押し直し、畳んだ欄を開き直して下までたどり直すことになった。編集していた位置と開いていた
  欄は admin-behavior.ts が戻す
*/
const itemSavedTo = (id: number, published: number, { moved = false, again = false } = {}) =>
  `/admin/items/${id}/edit?saved=${savedParam(published)}${moved ? '&moved=1' : ''}${again ? '&again=1' : ''}`

itemRoutes.get('/items/:id/delete', async (c) => {
  const id = parseId(c.req.param('id'))
  if (!id) return c.notFound()
  const item = await db(c).query.items.findFirst({
    where: eq(schema.items.id, id),
    with: { tags: true, links: true, shots: true },
  })
  if (!item) return c.notFound()
  // 一緒に消える画像（メインの画像・アイコン・ほかの画像）の枚数
  const images = (item.imageUrl ? 1 : 0) + (item.iconUrl ? 1 : 0) + item.shots.length

  return c.html(
    <AdminLayout title="削除の確認" active="items" account={c.get('account')}>
      <Confirm
        title={`「${item.title}」を削除しますか？`}
        detail="この操作は取り消せません。"
        action={`/admin/items/${id}/delete`}
        cancelHref={cameFromEdit(c) ? `/admin/items/${id}/edit` : `/admin/items#item-row-${id}`}
      >
        <p>
          タグ {item.tags.length} 件とリンク {item.links.length} 件
          {images ? `、画像 ${images} 枚` : ''}
          も一緒に消えます。
          {images ? (
            <>
              <br />
              画像の控えは90日間残り、サイト設定の「画像と容量」から保存し直せます。
            </>
          ) : null}
          <br />
          サイトから隠したいだけなら、一覧で非公開にするほうが安全です。
        </p>
      </Confirm>
    </AdminLayout>,
  )
})

itemRoutes.post('/items/:id/delete', async (c) => {
  const id = parseId(c.req.param('id'))
  if (!id) return c.notFound()
  const item = await db(c).query.items.findFirst({
    where: eq(schema.items.id, id),
    with: { shots: true },
  })
  if (!item) return c.notFound()

  // D1 → KV の順（ほかの画像の行は cascade で消える。URL は消す前に引いておく）
  await db(c).delete(schema.items).where(eq(schema.items.id, id))
  await discardImages(c.env.MEDIA, [
    item.imageUrl,
    item.iconUrl,
    ...item.shots.map((shot) => shot.url),
  ])
  return c.redirect('/admin/items?deleted=1', 303)
})
