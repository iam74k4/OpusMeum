import { Hono } from 'hono'
import * as schema from '../../db/schema'
import type { AppEnv } from '../../env'
import { timeInJapan } from '../../lib/format'
import { isMediaType } from '../../lib/image'
import { MEDIA_ARCHIVE_PREFIX, MEDIA_RETENTION_SECONDS } from '../../lib/media-retention'
import { MEDIA_QUOTA_BYTES, mediaUsage, megabytes } from '../../lib/media-usage'
import { AdminLayout, EditHead } from '../../ui/AdminLayout'
import { db } from './request'

/*
  外した画像の控え（KV の archive/。src/lib/media-retention.ts）を、管理画面から見て取り出す。

  作品やメンバーから外した・差し替えた・一緒に消した画像は、公開の置き場から消す前に控えへ移し、
  90日持つ。削除の確認もそう言うのに、取り出す口が管理画面に無く、
  戻すには wrangler で KV を直に読むしかなかった。ここで一覧して保存し、編集画面で選び直す
  ——どの作品のどの欄へ戻すかは人が決める（消した作品は行ごと無いので、自動では戻せない）。

  控えは公開の /images/* からは読めない（キーの形で弾く。src/routes/public/images.ts）。
  ここは認証の壁の内側で、同じキーの形だけを通す。
*/
export const mediaRoutes = new Hono<AppEnv>()

// 控えのキー。公開の置き場のキー（images.ts の IMAGE_KEY）の頭に archive/ を付けた形だけ
const ARCHIVE_KEY = /^archive\/(avatars|items)\/([A-Za-z0-9][A-Za-z0-9._-]{0,120})$/

type ArchiveMeta = { contentType?: string; size?: number; archivedAt?: string }

type Archived = {
  place: 'avatars' | 'items'
  name: string
  type: string | undefined
  size: number | undefined
  archivedAt: string | undefined
  // 消える時刻（KV の期限。秒）
  expiration: number | undefined
}

async function listArchive(kv: KVNamespace): Promise<Archived[]> {
  const found: Archived[] = []
  let cursor: string | undefined
  do {
    const page = await kv.list<ArchiveMeta>({ prefix: MEDIA_ARCHIVE_PREFIX, cursor })
    for (const key of page.keys) {
      const parts = key.name.match(ARCHIVE_KEY)
      if (!parts) continue
      found.push({
        place: parts[1] as Archived['place'],
        name: parts[2] ?? '',
        type: key.metadata?.contentType,
        size: key.metadata?.size,
        archivedAt: key.metadata?.archivedAt,
        expiration: key.expiration,
      })
    }
    cursor = page.list_complete ? undefined : page.cursor
  } while (cursor)
  // 外したのが新しい順（外した直後に探しに来る）
  return found.sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''))
}

const fileHref = (one: Pick<Archived, 'place' | 'name'>) =>
  `/admin/media/file/${one.place}/${one.name}`

// 「11/12」。日本の日付で言う（外した日・消える日。90日より先は無いので、年は言わない）
const day = (iso: string) => timeInJapan(iso).slice(5, 10).replace('-', '/')

/*
  控えを、もとの作品ごとにまとめる。キーの名前は「<置いたときの slug>-<乱数>.<拡張子>」（アイコンは
  「<slug>-icon-<乱数>」。images.ts の putImage）なので、頭の slug から作品の名前を引く——前の slug は
  転送表から。引けないもの（消した作品）は slug のまま。顔は人の数だけなので「プロフィール」に1つ。

  1枚ずつ縦に並べていたころは、126枚で画面が 9,500px（電話では 23,000px）になり、長いファイル名が
  電話の横へはみ出した
*/
const RANDOM_TAIL = /-(?:[0-9a-f]{32}|[0-9a-f]{8})\.[a-z0-9]+$/

type Group = { key: string; label: string; files: Archived[]; size: number }

async function groupArchive(database: ReturnType<typeof db>, archived: Archived[]) {
  const [items, moved] = await Promise.all([
    database.query.items.findMany({ columns: { id: true, slug: true, title: true } }),
    database.select().from(schema.itemSlugRedirects),
  ])
  const titles = new Map(items.map((item) => [item.id, item.title]))
  const bySlug = new Map<string, string>()
  for (const { oldSlug, itemId } of moved) bySlug.set(oldSlug, titles.get(itemId) ?? oldSlug)
  for (const { slug, title } of items) if (slug) bySlug.set(slug, title)

  const groups = new Map<string, Group>()
  for (const file of archived) {
    const stem = file.name.replace(RANDOM_TAIL, '')
    const slug = bySlug.has(stem) ? stem : stem.replace(/-icon$/, '')
    const label = file.place === 'avatars' ? 'プロフィール' : (bySlug.get(slug) ?? slug)
    const group = groups.get(label) ?? { key: label, label, files: [], size: 0 }
    group.files.push(file)
    group.size += file.size ?? 0
    groups.set(label, group)
  }
  return [...groups.values()]
}

// 開いたときに先に見せる枚数（PC で1段、電話で3段）。残りは「あと N 件を見る」の中
const FIRST_FILES = 6

// 控え1つ。絵と、消える日と、保存する手。名前（長い乱数つき）は出さず、保存するファイルの名前にする
const Kept = ({ file, label }: { file: Archived; label: string }) => {
  const image = isMediaType(file.type) && file.type.startsWith('image/')
  return (
    <li class="kept">
      <span class="kept__figure">
        {image ? (
          <img src={fileHref(file)} alt="" loading="lazy" />
        ) : (
          <span>{file.type?.startsWith('video/') ? '動画' : 'ファイル'}</span>
        )}
      </span>
      {file.expiration ? (
        <span class="kept__until">
          {day(new Date(file.expiration * 1000).toISOString())} に消える
        </span>
      ) : null}
      <a
        class="kept__save"
        href={`${fileHref(file)}?download=1`}
        // 同じ「保存する」が並ぶので、どの作品のいつ外したものかまで言う（見た目の字を含める）
        aria-label={`${label} の${image ? '画像' : 'ファイル'}${file.archivedAt ? `（${day(file.archivedAt)} に外した）` : ''}を保存する`}
      >
        保存する
      </a>
    </li>
  )
}

const KeptGroup = ({ group, open }: { group: Group; open: boolean }) => {
  const more = group.files.slice(FIRST_FILES)
  return (
    <details class="kept-group" open={open}>
      <summary class="kept-group__head">
        <strong>{group.label}</strong>
        <span class="kept-group__facts">
          {group.files.length} 件{/* 0.0MB とは言わない（四捨五入で 0.1MB に届かない大きさ） */}
          {group.size >= 50_000 ? ` · ${megabytes(group.size)}` : null}
        </span>
      </summary>
      <ul class="kept-group__files">
        {group.files.slice(0, FIRST_FILES).map((file) => (
          <Kept key={file.name} file={file} label={group.label} />
        ))}
      </ul>
      {more.length ? (
        <details class="kept-group__more">
          <summary>あと {more.length} 件を見る</summary>
          <ul class="kept-group__files">
            {more.map((file) => (
              <Kept key={file.name} file={file} label={group.label} />
            ))}
          </ul>
        </details>
      ) : null}
    </details>
  )
}

/*
  画像と容量。容量（上限で保存を止める。src/lib/media-usage.ts）と、外した画像の控えを
  1画面に置く。入口はサイト設定の足元（たまにしか開かない）
*/
mediaRoutes.get('/media', async (c) => {
  const [archived, usage] = await Promise.all([listArchive(c.env.MEDIA), mediaUsage(c.env.MEDIA)])
  const groups = await groupArchive(db(c), archived)
  const days = Math.round(MEDIA_RETENTION_SECONDS / 86_400)
  const share = Math.min(100, (usage.used / MEDIA_QUOTA_BYTES) * 100)
  return c.html(
    <AdminLayout title="画像と容量" active="site" account={c.get('account')}>
      <EditHead title="画像と容量" back={{ href: '/admin/site', label: 'サイト設定' }} />
      <section class="usage" aria-label="容量">
        <p class="usage__figure">
          <strong>{megabytes(usage.used)}</strong> / {MEDIA_QUOTA_BYTES / 1_000_000}MB
          {share >= 90 ? <span class="usage__state">残りわずか</span> : null}
        </p>
        <span class="usage__bar" aria-hidden="true">
          <span style={`width: ${share.toFixed(1)}%`} />
        </span>
        {share >= 90 ? (
          <p class="usage__note">上限に達すると、新しい画像と動画を保存できません。</p>
        ) : null}
      </section>
      <section class="usage" aria-labelledby="usage-archive-title">
        <div class="usage__head">
          <h2 id="usage-archive-title">外した画像の控え</h2>
          <span>{days}日で消えます</span>
        </div>
        {groups.length === 0 ? (
          <div class="empty-state">
            <p>外した画像の控えはありません</p>
          </div>
        ) : (
          <div class="kept-groups">
            {groups.map((group, index) => (
              <KeptGroup key={group.key} group={group} open={index === 0} />
            ))}
          </div>
        )}
      </section>
    </AdminLayout>,
  )
})

/*
  控えの中身。一覧の見本（<img>）と、保存（?download=1 で添付として返す）。公開の /images/* と
  同じ守りを付ける——nosniff、文書として開かれても何も走らない CSP、画像と動画の許可リストに
  無い種類は添付の application/octet-stream。写しは持たせない（認証の壁の内側）
*/
mediaRoutes.get('/media/file/:place/:name', async (c) => {
  const key = `${MEDIA_ARCHIVE_PREFIX}${c.req.param('place')}/${c.req.param('name')}`
  const parts = key.match(ARCHIVE_KEY)
  if (!parts) return c.notFound()
  const object = await c.env.MEDIA.getWithMetadata<ArchiveMeta>(key, 'arrayBuffer')
  if (!object.value) return c.notFound()
  const type = object.metadata?.contentType
  const known = isMediaType(type)
  const attach = !known || c.req.query('download') === '1'
  return new Response(object.value, {
    headers: {
      'content-type': known ? type : 'application/octet-stream',
      // 名前はこちらが付けた形（英数字と . _ -）だけなので、そのまま載せてよい
      ...(attach ? { 'content-disposition': `attachment; filename="${parts[2]}"` } : {}),
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
      'cache-control': 'private, no-store',
    },
  })
})
