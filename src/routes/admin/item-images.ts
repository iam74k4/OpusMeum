import { eq, type SQL, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import type { Db } from '../../db/queries'
import * as schema from '../../db/schema'
import { bool, chunk, int, str } from '../../lib/format'
import { isVideoUrl } from '../../lib/image'
import { type PickedImage, pickFile, pickImage, putImage, removeImage } from './images'

/*
  作品の画像の並び。フォームでは1本の並び（ItemForm の画像の部品）で、置き場は2つに分かれている
  ——**先頭の画像が items.image_url（メインの画像。一覧の見本・入口・共有カードにも使う）、残りが
  item_shots**。どちらに入るかは順番だけで決まるので、フォームでは選ばせない。前は「メインの画像」と
  「スクリーンショット」が別の欄で、2枚目を先頭へ移すには両方を選び直すしかなかった。

  フォームの欄（行ごと）:
    いまの先頭          image（替えるファイル）・imageAlt・imageOrder・removeImage
    いまあるほかの画像  shotFile-<id>・shotAlt-<id>・shotOrder-<id>・shotRemove-<id>
    足す画像            newShot・newShotAlt・newShotOrder（同じ名前が並んだ順に1組）

  欄の無い画像はいまのまま残す（追加のフォームの2度目の送信は、1度目が作った画像を知らない）。
  並び順の数は、JavaScript の補助（src/ui/shots-behavior.ts）が動いていれば ↑↓ が書き、無ければ
  人が書く。全角の数字も読み、読めなければ何枚目かを言って止める。
*/

// 1つの作品に置ける枚数（先頭も数える）。作品のページのショーケースに並べる枚数として
export const MAX_IMAGES = 9

// 弾いたときに「まだ保存していません」と言う、ファイルの欄（imageNotKept）
export const imageFields = (form: FormData) => [
  'image',
  'icon',
  'newShot',
  ...[...form.keys()].filter((key) => key.startsWith('shotFile-')),
]

type Row = {
  // いまある item_shots の行（先頭の画像と足す画像には無い）
  shot: schema.ItemShot | null
  url: string | null
  width: number | null
  height: number | null
  // 新しく選んだファイル（替える・足す）
  image: PickedImage | null
  // 容量の上限で止めたとき、理由を付ける欄
  field: string
  alt: string
  order: number
  unreadable: boolean
  remove: boolean
  problem: string | null
}

const isVideo = (row: Row) =>
  row.image ? row.image.type.startsWith('video/') : isVideoUrl(row.url ?? '')

type Current = Pick<schema.Item, 'imageUrl' | 'imageAlt' | 'imageWidth' | 'imageHeight'>

export async function readItemImages(
  form: FormData,
  current: Current | null,
  shots: schema.ItemShot[],
  // 追加のフォームの2度目の送信（saveItem の again）
  again = false,
) {
  const orderIn = (value: File | string | null | undefined, fallback: number) => {
    const text = str(value ?? null)
    const read = text ? int(text) : fallback
    return { order: read ?? fallback, unreadable: read === null }
  }

  const rows: Row[] = []
  const main = await pickImage(form, 'image')
  if (current?.imageUrl || main.image || main.error) {
    const alt = form.get('imageAlt')
    rows.push({
      shot: null,
      url: current?.imageUrl ?? null,
      width: current?.imageWidth ?? null,
      height: current?.imageHeight ?? null,
      image: main.image,
      field: 'image',
      alt: alt === null ? (current?.imageAlt ?? '') : str(alt),
      ...orderIn(form.get('imageOrder'), Number.NEGATIVE_INFINITY),
      // 選んだうえで外すにも印を付けたら、選んだほうを採る（ファイルを選ぶ手間のほうが強い意思表示）
      remove: !main.image && bool(form.get('removeImage')) === 1,
      problem: main.error ?? null,
    })
  }
  for (const shot of shots) {
    const picked = await pickFile(form.get(`shotFile-${shot.id}`), true)
    const alt = form.get(`shotAlt-${shot.id}`)
    rows.push({
      shot,
      url: shot.url,
      width: shot.width,
      height: shot.height,
      image: picked.image,
      field: 'newShot',
      alt: alt === null ? shot.alt : str(alt),
      ...orderIn(form.get(`shotOrder-${shot.id}`), shot.sortOrder),
      remove: !picked.image && bool(form.get(`shotRemove-${shot.id}`)) === 1,
      problem: picked.error ?? null,
    })
  }
  /*
    2度目の送信では、行がもう画像を持っていれば、選んだ画像は足さない——1度目が作った画像を
    重ねないため。入れ替えもしない（追加のフォームは「戻る」で開き直せるので、1度目のあとに編集画面で
    足した画像まで消してしまう）
  */
  if (!(again && (current?.imageUrl || shots.length))) {
    const files = form.getAll('newShot')
    const alts = form.getAll('newShotAlt').map((value) => str(value))
    const orders = form.getAll('newShotOrder')
    for (let index = 0; index < Math.max(files.length, alts.length); index += 1) {
      const picked = await pickFile(files[index] ?? null, true)
      const alt = alts[index] ?? ''
      // 何も書いていない欄は無いのと同じ。説明だけの欄は止める（黙って捨てると、書いた字が消えたのに
      // 「保存しました」と出る。弾いたあとの描き直しでファイルの欄は空に戻る）
      if (!picked.image && !picked.error && !alt) continue
      rows.push({
        shot: null,
        url: null,
        width: null,
        height: null,
        image: picked.image,
        field: 'newShot',
        alt,
        ...orderIn(orders[index], Number.POSITIVE_INFINITY),
        remove: false,
        problem:
          picked.error ?? (picked.image ? null : '画像を選んでください（説明だけがあります）'),
      })
    }
  }

  const kept = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => !row.remove)
    // 同じ数（無限大どうしも）は、いまの並びのまま
    .sort((a, b) => (a.row.order === b.row.order ? a.index - b.index : a.row.order - b.row.order))
    .map(({ row }) => row)
  /*
    先頭は動かない画像だけ（共有カードと一覧の見本に動画は使えない）。動画が先に来ていたら、いちばん
    前の画像を先頭へ出す。画像が1枚も無ければ先頭は無しで、動画だけが並ぶ
  */
  const lead = kept.find((row) => !isVideo(row)) ?? null
  const rest = kept.filter((row) => row !== lead)
  const line = lead ? [lead, ...rest] : rest
  const nameOf = (row: Row) => `${line.indexOf(row) + 1} 枚目`

  const unreadable = line.filter((row) => row.unreadable).map((row) => line.indexOf(row) + 1)
  const problems = (field: string) =>
    line.filter((row) => row.field === field && row.problem).map((row) => ({ row, field }))
  const errors: Record<string, string> = {}
  for (const { row } of problems('image')) errors.image = row.problem ?? ''
  const others = problems('newShot').map(({ row }) => `${nameOf(row)}: ${row.problem}`)
  if (line.length > MAX_IMAGES) {
    others.push(
      `画像は ${MAX_IMAGES} 枚までです（いま ${line.length} 枚）。外してから足してください`,
    )
  }
  if (others.length) errors.newShot = others.join('。')
  if (unreadable.length) {
    errors.shotOrder = `並び順は数字で書いてください（${unreadable.join('・')} 枚目）`
  }

  return {
    lead,
    rest,
    errors: Object.keys(errors).length ? errors : null,
    // 公開の関門に渡す、残る画像の説明と呼び名（フォームの番号と同じ）
    named: line.map((row) => ({ alt: row.alt, name: nameOf(row) })),
    // 新しく置くファイル（容量の検査と、KV に置く順）
    picks: line.flatMap((row) => (row.image ? [{ row, image: row.image, field: row.field }] : [])),
    // いま保存されている URL（保存のあと、使わなくなったものを控えへ移す）
    before: [current?.imageUrl ?? null, ...shots.map((shot) => shot.url)],
    dropped: rows.filter((row) => row.shot && (row.remove || row === lead)),
  }
}

export type ItemImages = Awaited<ReturnType<typeof readItemImages>>

/*
  KV に置く（putImage）。置いた URL は行に入れて返す。何枚か置いたあとで落ちたら、置いた分を消してから
  投げ直す——どの行からも指されない画像を KV に残さない（commitWithImage と同じ約束）
*/
export async function placeItemImages(
  kv: KVNamespace,
  images: ItemImages,
  icon: PickedImage | null,
  name: string,
) {
  const placed: string[] = []
  const place = async (image: PickedImage, as: string) => {
    const url = await putImage(kv, image, 'items', as)
    placed.push(url)
    return url
  }
  try {
    const iconUrl = icon ? await place(icon, `${name}-icon`) : null
    for (const { row, image } of images.picks) {
      row.url = await place(image, name)
      row.width = image.width ?? null
      row.height = image.height ?? null
    }
    return { iconUrl, placed }
  } catch (error) {
    for (const url of placed) await removeImage(kv, url).catch((cleanup) => console.error(cleanup))
    throw error
  }
}

// 先頭の画像の列（items の image_*）
export const leadColumns = ({ lead }: Pick<ItemImages, 'lead'>) => ({
  imageUrl: lead?.url ?? null,
  imageAlt: lead?.alt ?? '',
  imageWidth: lead?.width ?? null,
  imageHeight: lead?.height ?? null,
})

// 保存のあとに使わなくなった URL（外した・替えた画像）
export const unusedImages = ({ lead, rest, before }: ItemImages) => {
  const used = new Set([lead, ...rest].map((row) => row?.url))
  return before.filter((url) => url && !used.has(url))
}

/*
  ほかの画像の書き込み（作品の保存と同じ batch に入れる）。外す行と先頭へ移った行を消し、残る行は
  変わった列だけ書き、足す画像と先頭から下がった画像を入れる。並び順は 10 刻みに振り直す。
  新しく作る作品では、親を slug で引く（items.tsx の childWrites と同じ）
*/
export function shotWrites(
  database: Db,
  owner: number | string,
  { rest, dropped }: ItemImages,
): BatchItem<'sqlite'>[] {
  const itemId: number | SQL =
    typeof owner === 'number'
      ? owner
      : sql`(select ${schema.items.id} from ${schema.items} where ${schema.items.slug} = ${owner})`
  const values = (row: Row, index: number) => ({
    url: row.url ?? '',
    alt: row.alt,
    width: row.width,
    height: row.height,
    sortOrder: 10 * (index + 1),
  })
  const places = rest.map((row, index) => ({ shot: row.shot, next: values(row, index) }))
  const same = (shot: schema.ItemShot, next: ReturnType<typeof values>) =>
    shot.url === next.url && shot.alt === next.alt && shot.sortOrder === next.sortOrder
  return [
    ...dropped.flatMap(({ shot }) =>
      shot ? [database.delete(schema.itemShots).where(eq(schema.itemShots.id, shot.id))] : [],
    ),
    ...places.flatMap(({ shot, next }) =>
      shot && !same(shot, next)
        ? [database.update(schema.itemShots).set(next).where(eq(schema.itemShots.id, shot.id))]
        : [],
    ),
    // 1行の束縛変数は item_id か親を引く slug と上の5つ。1文に 100 個まで（items.tsx の D1_MAX_VARIABLES）
    ...chunk(
      places.filter(({ shot }) => !shot).map(({ next }) => ({ itemId, ...next })),
      MAX_IMAGES,
    ).map((added) => database.insert(schema.itemShots).values(added)),
  ]
}
