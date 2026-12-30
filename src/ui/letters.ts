/*
  OpusMeum の字の形（ここが正）。ロゴ（src/ui/logo.ts）と、英字の見出し・札の書体
  OpusMeum Display（scripts/font/build.mjs が public/assets に書き出す）が、同じ字をここから描く。
  ロゴの O・P・U・S・M・E は、この字を線の太さ 2.6 で並べたもの。

  決まりは5つで、どの字もこれだけで組む——
  - 縦の線の太さは字の中で一定（s）。横の線はその 0.93 倍（LEVEL。同じ太さだと横のほうが
    太く見える）。斜めと曲がりはその間を通る
  - 輪（O・C・G・Q）と数字の曲線は円の弧。直線から曲線へ入る所（B・D・P・R の膨らみ、
    J・U の底）は、弧ではなくなめらかに曲がり始める曲線（SMOOTH）——弧をそのままつなぐと、
    大きく描いたときにつなぎ目が角に見える
  - 線の端は線に直角に切る（butt）。角は尖らせる（miter）。斜めの線の端は、字の箱の
    上と下の線で水平に切る（直角に切ると、片方の角が字の底より下へ出る）
  - A は横棒の無い Λ。頂は平らに切る（幅 1.8。尖らせると頂に黒いくさびができる）
  - 丸い字（O・C・G・Q・S・U の底・数字）と Λ の頂は、字の高さから 0.3 はみ出させる。
    そろえると、丸と尖りのほうが小さく見える

  字の高さ 20 の格子（原点は字の左の外形の端と字の底。上が負）。線の芯は字の箱から
  線の太さの半分だけ内に置くので、太さを変えても字の外形（高さと幅）は変わらない。
  JSX を持たない（scripts から読むため）。
*/

const round = (value: number) => Math.round(value * 1000) / 1000

/*
  縦の線に対する、横の線の太さ。線は、縦に 1 / LEVEL 倍に伸ばした格子で太さ s に引いてから、
  縦だけ LEVEL 倍に縮めて描く——縦の線は s のまま、横の線だけが細くなる。字の形（Drawn）は
  伸ばす前の座標で持ち、伸ばすのは描く側（SVG は下の tall と transform、書体は
  scripts/font/outline.py）
*/
export const LEVEL = 0.93

// 線の path を、縦に伸ばした格子へ移す。縦の座標と、弧の縦の半径だけが伸びる
export const tall = (path: string) =>
  path.replace(/([MLHVCA])([^MLHVCAZ]*)/g, (_, command: string, rest: string) => {
    const vertical = (i: number) =>
      command === 'V' || (command === 'A' ? i === 1 || i === 6 : command !== 'H' && i % 2 === 1)
    const values = rest.trim().split(/\s+/).map(Number)
    return command + values.map((v, i) => (vertical(i) ? round(v / LEVEL) : v)).join(' ')
  })

const CAP = 20
// 丸い字と頂のはみ出し
const OVER = 0.3

type Point = readonly [number, number]
const at = ([x, y]: Point) => `${round(x)} ${round(y)}`
const polyline = (first: Point, ...rest: Point[]) =>
  `M${at(first)}${rest.map((point) => `L${at(point)}`).join('')}`
const polygon = (first: Point, ...rest: Point[]) => `${polyline(first, ...rest)}Z`

/*
  1つの字の描き方。strokes は太さ s の線の芯（端は直角・角は尖らせる）、fills は塗りの形。
  描いたあと、字の箱（x は 0〜width、y は top〜bottom）の外を切り落とす——斜めの線の端と、
  鋭い角の尖りを、箱の線で水平・垂直に切る。
*/
export type Drawn = {
  strokes: string
  fills: string
  top: number
  bottom: number
  // 箱を横に広げる（Q の尾・Ī の長音記号のように、字の幅の外へ出してよいもの）
  left?: number
  right?: number
}

type Letter = {
  width: (s: number) => number
  // 左右の空き（字の送りは 空き + 幅 + 空き）
  side: readonly [number, number]
  draw: (s: number, x: number) => Drawn
}

const flat = { top: -CAP, bottom: 0 } as const
const roundTop = { top: -CAP - OVER, bottom: OVER } as const

/*
  斜めの線の芯の端を、線の外形の縁が決まった x に来るように決める。斜めの線は水平に
  切るので、高さ y での線の横幅の半分は (s / 2) × 線の長さ / 線の高さ（どちらも縦に
  伸ばした格子の中で測る）。from は動かさない端、edge は縁を合わせる x、side は合わせる縁
  （左か右）
*/
const toEdge = (from: Point, y: number, edge: number, side: -1 | 1, s: number): Point => {
  const dy = Math.abs(y - from[1]) / LEVEL
  let x = edge - (side * s) / 2
  for (let i = 0; i < 30; i++) {
    const half = ((s / 2) * Math.hypot(x - from[0], dy)) / dy
    x = edge - side * half
  }
  return [x, y]
}

/*
  上の縁と下の縁で切る斜めの線。上の端は縁が topEdge に、下の端は縁が bottomEdge に来る
  （それぞれの side の縁）。芯を箱の外まで伸ばしておき、箱で水平に切る
*/
const diagonal = (
  s: number,
  top: { x: number; side: -1 | 1 },
  bottom: { x: number; side: -1 | 1 },
  [yTop, yBottom]: readonly [number, number] = [-CAP, 0],
) => {
  let a: Point = [top.x, yTop]
  let b: Point = [bottom.x, yBottom]
  for (let i = 0; i < 30; i++) {
    a = toEdge(b, yTop, top.x, top.side, s)
    b = toEdge(a, yBottom, bottom.x, bottom.side, s)
  }
  return polyline(extend(b, a), extend(a, b))
}

// from から to へ向かう線を、to の先へ縦に 2 だけ伸ばす（箱で切る分）
const extend = (from: Point, to: Point): Point => {
  const dy = to[1] - from[1]
  const k = 2 / Math.abs(dy)
  return [to[0] + (to[0] - from[0]) * k, to[1] + dy * k]
}

/*
  Λ。外の脚は字の底の両端から、平らに切った頂（幅 1.8）の両端へ。内の脚は外の脚から
  線の太さだけ内へ平行に引き、底と交わる所と、左右が交わる頂を計算で決める（脚の太さが
  字の線の太さとそろう）。塗りの形で描く——線で描くと足の切り口が脚に直角になり、片方の
  角が字の底より下へ出る。flip は上下を返した V
*/
const LAMBDA = { width: 18.4, height: CAP + OVER, apex: 1.8 }
const lambdaFeet = (s: number, width = LAMBDA.width) => {
  const { height, apex } = LAMBDA
  const mid = width / 2
  const run = mid - apex / 2
  const length = Math.hypot(run, height)
  const [nx, ny] = [(height / length) * s, (run / length) * s]
  return { mid, run, foot: nx + run * (ny / height), top: ny - height * ((mid - nx) / run) }
}
const lambdaShape = (s: number, x = 0, width = LAMBDA.width, flip = false) => {
  const { height } = LAMBDA
  const { mid, run, foot, top } = lambdaFeet(s, width)
  const y = (value: number) => (flip ? -CAP - value : value)
  const first: Point = [x, y(0)]
  const rest: Point[] = [
    [x + run, y(-height)],
    [x + width - run, y(-height)],
    [x + width, y(0)],
    [x + width - foot, y(0)],
    [x + mid, y(top)],
    [x + foot, y(0)],
  ]
  return polygon(first, ...rest)
}

// 縦の線の芯（字の左の縦線と右の縦線）
const stems = (s: number, x: number, width: number) => [x + s / 2, x + width - s / 2] as const

// 横の線の太さの半分（上と下の縁から、線の芯までの距離）
const bar = (s: number) => (s * LEVEL) / 2

/*
  直線からなめらかに入る曲がり（1/4 周）。from から、角 corner へ向かい、to で角に直角の向きに
  なる。pull は from と to の側の手（制御点）の長さで、角までの長さに対する比。正円の弧は
  どちらも 0.552。直線の側を長く取ると、曲がり始めが目に見えなくなる
*/
const PULL = { line: 0.615, crest: 0.572 }
const turn = (from: Point, corner: Point, to: Point, pull: readonly [number, number]) => {
  const toward = ([x, y]: Point, k: number): Point => [
    x + (corner[0] - x) * k,
    y + (corner[1] - y) * k,
  ]
  return `C${at(toward(from, pull[0]))} ${at(toward(to, pull[1]))} ${at(to)}`
}
const intoCrest = [PULL.line, PULL.crest] as const
const outOfCrest = [PULL.crest, PULL.line] as const

// 曲がり始めは、いちばん出る所から半径のこの倍だけ手前（正円の弧なら 1）
const SMOOTH = 1.14

// 右へ膨らむ半周。上の横線（芯が top）から下の横線（bottom）へ。crest はいちばん出る所の芯
const bulge = (crest: number, top: number, bottom: number) => {
  const middle = (top + bottom) / 2
  const start = crest - ((bottom - top) / 2) * SMOOTH
  return {
    // 横線が曲がり始める x（膨らみのあと、下の横線へ戻る x も同じ）
    start,
    path:
      turn([start, top], [crest, top], [crest, middle], intoCrest) +
      turn([crest, middle], [crest, bottom], [start, bottom], outOfCrest),
  }
}

// 底の半周。from の縦線を下り、底（芯が floor）を回って to の縦線へ上がる
const cup = (from: number, to: number, floor: number) => {
  const middle = (from + to) / 2
  const start = floor - (Math.abs(to - from) / 2) * SMOOTH
  return {
    // 縦線が曲がり始める y（上がった先も同じ）
    start,
    path:
      turn([from, start], [from, floor], [middle, floor], intoCrest) +
      turn([middle, floor], [to, floor], [to, start], outOfCrest),
  }
}

/*
  字。幅は外形の幅（線の太さを変えても同じ）
*/
// 輪（O・C・G・Q）。外形の半径と、線の芯の横と縦の半径
const RING = CAP / 2 + OVER
const ring = (s: number) => `${round(RING - s / 2)} ${round(RING - bar(s))}`
const O: Letter = {
  width: () => 2 * RING,
  side: [1.8, 1.8],
  draw: (s, x) => {
    const [left, right] = stems(s, x, 2 * RING)
    return {
      strokes: `M${round(left)} -10A${ring(s)} 0 1 0 ${round(right)} -10A${ring(s)} 0 1 0 ${round(left)} -10Z`,
      fills: '',
      ...roundTop,
    }
  },
}

// P。縦線の頂から右へ出て、なめらかに戻る（膨らみの底は字の高さの半ばより少し下）
const P_WIDTH = 13.8
const pBowl = (s: number, x: number) => {
  const top = -CAP + bar(s)
  const bottom = -CAP + 11.9 - bar(s)
  return { top, bottom, ...bulge(x + P_WIDTH - s / 2, top, bottom) }
}
// 縦線から膨らみを回って縦線へ戻る線（P と R の頭）
const pHead = (s: number, x: number) => {
  const stem = round(x + s / 2)
  const { top, start, path } = pBowl(s, x)
  return `M${stem} 0V${round(top)}H${round(start)}${path}H${stem}`
}
const P: Letter = {
  width: () => P_WIDTH,
  side: [2.2, 1.6],
  draw: (s, x) => ({ strokes: pHead(s, x), fills: '', ...flat }),
}

// U。2本の縦線を、底でつなぐ（底は 0.3 はみ出す）
const U: Letter = {
  width: () => 15,
  side: [2.2, 2.2],
  draw: (s, x) => {
    const [left, right] = stems(s, x, 15)
    const { start, path } = cup(left, right, OVER - bar(s))
    return {
      strokes: `M${round(left)} -20V${round(start)}${path}V-20`,
      fills: '',
      top: -CAP,
      bottom: OVER,
    }
  },
}

/*
  S。上の膨らみ・左上から右下への背骨・下の膨らみ。上を下より小さくする（同じにすると、
  上が重く見える）。両端は縦を向いた所で切るので、切り口は水平
*/
const S: Letter = {
  width: () => 14.3,
  side: [1.8, 1.8],
  draw: (s, x) => {
    const half = s / 2
    // 上の膨らみの左と右、下の膨らみの左と右（線の芯）
    const upper = [x + 0.5 + half, x + 14.3 - 0.75 - half] as const
    const lower = [x + half, x + 14.3 - half] as const
    const [ceiling, floor] = [-CAP - OVER + bar(s), OVER - bar(s)]
    const [upperMid, lowerMid] = [(upper[0] + upper[1]) / 2, (lower[0] + lower[1]) / 2]
    // 端を切る高さと、膨らみがいちばん出る高さ
    const cut = { top: -14.5, bottom: -5.9 }
    const crest = { top: -15.15, bottom: -5.4 }
    // 背骨の傾き（制御点を縦に伸ばす長さ。長いほど寝る）
    const spine = (crest.bottom - crest.top) * 0.6
    const [end, side] = [0.6, 0.56]
    return {
      strokes:
        `M${round(upper[1])} ${cut.top}` +
        turn([upper[1], cut.top], [upper[1], ceiling], [upperMid, ceiling], [end, side]) +
        turn([upperMid, ceiling], [upper[0], ceiling], [upper[0], crest.top], [side, side]) +
        `C${at([upper[0], crest.top + spine])} ${at([lower[1], crest.bottom - spine])} ${at([lower[1], crest.bottom])}` +
        turn([lower[1], crest.bottom], [lower[1], floor], [lowerMid, floor], [side, side]) +
        turn([lowerMid, floor], [lower[0], floor], [lower[0], cut.bottom], [side, end]),
      fills: '',
      ...roundTop,
    }
  },
}

// H。2本の縦線と、字の高さの真ん中の横線
const H: Letter = {
  width: () => 14.8,
  side: [2.2, 2.2],
  draw: (s, x) => {
    const [left, right] = stems(s, x, 14.8)
    return {
      strokes: `M${round(left)} -20V0M${round(right)} -20V0M${round(left)} -10H${round(right)}`,
      fills: '',
      ...flat,
    }
  },
}

// L。縦線と、底の横線
const L: Letter = {
  width: () => 11.8,
  side: [2.2, 0.9],
  draw: (s, x) => ({
    strokes: `M${round(x + s / 2)} -20V${round(-bar(s))}H${round(x + 11.8)}`,
    fills: '',
    ...flat,
  }),
}

const A: Letter = {
  width: () => LAMBDA.width,
  side: [0.6, 0.6],
  draw: (s, x) => ({ strokes: '', fills: lambdaShape(s, x), top: -CAP - OVER, bottom: 0 }),
}

const V: Letter = {
  width: () => 17,
  side: [0.6, 0.6],
  draw: (s, x) => ({ strokes: '', fills: lambdaShape(s, x, 17, true), top: -CAP, bottom: OVER }),
}

/*
  M。まっすぐな2本の脚と、真ん中で字の底まで下りる V。斜めの線は脚よりわずかに細く
  （同じ太さだと、脚と重なる上の角が黒くたまる）、谷の先は平らに切る
*/
const M: Letter = {
  width: () => 17.2,
  side: [2.2, 2.2],
  draw: (s, x) => {
    const [width, thin, apex, shoulder] = [17.2, s * 0.91, s * 0.58, s * 1.1]
    const middle = width / 2
    /*
      斜めの線の傾き（縦に対する角の正接）。上の縁が肩（shoulder, -20）を、下の縁が谷の先
      （middle - apex / 2, 0）を通り、2本の縁の間が thin になる角
    */
    const reach = middle - apex / 2 - shoulder
    const slope = Math.tan(Math.atan2(reach, CAP) + Math.asin(thin / Math.hypot(CAP, reach)))
    const notch = -CAP + (middle - shoulder) / slope
    const crotch = -(middle - apex / 2 - s) / slope
    const [left, right] = [x, x + width]
    return {
      strokes: '',
      fills: polygon(
        [left, -CAP],
        [left + shoulder, -CAP],
        [x + middle, notch],
        [right - shoulder, -CAP],
        [right, -CAP],
        [right, 0],
        [right - s, 0],
        [right - s, crotch],
        [x + middle + apex / 2, 0],
        [x + middle - apex / 2, 0],
        [left + s, crotch],
        [left + s, 0],
        [left, 0],
      ),
      ...flat,
    }
  },
}

// W。V を2つ、内側の足を重ねて並べる。真ん中の頂は字の上まで届く
const W: Letter = {
  width: (s) => 2 * 13.4 - lambdaFeet(s, 13.4).foot,
  side: [0.6, 0.6],
  draw: (s, x) => ({
    strokes: '',
    fills:
      lambdaShape(s, x, 13.4, true) +
      lambdaShape(s, x + 13.4 - lambdaFeet(s, 13.4).foot, 13.4, true),
    top: -CAP,
    bottom: OVER,
  }),
}

/*
  B。上の膨らみを下より小さくする（同じにすると、上が重く見える）。真ん中の横線は
  字の高さの半ばより少し上
*/
const B: Letter = {
  width: () => 14.2,
  side: [2.2, 1.8],
  draw: (s, x) => {
    const half = s / 2
    const stem = round(x + half)
    const [top, middle, bottom] = [-CAP + bar(s), -10.6, -bar(s)]
    const upper = bulge(x + 13.3 - half, top, middle)
    const lower = bulge(x + 14.2 - half, middle, bottom)
    return {
      strokes:
        `M${stem} 0V${round(top)}H${round(upper.start)}${upper.path}H${stem}` +
        `M${stem} ${middle}H${round(lower.start)}${lower.path}H${stem}`,
      fills: '',
      ...flat,
    }
  },
}

/*
  C・G。O の輪を右で開く。両端は輪に直角に切る（開く角は、輪の真ん中から見て上下に 35°
  ずつ）。端を水平に切ると、輪の傾いた所で切り口が尖って見える
*/
const OPEN = (35 * Math.PI) / 180
const openRing = (s: number, x: number) => {
  const cx = x + RING
  const dy = (RING - bar(s)) * Math.sin(OPEN)
  return { cx, tip: cx + (RING - s / 2) * Math.cos(OPEN), top: -10 - dy, bottom: -10 + dy }
}
const C: Letter = {
  width: () => RING * (1 + Math.cos(OPEN)),
  side: [1.8, 1.2],
  draw: (s, x) => {
    const { tip, top, bottom } = openRing(s, x)
    return {
      strokes: `M${at([tip, top])}A${ring(s)} 0 1 0 ${at([tip, bottom])}`,
      fills: '',
      ...roundTop,
    }
  },
}
// G。C の下の端を真横（字の高さの半ば）まで回し、そこから中へ横線を入れる
const G: Letter = {
  width: () => 2 * RING,
  side: [1.8, 1.8],
  draw: (s, x) => {
    const { cx, tip, top } = openRing(s, x)
    return {
      strokes: `M${at([tip, top])}A${ring(s)} 0 1 0 ${round(cx + RING - s / 2)} -10H${round(cx + 0.6)}`,
      fills: '',
      ...roundTop,
    }
  },
}
// Q。O に、右下へ抜ける尾（輪の中から出て輪を横切り、字の底の少し下で水平に切る）
const Q: Letter = {
  width: () => 2 * RING,
  side: [1.8, 1.0],
  draw: (s, x) => {
    const cx = x + RING
    const from: Point = [cx + 2.2, -7.2]
    const right = x + 2 * RING + 1.6
    const end = toEdge(from, 1.6, right, 1, s)
    return {
      strokes: `${O.draw(s, x).strokes}${polyline(from, extend(from, end))}`,
      fills: '',
      top: -CAP - OVER,
      bottom: 1.6,
      right,
    }
  },
}

// D。縦線・上の横線・右への膨らみ・下の横線で閉じる
const D: Letter = {
  width: () => 17.6,
  side: [2.2, 1.8],
  draw: (s, x) => {
    const half = s / 2
    const [top, bottom] = [-CAP + bar(s), -bar(s)]
    const { start, path } = bulge(x + 17.6 - half, top, bottom)
    return {
      strokes: `M${round(x + half)} ${round(bottom)}V${round(top)}H${round(start)}${path}Z`,
      fills: '',
      ...flat,
    }
  },
}

/*
  E・F。横線は下・上・真ん中の順に短く（同じ長さだと、上がせり出して見える）。真ん中の横線は
  字の高さの半ばより少し上
*/
const E: Letter = {
  width: () => 12.2,
  side: [2.2, 1.2],
  draw: (s, x) => {
    const stem = round(x + s / 2)
    return {
      strokes: `M${round(x + 12)} ${round(-CAP + bar(s))}H${stem}V${round(-bar(s))}H${round(x + 12.2)}M${stem} -10.2H${round(x + 11.2)}`,
      fills: '',
      ...flat,
    }
  },
}
const F: Letter = {
  width: () => 12,
  side: [2.2, 1.0],
  draw: (s, x) => {
    const stem = round(x + s / 2)
    return {
      strokes: `M${round(x + 12)} ${round(-CAP + bar(s))}H${stem}V0M${stem} -10H${round(x + 11)}`,
      fills: '',
      ...flat,
    }
  },
}

const I: Letter = {
  width: (s) => s,
  side: [2.2, 2.2],
  draw: (s, x) => ({ strokes: `M${round(x + s / 2)} -20V0`, fills: '', ...flat }),
}

// J。U の右半分——縦線が底で曲がって戻り、左の端は水平に切る
const J: Letter = {
  width: () => 11.8,
  side: [1.2, 2.2],
  draw: (s, x) => {
    const [left, right] = stems(s, x, 11.8)
    const { start, path } = cup(right, left, OVER - bar(s))
    return {
      strokes: `M${round(right)} -20V${round(start)}${path}`,
      fills: '',
      top: -CAP,
      bottom: OVER,
    }
  },
}

/*
  K。縦線と、縦線の少し下から右上・右下へ伸ばす2本（つなぎ目は尖らせ、縦線の外へ出た
  尖りは箱で切る）
*/
const K: Letter = {
  width: () => 13.6,
  side: [2.2, 0.6],
  draw: (s, x) => {
    const stem = x + s / 2
    const joint: Point = [stem + 0.3, -8.8]
    const up = toEdge(joint, -CAP, x + 13.6, 1, s)
    const down = toEdge(joint, 0, x + 13.6, 1, s)
    return {
      strokes: `M${round(stem)} -20V0${polyline(extend(joint, up), joint, extend(joint, down))}`,
      fills: '',
      ...flat,
    }
  },
}

// N。2本の縦線と、左上から右下への斜めの線（上と下で水平に切る）
const N: Letter = {
  width: () => 15.4,
  side: [2.2, 2.2],
  draw: (s, x) => {
    const [left, right] = stems(s, x, 15.4)
    return {
      strokes: `M${round(left)} -20V0M${round(right)} -20V0${diagonal(s, { x, side: -1 }, { x: x + 15.4, side: 1 })}`,
      fills: '',
      ...flat,
    }
  },
}

// R。P の膨らみの底から、右下へ脚を出す
const R: Letter = {
  width: () => 14.3,
  side: [2.2, 0.8],
  draw: (s, x) => {
    const { bottom, start } = pBowl(s, x)
    const joint: Point = [start + 0.4, bottom]
    const foot = toEdge(joint, 0, x + 14.3, 1, s)
    return {
      strokes: `${pHead(s, x)}${polyline(joint, extend(joint, foot))}`,
      fills: '',
      ...flat,
    }
  },
}

// T。上の横線と、真ん中の縦線
const T: Letter = {
  width: () => 14.4,
  side: [0.8, 0.8],
  draw: (s, x) => {
    const top = -CAP + bar(s)
    return {
      strokes: `M${round(x)} ${round(top)}H${round(x + 14.4)}M${round(x + 7.2)} ${round(top)}V0`,
      fills: '',
      ...flat,
    }
  },
}

// X。左上から右下、右上から左下の2本（上と下で水平に切る）
const X: Letter = {
  width: () => 16,
  side: [0.6, 0.6],
  draw: (s, x) => ({
    strokes:
      diagonal(s, { x, side: -1 }, { x: x + 16, side: 1 }) +
      diagonal(s, { x: x + 16, side: 1 }, { x, side: -1 }),
    fills: '',
    ...flat,
  }),
}

// Y。左上・右上から真ん中の少し下で合わさる2本と、そこから下への縦線
const Y: Letter = {
  width: () => 16.4,
  side: [0.6, 0.6],
  draw: (s, x) => {
    const joint: Point = [x + 8.2, -8.6]
    const left = toEdge(joint, -CAP, x, -1, s)
    const right = toEdge(joint, -CAP, x + 16.4, 1, s)
    return {
      strokes: `${polyline(extend(joint, left), joint, extend(joint, right))}M${round(joint[0])} ${round(joint[1])}V0`,
      fills: '',
      ...flat,
    }
  },
}

/*
  Z。上と下の横線と、右上から左下への斜めの線。斜めの縁は、横線の内側の角（上は右下、下は
  左上）を通す——字の角へ通すと、横線の端が斜めの線から小さく飛び出す
*/
const Z: Letter = {
  width: () => 14,
  side: [1.2, 1.2],
  draw: (s, x) => {
    const [left, right] = [x, x + 14]
    const [top, bottom] = [-CAP + bar(s), -bar(s)]
    const inner = [top + bar(s), bottom - bar(s)] as const
    return {
      strokes:
        `M${round(left)} ${round(top)}H${round(right)}M${round(left)} ${round(bottom)}H${round(right)}` +
        diagonal(s, { x: right, side: 1 }, { x: left, side: -1 }, inner),
      fills: '',
      ...flat,
    }
  },
}

/*
  数字。どれも同じ送り（表の数が縦にそろう。札の数は tabular-nums で並べる）。
  幅 13.2 の中に描き、狭い 1 は真ん中に置く
*/
const DIGIT = 13.2
const digit = (draw: Letter['draw']): Letter => ({
  width: () => DIGIT,
  side: [1.6, 1.6],
  draw,
})

// 0。O と見分けるため、細い長円（上下の半円を縦線でつなぐ）
const zero = digit((s, x) => {
  const [left, right] = stems(s, x, DIGIT)
  const radius = (DIGIT - s) / 2
  const [top, bottom] = [-CAP - OVER + bar(s) + radius, OVER - bar(s) - radius]
  return {
    strokes: `M${round(left)} ${round(top)}A${round(radius)} ${round(radius)} 0 0 1 ${round(right)} ${round(top)}V${round(bottom)}A${round(radius)} ${round(radius)} 0 0 1 ${round(left)} ${round(bottom)}Z`,
    fills: '',
    ...roundTop,
  }
})

// 1。縦線と、頂から左下へ下ろす旗
const one = digit((_s, x) => {
  const stem = x + DIGIT / 2 + 1.4
  return {
    strokes: `${polyline([stem - 5.4, -14.6], [stem, -20])}V0`,
    fills: '',
    ...flat,
  }
})

/*
  円の外の点から円へ引いた接線の、接する点（side は円の中心から見て点の右か左か）
*/
const tangent = (from: Point, center: Point, radius: number, side: -1 | 1): Point => {
  const [dx, dy] = [from[0] - center[0], from[1] - center[1]]
  const distance = Math.hypot(dx, dy)
  const angle = Math.atan2(dy, dx) + side * Math.acos(radius / distance)
  return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)]
}

// 2。上の弧から、接線で左下の角へ下り、底の横線
const two = digit((s, x) => {
  const radius = (DIGIT - s) / 2
  const center: Point = [x + DIGIT / 2, -CAP - OVER + bar(s) + radius]
  const corner: Point = [x + s / 2, -bar(s)]
  const touch = tangent(corner, center, radius, -1)
  const start: Point = [center[0] - radius * Math.cos(0.35), center[1] + radius * Math.sin(0.35)]
  return {
    strokes: `M${at(start)}A${round(radius)} ${round(radius)} 0 1 1 ${at(touch)}L${at(corner)}H${round(x + DIGIT)}`,
    fills: '',
    top: -CAP - OVER,
    bottom: 0,
  }
})

// 3。B の右半分——上下2つの弧（上を小さく）を、真ん中の短い横線でつなぐ。左は開ける
const three = digit((s, x) => {
  const joint = -10.8
  const upper = (joint - (-CAP - OVER + bar(s))) / 2
  const lower = (OVER - bar(s) - joint) / 2
  const cx = x + DIGIT - s / 2 - lower
  const open = (cy: number, radius: number, angle: number): Point => [
    cx - radius * Math.cos(angle),
    cy + radius * Math.sin(angle),
  ]
  const start = open(joint - upper, upper, -0.42)
  const end = open(joint + lower, lower, 0.42)
  return {
    strokes:
      `M${at(start)}A${round(upper)} ${round(upper)} 0 1 1 ${round(cx)} ${round(joint)}H${round(cx - 1.8)}` +
      `M${round(cx - 1.8)} ${round(joint)}H${round(cx)}A${round(lower)} ${round(lower)} 0 1 1 ${at(end)}`,
    fills: '',
    ...roundTop,
  }
})

// 4。縦線の頂から左下へ斜めの線、そこから右への横線
const four = digit((_s, x) => {
  const stem = x + DIGIT - 3.4
  return {
    strokes: `M${round(stem)} 0V-20L${round(x)} -6.4H${round(x + DIGIT)}`,
    fills: '',
    ...flat,
  }
})

// 5。上の横線・左の短い縦線・下の大きな弧
const five = digit((s, x) => {
  const half = s / 2
  const radius = 5.9 - half
  const center: Point = [x + DIGIT - half - radius, OVER - bar(s) - radius]
  const top = center[1] - radius
  const end: Point = [center[0] - radius * Math.cos(0.45), center[1] + radius * Math.sin(0.45)]
  return {
    strokes: `M${round(x + DIGIT - 0.4)} ${round(-CAP + bar(s))}H${round(x + half + 0.6)}V${round(top)}H${round(center[0])}A${round(radius)} ${round(radius)} 0 1 1 ${at(end)}`,
    fills: '',
    top: -CAP,
    bottom: OVER,
  }
})

// 6。下の輪と、上から輪の左へ接して下りる斜めの線。9 はこれを上下左右に返したもの
const sixParts = (s: number, x: number) => {
  const radius = (DIGIT - s) / 2
  const center: Point = [x + DIGIT / 2, OVER - bar(s) - radius]
  const from: Point = [x + DIGIT / 2 + 1.8, -CAP]
  const at = tangent(from, center, radius, -1)
  // 接する点の少し先まで引いて、線の端を輪の線の中に埋める（端の角が輪の外へ覗かない）
  const length = Math.hypot(at[0] - from[0], at[1] - from[1])
  const touch: Point = [
    at[0] + ((at[0] - from[0]) / length) * 0.4,
    at[1] + ((at[1] - from[1]) / length) * 0.4,
  ]
  return { radius, center, from, touch }
}
const six = digit((s, x) => {
  const { radius, center, from, touch } = sixParts(s, x)
  const left = center[0] - radius
  const right = center[0] + radius
  return {
    strokes:
      `M${round(left)} ${round(center[1])}A${round(radius)} ${round(radius)} 0 1 0 ${round(right)} ${round(center[1])}A${round(radius)} ${round(radius)} 0 1 0 ${round(left)} ${round(center[1])}Z` +
      polyline(extend(touch, from), touch),
    fills: '',
    top: -CAP,
    bottom: OVER,
  }
})
const nine = digit((s, x) => {
  const { radius, center, from, touch } = sixParts(s, x)
  // 字の箱の真ん中（x + DIGIT / 2, -10）を中心に半回転
  const turn = ([px, py]: Point): Point => [2 * x + DIGIT - px, -CAP - py]
  const [c, f, t] = [turn(center), turn(from), turn(touch)]
  return {
    strokes:
      `M${round(c[0] - radius)} ${round(c[1])}A${round(radius)} ${round(radius)} 0 1 0 ${round(c[0] + radius)} ${round(c[1])}A${round(radius)} ${round(radius)} 0 1 0 ${round(c[0] - radius)} ${round(c[1])}Z` +
      polyline(extend(t, f), t),
    fills: '',
    top: -CAP - OVER,
    bottom: 0,
  }
})

// 7。上の横線と、右上から左下への斜めの線
const seven = digit((s, x) => {
  const corner: Point = [x + DIGIT - s / 2, -CAP + bar(s)]
  const foot = toEdge(corner, 0, x + 2.4, -1, s)
  return {
    strokes: `M${round(x)} ${round(corner[1])}L${at(corner)}L${at(extend(corner, foot))}`,
    fills: '',
    ...flat,
  }
})

// 8。上下2つの輪（上を小さく）。輪は真ん中で接する
const eight = digit((s, x) => {
  const joint = -10.9
  const upper = (joint - (-CAP - OVER + bar(s))) / 2
  const lower = (OVER - bar(s) - joint) / 2
  const cx = x + DIGIT / 2
  const loop = (cy: number, radius: number) =>
    `M${round(cx - radius)} ${round(cy)}A${round(radius)} ${round(radius)} 0 1 0 ${round(cx + radius)} ${round(cy)}A${round(radius)} ${round(radius)} 0 1 0 ${round(cx - radius)} ${round(cy)}Z`
  return {
    strokes: loop(joint - upper, upper) + loop(joint + lower, lower),
    fills: '',
    ...roundTop,
  }
})

// 記号。点は線の太さの四角
const square = (s: number, x: number, y: number) =>
  polygon([x, y - s / 2], [x + s, y - s / 2], [x + s, y + s / 2], [x, y + s / 2])

const period: Letter = {
  width: (s) => s,
  side: [1.6, 1.6],
  draw: (s, x) => ({ strokes: '', fills: square(s, x, -s / 2), ...flat }),
}
const colon: Letter = {
  width: (s) => s,
  side: [1.8, 1.8],
  draw: (s, x) => ({
    strokes: '',
    fills: square(s, x, -s / 2) + square(s, x, -13 - s / 2),
    ...flat,
  }),
}
const middleDot: Letter = {
  width: (s) => s,
  side: [2.2, 2.2],
  draw: (s, x) => ({ strokes: '', fills: square(s, x, -10), ...flat }),
}
const hyphen: Letter = {
  width: () => 7,
  side: [1.4, 1.4],
  draw: (_s, x) => ({ strokes: `M${round(x)} -9H${round(x + 7)}`, fills: '', ...flat }),
}
const apostrophe: Letter = {
  width: (s) => s,
  side: [1.6, 1.6],
  draw: (s, x) => ({ strokes: `M${round(x + s / 2)} -20V-14.6`, fills: '', ...flat }),
}
const slash: Letter = {
  width: () => 9,
  side: [0.4, 0.4],
  draw: (s, x) => ({
    strokes: diagonal(s, { x: x + 9, side: 1 }, { x, side: -1 }),
    fills: '',
    ...flat,
  }),
}
// 括弧。半径 20 の円の弧（字の高さより上下に 1 ずつ出し、両端は水平に切る）
const PAREN = { radius: 20, span: 11 }
const parenBulge = PAREN.radius - Math.sqrt(PAREN.radius ** 2 - PAREN.span ** 2)
const paren = (open: boolean): Letter => ({
  width: (s) => parenBulge + s + 0.6,
  side: open ? [1.8, 0.8] : [0.8, 1.8],
  draw: (s, x) => {
    const { radius, span } = PAREN
    // 膨らみの頂の芯（字の箱の縁から線の太さの半分だけ内）と、そこから半径ぶん離れた円の中心
    const crest = open ? x + s / 2 : x + parenBulge + 0.6 + s / 2
    const center = open ? crest + radius : crest - radius
    // 両端は箱（上下に span）より少し先まで描いて、箱で水平に切る
    const reach = span + 0.8
    const chord = Math.sqrt(radius ** 2 - reach ** 2)
    const end = open ? center - chord : center + chord
    return {
      strokes: `M${round(end)} ${round(-10 - reach)}A${radius} ${radius} 0 0 ${open ? 0 : 1} ${round(end)} ${round(-10 + reach)}`,
      fills: '',
      top: -10 - span,
      bottom: -10 + span,
    }
  },
})

const exclamation: Letter = {
  width: (s) => s,
  side: [2.2, 2.2],
  draw: (s, x) => ({
    strokes: `M${round(x + s / 2)} -20V-6.2`,
    fills: square(s, x, -s / 2),
    ...flat,
  }),
}
const question: Letter = {
  width: () => 11.6,
  side: [1.4, 1.4],
  draw: (s, x) => {
    const radius = (11.6 - s) / 2
    const center: Point = [x + 5.8, -CAP - OVER + bar(s) + radius]
    const stem = x + 5.8
    const start: Point = [center[0] - radius, center[1]]
    return {
      strokes: `M${at(start)}A${round(radius)} ${round(radius)} 0 1 1 ${round(stem)} ${round(center[1] + radius)}V-6.2`,
      fills: square(s, stem - s / 2, -s / 2),
      top: -CAP - OVER,
      bottom: 0,
    }
  },
}
const plus: Letter = {
  width: () => 11,
  side: [1.4, 1.4],
  draw: (_s, x) => ({
    strokes: `M${round(x)} -10H${round(x + 11)}M${round(x + 5.5)} -15.5V-4.5`,
    fills: '',
    ...flat,
  }),
}

/*
  矢印（→ ← ↗ ↑ ↓）。芯の線と、頭の2本の線。頭は直角（頭の線は芯から 45°）で、↗ の頭は
  横と縦の線になる。Λ の脚の傾き（芯から約 22°）にすると、線の太さに対して頭が細すぎて
  2本の線が1つの三角に塗りつぶれ、本文の大きさでは黒い点に見えた。先は尖らせ（miter と
  同じ形）、線の端は直角に切る。先の尖りが外形の端に来るように、頭の線の交わる点を内へ
  引く（引かないと、尖りのぶん矢印が長く見える）
*/
const LEG = Math.PI / 4
const ARROW = { length: 16, head: 7 }

/*
  向き angle（ラジアン。0 が右、y は下が正）の矢印を、外形の箱の真ん中が center に来るように
  描く。返すのは線と外形の箱。サイトの矢印の字と、管理画面の「別のタブで開く」の印が使う
*/
export const arrowShape = (s: number, angle: number, center: Point, { length, head } = ARROW) => {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)]
  // 芯に沿って u、芯に直角に v
  const local = (u: number, v: number): Point => [u * dx - v * dy, u * dy + v * dx]
  const tip = length - s / 2 / Math.sin(LEG)
  const back = tip - head * Math.cos(LEG)
  const spread = head * Math.sin(LEG)
  /*
    頭の線の端の角。side は上（1）か下（-1）の線、edge は外（1）か内（-1）の縁。線の端は
    線に直角に切るので、角は端の芯から線に直角に s / 2
  */
  const legEnd = (side: 1 | -1, edge: 1 | -1): readonly [number, number] => [
    back + edge * (s / 2) * Math.sin(LEG),
    side * (spread + edge * (s / 2) * Math.cos(LEG)),
  ]
  const ends = [legEnd(1, 1), legEnd(1, -1), legEnd(-1, -1), legEnd(-1, 1)] as const
  // 外形の角: 芯の始まりの両角・先の尖り・頭の線の端の角
  const corners = [
    local(0, s / 2),
    local(0, -s / 2),
    local(length, 0),
    ...ends.map(([u, v]) => local(u, v)),
  ]
  const xs = corners.map(([x]) => x)
  const ys = corners.map(([, y]) => y)
  const [left, right, top, bottom] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ]
  const [shiftX, shiftY] = [center[0] - (left + right) / 2, center[1] - (top + bottom) / 2]
  const place = (u: number, v: number): Point => {
    const [x, y] = local(u, v)
    return [x + shiftX, y + shiftY]
  }
  /*
    頭は塗りの形で描く（線で描くと、狭い V の内側の角で線の縁が折り返し、V の内が塗り
    つぶされた）。外の尖り → 上の線の端の外と内 → 内の角 → 下の線の端の内と外
  */
  const notch = tip - s / 2 / Math.sin(LEG)
  const [upOut, upIn, downIn, downOut] = ends.map(([u, v]) => place(u, v)) as [
    Point,
    Point,
    Point,
    Point,
  ]
  return {
    strokes: polyline(place(0, 0), place(notch, 0)),
    fills: polygon(place(length, 0), upOut, upIn, place(notch, 0), downIn, downOut),
    left: left + shiftX,
    right: right + shiftX,
    top: top + shiftY,
    bottom: bottom + shiftY,
  }
}

/*
  矢印の字。高さの真ん中は字の高さの真ん中より少し下（-9.5）——英字の小文字と和文の真ん中の
  あいだで、本文の書体の字に並べても浮かない
*/
const ARROW_AXIS = -9.5
const arrowLetter = (angle: number): Letter => {
  const width = (s: number) => {
    const { left, right } = arrowShape(s, angle, [0, 0])
    return right - left
  }
  return {
    width,
    side: [1.4, 1.4],
    draw: (s, x) => {
      const shape = arrowShape(s, angle, [x + width(s) / 2, ARROW_AXIS])
      // 箱は外形ちょうどより少しだけ広く（尖りの先を箱で削らない）
      return {
        strokes: shape.strokes,
        fills: shape.fills,
        top: shape.top - 0.01,
        bottom: shape.bottom + 0.01,
        left: shape.left - 0.01,
        right: shape.right + 0.01,
      }
    },
  }
}

// 長音記号つきの母音（ローマ字の名前の Ō・Ū ……）。字の上に横線
const macron = (base: Letter): Letter => ({
  width: base.width,
  side: base.side,
  draw: (s, x) => {
    const drawn = base.draw(s, x)
    const width = base.width(s)
    const length = Math.min(9, Math.max(5, width * 0.6))
    const left = x + (width - length) / 2
    return {
      ...drawn,
      strokes: `${drawn.strokes}M${round(left)} -23.8H${round(left + length)}`,
      top: -23.8 - bar(s),
      left: Math.min(x, left),
      right: Math.max(drawn.right ?? x + width, left + length),
    }
  },
})

export const LETTERS = { O, P, U, S, M, E } as const

/*
  書体に入れる字。小文字は大文字と同じ形にする（この書体は大文字だけの書体で、
  text-transform を付け忘れても小文字だけが別の書体に落ちない）
*/
export const GLYPHS: readonly { name: string; chars: string; letter: Letter }[] = [
  ...Object.entries({
    A,
    B,
    C,
    D,
    E,
    F,
    G,
    H,
    I,
    J,
    K,
    L,
    M,
    N,
    O,
    P,
    Q,
    R,
    S,
    T,
    U,
    V,
    W,
    X,
    Y,
    Z,
  }).map(([name, letter]) => ({ name, chars: `${name}${name.toLowerCase()}`, letter })),
  ...(
    [
      ['zero', zero],
      ['one', one],
      ['two', two],
      ['three', three],
      ['four', four],
      ['five', five],
      ['six', six],
      ['seven', seven],
      ['eight', eight],
      ['nine', nine],
    ] as const
  ).map(([name, letter], value) => ({ name, chars: `${value}`, letter })),
  { name: 'period', chars: '.', letter: period },
  { name: 'colon', chars: ':', letter: colon },
  { name: 'periodcentered', chars: '·', letter: middleDot },
  { name: 'hyphen', chars: '-‐–', letter: hyphen },
  { name: 'quotesingle', chars: "'’", letter: apostrophe },
  { name: 'slash', chars: '/', letter: slash },
  { name: 'parenleft', chars: '(', letter: paren(true) },
  { name: 'parenright', chars: ')', letter: paren(false) },
  { name: 'exclam', chars: '!', letter: exclamation },
  { name: 'question', chars: '?', letter: question },
  { name: 'plus', chars: '+', letter: plus },
  { name: 'arrowright', chars: '→', letter: arrowLetter(0) },
  { name: 'arrowleft', chars: '←', letter: arrowLetter(Math.PI) },
  { name: 'arrowup', chars: '↑', letter: arrowLetter(-Math.PI / 2) },
  { name: 'arrowdown', chars: '↓', letter: arrowLetter(Math.PI / 2) },
  { name: 'uni2197', chars: '↗', letter: arrowLetter(-Math.PI / 4) },
  { name: 'Amacron', chars: 'Āā', letter: macron(A) },
  { name: 'Emacron', chars: 'Ēē', letter: macron(E) },
  { name: 'Imacron', chars: 'Īī', letter: macron(I) },
  { name: 'Omacron', chars: 'Ōō', letter: macron(O) },
  { name: 'Umacron', chars: 'Ūū', letter: macron(U) },
]

// 語と語のあいだ
export const SPACE = 7
