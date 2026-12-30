/*
  OpusMeum のロゴ（ここが正）。ページのロゴは src/ui/icons.tsx の Wordmark がここから直に
  SVG を描く。素材のファイル（public/assets の opusmeum-wordmark.svg・favicon.svg と、
  favicon・iPhone のホーム画面・共有カードの PNG）は scripts/logo/export.mjs がここから書き出す。

  ロゴは「字で組む OPUS・MEUM」。Opus と Meum の2語のあいだに、正円の点を1つ置く。左右の語は
  同じ幅で、点はロゴのちょうど真ん中に来る。字を記号に替えない（O を ◎ にすると、小さく出した
  ときに選ぶボタンと「PUSMEUM」に見えた）。上の帯・ログイン・読み込みの幕・共有カード・素材の
  どれもこの1つの形で、大きさで形を変えない。

  字の形（線の太さ・曲がり・丸い字のはみ出し）は src/ui/letters.ts が正で、英字の
  見出しの書体 OpusMeum Display と同じ字を描く。ここが決めるのは並べ方（字間と点）と、印・
  共有カード・素材の色。JSX を持たない（scripts から読むため）。
*/

import { LETTERS, LEVEL, tall } from './letters'

const round = (value: number) => Math.round(value * 1000) / 1000

// 線の太さ（見出しの書体 OpusMeum Display の 500 と同じ）
const STROKE = 2.6

/*
  字の置き場（字の外形の左端の x）と、点（正円）。字の形は letters.ts が正で、ここが決めるのは
  並べ方——字間は組み合わせごとに目でそろえる（丸い O・S の脇は詰め、縦の線どうしは広く取る）。
  点の大きさは P の穴の高さと同じで、語と点のあいだは左右とも 9
*/
type Placed = readonly (readonly [keyof typeof LETTERS, number])[]
const OPUS: Placed = [
  ['O', 0],
  ['P', 27.4],
  ['U', 47.6],
  ['S', 69.2],
]
const DOT = { x: 96, y: -10, radius: 3.5 }
const MEUM: Placed = [
  ['M', 108.5],
  ['E', 133.5],
  ['U', 152],
  ['M', 174.8],
]

// 字の箱（上の帯・ログイン画面のワードマークは、この箱の高さで置く）。点が真ん中なので幅はその2倍
const BOX = { top: -20.31, bottom: 0.31, width: DOT.x * 2 }

// 語の外形の左右の端
const edges = (word: Placed) => {
  const spans = word.map(([letter, x]) => [x, x + LETTERS[letter].width(STROKE)] as const)
  return {
    left: round(Math.min(...spans.map(([left]) => left))),
    right: round(Math.max(...spans.map(([, right]) => right))),
  }
}

// 1語。M は塗りの形、ほかの字は線（縦に伸ばした格子で引き、縦だけ縮めて描く。letters.ts の LEVEL）
const word = (placed: Placed) => {
  const drawn = placed.map(([letter, x]) => LETTERS[letter].draw(STROKE, x))
  return {
    fills: drawn.map((letter) => letter.fills).join(''),
    strokes: tall(drawn.map((letter) => letter.strokes).join('')),
  }
}
const disc = ({ x, y, radius: r }: typeof DOT) =>
  `M${x - r} ${y}A${r} ${r} 0 1 0 ${x + r} ${y}A${r} ${r} 0 1 0 ${x - r} ${y}Z`

/*
  ロゴの3つの部分。読み込みの幕では、点が先に現れ、左右の語が点から外へ開く（src/ui/Layout.tsx の
  Opening）ので、分けて描けるように持つ
*/
const PARTS = {
  opus: { ...word(OPUS), ...edges(OPUS) },
  dot: { fills: disc(DOT), strokes: '', left: DOT.x - DOT.radius, right: DOT.x + DOT.radius },
  meum: { ...word(MEUM), ...edges(MEUM) },
}

export const WORDMARK = {
  viewBox: `0 ${BOX.top} ${BOX.width} ${round(BOX.bottom - BOX.top)}`,
  parts: PARTS,
  fills: PARTS.opus.fills + PARTS.dot.fills + PARTS.meum.fills,
  strokes: PARTS.opus.strokes + PARTS.meum.strokes,
  stroke: STROKE,
  level: LEVEL,
} as const

/*
  印だけのとき（favicon・iPhone のホーム画面・Projects の OpusMeum のアイコン）は、壁に掛けた額と
  落款の絵。Opus meum（私の作品）をそのまま描く——額が作品、右下の小さな四角が落款（私の印）で、
  釘と紐で壁に掛けてある（このサイトは、つくったものを置いておく場所）。字からは作らない
  （M の1字は名前の頭文字でしかなく、持ち主が外した）。

  直線と、釘の正円だけ。額の角は尖らせ、落款は角の立った四角。紐を額の幅より狭く取るのは、
  額の幅いっぱいに張ると屋根に見えて家の絵になるから。16px のタブでも額と落款が見分けられる
  太さにする。

  数は 1024px の作図の単位（角を丸めた四角の辺 824・角の半径 184。原点は四角の真ん中）。
  額は外形（左上と幅・高さ）と縁の太さ、落款は額の内側の右下から間（gap）を空けて置く。
  紐は釘の芯から額の上辺へ（half は上辺での半幅）。地は上から下へ暗くなる墨（上 #3a3a3c・
  下 #0e0e10。四角の上端から下端まで）
*/
export const ICON = {
  edge: 824,
  radius: 184,
  ground: [
    { offset: 0, color: '#3a3a3c' },
    { offset: 1, color: '#0e0e10' },
  ],
  frame: { x: -232, y: -136, width: 464, height: 430, border: 58 },
  seal: { size: 84, gap: 44 },
  nail: { y: -268, radius: 30 },
  wire: { half: 104, width: 24 },
} as const

/*
  素材のファイルの文字と地に焼き込む色。ファイルは貼る先の字の色を継げない
  （currentColor が効くのはページに直に描いた SVG だけで、<img> や favicon では黒になる）ので、
  色を決め打つ。サイトの塗りの押し手と同じ組——墨の面（--mono）に白い字（--accent-ink）。
  貼る先の地が白でも黒でも札として立つ（test/theme.test.ts が :root の段と突き合わせる）
*/
export const LOGO_COLORS = { ink: '#ffffff', ground: '#222226' } as const

const svg = (viewBox: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><title>OpusMeum</title>${body}</svg>\n`

const wordmarkPaths = (ink: string) =>
  `<path d="${WORDMARK.fills}" fill="${ink}"/>` +
  `<path d="${WORDMARK.strokes}" transform="scale(1 ${WORDMARK.level})" fill="none" stroke="${ink}" stroke-width="${WORDMARK.stroke}"/>`

// ワードマークのファイル。暗い地に貼る素材
export const wordmarkSvg = () => svg(WORDMARK.viewBox, wordmarkPaths(LOGO_COLORS.ink))

/*
  アイコン（favicon.svg と、favicon・iPhone のホーム画面の PNG）。墨の地（ICON）に白い線で額と
  落款を載せる——地を敷くのは、線が白いから（透明のままだと明るいタブの帯で消える）。
  - favicon（rounded）は角を丸め、角の外は透明。枠いっぱいに描く（作図のアイコンの
    まわりの透明な余白は持たない。16px のタブでは絵が細るだけ）
  - iPhone のホーム画面（square）は角を丸めない。iOS が同じ角丸で切り抜き、透明の角は
    黒く塗るので、こちらで丸めると黒い角が覗く
*/
export const iconSvg = (shape: 'rounded' | 'square' = 'rounded') => {
  const half = round(ICON.edge / 2)
  const corner = shape === 'rounded' ? ` rx="${ICON.radius}"` : ''
  const stops = ICON.ground
    .map((stop) => `<stop offset="${stop.offset}" stop-color="${stop.color}"/>`)
    .join('')
  const { frame, seal, nail, wire } = ICON
  const ink = LOGO_COLORS.ink
  // 額の縁は、外形から縁の太さの半分だけ内に芯を置いた線
  const inset = frame.border / 2
  const right = frame.x + frame.width - frame.border - seal.gap
  const bottom = frame.y + frame.height - frame.border - seal.gap
  return svg(
    `${-half} ${-half} ${ICON.edge} ${ICON.edge}`,
    `<defs><linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient></defs>` +
      `<rect x="${-half}" y="${-half}" width="${ICON.edge}" height="${ICON.edge}"${corner} fill="url(#ground)"/>` +
      `<path d="M${-wire.half} ${frame.y + inset}L0 ${nail.y}L${wire.half} ${frame.y + inset}" fill="none" stroke="${ink}" stroke-width="${wire.width}"/>` +
      `<circle cy="${nail.y}" r="${nail.radius}" fill="${ink}"/>` +
      `<path d="M${frame.x + inset} ${frame.y + inset}H${frame.x + frame.width - inset}V${frame.y + frame.height - inset}H${frame.x + inset}Z" fill="none" stroke="${ink}" stroke-width="${frame.border}"/>` +
      `<path d="M${right - seal.size} ${bottom - seal.size}H${right}V${bottom}H${right - seal.size}Z" fill="${ink}"/>`,
  )
}

/*
  共有カード（og:image。1200×630）の SVG。サイトの1枚で、個人の名前や顔は焼き込まない
  （空の DB で個人の情報を公開しない。人の名前はページの <title> と本文が言う）。
  ワードマークを左に大きく、下にサイトの所在（opusmeum.dev）を置く。字は輪郭で描くので、
  書き出す環境の書体に左右されない——所在だけはワードマークと同じ線の字ではないので、
  scripts/logo/export.mjs が HTML の字として重ねて撮る
*/
export const CARD = { width: 1200, height: 630, pad: 96, wordmarkHeight: 72 } as const
export const cardSvg = () => {
  const scale = round(CARD.wordmarkHeight / (BOX.bottom - BOX.top))
  return svg(
    `0 0 ${CARD.width} ${CARD.height}`,
    `<rect width="${CARD.width}" height="${CARD.height}" fill="${LOGO_COLORS.ground}"/>` +
      `<g transform="translate(${CARD.pad} ${round(CARD.height / 2 + CARD.wordmarkHeight / 2 - BOX.bottom * scale)}) scale(${scale})">${wordmarkPaths(LOGO_COLORS.ink)}</g>`,
  )
}
