import { describe, expect, it } from 'vitest'
import { TechLogo } from '../src/ui/components'
import { TECH_BEHAVIOR, TECH_MOTIONS } from '../src/ui/tech-behavior'
import { moves, TECHS, techMark } from '../src/ui/tech-logos'

describe('技術のロゴ', () => {
  it('名前で引く。大小は見ず、「 / 」でつないだ名前は1つ目で引く', () => {
    const csharp = techMark('C#')
    expect(csharp).toBeDefined()
    expect(techMark('c# ')).toBe(csharp)
    expect(techMark('Swift / SwiftUI')).toBe(techMark('Swift'))
    expect(techMark('.NET / ASP.NET')).toBe(techMark('.NET'))
    expect(techMark('IIS / Windows Server')).toBe(techMark('Windows Server'))
  })

  it('知らない名前と、技術でない項目には付けない', () => {
    // 前方一致で引くと、別の技術に他社のロゴが付く
    for (const label of ['', 'Go', 'Java EE', 'Oracle Cloud', '基本設計 / 詳細設計']) {
      expect(techMark(label), label).toBeUndefined()
    }
  })

  it('外してほしいと言われたロゴは、字の札に替えられる（読み上げは名前だけ）', () => {
    const html = String(TechLogo({ mark: { letters: 'Dk' } }))
    expect(html).toBe('<span class="tech__letters" aria-hidden="true">Dk</span>')
    expect(html).not.toContain('<svg')
  })
})

describe('技術のロゴの動き', () => {
  const drawn = TECHS.filter((tech) => 'path' in tech)

  it('ロゴごとに別の動きを1つずつ持ち、使われない動きを残さない', () => {
    const used = drawn.map((tech) => tech.motion).filter((motion) => motion !== undefined)
    expect(new Set(used).size).toBe(used.length)
    expect([...used].sort()).toEqual(Object.keys(TECH_MOTIONS).sort())
  })

  it('部品の始まりは絶対座標（動きは path を部品に切って描くので、相対だと切り離した部品がずれる）', () => {
    for (const tech of drawn) {
      expect(tech.path, tech.names[0]).toMatch(/^M/)
      expect(tech.path, tech.names[0]).not.toContain('m')
    }
  })

  it('動きだけを外せる。ロゴは止まったまま残り、動くロゴに数えない', () => {
    const mark = techMark('Docker')
    if (!mark || !('path' in mark)) throw new Error('Docker のロゴが無い')
    expect(String(TechLogo({ mark }))).toContain(' data-logo="docker" ')
    const still = String(TechLogo({ mark: { ...mark, motion: undefined } }))
    expect(still).toContain(mark.path)
    expect(still).not.toContain('data-logo')
    expect([moves('Docker'), moves('設計')]).toEqual([true, false])
  })

  it('<script> の中にそのまま置けて、外のものを読まない', () => {
    expect(TECH_BEHAVIOR).not.toMatch(/<\/script|<!--|https?:|fetch\(|innerHTML/i)
  })
})
