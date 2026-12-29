import { parseLines } from './format'

/*
  紹介文の段落のうち、文ではなく図で見せるもの（個人ページの About。components.tsx の
  AboutParts）。どれにも当たらない段落は文のまま。

    量      「見込み | 40 | 人日」の行だけの段落（2行以上）。1つを1マスにする
    作品    「[Projects](/projects)」だけの段落。アイコンを持つ作品の並びになる（作品が無ければ
            リンクのまま）
    絵      「図 | 種類 | 図の中の字 …」の1行だけの段落。小見出しのすぐ下に置くと、その塊の
            上に載る（種類は PICTURE_KINDS。描くのは src/ui/pictures.tsx）

  量は、マスで数えられて（CELLS_MAX までの整数）単位のそろう行だけ。人数のように、比べても
  何も分からないものの図は持たない（作って外した）。
*/
export type Amount = { label: string; amount: number; unit: string }

// 名前で選べるロゴ。形は src/ui/pictures.tsx の LOGOS（足すときは2か所。型が片方だけを落とす）
export const LOGO_NAMES = ['C#', '.NET'] as const
export type LogoName = (typeof LOGO_NAMES)[number]
const isLogoName = (name: string): name is LogoName =>
  (LOGO_NAMES as readonly string[]).includes(name)

export type Picture =
  // マス目。whole のうち part だけを塗る（量の2行から。pictureOf）
  | { kind: 'cells'; whole: Amount; part: Amount }
  | { kind: 'logos'; names: LogoName[] }
  | { kind: 'loop'; steps: string[] }
  | { kind: 'answer'; source: string; question: string; answer: string }
  | { kind: 'talk'; topic: string }
  // 作品の画像。題で引く（画像を差し替えれば、ここも替わる）
  | { kind: 'work'; title: string }

export type Figure =
  { kind: 'amounts'; rows: Amount[] } | { kind: 'works' } | { kind: 'picture'; picture: Picture }

export const CELLS_MAX = 40

const WORKS = /^\[[^\]\n]+\]\(\/projects\)$/
// 全角の「｜」は parseLines が切らない。書き損じとして pictureErrors が拾えるよう、ここでは見る
const PICTURE_LINE = /^図\s*[|｜]/

/*
  「図 | 種類 | …」の種類。書き方の例は管理画面のヒントとエラーの文がそのまま読む。read は、
  図の中の字の数が合わなければ null
*/
const PICTURE_KINDS: {
  example: string
  name: string
  read: (cells: string[]) => Picture | null
}[] = [
  {
    name: 'ロゴ',
    example: `図 | ロゴ | ${LOGO_NAMES.join(' | ')}`,
    read: (cells) => {
      const names = cells.filter(isLogoName)
      return names.length && names.length === cells.length ? { kind: 'logos', names } : null
    },
  },
  {
    name: '輪',
    example: '図 | 輪 | テスト | エビデンス | NG を修正 | 再テスト',
    read: (steps) => (steps.length === 4 ? { kind: 'loop', steps } : null),
  },
  {
    name: '問答',
    example: '図 | 問答 | ドキュメント | 問い合わせ | 回答',
    read: ([source, question, answer, ...rest]) =>
      source && question && answer && !rest.length
        ? { kind: 'answer', source, question, answer }
        : null,
  },
  {
    name: '発表',
    example: '図 | 発表 | AI 活用事例',
    read: ([topic, ...rest]) => (topic && !rest.length ? { kind: 'talk', topic } : null),
  },
  {
    name: '作品',
    example: '図 | 作品 | 作品名',
    read: ([title, ...rest]) => (title && !rest.length ? { kind: 'work', title } : null),
  },
]

export const PICTURE_EXAMPLES = PICTURE_KINDS.map((kind) => kind.example)

function readPicture(text: string): Picture | null {
  const [row, ...more] = parseLines(text)
  const [mark, name, ...cells] = row ?? []
  if (mark !== '図' || more.length || cells.some((cell) => !cell)) return null
  return PICTURE_KINDS.find((kind) => kind.name === name)?.read(cells) ?? null
}

export function figureOf(text: string): Figure | null {
  if (WORKS.test(text)) return { kind: 'works' }
  const picture = readPicture(text)
  if (picture) return { kind: 'picture', picture }
  const rows: Amount[] = []
  for (const [label, value = '', unit, ...rest] of parseLines(text)) {
    const amount = /^\d+$/.test(value) ? Number(value) : 0
    if (!label || !unit || rest.length || amount < 1 || amount > CELLS_MAX) return null
    rows.push({ label, amount, unit })
  }
  return rows.length > 1 && rows.every((row) => row.unit === rows[0]?.unit)
    ? { kind: 'amounts', rows }
    : null
}

/*
  塊の上に載る絵。小見出しのすぐ下の段落だけを見る——「図 | …」の行か、2行の量（全体と、
  そのうちのいくつか。見込み → 実績）。3行以上の量と、増えた量は1つのマス目に描けないので、
  文の並びの中の図のまま
*/
export function pictureOf(part: { heading: string | null; paragraphs: string[] }): Picture | null {
  const figure = part.heading ? figureOf(part.paragraphs[0] ?? '') : null
  if (figure?.kind === 'picture') return figure.picture
  if (figure?.kind !== 'amounts') return null
  const [whole, partOf, ...rest] = figure.rows
  return whole && partOf && !rest.length && partOf.amount <= whole.amount
    ? { kind: 'cells', whole, part: partOf }
    : null
}

/*
  描けない「図 | …」の行（管理画面の保存で弾く）。種類や字の数の違う行は文として、置き場の
  違う行（小見出しのすぐ下でない）は何も描かれずに、公開ページへ出てしまう
*/
export function pictureError(
  parts: { heading: string | null; paragraphs: string[] }[],
): string | null {
  for (const part of parts)
    for (const [index, text] of part.paragraphs.entries()) {
      const line = text.split('\n').find((one) => PICTURE_LINE.test(one.trim()))
      if (line === undefined) continue
      if (figureOf(text)?.kind !== 'picture')
        return `「${line.trim()}」を図にできません。前後に空行を入れ、次のどれかの形で書いてください: ${PICTURE_EXAMPLES.join('、')}`
      if (!part.heading || index > 0)
        return `「${line.trim()}」は、小見出し（末尾が : の1行）のすぐ下に置いてください`
    }
  return null
}
