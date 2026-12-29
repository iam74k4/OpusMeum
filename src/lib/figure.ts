import { parseLines } from './format'

/*
  紹介文の段落のうち、文ではなく図で見せるもの（個人ページの About。components.tsx の
  StoryParts）。どちらにも当たらない段落は文のまま。

    量      「見込み | 40 | 人日」の行だけの段落（2行以上）。1つを1マスにする
    作品    「[Projects](/projects)」だけの段落。アイコンを持つ作品の並びになる（作品が無ければ
            リンクのまま）

  量は、マスで数えられて（CELLS_MAX までの整数）単位のそろう行だけ。工程や人数のように、
  文で足りるもの・比べても何も分からないものの図は持たない（作って外した）。
*/
export type Amount = { label: string; amount: number; unit: string }
export type Figure = { kind: 'amounts'; rows: Amount[] } | { kind: 'works' }

export const CELLS_MAX = 40

const WORKS = /^\[[^\]\n]+\]\(\/projects\)$/

export function figureOf(text: string): Figure | null {
  if (WORKS.test(text)) return { kind: 'works' }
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
