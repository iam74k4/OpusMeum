import { describe, expect, it } from 'vitest'
import { aboutParts } from '../src/blocks'
import { figureOf, PICTURE_EXAMPLES, pictureError, pictureOf } from '../src/lib/figure'

describe('figureOf', () => {
  it('単位のそろった整数の行が2行以上なら、マス目の量', () => {
    expect(figureOf('見込み | 40 | 人日\n実績 | 4 | 人日')).toEqual({
      kind: 'amounts',
      rows: [
        { label: '見込み', amount: 40, unit: '人日' },
        { label: '実績', amount: 4, unit: '人日' },
      ],
    })
  })

  it('マスで数えられないもの・比べられないものは文のまま', () => {
    for (const text of [
      '見込み | 40 | 人日',
      '見込み | 41 | 人日\n実績 | 4 | 人日',
      '見込み | 4.5 | 人日\n実績 | 4 | 人日',
      '見込み | 0 | 人日\n実績 | 4 | 人日',
      '全社 | 約500 | 名\n社外 | 約200 | 名',
      '見込み | 40 | 人日\n実績 | 4 | 時間',
      '見込み | 40\n実績 | 4',
      '見込み | 40 | 人日 | 余り\n実績 | 4 | 人日',
      '基本設計 → 実装 → テスト',
      'ふつうの文です。',
    ])
      expect(figureOf(text), text).toBeNull()
  })

  it('一覧へのリンクだけの段落は作品の並び。文の中のリンクと、ほかの行き先は文のまま', () => {
    expect(figureOf('[Projects](/projects)')).toEqual({ kind: 'works' })
    expect(figureOf('[つくったもの](/projects)')).toEqual({ kind: 'works' })
    expect(figureOf('一覧は [Projects](/projects)')).toBeNull()
    expect(figureOf('[Contact](/contact)')).toBeNull()
  })
})

describe('pictureOf', () => {
  const of = (...paragraphs: string[]) => pictureOf({ heading: '見出し', paragraphs })

  it('小見出しのすぐ下の「図 | 種類 | …」を絵にする', () => {
    expect(of('図 | ロゴ | C# | .NET', '文です。')).toEqual({
      kind: 'logos',
      names: ['C#', '.NET'],
    })
    expect(of('図 | 流れ | 設計 | コーディング | テスト')).toEqual({
      kind: 'flow',
      steps: ['設計', 'コーディング', 'テスト'],
    })
    // 4つ目は、最後の工程から1つ前へ戻る線の字
    expect(of('図 | 流れ | 設計 | コーディング | 自動テスト | NG')).toEqual({
      kind: 'flow',
      steps: ['設計', 'コーディング', '自動テスト'],
      back: 'NG',
    })
    expect(of('図 | 問答 | ドキュメント | 問い合わせ | 回答')).toEqual({
      kind: 'answer',
      source: 'ドキュメント',
      question: '問い合わせ',
      answer: '回答',
    })
    expect(of('図 | 発表 | AI 活用事例')).toEqual({ kind: 'talk', topic: 'AI 活用事例' })
    expect(of('図 | 発表 | AI 活用事例 | 約200名')).toEqual({
      kind: 'talk',
      topic: 'AI 活用事例',
      crowd: '約200名',
    })
    expect(of('図 | アプリ')).toEqual({ kind: 'apps' })
  })

  it('2行の量は、2つを見比べる絵。描けない量は文の中の図のまま', () => {
    expect(of('見込み | 40 | 人日\n実績 | 4 | 人日')).toEqual({
      kind: 'cells',
      whole: { label: '見込み', amount: 40, unit: '人日' },
      part: { label: '実績', amount: 4, unit: '人日' },
    })
    expect(of('前 | 4 | 人日\n後 | 40 | 人日')).toBeNull()
    expect(of('A | 4 | 人日\nB | 3 | 人日\nC | 2 | 人日')).toBeNull()
  })

  it('小見出しの無い塊と、2つ目より後の段落は絵にしない', () => {
    expect(pictureOf({ heading: null, paragraphs: ['図 | 発表 | 題'] })).toBeNull()
    expect(of('文です。', '図 | 発表 | 題')).toBeNull()
    expect(of('[Projects](/projects)')).toBeNull()
  })
})

describe('pictureError', () => {
  const error = (bio: string) => pictureError(aboutParts(bio))

  it('管理画面のヒントに出す例は、どれもそのまま通る', () => {
    for (const example of PICTURE_EXAMPLES) {
      expect(error(`見出し:\n\n${example}\n\n文です。`), example).toBeNull()
    }
  })

  it('図にできない行と、置き場の違う行を名指しする', () => {
    for (const line of [
      '図 | ロゴ | COBOL',
      '図 | 流れ | 設計 | テスト',
      '図 | 流れ | 設計 | | テスト',
      '図 | 流れ | 設計 | 実装 | テスト | NG | 公開',
      '図 | 発表',
      '図 | 発表 | 題 | 約200名 | 約500名',
      '図 | アプリ | AppMixer',
      '図 | 知らない種類 | 字',
      '図｜発表｜題',
      '図 | 発表 | 題\n続けて書いた文です。',
    ]) {
      const [first] = line.split('\n')
      expect(error(`見出し:\n\n${line}`), line).toContain(`「${first}」を図にできません`)
    }
    expect(error('図 | 発表 | 題')).toContain('小見出し')
    expect(error('見出し:\n\n文です。\n\n図 | 発表 | 題')).toContain('小見出し')
  })

  it('「図」で始まるだけの文は見ない', () => {
    expect(error('図で説明します。\n\n見出し:\n\n図は 1 | 2 の形です。')).toBeNull()
  })
})
