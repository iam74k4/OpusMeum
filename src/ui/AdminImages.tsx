import { IMAGE_ACCEPT, isVideoUrl, SHOT_ACCEPT } from '../lib/image'
import { Feedback, lineClass } from './AdminForm'

/*
  画像を扱う行（作品の画像の並びとアイコン・メンバーの顔）。動かすのは管理画面の補助
  （shots-behavior.ts）で、動かなくても、選ぶ・外す・並び順の数を書く、は使える。
*/

/*
  替える手（ファイルの欄）。ブラウザ標準の「ファイルを選択」は見せずに残し、字の手（.swap）を押すと
  開く。選んだ絵は、補助がその場で data-figure の中へ出す（保存の前に見える）
*/
const Swap = (props: {
  name: string
  accept: string
  label: string
  // 読み上げの名前（同じ「替える」が並ぶので、どの画像かを言う）
  of: string
  error?: string
  crop?: boolean
}) => (
  <label class="swap">
    <span class="swap__text">{props.label}</span>
    <input
      class="swap__input"
      type="file"
      name={props.name}
      accept={props.accept}
      aria-label={`${props.of}を${props.label}`}
      aria-describedby={props.error ? `field-${props.name}-error` : undefined}
      aria-invalid={props.error ? 'true' : undefined}
      data-swap=""
      data-crop={props.crop ? '' : undefined}
    />
  </label>
)

/*
  外す手。印を付けて保存すると外れる。付いているあいだは「戻す」と出て、絵と説明が薄くなる
  （admin.css の :checked と :has）——その場で消すと、押し間違えたときに戻せない
*/
const Drop = (props: { name: string; checked: boolean; of: string }) => (
  <label class="drop">
    <input
      class="drop__input"
      type="checkbox"
      name={props.name}
      value="1"
      checked={props.checked}
      aria-label={`${props.of}を外す`}
      data-drop=""
    />
    <span class="drop__off" aria-hidden="true">
      外す
    </span>
    <span class="drop__on" aria-hidden="true">
      戻す
    </span>
  </label>
)

/*
  1枚だけの画像の行（作品のアイコン・メンバーの顔）。小さな絵と「替える」「外す」。cropCurrent は、いまの
  画像の位置と大きさを合わせ直す手（crop-behavior.ts。JavaScript が動くまで隠す）
*/
export const LineImage = (props: {
  label: string
  name: string
  src: string | null
  remove: { name: string; checked: boolean }
  hint?: string
  error?: string
  crop?: boolean
}) => (
  <div class={lineClass(props)} data-picture="">
    <span class="line__label">{props.label}</span>
    <span class="line__value">
      <span class="portrait">
        <span
          class={props.crop ? 'portrait__figure portrait__figure--face' : 'portrait__figure'}
          data-figure=""
        >
          {props.src ? <img src={props.src} alt="" width="40" height="40" /> : null}
        </span>
        <Swap
          name={props.name}
          accept={IMAGE_ACCEPT}
          label={props.src ? '替える' : '選ぶ'}
          of={props.label}
          error={props.error}
          crop={props.crop}
        />
        {props.src && props.crop ? (
          <button type="button" class="swap" data-crop-current={props.src} hidden>
            <span class="swap__text">位置を直す</span>
          </button>
        ) : null}
        {props.src ? <Drop {...props.remove} of={props.label} /> : null}
      </span>
      <Feedback name={props.name} error={props.error} hint={props.hint} />
    </span>
  </div>
)

// 画像の並びの1行。key は 'main'（先頭の画像の列）・item_shots の id・足す欄（new）
export type ImageRow = {
  key: 'main' | 'new' | number
  url: string | null
  alt: string
  order: string
  remove: boolean
}

const fieldsOf = (key: ImageRow['key']) =>
  key === 'main'
    ? { file: 'image', alt: 'imageAlt', order: 'imageOrder', remove: 'removeImage' }
    : key === 'new'
      ? { file: 'newShot', alt: 'newShotAlt', order: 'newShotOrder', remove: null }
      : {
          file: `shotFile-${key}`,
          alt: `shotAlt-${key}`,
          order: `shotOrder-${key}`,
          remove: `shotRemove-${key}`,
        }

const LEAD_NOTE = '1 · 共有カードにも使います'

/*
  1枚の行。左に絵、真ん中に番号と説明（代替テキスト。全文が見えるように折り返す欄）、右に ↑↓ と
  「替える」「外す」。並び順の数の欄は、補助が動けば隠れて ↑↓ が書く
*/
const Shot = (props: {
  row: ImageRow
  // 何枚目か（外す行は数えない。null は、外す行と、足す行の型）
  place: number | null
  invalid: boolean
  blank?: boolean
}) => {
  const { row, place } = props
  const names = fieldsOf(row.key)
  const video = row.url !== null && isVideoUrl(row.url)
  const of = place ? `${place} 枚目` : props.blank ? '足す画像' : 'この画像'
  return (
    <li
      class="image-row"
      data-shot=""
      data-new={row.key === 'new' ? '' : undefined}
      data-blank={props.blank ? '' : undefined}
      data-video={video ? '' : undefined}
    >
      <span class="image-row__figure" data-figure="">
        {row.url === null ? null : video ? (
          // 動画の見本は最初の絵だけ（#t=0.1。見本なので操作の手は出さない）
          <video src={`${row.url}#t=0.1`} muted playsinline preload="metadata" aria-label="動画" />
        ) : (
          // 何が写っているかは隣の欄が言うので、ここでは名前を持たせない
          <img src={row.url} alt="" loading="lazy" />
        )}
      </span>
      <span class="image-row__text">
        <span class="image-row__no" data-no="">
          {place === null ? '' : place === 1 && !video ? LEAD_NOTE : place}
        </span>
        <textarea
          class="line__input line__input--area"
          name={names.alt}
          rows={2}
          placeholder="何が写っているかを1文で"
          aria-label={`${of}の説明`}
          aria-invalid={props.invalid ? 'true' : undefined}
          data-alt=""
        >
          {row.alt}
        </textarea>
      </span>
      <span class="image-row__tools">
        <label class="image-row__order">
          並び順
          <input
            class="line__input"
            type="text"
            inputmode="numeric"
            name={names.order}
            value={row.order}
            aria-label={`${of}の並び順`}
            data-order=""
          />
        </label>
        <button type="button" class="step" data-step="-1" hidden>
          ↑
        </button>
        <button type="button" class="step" data-step="1" hidden>
          ↓
        </button>
        <Swap
          name={names.file}
          // 先頭の画像は共有カードにも使うので、動かない画像だけ
          accept={row.key === 'main' ? IMAGE_ACCEPT : SHOT_ACCEPT}
          label={row.url === null ? '選ぶ' : '替える'}
          of={of}
        />
        {names.remove ? (
          <Drop name={names.remove} checked={row.remove} of={of} />
        ) : (
          <button type="button" class="swap" data-cut="" hidden>
            <span class="swap__text">外す</span>
          </button>
        )}
      </span>
    </li>
  )
}

// 並びの下に理由を出す欄（item-images.ts の errors と、公開の関門 publishErrors の images）
const IMAGE_ERRORS = ['image', 'newShot', 'shotOrder', 'images'] as const
export const IMAGE_ERROR_FIELDS: readonly string[] = IMAGE_ERRORS

/*
  作品の画像の並び。1枚目が一覧・入口・共有カードにも使う画像で、順番だけで決まる（item-images.ts）。
  足す手は、補助が動けば「＋ 画像・動画を足す」（まとめて選べて、選んだ数だけ行が増える）。動かなければ
  並びの最後の空いた行（data-blank）に1枚ずつ選ぶ。補助は同じ行を型にして写す
*/
export const ImageRows = (props: {
  rows: ImageRow[]
  max: number
  // 1枚の大きさの上限（補助が選んだその場で言う。決めるのは保存の側 images.ts の pickFile）
  limits: { image: number; gif: number; video: number }
  limitNote: string
  errors?: Record<string, string>
}) => {
  let place = 0
  const wanting = Boolean(props.errors?.images)
  return (
    <div class="images-edit" data-shots="" data-max={props.max} data-lead={LEAD_NOTE}>
      <ol class="images-edit__rows" data-rows="">
        {props.rows.map((row) => {
          if (!row.remove) place += 1
          return (
            <Shot
              key={`${row.key}-${place}`}
              row={row}
              place={row.remove ? null : place}
              invalid={wanting && !row.remove && !row.alt}
            />
          )
        })}
        <Shot
          row={{ key: 'new', url: null, alt: '', order: '', remove: false }}
          place={null}
          invalid={false}
          blank
        />
      </ol>
      {IMAGE_ERRORS.map((name) =>
        props.errors?.[name] ? (
          <span class="field__error" id={`field-${name}-error`} key={name}>
            {props.errors[name]}
          </span>
        ) : null,
      )}
      <div class="images-edit__add" data-add="" hidden>
        <label class="btn btn--ghost">
          ＋ 画像・動画を足す
          <input
            class="swap__input"
            type="file"
            multiple
            accept={SHOT_ACCEPT}
            data-pick=""
            data-image-max={props.limits.image}
            data-gif-max={props.limits.gif}
            data-video-max={props.limits.video}
          />
        </label>
        <span class="field__hint">まとめて選べます</span>
      </div>
      <p class="field__error" role="status" data-refused="" />
      <span class="field__hint">{props.limitNote}</span>
    </div>
  )
}
