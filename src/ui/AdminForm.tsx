import type { Child } from 'hono/jsx'
import { AVAILABILITY } from '../site'

/*
  管理画面のフォームの部品。どの管理画面も、この部品だけで欄と操作を組む。
*/

type FieldFeedback = { name: string; error?: string; warning?: string; hint?: string }

const describedBy = (props: FieldFeedback & { counted?: boolean }) =>
  [
    ...(['error', 'warning', 'hint'] as const).filter((kind) => props[kind]),
    ...(props.counted ? ['count'] : []),
  ]
    .map((kind) => `field-${props.name}-${kind}`)
    .join(' ') || undefined

/*
  欄の頭（ラベルと、上限のある欄の字数）。字数は初め「32 字まで」で、管理画面の補助
  （form-behavior.ts）が打つたびに「12 / 32」へ書き換える——上限をヒントの文に書いていたころは、
  あと何字かは保存して弾かれるまで分からなかった。補助が動かなくても上限は読める
*/
const FieldHead = (props: { label: string; name: string; maxlength?: number; count?: boolean }) => (
  <span class="field__head">
    <span class="field__label" id={`field-${props.name}-label`}>
      {props.label}
    </span>
    {props.count && props.maxlength ? (
      <span class="field__count" id={`field-${props.name}-count`} data-count={props.maxlength}>
        {props.maxlength} 字まで
      </span>
    ) : null}
  </span>
)

// 欄の名前はラベルだけ。修正理由とヒントは別の説明として、その欄へ結び付ける。
const Feedback = (props: FieldFeedback) => (
  <>
    {props.error ? (
      <span class="field__error" id={`field-${props.name}-error`}>
        {props.error}
      </span>
    ) : null}
    {props.warning ? (
      <span class="field__warn" id={`field-${props.name}-warning`}>
        {props.warning}
      </span>
    ) : null}
    {props.hint ? (
      <span class="field__hint" id={`field-${props.name}-hint`}>
        {props.hint}
      </span>
    ) : null}
  </>
)

export const FormKey = ({ value }: { value?: string | null }) =>
  value ? <input type="hidden" name="formKey" value={value} /> : null

export const FormVersion = ({ value }: { value: string }) => (
  <input type="hidden" name="_version" value={value} />
)

export const FormErrors = ({
  errors,
  latestHref,
}: {
  errors?: Record<string, string> | null
  latestHref?: string
}) =>
  errors && Object.keys(errors).length ? (
    <section
      class="form-errors"
      role="alert"
      aria-labelledby="form-errors-title"
      tabindex={-1}
      autofocus
    >
      <h2 id="form-errors-title">
        {errors._version ? '保存が競合しています' : '保存できませんでした'}
      </h2>
      <ul>
        {Object.entries(errors).map(([name, message]) => (
          <li key={name}>
            {name === '_version' ? (
              <span id="field-_version-error">{message}</span>
            ) : (
              <a href={`#field-${name}-error`}>{message}</a>
            )}
          </li>
        ))}
      </ul>
      {errors._version && latestHref ? (
        <a class="btn btn--ghost" href={latestHref} target="_blank" rel="noreferrer">
          最新の編集画面と比較する ↗
        </a>
      ) : null}
    </section>
  ) : null

/*
  preview は、その節の欄が出る公開ページの画面（AdminLayout の views の値）。節に触れると、
  管理画面の補助が横の完成形をその画面へ替える（admin-behavior.ts）。lines は、中を罫線の行
  （下の LineField …）で組む節
*/
export const FormSection = (props: {
  title: string
  note?: string
  preview?: string
  lines?: boolean
  children?: Child
}) => (
  <section class="form-section" data-preview-screen={props.preview}>
    <div class="form-section__head">
      <h2 class="form-section__title">{props.title}</h2>
      {props.note ? <p class="form-section__note">{props.note}</p> : null}
    </div>
    <div class={props.lines ? 'lines' : 'form-grid'}>{props.children}</div>
  </section>
)

/*
  長いフォームを部品に分ける（作品・メンバー）。FormParts は部品の名前を並べた切り替えで、
  FormPart はその中身。**切り替えるのは管理画面の補助（form-behavior.ts）**——動けば、選んだ部品だけを
  出す（タブ）。補助が動かなければ切り替えは隠れたまま（初めは hidden）で、部品は上から順に全部並ぶ
  （畳んだ欄 FormDetails は畳んだまま）。どちらでも欄は全部フォームの中にあり、保存は同じ。

  count は、その部品にいま入っているものの数（画像 5・リンク 2）。開かなくても、どこに何があるか分かる
*/
type FormPartTab = { id: string; label: string; count?: number | string | null }

export const FormParts = ({ parts, label }: { parts: FormPartTab[]; label: string }) => (
  <div class="parts" role="tablist" aria-label={label} data-parts="" hidden>
    {parts.map((part) => (
      <button
        type="button"
        role="tab"
        class="parts__tab"
        id={`tab-${part.id}`}
        data-tab={part.id}
        aria-controls={`part-${part.id}`}
        key={part.id}
      >
        {part.label}
        {part.count ? <span class="parts__count">{part.count}</span> : null}
      </button>
    ))}
  </div>
)

export const FormPart = ({ id, children }: { id: string; children?: Child }) => (
  <div class="part" id={`part-${id}`} data-part={id}>
    {children}
  </div>
)

// 畳んだ欄で保存が止まったときは、その理由が隠れないように開いて返す。
export const FormDetails = (props: {
  title: string
  note?: string
  status?: string
  defaultOpen?: boolean
  errors?: Record<string, string> | null
  fields: readonly string[]
  children?: Child
}) => (
  <details
    class="form-details"
    open={props.defaultOpen || props.fields.some((field) => Boolean(props.errors?.[field]))}
  >
    <summary class="form-details__summary">
      {props.title}
      {props.status ? <span class="form-details__status">{props.status}</span> : null}
      {props.note ? <span class="form-details__note">{props.note}</span> : null}
    </summary>
    <div class="form-grid">{props.children}</div>
  </details>
)

export const Field = (props: {
  label: string
  name: string
  value?: string | number | null
  type?: string
  inputmode?: 'url' | 'email' | 'numeric' | 'text'
  hint?: string
  error?: string
  /*
    保存は止めないが、書いた人に知らせたいこと（作品の年が並びに使われない、など）。
    エラーとは色を分ける——赤で出すと「保存できなかった」と読まれる
  */
  warning?: string
  required?: boolean
  placeholder?: string
  // 上限がある欄には付ける（Area の maxlength の注記と同じ）
  maxlength?: number
  // 上限までの字数を欄の頭に出す（FieldHead）。名前と目録の文のように、長さを見ながら書く欄だけ
  count?: boolean
  // 欄の格子の1行ぶん全部を取る（既定は半分。Area は逆で、half が半分にする）
  wide?: boolean
}) => (
  <label class={props.wide ? 'field field--wide' : 'field'}>
    <FieldHead {...props} />
    <input
      class={props.error ? 'input input--error' : 'input'}
      type={props.type ?? 'text'}
      inputmode={props.inputmode}
      name={props.name}
      aria-labelledby={`field-${props.name}-label`}
      aria-describedby={describedBy({ ...props, counted: Boolean(props.count && props.maxlength) })}
      aria-invalid={props.error ? 'true' : undefined}
      value={props.value ?? ''}
      required={props.required}
      placeholder={props.placeholder}
      maxlength={props.maxlength}
    />
    <Feedback {...props} />
  </label>
)

export const Area = (props: {
  label: string
  name: string
  value?: string | null
  hint?: string
  rows?: number
  error?: string
  // 保存は止めないが知らせたいこと（Field の warning と同じ）
  warning?: string
  /*
    上限がある欄には付ける。ブラウザ側で止まるので、長い文を打ったあとに
    保存で弾かれて直す、という往復が減る。数える単位はサーバー側（コード
    ポイント）と少し違い、絵文字は2字と数えられる——止めるのが少しだけ
    早くなるぶんには困らないので、そろえずにそのまま使う。
    保存してよいかを決めるのは、いつもサーバー側の検査のほう
  */
  required?: boolean
  maxlength?: number
  // 上限までの字数を欄の頭に出す（Field の count と同じ）
  count?: boolean
  placeholder?: string
  /*
    欄の格子の半分の幅に置く（既定は1行ぶん全部）。短い複数行の欄（大見出し）を、
    隣の1行の欄と並べるときだけ。広げると隣の欄の横が空く
  */
  half?: boolean
}) => (
  <label class={props.half ? 'field' : 'field field--wide'}>
    <FieldHead {...props} />
    <textarea
      class={props.error ? 'input input--area input--error' : 'input input--area'}
      name={props.name}
      aria-labelledby={`field-${props.name}-label`}
      aria-describedby={describedBy({ ...props, counted: Boolean(props.count && props.maxlength) })}
      aria-invalid={props.error ? 'true' : undefined}
      rows={props.rows ?? 4}
      required={props.required}
      maxlength={props.maxlength}
      placeholder={props.placeholder}
    >
      {props.value ?? ''}
    </textarea>
    <Feedback {...props} />
  </label>
)

export const Select = (props: {
  label: string
  name: string
  value?: string | number | null
  options: { value: string; label: string }[]
  hint?: string
  error?: string
}) => (
  <label class="field">
    <span class="field__label" id={`field-${props.name}-label`}>
      {props.label}
    </span>
    <select
      class={props.error ? 'input input--error' : 'input'}
      name={props.name}
      aria-labelledby={`field-${props.name}-label`}
      aria-describedby={describedBy(props)}
      aria-invalid={props.error ? 'true' : undefined}
    >
      {props.options.map((option) => (
        <option
          key={option.value}
          value={option.value}
          selected={String(props.value ?? '') === option.value}
        >
          {option.label}
        </option>
      ))}
    </select>
    <Feedback {...props} />
  </label>
)

/*
  画像の位置と大きさを合わせるダイアログ（Discord のアイコンの調整と同じ）。丸の中が表示される範囲。
  動かすのは src/ui/crop-behavior.ts で、ファイル欄の data-crop と組になる。**JavaScript が無ければ
  閉じたまま出ない**（画像は今までどおり選んで送れる）ので、中の文は JavaScript がある前提で書く。

  フォームの外に置く（ダイアログの中のボタンが、編集のフォームを送らないように）。ボタンは type=button。
  stage は指とマウスで動かす面（touch-action: none）。矢印と +/- のキーでも動かせるよう tabindex を
  持ち、独自のキー操作を持つ面なので role は application（group は fieldset に置き換えられる
  ——Biome の useSemanticElements——が、これは入力欄のまとまりではない）。使い方は aria-describedby で伝える。
*/
export const CropDialog = (props: { title: string }) => (
  <dialog class="crop" aria-labelledby="crop-title">
    <h2 class="crop__title" id="crop-title">
      {props.title}
    </h2>
    <p class="crop__help" id="crop-help">
      ドラッグで位置を、スライダーで大きさを合わせます。丸の中が表示される範囲です
    </p>
    <div
      class="crop__stage"
      tabindex={0}
      role="application"
      aria-label="画像の位置"
      aria-describedby="crop-help"
    >
      <img class="crop__image" alt="" draggable="false" />
      <span class="crop__mask" aria-hidden="true" />
    </div>
    <label class="crop__zoom">
      <span>大きさ</span>
      <input type="range" min={0} max={1000} step={1} value={0} />
    </label>
    <p class="crop__status" role="status" />
    <div class="crop__actions">
      <button type="button" class="btn btn--ghost" data-crop-cancel>
        キャンセル
      </button>
      <button type="button" class="btn btn--primary" data-crop-apply>
        適用
      </button>
    </div>
  </dialog>
)

/*
  前の URL（slug を変えたときに残る転送の行。src/db/schema.ts の item_slug_redirects /
  member_slug_redirects）。見えるようにして、転送をやめる手を持つ——転送に使っている slug は
  ほかの行が使えないので（貼られた URL が黙って別の行を指さないように）、打ち間違いで作った
  前の URL を空けるには D1 を直に消すしかなかった。フォームに出すのは、いまある転送だけ
*/
export const SlugRedirects = (props: {
  redirects: { slug: string; href: string }[]
  // 弾いたあとの描き直しで、付けた印を残す
  dropped?: readonly string[]
  // 「ほかの作品」「ほかのメンバー」
  others: string
}) =>
  props.redirects.length ? (
    <fieldset class="field field--wide fieldset">
      <legend class="field__label">前の URL（いまの URL へ転送中）</legend>
      {props.redirects.map((one) => (
        <label class="check" key={one.slug}>
          <input
            type="checkbox"
            name="dropRedirect"
            value={one.slug}
            checked={props.dropped?.includes(one.slug)}
          />
          {one.href} の転送をやめる
        </label>
      ))}
      <span class="field__hint">
        印を付けて保存すると、その URL は見つからなくなり（404）、{props.others}の URL
        に使えるようになります。貼ったリンクが残っているなら、そのままにします
      </span>
    </fieldset>
  ) : null

/*
  罫線の行（サイト設定）。左に名前、右に書く欄を置き、箱に入れず行どうしを罫線で区切る——公開ページの
  Contact の表と同じ形なので、出る姿のまま書ける。書いている行は下に墨の太い線（admin.css の .line）。
  長く書く欄（LineArea）と選ぶ欄（AvailabilityLine）は、狭い画面で名前を上に積む（.line--long）
*/
type LineProps = FieldFeedback & {
  label: string
  value?: string
  placeholder?: string
  maxlength?: number
}

const lineClass = (props: LineProps, long?: boolean) =>
  ['line', long ? 'line--long' : null, props.error ? 'line--error' : null].filter(Boolean).join(' ')

/*
  1行の欄。prefix は欄の左に薄く出す前置き（github.com/）で、打つのはその後ろだけ。読み上げには欄の
  説明として渡す。Icon は公開ページの同じ行き先の印、sub は上の行の続き（印の無いぶん名前を下げる）
*/
export const LineField = (
  props: LineProps & {
    type?: 'text' | 'email'
    inputmode?: 'url' | 'email'
    prefix?: string
    Icon?: () => Child
    sub?: boolean
  },
) => (
  <label class={lineClass(props)}>
    <span
      class={props.sub ? 'line__label line__label--sub' : 'line__label'}
      id={`field-${props.name}-label`}
    >
      {props.Icon ? <props.Icon /> : null}
      {props.label}
    </span>
    <span class="line__value">
      <span class="line__write">
        {props.prefix ? (
          <span class="line__prefix" id={`field-${props.name}-prefix`}>
            {props.prefix}
          </span>
        ) : null}
        <input
          class="line__input"
          type={props.type ?? 'text'}
          inputmode={props.inputmode}
          name={props.name}
          aria-labelledby={`field-${props.name}-label`}
          aria-describedby={
            [props.prefix ? `field-${props.name}-prefix` : null, describedBy(props)]
              .filter(Boolean)
              .join(' ') || undefined
          }
          aria-invalid={props.error ? 'true' : undefined}
          value={props.value ?? ''}
          placeholder={props.placeholder}
          maxlength={props.maxlength}
          // 行き先は1字ずつそのまま受け取る（頭を大文字にされると、別の URL になる）
          autocapitalize={props.inputmode ? 'none' : undefined}
          spellcheck={props.inputmode ? false : undefined}
        />
      </span>
      <Feedback {...props} />
    </span>
  </label>
)

// 長く書く欄。書いたぶんだけ高くなる（field-sizing。知らないブラウザでは rows の高さ）
export const LineArea = (
  props: LineProps & { rows: number; required?: boolean; count?: boolean },
) => (
  <label class={lineClass(props, true)}>
    <span class="line__label" id={`field-${props.name}-label`}>
      {props.label}
    </span>
    {props.count && props.maxlength ? (
      <span
        class="line__count field__count"
        id={`field-${props.name}-count`}
        data-count={props.maxlength}
      >
        {props.maxlength} 字まで
      </span>
    ) : null}
    <span class="line__value">
      <textarea
        class="line__input line__input--area"
        name={props.name}
        aria-labelledby={`field-${props.name}-label`}
        aria-describedby={describedBy({
          ...props,
          counted: Boolean(props.count && props.maxlength),
        })}
        aria-invalid={props.error ? 'true' : undefined}
        rows={props.rows}
        required={props.required}
        maxlength={props.maxlength}
        placeholder={props.placeholder}
      >
        {props.value ?? ''}
      </textarea>
      <Feedback {...props} />
    </span>
  </label>
)

/*
  受付（Contact の Status）。選ぶだけで、公開ページの文は状態ごとに決まっている（src/site.ts の
  AVAILABILITY）。4つを横に並べ、選んだものの文だけをすぐ下に出す——4つの文を全部並べると、どれが
  いま出ているのかを読み比べることになる。出し分けは CSS だけ（:checked。.pick）。
  「停止中」では送る欄も消えるので（src/routes/public/contact.ts）、選んだその場で言う
*/
export const AvailabilityLine = (props: { value: string; error?: string }) => (
  <fieldset
    class={props.error ? 'line line--long line--error' : 'line line--long'}
    aria-describedby={describedBy({ name: 'availability', error: props.error })}
  >
    <legend class="sr-only">受付</legend>
    <span class="line__label" aria-hidden="true">
      受付
    </span>
    <span class="line__value">
      <span class="picks">
        {Object.entries(AVAILABILITY).map(([value, state]) => (
          <Pick
            name="availability"
            value={value}
            label={state.pick}
            checked={props.value === value}
            key={value}
          >
            <span>
              <span class={`availability__dot availability__dot--${value}`} aria-hidden="true" />
              {state.text}
            </span>
            {value === 'closed' ? (
              <span class="field__hint">Contact の送る欄も消えます</span>
            ) : null}
          </Pick>
        ))}
        <Pick name="availability" value="" label="出さない" checked={props.value === ''}>
          <span class="field__hint">受付の行を出しません</span>
        </Pick>
      </span>
      <Feedback name="availability" error={props.error} />
    </span>
  </fieldset>
)

/*
  横に並べて1つ選ぶ手（ラジオ）。選んだものは目次と同じ墨の四角。children は、選んだときだけ選択肢の
  下に出す中身。form は、フォームの外に置くとき（横の完成形の頭）に結び付けるフォームの id
*/
export const Pick = (props: {
  name: string
  value: string
  label: string
  checked: boolean
  form?: string
  children?: Child
}) => (
  <label class="pick">
    <input
      class="pick__input"
      type="radio"
      name={props.name}
      value={props.value}
      checked={props.checked}
      form={props.form}
    />
    <span class="pick__text">{props.label}</span>
    {props.children ? <span class="pick__shown">{props.children}</span> : null}
  </label>
)

/*
  行を足す手（リンク・言葉の組の行）。管理画面の補助（admin-behavior.ts）が、いちばん後ろの行を
  空にして写す。補助が動くまで押せないので、初めは隠しておく（hidden。補助が外す）——
  JavaScript が無ければ、今までどおり保存して開き直すと空いた行が出る（noscript の案内）。
  rows は、同じ親の中で行を選ぶセレクタ
*/
export const AddRow = ({ rows }: { rows: string }) => (
  <>
    <button type="button" class="btn btn--ghost add-row" data-add-row={rows} hidden>
      ＋ 行を足す
    </button>
    <noscript>
      <span class="field__hint">もっと足すときは、保存してから開き直すと空いた行が出る</span>
    </noscript>
  </>
)

/*
  公開のスイッチの見た目。一覧の行（PublishSwitch）と編集画面の保存の帯（PublishToggle）で同じものを
  使う。字は「公開」と「非公開」を重ねて置き、いまの状態のほうだけを CSS が出す——長いほうの幅を
  いつも取るので、切り替えても隣の押し手が動かない。読み上げには流さない（状態は操作子が持つ）
*/
const SwitchFace = () => (
  <>
    <span class="toggle__track" aria-hidden="true">
      <span class="toggle__knob" />
    </span>
    <span class="toggle__text" aria-hidden="true">
      <span class="toggle__on">公開</span>
      <span class="toggle__off">非公開</span>
    </span>
  </>
)

// 編集画面の保存の帯のスイッチ。保存の帯の中に居るので、保存で反映されることは並びが言う
export const PublishToggle = ({ published }: { published: number }) => (
  <label class="toggle">
    <input
      type="checkbox"
      name="published"
      value="1"
      checked={published === 1}
      aria-label="公開する"
    />
    <SwitchFace />
  </label>
)

/*
  一覧の行のスイッチ（作品・メンバー）。押すとその場で切り替わる——編集フォームも保存も
  通らない。状態の札と「非公開にする」のボタンを並べていたころは、札のほうが押せるように見え、
  札とボタンで高さも違った。1つにまとめ、大きさは隣の押し手（.icon-btn）と同じにする。

  中身は1つの送信ボタンのフォーム（POST …/publish → 303 でその行へ）。管理画面の補助
  （form-behavior.ts）が動けば、画面を移らずに送ってその行だけを描き直す
*/
export const PublishSwitch = (props: { action: string; name: string; published: number }) => (
  <form class="row__publish" method="post" action={props.action}>
    <input type="hidden" name="published" value={props.published ? '' : '1'} />
    <button
      class="icon-btn icon-btn--wide toggle"
      type="submit"
      role="switch"
      aria-checked={props.published ? 'true' : 'false'}
      aria-label={`${props.name} の公開`}
    >
      <SwitchFace />
    </button>
  </form>
)

/*
  保存の帯の押す手。並びは「保存前にプレビュー」→「保存」（保存がいちばん右）だが、HTML の順は
  保存が先——Enter による送信は最初の submit へ進むので、保存を先に置いて CSS の order で右へ送る。

  帯に置くのはこの2つだけ。キャンセルは持たない（やめる手は頭の「← 作品」。帯に並べると狭い画面で
  2段になり、入力欄を隠す）。削除も置かない（DeleteLink をフォームの足元に置く。保存の隣にあると
  押し間違える）。

  state は、保存していない変更があるかを帯の左で言う（admin-behavior.ts が書き替える。補助が動くまで
  hidden）。そのときプレビューの手は「プレビュー」と短く言い、完成形が横に見えている幅では畳む
  （admin.css の [data-live]。同じものを2つの手で見せない）
*/
export const FormActions = ({
  previewAction,
  state,
}: {
  previewAction?: string
  state?: boolean
}) => (
  <div class={state ? 'form-actions form-actions--state' : 'form-actions'}>
    {state ? (
      <p class="form-actions__state" role="status" data-state="" hidden>
        未保存の変更はありません
      </p>
    ) : null}
    <button class="btn btn--primary" type="submit">
      保存
    </button>
    {previewAction ? (
      <button
        class="btn btn--ghost"
        type="submit"
        formaction={previewAction}
        formtarget="_blank"
        formnovalidate
      >
        {state ? 'プレビュー' : '保存前にプレビュー'}
      </button>
    ) : null}
  </div>
)

/*
  一覧をさがす欄（作品の一覧）。打った語を含む行だけを残す——動かすのは管理画面の補助
  （form-behavior.ts の data-filter）。サーバーへは送らない（フォームではない）ので、補助が動くまで
  隠しておく（hidden。補助が外す）。rows は残す・隠す行を選ぶセレクタ
*/
export const ListSearch = ({ label, rows }: { label: string; rows: string }) => (
  <div class="list-search" data-filter={rows} hidden>
    <input class="input" type="search" aria-label={label} placeholder={label} />
    <p class="list-search__none" role="status" data-filter-none="" hidden>
      あてはまる行がありません
    </p>
  </div>
)

// 削除の確認画面への入口（編集フォームのいちばん後ろの部品の足元に置く）
export const DeleteLink = ({ href, label }: { href: string; label: string }) => (
  <a class="btn btn--link btn--danger delete-link" href={href}>
    {label}
  </a>
)

export const Confirm = (props: {
  title: string
  detail: string
  action: string
  cancelHref: string
  // ボタンの文言。既定は「削除する」
  verb?: string
  children?: Child
}) => (
  <div class="confirm">
    <h1>{props.title}</h1>
    <p>{props.detail}</p>
    {props.children}
    <form method="post" action={props.action} class="confirm__actions">
      <a class="btn btn--ghost" href={props.cancelHref}>
        キャンセル
      </a>
      <button class="btn btn--danger" type="submit">
        {props.verb ?? '削除する'}
      </button>
    </form>
  </div>
)
