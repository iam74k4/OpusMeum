import { describe, expect, it } from 'vitest'
import { figureOf } from '../src/lib/figure'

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
