import type { Child } from 'hono/jsx'
import type { LogoName, Picture } from '../lib/figure'

/*
  個人ページの About の塊の上に載る絵（src/lib/figure.ts の Picture）。文を読む前に、何の話かを
  見せる。字と線と墨の面だけで組み、色は currentColor と app.css の段を継ぐ。

  図の中の字は SVG に入れず HTML で置く——SVG の中の字は絵と一緒に縮み、電話の2列では和文の
  最小（--fs-meta）を割った。SVG は字を持たない形（ロゴ・紙・人）だけ。

  枠は1つの絵として名前を持つ（role="img"）。中の箱と矢印を1つずつ読み上げさせない。

  画面に入ると1回だけ動く（始めるのは補助の PICTURES_INIT、動きは app.css の [data-motion]）。
  ここが描くのは動き終わった姿で、補助が動かなければこのまま読める。
*/

// 打つように出る字。出る段の数（字の数）を渡す
const Said = ({ children }: { children: string }) => (
  <span class="picture__said" style={`--n:${[...children].length}`}>
    {children}
  </span>
)

/*
  技術のロゴ。1色で描くので、形はそのままに色だけを墨に替える。
    C#    Devicon（MIT License, Copyright (c) 2015 konpa）
    .NET  Simple Icons（CC0 1.0）
*/
const LOGOS: Record<LogoName, { viewBox: string; stroke: number; path: string }> = {
  'C#': {
    // 縁をなぞる動きの線の太さ（viewBox の単位）。どちらも画面では 1px ほど
    stroke: 2,
    viewBox: '9 0 110 128',
    path: 'M117.5 33.5l.3-.2c-.6-1.1-1.5-2.1-2.4-2.6L67.1 2.9c-.8-.5-1.9-.7-3.1-.7-1.2 0-2.3.3-3.1.7l-48 27.9c-1.7 1-2.9 3.5-2.9 5.4v55.7c0 1.1.2 2.3.9 3.4l-.2.1c.5.8 1.2 1.5 1.9 1.9l48.2 27.9c.8.5 1.9.7 3.1.7 1.2 0 2.3-.3 3.1-.7l48-27.9c1.7-1 2.9-3.5 2.9-5.4V36.1c.1-.8 0-1.7-.4-2.6zm-53.5 70c-21.8 0-39.5-17.7-39.5-39.5S42.2 24.5 64 24.5c14.7 0 27.5 8.1 34.3 20l-13 7.5C81.1 44.5 73.1 39.5 64 39.5c-13.5 0-24.5 11-24.5 24.5s11 24.5 24.5 24.5c9.1 0 17.1-5 21.3-12.4l12.9 7.6c-6.8 11.8-19.6 19.8-34.2 19.8zM115 62h-3.2l-.9 4h4.1v5h-5l-1.2 6h-4.9l1.2-6h-3.8l-1.2 6h-4.8l1.2-6H94v-5h3.5l.9-4H94v-5h5.3l1.2-6h4.9l-1.2 6h3.8l1.2-6h4.8l-1.2 6h2.2v5zm-12.7 4h3.8l.9-4h-3.8z',
  },
  '.NET': {
    stroke: 0.3,
    viewBox: '0 7 24 10',
    path: 'M24 8.77h-2.468v7.565h-1.425V8.77h-2.462V7.53H24zm-6.852 7.565h-4.821V7.53h4.63v1.24h-3.205v2.494h2.953v1.234h-2.953v2.604h3.396zm-6.708 0H8.882L4.78 9.863a2.896 2.896 0 0 1-.258-.51h-.036c.032.189.048.592.048 1.21v5.772H3.157V7.53h1.659l3.965 6.32c.167.261.275.442.323.54h.024c-.04-.233-.06-.629-.06-1.185V7.529h1.372zm-8.703-.693a.868.829 0 0 1-.869.829.868.829 0 0 1-.868-.83.868.829 0 0 1 .868-.828.868.829 0 0 1 .869.829Z',
  },
}

const Shape = ({
  class: name,
  viewBox,
  children,
}: {
  class: string
  viewBox: string
  children: Child
}) => (
  <svg class={name} viewBox={viewBox} aria-hidden="true" focusable="false">
    {children}
  </svg>
)

const Frame = ({ kind, label, children }: { kind: string; label: string; children: Child }) => (
  <div class="picture" role="img" aria-label={label}>
    <div class={`picture__${kind}`}>{children}</div>
  </div>
)

// 重ねた紙。手前の1枚にだけ行を引く
const SHEETS = [
  [13, 1],
  [7, 7],
  [1, 13],
] as const
const Papers = () => (
  <Shape class="picture__papers" viewBox="0 0 50 60">
    {SHEETS.map(([x, y]) => (
      <rect key={x} class="picture__sheet" x={x} y={y} width="36" height="46" />
    ))}
    <path class="picture__line" d="M8 24H30M8 31H27M8 38H30M8 45H21" />
  </Shape>
)

// 人は正円の頭と半円の肩。客席は2列とも線だけ——墨は話す人の1人にとっておく
const person = (x: number, y: number, r: number) => ({
  head: { cx: x, cy: y, r },
  body: `M${x - r * 1.8} ${y + r * 3.1}a${r * 1.8} ${r * 1.8} 0 0 1 ${r * 3.6} 0z`,
})
const SEATS = [
  ...Array.from({ length: 8 }, (_, i) => person(14 + i * 24, 6.5, 5.5)),
  ...Array.from({ length: 7 }, (_, i) => person(26 + i * 24, 18, 5.5)),
]
const Speaker = () => (
  <Shape class="picture__speaker" viewBox="0 0 24 42">
    <circle cx="12" cy="7" r="7" />
    <path d="M1 42V28a11 11 0 0 1 22 0V42z" />
  </Shape>
)
const Audience = () => (
  <Shape class="picture__audience" viewBox="0 0 196 36">
    {SEATS.map((seat) => (
      <g key={seat.body} class="picture__seat">
        <path d={seat.body} />
        <circle {...seat.head} />
      </g>
    ))}
  </Shape>
)

/*
  作ったアプリの画面。Mac はメニューバーから開く音量のミキサー、iPhone はひとことを送る記録。
  本物の画面の写真は載せない——1枚だけ色と余白が違い、ほかの絵とそろわなかった
*/
const SLIDERS = [
  [16, 58],
  [25, 66],
  [34, 52],
] as const
const Mac = () => (
  <Shape class="picture__mac" viewBox="0 0 90 54">
    <rect class="picture__sheet" x="8.5" y=".5" width="73" height="47" />
    <path class="picture__line" d="M9 7H81" />
    <path d="M40 7H75V42H40zM0 48H90V53H0z" />
    {SLIDERS.map(([y, x]) => (
      <g key={y} class="picture__slider">
        <path d={`M45 ${y}H70`} />
        {/* つまみは左の端（45）から、いまの位置まで動く */}
        <circle cx={x} cy={y} r="2.5" style={`--from:${45 - x}px`} />
      </g>
    ))}
  </Shape>
)
const Phone = () => (
  <Shape class="picture__phone" viewBox="0 0 30 60">
    <rect class="picture__sheet" x=".5" y=".5" width="29" height="59" />
    <path d="M11 4H19V6H11z" />
    <path class="picture__msg" d="M11 12H25V19H11z" />
    <path class="picture__msg picture__line" d="M5 24H18M5 28H14" />
    <path class="picture__msg" d="M14 34H25V41H14z" />
    <path class="picture__msg picture__line" d="M5 46H18M5 50H12" />
  </Shape>
)

export const PictureFrame = ({ picture }: { picture: Picture }) => {
  switch (picture.kind) {
    case 'logos':
      return (
        <Frame kind="logos" label={`${picture.names.join(' と ')} のロゴ`}>
          {picture.names.map((name) => (
            <Shape key={name} class="picture__logo" viewBox={LOGOS[name].viewBox}>
              <path d={LOGOS[name].path} pathLength="1" stroke-width={LOGOS[name].stroke} />
            </Shape>
          ))}
        </Frame>
      )
    case 'cells': {
      const { whole, part } = picture
      /*
        量は行に分ける。1つのマス目の一部だけを塗ると、「40 のうち 4 まで進んだ」という
        進み具合に見えた
      */
      return (
        <Frame
          kind="cells"
          label={[whole, part].map((row) => `${row.label}${row.amount}${row.unit}`).join('、')}
        >
          {[whole, part].map((row) => (
            <span key={row.label} class="picture__amount">
              <span>
                {row.label}
                <br />
                <span class="picture__count">
                  <span>{row.amount}</span>
                  {row.unit}
                </span>
              </span>
              <span class={row === part ? 'picture__grid picture__grid--on' : 'picture__grid'}>
                {Array.from({ length: row.amount }, (_, cell) => (
                  <i key={cell} />
                ))}
              </span>
            </span>
          ))}
        </Frame>
      )
    }
    case 'flow': {
      const { steps, back } = picture
      const [first, second, third] = steps
      return (
        <Frame
          kind="flow"
          label={`${steps.join('、')}の流れ${back ? `。${back} なら${second}へ戻る` : ''}`}
        >
          <span class="picture__box">{first}</span>
          <span class="picture__turn" />
          <span class="picture__box">{second}</span>
          <span class="picture__turn" />
          <span class="picture__box picture__box--ink">{third}</span>
          {back ? <span class="picture__back">{back}</span> : null}
        </Frame>
      )
    }
    case 'answer':
      return (
        <Frame
          kind="answer"
          label={`${picture.question}に、${picture.source}をもとに${picture.answer}`}
        >
          <Papers />
          <span class="picture__box picture__box--ask">
            <Said>{picture.question}</Said>
          </span>
          <span class="picture__arrow" />
          <span class="picture__box picture__box--ink picture__box--reply">
            <Said>{picture.answer}</Said>
          </span>
          <span class="picture__source">{picture.source}</span>
        </Frame>
      )
    case 'talk':
      return (
        <Frame
          kind="talk"
          label={`「${picture.topic}」の発表${picture.crowd ? `。${picture.crowd}` : ''}`}
        >
          <Speaker />
          <span class="picture__box">
            <Said>{picture.topic}</Said>
          </span>
          <Audience />
          {picture.crowd ? <span class="picture__crowd">{picture.crowd}</span> : null}
        </Frame>
      )
    case 'apps':
      return (
        <Frame kind="apps" label="Mac と iPhone のアプリの画面">
          <Mac />
          <Phone />
        </Frame>
      )
  }
}
