import { describe, expect, it } from 'vitest'
import { TechLogo } from '../src/ui/components'
import { techMark } from '../src/ui/tech-logos'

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
