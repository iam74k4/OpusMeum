import { describe, expect, it } from 'vitest'
import { GLYPHS, LEVEL, tall } from '../src/ui/letters'

/*
  字の形（src/ui/letters.ts）。ロゴ（SVG）と見出しの書体（scripts/font/outline.py）が同じ線を
  読む。どちらも線を縦に 1 / LEVEL 倍に伸ばした格子で太らせてから縮めるので、横の線だけが
  少し細くなる。書体の組み立ては Python なのでここでは動かせない——見るのは、線の書き方が
  どちらにも読める形に収まっていることと、伸ばし方
*/
describe('字の形', () => {
  it('線は、縦の座標と弧の縦の半径だけが伸びる', () => {
    const up = (value: number) => Math.round((value / LEVEL) * 1000) / 1000
    expect(LEVEL).toBeLessThan(1)
    expect(tall('M1 -20H3V-10L5 -9.3Z')).toBe(`M1 ${up(-20)}H3V${up(-10)}L5 ${up(-9.3)}Z`)
    expect(tall('C1 2 3 4 5 6')).toBe(`C1 ${up(2)} 3 ${up(4)} 5 ${up(6)}`)
    expect(tall('A9 9.3 0 1 0 19 -10')).toBe(`A9 ${up(9.3)} 0 1 0 19 ${up(-10)}`)
  })

  it('どの字も、伸ばせる命令と数だけで描く（ロゴと札の 2.6・見出しの 3.5）', () => {
    // 知らない命令は tall が黙って素通しするので、横の線だけが太い字が混ざる
    for (const { name, letter } of GLYPHS) {
      for (const stroke of [2.6, 3.5]) {
        const { strokes, fills } = letter.draw(stroke, letter.side[0])
        expect(strokes + fills, name).not.toBe('')
        for (const path of [strokes, tall(strokes), fills]) {
          expect(path, `${name} ${stroke}`).toMatch(/^[MLHVCAZ0-9 .-]*$/)
        }
      }
    }
  })
})
