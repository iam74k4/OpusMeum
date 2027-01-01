import { beforeEach, describe, expect, it } from 'vitest'
import adminCss from '../public/admin.css'
import css from '../public/app.css'
import previewCss from '../public/preview.css'
import * as schema from '../src/db/schema'
import { ADMIN_BEHAVIOR } from '../src/ui/admin-behavior'
import { GLYPHS } from '../src/ui/letters'
import { ICON, LOGO_COLORS, WORDMARK } from '../src/ui/logo'
import { db, get, okText, resetDb, seedItem, signIn, touch } from './helpers'

beforeEach(resetDb)

/*
  見た目は1つ。前は管理画面の「見た目」でアクセント色（7色）と見出しの書体（3つ）を
  選べたが、Cavani を下敷きにした白と墨・Poppins とロゴの字に決めたあとは、色の付いた
  押し手や明朝・等幅の名札がその芯を崩した。選ぶ口ごと外した。
*/
describe('見た目は1つ', () => {
  it('公開ページは色や書体の印を持たない。設定の表に行があっても読まない', async () => {
    await db()
      .insert(schema.settings)
      .values([
        { key: 'theme.accent', value: 'ember' },
        { key: 'theme.typeface', value: 'serif' },
        { key: 'theme.layout', value: 'magazine' },
      ])
    await touch()
    const html = await okText('/')
    expect(html).not.toContain('data-accent')
    expect(html).not.toContain('data-typeface')
    expect(html).not.toContain('data-layout')
  })

  it('管理画面に「見た目」の画面も入口も無い', async () => {
    const signed = await signIn()
    expect((await signed('/admin/appearance')).status).toBe(404)
    const dashboard = await (await signed('/admin')).text()
    expect(dashboard).not.toContain('/admin/appearance')
    expect(dashboard).not.toContain('色と書体')
  })
})

/*
  コメントを落とした写し。CSS を見る検査は、生の css ではなくこちらを読む。

  ここの検査は CSS を文字列として探すので、規則の書き方を説明したコメントを
  規則そのものと取り違える。実際に3つが当たっていた。切り出しの起点が
  「そこは丸ごと @supports (height: 100svh) の内側にある」という :root の
  コメントに当たり、'overflow: clip' が弁のコメント（「外側の html と body は
  overflow: clip なので」）に当たり、'100svh' も :root のコメントに当たって
  いた。どれも、指している規則を丸ごと消しても緑のままだった。

  app.css は WHY を実測値つきで厚く書くのが決まりなので、放っておけば必ず
  また起きる。切り出す前に必ず通し、検査もこの写しに当てること。
*/
const bare = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '')

/* 検査はこの写しを読む。生の css を読むのは「読めているか」の1つだけ */
const sheet = bare(css)

/*
  管理画面だけの規則（public/admin.css）。公開ページは読まないので、公開ページの
  版面を見る検査は sheet だけを読む。段や書体の使い方のような「サイト全体の
  決まり」は、両方を1つにした sheets を読む——片方だけ見ると、管理画面の側に
  生の値や 11px の和文を足しても緑のままになる。
*/
const adminSheet = bare(adminCss)
const sheets = `${sheet}\n${adminSheet}`

describe('CSS の読み込み', () => {
  it('CSS を読めている（読めていないと、以下の検査が素通りする）', () => {
    expect(css.length).toBeGreaterThan(1000)
    expect(adminCss.length).toBeGreaterThan(1000)
  })

  it('骨格のプリセットは持たない。公開ページの印は data-site', () => {
    /*
      骨格（左の柱・中央寄せ・雑誌風）を選べたころは、どの部品も3通りの並べ方で
      崩れないかを見張っていた。いまは上の帯・本文・足元の1つだけ
    */
    expect(sheet).not.toContain('data-layout')
    expect(sheet).toContain('body[data-site]')
  })

  it('読む段はどれも定義されている（消した段を読み続けない）', () => {
    /*
      未定義の var() は黙って既定値（色は継承、aspect-ratio は auto）に倒れ、画面は崩れても
      テストもブラウザも何も言わない。アクセントの6色を外した日、管理画面の注意の色
      （--ember）が黙って継承色になっていた。部品が style 属性で渡すものだけは除く——顔の
      大きさ（--avatar-size）と、打ち替える言葉の数・何番目の言葉か・字数・何番目の字か
      （components.tsx の TypedWords と HeroRoles）と、個人ページの図の字数・つまみの始まりの位置
      （pictures.tsx）・何番目のマスか（site-behavior.ts の PICTURES_INIT）
    */
    const fromStyle = ['--avatar-size', '--words', '--k', '--len', '--i', '--n', '--from', '--at']
    const defined = new Set([...sheets.matchAll(/(--[\w-]+)\s*:/g)].map(([, name]) => name))
    const missing = [...new Set([...sheets.matchAll(/var\((--[\w-]+)/g)].map(([, name]) => name))]
      .filter((name) => name && !defined.has(name))
      .filter((name) => !fromStyle.includes(name ?? ''))
    expect(missing).toEqual([])
  })

  it('色と書体のプリセットの指定を持たない', () => {
    expect(sheets).not.toContain('[data-accent')
    expect(sheets).not.toContain('[data-typeface')
  })
})

/*
  PERF-2。管理画面の規則（約 17KB）は app.css の中にあり、公開ページの訪問者の全員に
  配られていた。いまは public/admin.css に分け、公開ページは app.css だけを読む
  （どの外枠が何を読むかは test/headers.test.ts の「スタイルシート」）。
*/
describe('スタイルシートの分け方', () => {
  // 規則のセレクタに出てくるクラス名。括りの見出し（@media …）と keyframes の段は除く
  const classesOf = (source: string) =>
    new Set(
      [...source.matchAll(/([^{}]+)\{/g)]
        .map((found) => (found[1] ?? '').trim())
        .filter((selector) => !selector.startsWith('@') && !/^(from|to|\d+%)$/.test(selector))
        .flatMap((selector) => [...selector.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1])),
    )

  it('管理画面とプレビューは、ページの切り替えの動きをしない', () => {
    // プレビューの枠は直すたびに読み込み直す。切り替えの途中で枠の幅が変わると、ブラウザが中断して
    // エラーを出した（check:admin が時々落ちた）
    for (const source of [adminSheet, bare(previewCss)]) {
      expect(source).toMatch(/@view-transition \{\s*navigation: none;\s*\}/)
    }
    expect(sheet).toMatch(/@view-transition \{\s*navigation: auto;\s*\}/)
  })

  it('管理画面の部品の規則は admin.css にだけあり、app.css には無い', () => {
    const admin = classesOf(adminSheet)
    const shared = [...classesOf(sheet)].filter((name) => admin.has(name))
    expect(shared).toEqual([])
    // 代表を名指しで（上の突き合わせは、admin.css が空になっても緑になる）
    for (const name of ['admin-shell', 'admin-nav', 'btn', 'line', 'toggle', 'row', 'login']) {
      expect(admin.has(name), name).toBe(true)
    }
  })

  it('admin.css は値を持たない。:root も生の色も app.css の段を読む', () => {
    expect(adminSheet).not.toContain(':root')
    expect(adminSheet).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(adminSheet).not.toMatch(/\b(rgba?|hsla?)\(/)
  })

  it('保存のあと位置を戻したら、知らせを上に貼り、下の保存の帯より上に重ねる', () => {
    /*
      admin-behavior.ts が編集していた位置へ戻すと、頭の「保存しました」は画面の外に出る。
      付けるクラスの名前は script と admin.css の2か所にあるので、ここで突き合わせる
    */
    expect(ADMIN_BEHAVIOR).toContain("classList.add('flash--pinned')")
    const pinned = bodyOf(adminSheet, '.flash--pinned {')
    expect(pinned).toContain('position: sticky')
    const layer = (body: string) => Number(body.match(/z-index: (\d+)/)?.[1])
    expect(layer(pinned)).toBeGreaterThan(layer(bodyOf(adminSheet, '.form-foot,')))
  })

  it('フォームの部品・切り替え・さがす欄は、hidden を display より強くする規則と組で持つ', () => {
    /*
      切り替え（.parts）とさがす欄（.list-search）は hidden のまま出し、form-behavior.ts が外す。
      選んでいない部品（.part）と当たらない行（.row）は補助が hidden を付ける。4つとも display を
      持つので、hidden 属性の display: none が負ける——畳む規則が無いと、JS なしで動かない
      切り替えが出て、選んでいない部品もさがして外した行も全部出たままになる
    */
    for (const hidden of [
      '.part[hidden],\n.parts[hidden] {',
      '.list-search[hidden],\n.row[hidden] {',
    ]) {
      expect(bodyOf(adminSheet, hidden)).toBe('display: none;')
    }
    // 付けるのは補助（属性の名前は AdminForm.tsx と form-behavior.ts の2か所にある）
    expect(ADMIN_BEHAVIOR).toContain("querySelectorAll('[data-parts]')")
    expect(ADMIN_BEHAVIOR).toContain("querySelectorAll('[data-filter]')")
    // 切り替えは横に送る1行（折り返さない）で、的は --tap
    const parts = bodyOf(adminSheet, '.parts {')
    expect(parts).toContain('overflow-x: auto')
    expect(parts).not.toContain('flex-wrap')
    const tab = bodyOf(adminSheet, '.parts__tab,\n.pick__text {')
    expect(tab).toContain('min-height: var(--tap)')
    expect(tab).toContain('flex: none')
    // 選んだ部品は墨の四角（色だけでなく aria-selected で言う）
    expect(
      ruleWith(adminSheet, 'linear-gradient(var(--accent), var(--accent))').selector,
    ).toContain(".parts__tab[aria-selected='true']")
    // 切り替えが動いているあいだだけ、畳んだ欄の頭を出さない（JS なしでは頭を押して開ける）
    expect(
      bodyOf(adminSheet, '.form[data-parted] .part > .form-details > .form-details__summary {'),
    ).toBe('display: none;')
    expect(adminSheet).not.toMatch(
      /(?<!\[data-parted\] \.part > \.form-details > )\.form-details__summary \{\s*display: none/,
    )
  })

  it('管理画面の骨格は公開ページと同じ——上の帯と左の柱、いまの画面は同じ墨の四角', () => {
    /*
      左の列の頭にロゴを置き、一覧と欄を枠の箱で囲んでいたころは、公開ページと行き来するたびに
      別のサイトに見えた。帯の高さ・罫線・目次の印は公開ページと同じ段を読む
    */
    const wide = blockAt(adminSheet, '@media (min-width: 900px)')
    expect(bodyOf(adminSheet, '.admin-top {')).toContain('border-bottom: 1px solid var(--line)')
    expect(bodyOf(adminSheet, '.admin-nav__brand {')).toContain('min-height: var(--top-h)')
    expect(bodyOf(wide, '.admin-nav {')).toContain('border-inline-end: 1px solid var(--line)')
    // 目次と底の手は2組あり、見えるのは片方だけ（900 未満は帯と足元、以上は柱）
    expect(blockAt(adminSheet, '.admin-nav {')).toContain('display: none')
    expect(wide).toMatch(/\.admin-top > \.admin-nav__links,\s*\.admin-foot \{\s*display: none;/)
    // 目次と部品の切り替えの印は1本の規則で、公開ページの目次と同じ帯の高さと動き
    const chip = ruleWith(adminSheet, 'linear-gradient(var(--accent), var(--accent))')
    expect(chip.selector).toContain(".admin-nav__links a[aria-current='page']")
    expect(chip.body).toContain('var(--toc-chip-h)')
    expect(chip.body).toContain('animation: chip-fill')
    // 一覧の行と欄の並びは箱に入れない（公開ページと同じく罫線で区切る）
    for (const selector of ['.row {', '.line {', '.image-row {', '.login {', '.confirm {']) {
      expect(bodyOf(adminSheet, selector), selector).not.toMatch(/\bborder: 1px/)
    }
  })

  it('プレビューの見る幅の切り替えは広い画面でだけ出し、「スマホ」は枠を電話の幅にする', () => {
    /*
      狭い画面ではダイアログがもう電話の幅で、切り替えても何も変わらない——素では出さず、
      900 の括りで出す。枠の幅は :root の段（check:fit の設計サイズの電話と同じ 390）。付ける
      属性の名前（data-view）は AdminLayout・admin-behavior.ts・admin.css の3か所にある
    */
    expect(blockAt(adminSheet, '.editor-preview__views {')).toContain('display: none')
    expect(blockAt(adminSheet, '@media (min-width: 900px)')).toMatch(
      /\.editor-preview__views \{\s*display: flex;/,
    )
    const phone = bodyOf(adminSheet, ".editor-preview[data-view='phone'] iframe {")
    expect(phone).toContain('width: var(--admin-phone-width)')
    // 罫線は幅の外（内側に取ると、中の画面が電話の幅より 2px 狭い）
    expect(phone).toContain('box-sizing: content-box')
    expect(phone).toContain('max-width: 100%')
    expect(sheet).toMatch(/--admin-phone-width: 390px;/)
    expect(ADMIN_BEHAVIOR).toContain("panel.querySelectorAll('button[data-view]')")
    // 選んだほうは塗りで言うので、強制色では下線に言い直す（選んだ部品も同じ）
    const forced = blockAt(adminSheet, '@media (forced-colors: active)')
    expect(forced).toContain(".editor-preview__views [aria-pressed='true']")
    expect(forced).toContain(".parts__tab[aria-selected='true']")
  })

  it('保存の帯は1段——公開の切り替え・保存・プレビューだけを横に並べる', () => {
    /*
      キャンセルと削除も帯に居たころは、電話の幅で2段（136px）になり、貼り付いた帯が画面の
      6分の1を隠した。送ってきた先の欄が帯に隠れないための余白（--admin-bar-space）は帯の高さと
      組で、帯を太らせたらこの段も
    */
    const bar = bodyOf(adminSheet, '.form-foot,\n.form > .form-actions {')
    expect(bar).toContain('position: sticky')
    expect(bar).toContain('bottom: 0')
    expect(bar).toContain('env(safe-area-inset-bottom)')
    expect(adminSheet).not.toContain('.form-actions__right')
    expect(sheet).toMatch(/--admin-bar-space: 96px;/)
    // 削除は帯の外（いちばん後ろの部品の足元）に、的は --tap
    expect(bodyOf(adminSheet, '.delete-link {')).toContain('min-height: var(--tap)')
  })

  it('作品のリンクの組は罫線で区切る（1列に積んでも、どの URL がどのラベルの組か分かる）', () => {
    /*
      狭い画面ではラベルと URL が1列に積まれる。同じ間隔で6段に並んでいたころは、
      どの URL がどのラベルの組か見分けられなかった。組はほかの欄と同じ罫線の行（.line）で、
      組の中には線も間も足さない
    */
    const line = bodyOf(adminSheet, '.line {')
    expect(line).toContain('border-top: 1px solid var(--line)')
    expect(line).not.toContain('gap')
    expect(adminSheet).not.toContain('.link-row')
  })

  it('画像の行の枠は絵に合わせず、ファイルの欄は補助が動くときだけ隠す', () => {
    // 絵を流れに置くと、読み込んだ瞬間に行が伸び、縦長の絵1枚で並びが画面を超える
    for (const figure of ['.image-row__figure', '.kept__figure']) {
      expect(bodyOf(adminSheet, `${figure} {`), figure).toMatch(/aspect-ratio: /)
      expect(bodyOf(adminSheet, `${figure} {`), figure).toContain('position: relative')
    }
    expect(bodyOf(adminSheet, '.image-row__figure :is(img, video) {')).toContain('contain')
    /*
      選んだ絵を見本に出すのは補助（shots-behavior.ts）。補助が無いのに欄まで隠すと、選んだ
      ファイルの名前がどこにも出ない
    */
    expect(adminSheet).toMatch(/body\[data-swaps\] \.swap__input,\s*\.drop__input \{/)
    expect(adminSheet).not.toMatch(/[},]\s*\.swap__input\s*[,{]/)
    expect(ADMIN_BEHAVIOR).toContain("document.body.dataset.swaps = ''")
  })

  it('admin.css のメディアクエリも 600 / 900 と入力手段・表示設定だけ', () => {
    const queries = [...new Set(adminSheet.match(/@media[^{]+/g)?.map((q) => q.trim()))].sort()
    expect(queries).toEqual(
      [
        '@media (forced-colors: active)',
        '@media (hover: hover)',
        '@media (min-width: 600px)',
        '@media (min-width: 900px)',
        '@media (pointer: coarse)',
      ].sort(),
    )
  })

  it('強制色では公開状態を標準の入力部品で見せる', () => {
    const forced = blockAt(adminSheet, '@media (forced-colors: active)')
    for (const selector of ['.toggle input {']) {
      const input = bodyOf(forced, selector)
      expect(input).toContain('opacity: 1')
      expect(input).toContain('width: var(--switch-knob)')
      expect(input).toContain('height: var(--switch-knob)')
      expect(input).not.toContain('appearance: none')
    }
    expect(bodyOf(forced, '.toggle__track {')).toContain('display: none')
    // 通常の表示は既存の装飾を使い続ける。強制色の指定を括りの外へ出さない。
    expect(bodyOf(adminSheet, '.toggle input {')).toContain('opacity: 0')
  })
})

/*
  marker で始まる括り（@supports や @media）を、対応する閉じ括弧まで切り出す。
  「どこかに書いてある」ではなく「この括りの中に書いてある」を見るため。
  外枠の指定は、同じ1行でも括りの外にあると意味が変わる。
*/
const blockAt = (raw: string, marker: string) => {
  const source = bare(raw)
  const start = source.indexOf(marker)
  expect(start, `${marker} が見つからない`).toBeGreaterThan(-1)

  let depth = 0
  for (let i = source.indexOf('{', start); i < source.length; i += 1) {
    if (source[i] === '{') depth += 1
    if (source[i] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(start, i + 1)
    }
  }
  throw new Error(`${marker} の括りが閉じていない`)
}

/*
  CSS を規則の列として読む（後ろでの上書きを見つけるため）。

  下の ruleWith / bodyOf は、書いてある最初の1か所を切り出す。それだけだと、
  同じセレクタの規則が**後ろで**別の値に上書きされても緑のままだった——
  外枠の @supports の末尾に「.shell の高さを auto」「節の overflow を visible」を
  足しても、この文書の検査は 66 本とも緑だった（外枠が丸ごと効かないのに）。

  だから切り出した規則について、後ろに同じセレクタ（並びを全部含む）を持つ規則が
  あり、同じ性質を別の値にしていたら落とす——その性質は切り出した規則では一度も
  効かない。並びの一部だけを後ろで差し替える（`.detail, .detail__text` の間隔を
  `.detail__text` だけ詰める）のは、共通の規則を細かくする正しい書き方なので数えない。見るのは、同じ括りか、
  より外側（条件の少ない）の括りに書いた規則だけ——@media (min-width: 900px) の
  中で値を差し替えるのは、幅ごとの正しい書き方なので上書きとは数えない。

  字句の解析は素朴（入れ子の規則を持たず、文字列の中に { } ; が無い）で足りる。
  app.css と admin.css はそう書いてあり、書き方が変わったら閉じ括弧の数が合わず
  例外になる。構文解析の依存（css-tree・postcss）を足さないのは、見たいのが
  「規則・括り・宣言」の3つだけで、それ以上の解析は検査の確かさを増やさないため。
  効いているかどうかの最後の確かめは npm run check:fit（ブラウザが解いた値を見る）。
*/
type CssRule = {
  start: number
  end: number
  context: string[]
  selectors: string[]
  decls: [string, string][]
}

const squash = (text: string) => text.replace(/\s+/g, ' ').trim()

// 括弧の外の区切り文字で分ける（:is(.a, .b) の中のコンマで割らない）
const splitTop = (text: string, by: string) => {
  const parts: string[] = []
  let depth = 0
  let from = 0
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1
    if (text[i] === ')') depth -= 1
    if (text[i] === by && depth === 0) {
      parts.push(text.slice(from, i))
      from = i + 1
    }
  }
  parts.push(text.slice(from))
  return parts.map(squash).filter(Boolean)
}

const rulesCache = new Map<string, CssRule[]>()
const rulesOf = (source: string): CssRule[] => {
  const cached = rulesCache.get(source)
  if (cached) return cached
  const rules: CssRule[] = []
  const stack: string[] = []
  let from = 0
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]
    if (char === '{') {
      const prelude = squash(source.slice(from, i))
      if (prelude.startsWith('@')) {
        stack.push(prelude)
        from = i + 1
        continue
      }
      const close = source.indexOf('}', i)
      const body = source.slice(i + 1, close)
      rules.push({
        start: i,
        end: close,
        context: [...stack],
        selectors: splitTop(prelude, ','),
        decls: splitTop(body, ';').flatMap((decl) => {
          const colon = decl.indexOf(':')
          return colon < 0 ? [] : [[squash(decl.slice(0, colon)), squash(decl.slice(colon + 1))]]
        }) as [string, string][],
      })
      i = close
      from = i + 1
    } else if (char === '}') {
      if (stack.pop() === undefined) throw new Error(`${i} 文字目の閉じ括弧が余っている`)
      from = i + 1
    } else if (char === ';' && source.slice(from, i).trim().startsWith('@')) {
      from = i + 1 // @import のような、括りを持たない at 規則
    }
  }
  if (stack.length) throw new Error(`括りが閉じていない: ${stack.join(' > ')}`)
  rulesCache.set(source, rules)
  return rules
}

/*
  raw（sheet か adminSheet、またはその切り出し）の at 文字目を含む規則が、後ろで
  上書きされていないか。切り出しを渡されても、上書きは切り出しの外にも居るので、
  元の全体の中の位置に直して全体を見る。
*/
const expectNotOverridden = (raw: string, at: number) => {
  const source = bare(raw)
  const whole = [sheet, adminSheet].find((base) => base.includes(source))
  if (whole === undefined) throw new Error('切り出しの元（sheet / adminSheet）が分からない')
  const found = overridesAt(whole, whole.indexOf(source) + at)
  if (found.length) throw new Error(found.join('\n'))
}

// whole の offset 文字目を含む規則の宣言のうち、後ろで上書きされているもの
const overridesAt = (whole: string, offset: number): string[] => {
  const rules = rulesOf(whole)
  const rule = rules.find((one) => one.start <= offset && offset <= one.end)
  if (!rule) throw new Error(`${offset} 文字目は規則の中ではない`)

  const within = (outer: string[]) => outer.every((one, i) => rule.context[i] === one)
  const later = rules.filter(
    (other) =>
      other.start > rule.end &&
      other.context.length <= rule.context.length &&
      within(other.context) &&
      rule.selectors.every((selector) => other.selectors.includes(selector)),
  )
  return rule.decls.flatMap(([property, value]) =>
    later.flatMap((other) => {
      const again = other.decls.find(([name]) => name === property)
      return again && again[1] !== value
        ? [
            `${rule.selectors.join(', ')} の ${property}: ${value} は、後ろの ` +
              `${other.selectors.join(', ')} { ${property}: ${again[1]} } に上書きされている`,
          ]
        : []
    }),
  )
}

/*
  宣言を1つ指して、それが書いてある規則をセレクタごと切り出す。

  blockAt と違って「どこかに書いてある」では足りない場所のため。同じ値が
  2か所に書いてあっても、付いているセレクタが違えば意味が違う（目次の帯の
  nowrap と、絞り込みの帯の nowrap）。

  切り出した規則が後ろで上書きされていたら落とす（expectNotOverridden）。
*/
const ruleWith = (raw: string, decl: string) => {
  const source = bare(raw)
  const at = source.indexOf(decl)
  expect(at, `${decl} が見つからない`).toBeGreaterThan(-1)
  expectNotOverridden(raw, at)

  const open = source.lastIndexOf('{', at)
  // 直前の規則の閉じ括弧か、括りの開き括弧。近いほうが自分のセレクタの頭
  const head = Math.max(source.lastIndexOf('}', open), source.lastIndexOf('{', open - 1))
  const selector = source.slice(head, open)
  return {
    // 切り出しの頭に残る直前の規則の '}' や、括りの '{' を落とす
    selector: selector.replace(/^[{}\s]+/, '').trim(),
    body: source.slice(open + 1, source.indexOf('}', at)).trim(),
  }
}

/*
  ruleWith の逆向き。セレクタを指して、その規則に何が書いてあるかを見る。
  「この1本に4行そろっているか」を確かめたいときのため——2行だけ写して
  持ってきた、という壊れ方は宣言の存在だけでは捕まらない。

  こちらも、後ろで上書きされていたら落とす。
*/
const bodyOf = (raw: string, selector: string) => {
  const source = bare(raw)
  const at = source.indexOf(selector)
  expect(at, `${selector} が見つからない`).toBeGreaterThan(-1)

  const open = source.indexOf('{', at)
  expectNotOverridden(raw, open)
  return source.slice(open + 1, source.indexOf('}', open)).trim()
}

// 公開のシートの @keyframes を名前で引く（見出しの行から閉じ括弧まで。無ければ落とす）
const keyframesOf = (name: string) => {
  const at = sheet.indexOf(`@keyframes ${name} {`)
  expect(at, `@keyframes ${name} が見つからない`).toBeGreaterThan(-1)
  const frames = sheet.slice(at)
  return frames.slice(0, frames.indexOf('}\n}') + 3)
}

describe('CSS を読む道具', () => {
  it('同じセレクタの規則が後ろで同じ性質を上書きしていたら見つける', () => {
    // 外枠の値を末尾で消す、という壊れ方の縮図。@media の中の差し替えは数えない
    const css = [
      '@supports (height: 100svh) {',
      '  :where(body) .shell { height: var(--screen-h); display: grid; }',
      '  @media (min-width: 900px) { :where(body) .shell { height: 50vh; } }',
      '  :where(body) .shell { height: auto; }',
      '}',
      '.detail, .detail__text { gap: 2px; }',
      '.detail__text { gap: 1px; }',
    ].join('\n')
    const found = overridesAt(css, css.indexOf('height: var(--screen-h)'))
    expect(found).toHaveLength(1)
    expect(found[0]).toContain('height: auto')
    // 並びの一部だけを細かくするのは上書きではない
    expect(overridesAt(css, css.indexOf('gap: 2px'))).toEqual([])
  })

  it('外枠の要の規則は、後ろで上書きされていない', () => {
    const frame = blockAt(sheet, '@media screen')
    for (const decl of [
      'min-height: var(--screen-h)',
      'position: sticky',
      'scroll-padding-top: var(--top-clear)',
      'align-content: safe start',
    ]) {
      expect(() => ruleWith(frame, decl), decl).not.toThrow()
    }
  })
})

/*
  公開ページのレイアウトは app.css にしかない。外枠の1行が消えても TypeScript は
  黙っているし、描いた HTML も変わらない。出るのは「長い中身がページの外で切られる」
  「目次が一番上に置き去りになる」ページだけで、それに気付ける場所がここと
  npm run check:fit しかない。だから値ではなく規則の存在そのものを見張る。
*/
describe('ページの外枠', () => {
  /*
    公開ページは縦にスクロールする（CLAUDE.md の「公開ページは縦に読む」）。以前は
    html と body を overflow: clip で止め、.shell の高さを画面ちょうどに決め打ち、
    溢れを節の弁（overflow: auto）で受けていた。どれか1つが戻ると、長くなった中身が
    ページの外で黙って切られるか、ページの中にもう1つのスクロール箱ができる
  */
  it('html と body はページを止めない（clip / hidden / 高さの決め打ちを持たない）', () => {
    const outer = /(^|[\s>(])(html|body)(\[[^\]]*\]|:[a-z-]+\([^)]*\))*\)*$/
    for (const rule of rulesOf(sheet)) {
      if (!rule.selectors.some((selector) => outer.test(selector))) continue
      for (const [property, value] of rule.decls) {
        const where = `${rule.selectors.join(', ')} { ${property}: ${value} }`
        if (property.startsWith('overflow')) expect(value, where).not.toMatch(/clip|hidden/)
        if (property === 'height') expect(value, where).not.toBe('100%')
        expect(property, where).not.toBe('overscroll-behavior')
      }
    }
  })

  it('節は弁を持たない。スクロール箱はページ1つだけ', () => {
    // 節の overflow: auto・overscroll-behavior・scrollbar-gutter はどれも弁のためのもの
    for (const rule of rulesOf(sheet)) {
      if (!rule.selectors.some((selector) => selector.includes('main > :is(.hero, section)')))
        continue
      for (const [property] of rule.decls) {
        expect(property, rule.selectors.join(', ')).not.toMatch(
          /^(overflow|overscroll-behavior|scrollbar-gutter)/,
        )
      }
    }
    expect(sheet).not.toContain('scrollbar-gutter')
  })

  it('画面1つぶんの高さを :root で持ち、読むのは body の min-height だけ', () => {
    // 値そのものを見る（'100svh' がどこかにある、では括りの条件にも当たる）
    expect(bodyOf(sheet, ':root {')).toContain('--screen-h: calc(100svh')
    expect(sheet).not.toContain('--screen-h: 100vh')

    /*
      height ではなく min-height。高さを決め打つと、中身が長い画面ではページの外へ
      切られる（以前はそれを避けるために中身を画面ごとに割っていた）。min-height
      なら、短いページでも足元が画面の底に座り、長いページはページごと伸びる
    */
    const frame = blockAt(sheet, '@media screen')
    expect(ruleWith(frame, 'min-height: var(--screen-h)').selector).toBe('body[data-site]')
    // 読むのは body の min-height と、900 以上で画面に貼り付ける左の柱の高さの2か所だけ
    expect(sheet.match(/var\(--screen-h\)/g)).toHaveLength(2)
    expect(ruleWith(frame, 'height: calc(var(--screen-h)').selector).toBe('.pillar')
    /*
      表紙（1画面ぶんの高さを下限に持つ入口と締め）は持たない。入口の字の下が空いたまま
      足元が次の画面へ押し出されていた。足元は body の min-height が画面の底に置く
    */
    expect(sheet).not.toMatch(/--cover-h\b/)
  })

  it('body は縦の flex で、本文が残りを受ける（足元を画面の途中に浮かせない）', () => {
    const frame = blockAt(sheet, '@media screen')
    const body = bodyOf(frame, 'body[data-site] {')
    expect(body).toContain('display: flex')
    expect(body).toContain('flex-direction: column')
    expect(bodyOf(frame, 'body[data-site] > .frame {')).toContain('flex: 1 0 auto')
  })

  it('節は grid で上から置く。flex のままだと寄せ方が黙って効かなくなる', () => {
    /*
      この1行が落ちると、すぐ下の align-content（節は上揃え）が黙って効かなくなる。
      .hero は素で display: flex + flex-direction: column——縦並びの flex では交差軸が
      横なので、align-content は上下ではなく左右を動かす指定に変わる
    */
    const frame = blockAt(sheet, '@media screen')
    const panel = ruleWith(frame, 'align-content: safe start')

    expect(panel.body).toContain('display: grid')
    expect(panel.selector).toContain('main > :is(.hero, section)')
  })

  it('一覧の行の説明は行数で切らない。タグと行き先も畳まない（一覧は1ページに縦に並ぶ）', () => {
    /*
      1画面に収めていたころは、説明を行数で止め（--card-lines）、電話と画像の行では
      タグと行き先を畳んでいた（--card-extras）。「何であるか。何をしたか。」の2文目が
      カードからほぼ読めない幅があった。いまは Projects が1ページで縦に伸びるので、
      一覧の行は書いたぶんを全部出す。止める段が1つでも残ると、どこかの幅で黙って切れる
    */
    expect(sheet).not.toMatch(/line-clamp/)
    expect(sheet).not.toContain('--card-lines')
    expect(sheet).not.toContain('--card-extras')
    expect(sheet).not.toContain('card--lean')
  })

  it('外枠は画面にだけ当てる。紙は @media print が受け、外枠を解き直さない', () => {
    // 紙には貼り付ける帯も1画面ぶんの表紙も要らない。括りの外に書くと、印刷で
    // 表紙の高さが紙1枚ぶん空く
    expect(sheet.match(/@media screen/g)).toHaveLength(1)
    const print = blockAt(sheet, '@media print')
    expect(print).not.toContain('.shell {')
    expect(print).not.toMatch(/overflow|height/)
  })

  it('節の見出しは上揃え。どの画面でも見出しが同じ高さから始まる', () => {
    /*
      上下中央に寄せていたころは、見出しの高さが中身の量で決まり、画面ごとに
      跳ねていた。節は上端から置き、見出しを錨にする（帯の罫線から本文の上の余白
      --page-pad ぶん下）。そろっていることは npm run check:fit が画素で測る
      （同じ寸法の中で 1px 以内）
    */
    const frame = blockAt(sheet, '@media screen')
    expect(bodyOf(frame, ':where(body[data-site]) main > :is(.hero, section) {')).toContain(
      'align-content: safe start',
    )
    // 左右は上の帯・足元と同じ --frame-x（本文の左の軸が、どの幅でもロゴの左端にそろう）
    expect(ruleWith(sheet, 'padding: var(--page-pad) var(--frame-x)').selector).toBe(
      '.frame > main',
    )
    expect(bodyOf(sheet, ':is(.top, .foot) {')).toContain('padding-inline: var(--frame-x)')

    // 外枠のどの寄せ方にも safe を付ける。素の center / end は、中身が容器を超えた
    // 瞬間に上端を容器の外へ押し出す
    expect(frame).not.toMatch(/align-content: (center|end|start)/)
    expect(sheet).not.toContain('align-content: center')
  })

  it('上の帯は貼り付き、地を敷いて本文より手前に出る', () => {
    const frame = blockAt(sheet, '@media screen')
    const top = bodyOf(frame, ':where(body[data-site]) .top {')
    expect(top).toContain('position: sticky')
    expect(top).toContain('top: 0')
    /*
      z-index は 2。一覧の行の中のリンク（覆いの上に出す 1）より上でないと、送った本文が
      帯の上に描かれる
    */
    expect(top).toContain('z-index: 2')
    expect(sheet.match(/z-index: 1;/g)?.length).toBeGreaterThan(0)
    expect(sheet).not.toMatch(/z-index: [3-9];/)
    // 地は素の .top が敷く（貼り付いた帯の下を本文が流れても、字が重ならない）
    expect(bodyOf(sheet, '.top {')).toContain('background: var(--bg)')
  })

  it('送った先を帯の下に止める。空きは :root の段（帯の高さ + 間）', () => {
    expect(bodyOf(sheet, ':root {')).toContain('--top-clear: calc(var(--top-h) + var(--sp-5))')
    const frame = blockAt(sheet, '@media screen')
    expect(ruleWith(frame, 'scroll-padding-top: var(--top-clear)').selector).toBe(
      ':where(html:has(> body[data-site]))',
    )
    // なめらかに送るのは公開ページだけ。reduced-motion の素の html に譲る詳細度 0
    expect(bodyOf(sheet, ':where(html:has(> body[data-site])) {')).toContain(
      'scroll-behavior: smooth',
    )
  })

  it('上の帯の目次は1行のまま横に送る。切れている端をぼかし、最後の行き先は薄めない', () => {
    /*
      帯の段の数を中身で変えない（折り返すと帯が2段になり、貼り付いた帯が画面の上を
      食う）。600 以上で切れた先に気づく手がかりはこのぼかししか無い——帯は横にしか動かず、
      タッチ端末ではスクロールバーも出ない。電話は 320 まで溢れない（npm run check:fit）
    */
    const toc = bodyOf(sheet, '.toc {')
    for (const decl of [
      'flex: 1 1 0',
      'min-width: 0',
      'overflow-x: auto',
      'justify-content: safe flex-end',
    ]) {
      expect(toc, decl).toContain(decl)
    }
    expect(toc).not.toContain('flex-wrap: wrap')
    /*
      ぼかしの幅だけ右に空きを持ち、同じだけ右の余白へはみ出す。溢れていなければ
      ぼかしは空きに掛かるだけで、最後の行き先（Contact）は薄まらない
    */
    const faded = bodyOf(blockAt(sheet, '@media (min-width: 600px)'), '.toc {')
    expect(faded).toContain('mask-image: var(--fade-right)')
    expect(faded).toContain('padding-inline-end: var(--fade-w)')
    expect(faded).toContain('margin-inline-end: calc(var(--fade-w) * -1)')
    // ぼかしの幅は余白に収まる幅（はみ出してもページを横に動かさない）
    expect(bodyOf(sheet, ':root {')).toContain('--fade-w: min(var(--sp-6), var(--gutter))')

    // 絞り込みの帯も同じ手当て（899 以下）。片方だけだと、同じ形の帯が違う振る舞いをする
    const narrow = blockAt(blockAt(sheet, '@media screen'), '@media (max-width: 899px)')
    const filters = ruleWith(narrow, 'mask-image: var(--fade-right)')
    expect(filters.selector).toContain('.filters')
    expect(filters.body).toContain('padding-inline-end: var(--fade-w)')
    expect(filters.body).toContain('margin-inline-end: calc(var(--fade-w) * -1)')
    // 覆いは :root で決める。生の値を各セレクタに散らさない
    expect(sheet).toContain('--fade-right:')
  })

  it('外枠の目印は :where() で包み、詳細度を 0 にする', () => {
    /*
      骨格のプリセットは無くなったので、外枠が部品の規則に勝つための強さは要らない。
      目印（body[data-site]）は全部 :where() の中に置き、外枠の規則の強さは部品の
      セレクタだけで決まるようにする（body と本文の枠の名指しの2本だけは例外——
      骨格そのもので、部品が上書きする相手が居ない）
    */
    const frame = blockAt(sheet, '@media screen')
    const bare = (frame.match(/^\s*body\[data-site\][^\n]*\{/gm) ?? []).map((line) => line.trim())
    expect(bare).toEqual(['body[data-site] {', 'body[data-site] > .frame {'])
  })
})

/*
  外枠ではなく、部品の作法。どれも「壊れても HTML は変わらず、TypeScript も
  黙っている」種類の決まりなので、値ではなく規則の形を見張る。
*/
describe('部品の作法', () => {
  it('目次に番号は振らない。数えるものも置かない', async () => {
    await seedItem({ type: 'app', title: '壱' })

    /*
      目次の 01〜04 はブロックの並び順でしかなく、読む人に言うことが無い。
      落とすと .toc__num の opacity: 0.7（3.34:1 で AA 割れ）も同時に消える。
      画面の底で数えていたページャ（Projects 2 / 4）も外した——ページは節ごとに
      1つで、数える相手が無い
    */
    expect(sheet).not.toContain('.toc__num')
    expect(sheet).not.toContain('.pager')
    const projects = await okText('/projects')
    expect(projects).not.toContain('toc__num')
    expect(projects).not.toContain('class="pager')
  })

  it('足元の行き先は、著作権表示と見分けが付く', () => {
    /*
      足元は著作権表示と行き先（GitHub・Instagram・X・メール）だけ。行き先は印を添え、
      字も著作権表示より1段濃くする——同じ色の字が並ぶと、押せるものだと分からない
    */
    expect(bodyOf(sheet, '.socials a {')).toContain('color: var(--ink-mid)')
    expect(bodyOf(sheet, '.foot__meta {')).toContain('color: var(--ink-weak)')
    // 著作権表示の中にリンクは置かない
    expect(sheet).not.toContain('.foot__meta a')
  })

  it('足元は 600 未満で2段、600 以上で左右の1行。行き先の数で形を変えない', () => {
    // 折り返しに任せていたころは、行き先が2つの Contact だけ1行で右寄せになった
    expect(bodyOf(sheet, '.foot {')).toContain('flex-direction: column')
    const wide = blockAt(sheet, '@media (min-width: 600px)')
    const foot = bodyOf(wide, '.foot {')
    expect(foot).toContain('flex-direction: row')
    expect(foot).toContain('justify-content: space-between')
  })

  it('経歴の塊は、技術の塊と同じ組み方（縦に積み、600 以上は小見出しを左の列に）', () => {
    /*
      塊を横に並べ、行のあいだに罫線を引いていたころは、すぐ上の Skills で種類の区切りだった
      線が、ここでは学校と学校のあいだを切って見えた
    */
    expect(sheet).toContain('.skills,\n.career-groups {')
    expect(sheet).toContain('.skill-group + .skill-group,\n.career-group + .career-group {')
    const wide = blockAt(sheet, '@media (min-width: 600px)')
    expect(wide).toMatch(/\.skill-group,\s*\.career-group \{\s*display: grid/)
    expect(wide).toContain(':is(.skill-group, .career-group) > .side-head {')
  })

  it('経歴の行は左に名前、右に期間。幅は1行の長さまで', () => {
    expect(bodyOf(sheet, '.career li {')).toContain('grid-template-columns: minmax(0, 1fr) auto')
    expect(bodyOf(sheet, '.career {')).toContain('max-width: var(--measure)')
    expect(bodyOf(sheet, '.career :is(.org, .career__details) {')).toContain('grid-column: 1 / -1')
  })

  it('端末に字の大きさを足させない（iPhone の Safari は縮めた表示で小さい字だけを大きくする）', () => {
    // Career の期間・所属・小見出しが同じ大きさになり、章の見出しを追い越した。none は拡大まで止める
    const root = bodyOf(sheet, '\nhtml {')
    expect(root).toContain('-webkit-text-size-adjust: 100%')
    expect(root).toContain('\n  text-size-adjust: 100%')
  })

  it('Contact の連絡先の表は、行の面ごと押せて、矢印は行き先で決まる', () => {
    // 行いっぱいの覆い（一覧の行の題と同じ）。矢印はメールが →、外のサイト（別タブ）が ↗
    expect(bodyOf(sheet, '.contact-list__link::before {')).toContain('inset: 0')
    expect(bodyOf(sheet, '.contact-list__link::after {')).toContain("content: '↗'")
    expect(bodyOf(sheet, ".contact-list__link[href^='mailto:']::after {")).toContain("content: '→'")
    // 札の列の幅は :root の段。電話でも札の横に行き先を置き、いちばん狭い 320 でだけ下へ積む
    const row = ruleWith(sheet, 'grid-template-columns: var(--contact-label) minmax(0, 1fr)')
    expect(row.selector).toBe('.contact-list__row')
    expect(row.body).toContain('position: relative')
    expect(bodyOf(sheet, '.contact__ways,\n.doc-contact {')).toContain(
      'container: ways / inline-size',
    )
    expect(
      bodyOf(blockAt(css, '@container ways (max-width: 310px) {'), '.contact-list__row {'),
    ).toContain('grid-template-columns: minmax(0, 1fr)')
  })

  it('Contact の1文は入口のリード文と同じ段、行き先は受付状況と同じ本文の字で、下線は一覧の行の題と同じ', () => {
    // 1文を大見出しにしない。入口のリード文と同じ1本の規則で組む
    expect(bodyOf(sheet, '.hero__lead,\n.contact__lead {')).toContain('font-size: var(--fs-md)')
    // 行き先は送る欄の脇役。一覧の行の題の大きさで5つ並べていたころは、電話で欄を1画面ぶん下へ押した
    const to = bodyOf(sheet, '.availability dd,\n.contact-list dd {')
    expect(to).toContain('font-size: var(--fs-base)')
    expect(to).not.toContain('font-family')
    // 下線は字の幅だけに、左から伸ばす（.entry__link と同じ線）
    expect(bodyOf(sheet, '.contact-list__to {')).toContain(
      'background: linear-gradient(currentColor, currentColor) 0 100% / 0% 1px no-repeat',
    )
    const hover = blockAt(css, '@media (hover: hover) {')
    expect(
      bodyOf(hover, '.contact-list__row:has(.contact-list__link):hover .contact-list__to {'),
    ).toContain('background-size: 100% 1px')
  })

  it('画像の説明は番号の右の列いっぱいに使い、「Full size」は説明の下に置く', () => {
    // 3つを1行に並べていたころは、細い列で説明が4〜5行に割れ、1字だけの行が出た
    expect(bodyOf(sheet, '.gallery__caption {')).toContain(
      'grid-template-columns: auto minmax(0, 1fr)',
    )
    expect(bodyOf(sheet, '.gallery__open {')).toContain('grid-column: 2')
  })

  it('外に出るリンクは1つの流儀に揃え、記号を薄くしない', () => {
    /*
      作品の中のリンクは、このサイトでいちばん大事な操作子（初めて来た人を
      実物へ送り出す）なのに、本文と同じ --ink-mid だった。区別は opacity .6 の
      ↗（実効 3.97:1）と、地に対し 1.30:1 の罫線だけ。しかも色が変わるのは
      @media (hover: hover) の中だけで、タッチ端末では最後まで気づかれない。
      同じ「外に出る」動作の .band__go / .member__go に合わせる。
    */
    expect(bodyOf(sheet, '.links a {')).toContain('color: var(--accent)')
    expect(ruleWith(sheet, "content: '↗'").body).not.toContain('opacity')
    // 操作子や目次の番号を薄めない。装飾の明滅はこの契約の対象に含めない。
    const operations = rulesOf(sheet).filter((rule) =>
      rule.selectors.some((selector) => /\.links\b|\.toc(?:__num)?\b/.test(selector)),
    )
    expect(operations.length).toBeGreaterThan(0)
    for (const rule of operations) {
      for (const [property, value] of rule.decls) {
        if (property !== 'opacity') continue
        expect(value.replace(/\s*!important$/, ''), rule.selectors.join(', ')).toBe('1')
      }
    }
  })

  it('一覧の行は面ごと押せる。題のリンクの覆いを行に被せ、ほかのリンクはその上に出す', () => {
    /*
      題の字だけがリンクだと、押せる合図は行全体に出ているのに、説明を押しても
      何も起きない。入れ子の <a> は作れず、移動はリンクだけで成立させるので、題のリンクの
      ::after を行いっぱいに広げる
    */
    const cover = bodyOf(sheet, '.entry__link::after {')
    expect(cover).toContain("content: ''")
    expect(cover).toContain('position: absolute')
    expect(cover).toContain('inset: 0')
    // 覆いの基準は行。外すと覆いが節か外枠まで広がり、画面のどこを押しても作品へ飛ぶ
    expect(bodyOf(sheet, '.entry {')).toContain('position: relative')
    // 行の中のほかの行き先は覆いの上へ。出さないと、押しても覆いの下で作品のページへ行く
    for (const selector of ['.links a {', '.entry__member {']) {
      const rule = bodyOf(sheet, selector)
      expect(rule, selector).toContain('position: relative')
      expect(rule, selector).toContain('z-index: 1')
    }
  })

  it('一覧の行のフォーカスは行全体に、縁の内側に描く', () => {
    /*
      押せる面は行全体なので、輪郭も行全体。題の字に描いたままだと、輪郭だけが
      字幅に縮む。外へ離して描くと、上の行の罫線と重なって、どちらの行を囲んで
      いるのか読み分けにくい
    */
    expect(bodyOf(sheet, '.entry__link:focus-visible {')).toContain('outline: none')
    const ring = bodyOf(sheet, '.entry__link:focus-visible::after {')
    expect(ring).toContain('outline: var(--focus-ring) solid var(--accent)')
    expect(ring).toContain('outline-offset: calc(var(--focus-ring) * -1)')

    // 輪郭の太さは素の :focus-visible と同じ段。値を写さない
    expect(bodyOf(sheet, ':focus-visible {')).toContain('outline: var(--focus-ring) solid')
    expect(sheet).not.toContain('outline: 2px')
  })

  it('一覧の行の題の下線は左から伸び、行き先の下線は透明の線に色を入れて出す', () => {
    /*
      線の有り無しを切り替えると、下線がその場に現れる。題はふだんから幅 0 の線を持ち、
      マウスを重ねたときに左から伸ばす（押し手の色が左から満ちるのと同じ向き）
    */
    const title = bodyOf(sheet, '.entry__link {')
    expect(title).toContain('/ 0% 1px no-repeat')
    expect(title).toContain('transition: background-size var(--dur) var(--ease)')
    const hover = blockAt(sheet, '@media (hover: hover)')
    const lit = bodyOf(hover, ':is(.entry:has(.entry__link)):hover .entry__link {')
    expect(lit).toContain('background-size: 100% 1px')
    expect(lit).not.toContain('text-decoration: underline')
    // 行き先は押し手の形。下線ではなく、.cta と同じく左から色が満ちて応える
    expect(bodyOf(sheet, '.links a {')).toContain('/ 0% 100% no-repeat')
    expect(bodyOf(hover, '.links a:hover {')).toContain('background-size: 100% 100%')
  })

  it('ホバーで応えるのは、題にリンクを持つ行だけ', () => {
    /*
      slug の無い行は押してもどこへも行かない。応えると、押せる合図だけ出して
      押しても何も起きない面ができる。:has は :is() の中（知らないブラウザで列ごと
      捨てられないように）
    */
    const hover = blockAt(sheet, '@media (hover: hover)')
    expect(hover).not.toContain('.entry:hover')
    expect(bodyOf(hover, ':is(.entry:has(.entry__link)):hover .entry__go {')).toContain(
      'translate: var(--sp-2) 0',
    )
  })

  it('押して縮むのは面を押したときだけ。:has を手触りの列に混ぜない', () => {
    /*
      .entry:active にすると、中の Repository を押したときも行ごと縮む。
      列に :has を混ぜると、:has を知らないブラウザで列ごと捨てられ、ほかの
      部品の手触りまで消える
    */
    // 手触りの列（.cta:active から始まる1本）。管理画面の部品の列は admin.css に同じ形で
    const head = sheet.indexOf('.cta:active,')
    const list = sheet.slice(head, sheet.indexOf('{', head))
    expect(bodyOf(sheet, '.cta:active,')).toContain('scale: var(--press)')
    expect(list).toContain('.back:active')
    expect(list).toContain('.toc a:active')
    expect(list).not.toContain(':has(')
    expect(bodyOf(adminSheet, '.btn:active,')).toContain('scale: var(--press)')
    expect(bodyOf(sheet, '.entry:has(.entry__link:active) {')).toContain('scale: var(--press)')
  })

  it('「← Projects」は字の手。列いっぱいに伸びず、当たり判定は --tap', () => {
    // 節は grid。子の inline-flex は blockify され、既定の stretch で幅いっぱいに伸びる
    const back = bodyOf(sheet, '.back {')
    expect(back).toContain('justify-self: start')
    // pointer: coarse では --tap が 44px になる。ここで生の高さを書かない
    expect(back).toContain('min-height: var(--tap)')
    // 見出しの上に立つので、見出しから離す
    expect(back).toContain('margin-bottom')
    // 紙の上では押せない
    expect(ruleWith(blockAt(sheet, '@media print'), 'display: none').selector).toContain('.back')
    // 押して縮み、ホバーで字が明るくなる
    const head = sheet.indexOf('.cta:active,')
    expect(sheet.slice(head, sheet.indexOf('{', head))).toContain('.back:active')
    const hover = blockAt(sheet, '@media (hover: hover)')
    const at = hover.indexOf('.filters a:not([aria-current]):hover,')
    expect(hover.slice(at, hover.indexOf('{', at))).toContain('.back:hover')
    expect(bodyOf(hover, '.filters a:not([aria-current]):hover,')).toContain('color: var(--ink)')
    // 対になっていた「くわしく読む →」は外した（本文は同じページのすぐ下の小節）
    expect(sheet).not.toContain('.more')
  })

  it('読み上げだけに残す部品は、padding のある要素に付けても見えない', () => {
    // clip-path: inset(50%) はボーダーボックスの中央を切り抜く。padding のある
    // 要素に再利用すると切り抜きが中身の外へ落ち、文字が見えたまま残る。
    // 次に使う人が条件を覚えなくて済むよう、部品の側で閉じておく
    const rule = bodyOf(sheet, '.sr-only {')
    expect(rule).toContain('clip-path: inset(50%)')
    expect(rule).toContain('padding: 0')
    expect(rule).toContain('border: 0')
  })

  it('見出しと添えは隣り合わせ。空いた幅ぶん引き離さない', () => {
    // space-between だと 1440 で見出しとラベルが 782px 離れ、1組に見えなくなる
    expect(bodyOf(sheet, '.head {')).not.toContain('space-between')
    expect(bodyOf(sheet, '.head {')).not.toMatch(/justify-content: (safe )?center/)
  })

  it('節の見出しは、h1 に上がっても字面が変わらない', () => {
    /*
      ページの題になる節の見出しは h1、ページの中の章（個人ページの About など）は
      h2。見出しの階層は読み上げと検索のためのもので、
      大きさの段ではない——要素セレクタを h2 に絞ったままにすると、h1 に
      上げたページだけがブラウザ既定の 2em 太字で出る。HTML も TypeScript も
      何も言わないので、気づくのは見た目が跳ねたときだけ。
    */
    expect(sheet).not.toContain('.head h2 {')
    expect(bodyOf(sheet, '.head :is(h1, h2) {')).toContain('font-size: var(--fs-md)')
    expect(bodyOf(sheet, '.head--item :is(h1, h2) {')).toContain('font-size: var(--fs-display-xl)')
  })

  it('個人ページの名乗りは、要素とクラスの両方で段を下げる', () => {
    /*
      この見出しは <h1 class="hero__headline">。素の .hero__headline（0,1,0）
      では .hero h1（0,1,1）に負け、大見出しの --fs-display を継ぐ。落ちても
      エラーは出ず、変わるのは「名乗りだけが画面の高さを食う」という結果だけ。
    */
    expect(bodyOf(sheet, '.hero h1.hero__headline {')).toContain('font-size: var(--fs-display)')
    expect(bodyOf(sheet, '.hero h1 {')).toContain('font-size: var(--fs-display-xl)')

    /*
      素の .hero__headline は置かない。付く先は必ず .hero の直接の子の h1 で、
      .hero h1（0,1,1）が勝つ——単独で勝つ機会が無い。要るのは、上の
      「要素とクラスの両方」のほうだけ。
    */
    // 行頭で見る。部分一致だと .hero h1.hero__headline に当たってしまう
    expect(sheet).not.toMatch(/^\.hero__headline\s*[,{]/m)
  })

  it('句読点までの塊は中で折らせない。大見出しは塊を1行ずつに積む', () => {
    // 頭の改行は必須。.hero h1 .phrase { に当てないため
    expect(bodyOf(sheet, '\n.phrase {')).toContain('display: inline-block')
    expect(bodyOf(sheet, '.hero h1 .phrase {')).toContain('display: block')
  })

  it('技術の小見出しは、見出しに上げても太さを変えない', () => {
    // <h3 class="side-head">。欲しかったのは読み上げでの移動と塊の結び付きで、
    // 太さではない。打ち消さないとブラウザ既定の太字が出る
    expect(bodyOf(sheet, '.side-head {')).toContain('font-weight: 400')
  })

  it('技術の塊は罫線で区切り、600 以上は小見出しを左の列に立てる', () => {
    /*
      余白だけで分けていたころは、小さな英字の小見出しが項目の字に紛れ、塊の境目が
      見えなかった。線は2つ目からの塊の頭にだけ（節の見出しの線と2本並べない）
    */
    expect(bodyOf(sheet, '.skill-group + .skill-group,')).toContain(
      'border-top: 1px solid var(--line)',
    )
    expect(sheet).not.toMatch(/^\.skill-group\s*\{/m)
    // 列の幅は一覧の行の札の列と同じ。行は小見出しの無い塊でも右の列
    const wide = blockAt(sheet, '@media (min-width: 600px)')
    expect(bodyOf(wide, '.skill-group,')).toContain(
      'grid-template-columns: var(--entry-meta) minmax(0, 1fr)',
    )
    expect(bodyOf(wide, ':is(.skill-group, .career-group) > :not(.side-head) {')).toContain(
      'grid-column: 2',
    )
    // 600 未満は添えを項目の上に積む（添えの無い塊と項目の左端をそろえる）。600 以上は横に並べる
    expect(bodyOf(sheet, '.skill-row {')).toContain('flex-direction: column')
    const row = bodyOf(wide, '.skill-row {')
    expect(row).toContain('flex-direction: row')
    expect(row).toContain('align-items: baseline')
    // 添えの長さ（「3年以上」と取得年）が違っても、項目の頭を1本の縦の線にそろえる
    expect(bodyOf(sheet, '.skill-row__note {')).toContain('min-inline-size: var(--skill-note)')
    expect(bodyOf(sheet, ':root {')).toContain('--skill-note: 4em')
  })

  it('技術のロゴは墨の1色で、枠からはみ出す形を切らない。小見出しは1段目のロゴの高さ', () => {
    const logo = bodyOf(sheet, '.tech__logo {')
    expect(logo).toContain('fill: currentColor')
    // 横に長い形（.NET・Oracle）は枠から右へ出る（src/ui/tech-logos.ts の box）
    expect(logo).toContain('overflow: visible')
    // 強制色の黒い地で、墨のまま沈まない
    const forced = blockAt(sheet, '@media (forced-colors: active) {')
    expect(bodyOf(forced, '.tech__logo {')).toContain('color: CanvasText')
    const wide = blockAt(sheet, '@media (min-width: 600px)')
    expect(bodyOf(wide, '.skill-group:has(> .tech) > .side-head {')).toContain(
      'line-height: var(--tech-logo)',
    )
  })

  it('Story の塊は、技術の塊と同じ間隔で縦に積む（小見出しは同じ .side-head）', () => {
    const parts = bodyOf(sheet, '.story-parts {')
    expect(parts).toContain('flex-direction: column')
    expect(parts).toContain(`gap: ${bodyOf(sheet, '.skills,').match(/gap: ([^;]+)/)?.[1]}`)
  })

  it('幅で畳むのは、同じ中身が左の柱に立っているものだけ。どの幅でも、どこかには出ている', () => {
    /*
      前の柱のころは 899 以下で肩書き・一言・GitHub / メールを畳み、畳んだぶんが
      「どこにも無くなる」ことがあった（素の .socials を隠して、GitHub のプロフィールが
      電話から辿れなくなった。WCAG 1.4.10）。いまの左の柱（900 以上）は、上の帯の目次・足元
      （行き先と著作権表示）・入口の札と同じ中身をもう1組持ち、柱があるページ（body[data-pillar]）でだけ、
      柱が見える幅でだけ、元のほうを畳む。柱そのものは素で畳んであり、900 以上でだけ出す
      ——どの幅でも片方は必ず見える。2組あることは test/public.test.ts の「左の柱」が見る
    */
    const folds = rulesOf(sheet).filter(
      (rule) =>
        rule.context.some((one) => one.startsWith('@media') && /width/.test(one)) &&
        rule.decls.some(([name, value]) => name === 'display' && value === 'none'),
    )
    expect(folds.map((rule) => rule.selectors.join(', '))).toEqual([
      '.foot > .admin-link',
      'body[data-pillar] :is(.top .toc, .foot)',
      "body[data-pillar='owner'] .hero--cover > .eyebrow",
    ])
    const [admin, ...pillarFolds] = folds
    for (const rule of pillarFolds) expect(rule.context.join(' ')).toContain('min-width: 900px')
    // 管理画面への入口も2組。電話では足元、600 以上は上の帯
    expect(admin?.context.join(' ')).toContain('min-width: 600px')
    expect(bodyOf(sheet, '.top > .admin-link {')).toContain('display: none')
    expect(bodyOf(blockAt(sheet, '@media (min-width: 600px)'), '.top > .admin-link {')).toContain(
      'display: inline-flex',
    )
    /*
      高さで畳むものは持たない（前は柱の底の音楽の札を、背の低い窓で畳んでいた。札は持ち主が
      外した）。同じ中身の2組のどちらかは、いつも出ている
    */
    const heightFolds = rulesOf(sheet).filter(
      (rule) =>
        rule.context.some((one) => one.startsWith('@container') && /height/.test(one)) &&
        rule.decls.some(([name, value]) => name === 'display' && value === 'none'),
    )
    expect(heightFolds).toEqual([])
    // 目次は電話でも畳まない。3つの行き先を、押して開くメニューに隠さない
    expect(bodyOf(sheet, '.toc {')).toContain('display: flex')
    expect(sheet).not.toMatch(/popover|\.menu\b/)
    // 柱は素で畳み、出すのは 900 以上だけ（畳む相手と同じ括り）
    expect(bodyOf(sheet, '.pillar {')).toContain('display: none')
    const wide = blockAt(blockAt(sheet, '@media screen'), '@media (min-width: 900px)')
    expect(bodyOf(wide, '.pillar {')).toContain('display: flex')
    // 個人ページの頭の名札は h1 を持つ。見えなくするだけで、読み上げには残す（display: none にしない）
    const hidden = bodyOf(wide, "body[data-pillar='owner'] .hero:has(> .nameplate--title) {")
    expect(hidden).toContain('clip-path: inset(50%)')
    expect(hidden).not.toContain('display')
    // ロゴはワードマーク1つ。幅で畳まず、大きさは :root の段
    const word = bodyOf(sheet, '.brand__word {')
    expect(word).toContain('height: var(--brand-h)')
  })

  it('経歴の罫線は塊の境目だけ。行と中身には引かない', () => {
    // 行のあいだと中身の左にも引いていたころ、線が4通りの意味を持った
    for (const selector of ['.career {', '.career li {', '.career__details {']) {
      expect(bodyOf(sheet, selector), selector).not.toContain('border')
    }
    expect(sheet).not.toMatch(/\.career li \+ li/)
  })

  it('行き先は押し手の四角。折り返した行のあいだも横と同じだけ空け、的は --tap 以上', () => {
    // 四角どうしが上下で接すると、2行に折れた行き先が1枚の板に見える
    const links = bodyOf(sheet, '.links {')
    expect(links).toContain('gap: var(--sp-3)')
    const link = bodyOf(sheet, '.links a {')
    expect(link).toContain('min-height: var(--tap)')
    // 入口の押し手の2本目（.cta--quiet）と同じ、墨の線だけの四角
    expect(link).toContain('box-shadow: inset 0 0 0 1px var(--accent)')
    expect(link).toContain('font-family: var(--font-display)')
  })

  it('一覧の行に絵を置かない。番号もサムネイルも、その区画も持たない', () => {
    /*
      番号は並び順でしかなく、サムネイルは画像のある作品にしか付かないので、行の高さと右の
      列がそろわなかった（components.tsx の ItemRow）。絵は作品のページが受ける
    */
    expect(sheet).not.toMatch(/\.entry__(?:thumb|index)\b|--entry-(?:thumb|index|tags)\b/)
  })

  it('作品の画像は枠の高さを :root の段で決め、絵は切らずに枠へ貼る', () => {
    /*
      寸法は共有カードのためにだけ持つ（古い画像には無い）。絵に合わせて枠を
      伸ばすと、読み込んだ瞬間に本文が押し下げられ、縦長の絵1枚でページの頭が
      何画面ぶんも埋まる
    */
    expect(bodyOf(sheet, ':root {')).toContain('--shot-h:')
    expect(bodyOf(sheet, '.shot {')).toContain('height: var(--shot-h)')
    // 動画（components.tsx の Clip）も同じ枠に同じ収め方で
    const img = bodyOf(sheet, '.shot > :is(img, video) {')
    expect(img).toContain('object-fit: contain')
    // 流れの中に置くと、絵の寸法（2000px のスクリーンショット）が枠の最小の高さになる
    expect(img).toContain('position: absolute')

    // 900 以上では文の列の横へ。画像の高さが文の列の高さに重なって、本文の予算を食わない
    const wide = blockAt(sheet, '@media (min-width: 900px)')
    expect(bodyOf(wide, '.detail--shot {')).toContain(
      'grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)',
    )
    const beside = bodyOf(wide, '.detail--shot > .shot {')
    expect(beside).toContain('height: auto')
    expect(beside).toContain('min-height: var(--shot-h)')
  })

  it('画像のギャラリーは縦に読み、枠は読み込み前に決まり、画像を切らない', () => {
    const gallery = bodyOf(sheet, '.gallery {')
    expect(gallery).toContain('display: grid')
    expect(gallery).not.toMatch(/overflow|mask-image|scroll-snap/)
    const frame = bodyOf(sheet, '.gallery__frame {')
    expect(frame).toContain('aspect-ratio: var(--thumb-ratio)')
    expect(frame).toContain('max-height: var(--gallery-shot-h)')
    expect(bodyOf(sheet, '.gallery__item--lead .gallery__frame {')).toContain(
      'max-height: var(--gallery-lead-h)',
    )
    const image = bodyOf(sheet, '.gallery__frame > :is(img, video) {')
    expect(image).toContain('position: absolute')
    expect(image).toContain('object-fit: contain')
    // 横スクロールと、その操作だけのための部品は残さない
    expect(sheet).not.toMatch(/\.strip|--strip-|::scroll-button/)
    expect(bodyOf(blockAt(sheet, '@media print'), '.gallery__item {')).toContain(
      'break-inside: avoid',
    )
  })

  it('ショーケースは同じセルに全画像を重ね、長い説明でも操作部を動かさない', () => {
    expect(bodyOf(sheet, '.shots--showcase .gallery__item {')).toContain('grid-area: 1 / 1')
    expect(bodyOf(sheet, '.shots--showcase .gallery__item {')).toContain('visibility: hidden')
    expect(bodyOf(sheet, ".shots--showcase .gallery__item[data-active='true'] {")).toContain(
      'visibility: visible',
    )
    // フォーカスの輪郭は画像とキャプションをまとめて囲む
    const focus = bodyOf(sheet, '.gallery__image:focus-visible::after {')
    expect(focus).toContain('outline: var(--focus-ring) solid var(--accent)')
  })

  it('一覧のアイコンは題の軸の外に吊るす。題の頭はアイコンの有無でずれない', () => {
    /*
      題の左に並べていたころは、アイコンのある作品の題だけが右へずれ、一覧の題の頭が
      そろわなかった。絶対配置で行の高さも変えず、1行目の高さの真ん中に置く
    */
    const icon = bodyOf(sheet, '.entry__icon {')
    expect(icon).toContain('position: absolute')
    expect(icon).toContain(
      'top: calc(var(--sp-6) + (var(--entry-title-lh) - var(--entry-icon)) / 2)',
    )
    expect(sheet).not.toContain('.entry__title--icon')
    const wide = blockAt(sheet, '@container entries (min-width: 660px)')
    expect(bodyOf(wide, '.entry__icon {')).toContain(
      'left: calc(var(--entry-meta) + var(--sp-7) - var(--entry-icon) - var(--sp-3))',
    )
    /*
      アイコンの隣に見出しと添えの塊（.head__text）を置き、塊を縮めて中で題を折り返す。
      見出しと同じ列に並べていたころは、1行に入らない題が次の行へ落ち、アイコンだけが残った
    */
    const head = bodyOf(sheet, '.head--icon {')
    expect(head).toContain('flex-wrap: nowrap')
    expect(head).toContain('align-items: center')
    const text = bodyOf(sheet, '.head__text {')
    expect(text).toContain('min-width: 0')
    expect(text).toContain('flex-wrap: wrap')
  })

  it('作品のページの列は grid。高さの足りない箱で flex の子のように潰れない', () => {
    expect(bodyOf(sheet, '.detail,\n.detail__text {')).toContain('display: grid')
  })

  it('行き先の矢印は URL で変える。サイトの中へは →、外へは ↗', () => {
    // components.tsx の LinkRow が同じ条件（URL の頭の /）で target と rel を決めている
    expect(bodyOf(sheet, ".links a[href^='/']::after {")).toContain("content: '→'")
    expect(bodyOf(sheet, '.links a::after {')).toContain("content: '↗'")
  })

  it('作品の押し手は1本目だけを墨で塗る。紙では面と線を外して字を墨に戻す', () => {
    // components.tsx の LinkRow の lead（作品の items.lead_link）。入口の押し手（.cta）と同じ面
    const lead = bodyOf(sheet, '.links .links__lead {')
    expect(lead).toContain('no-repeat var(--accent)')
    expect(lead).toContain('color: var(--accent-ink)')
    // 作品のページでは、どの行き先も押し手の大きさ
    const detail = bodyOf(sheet, '.detail .links a {')
    expect(detail).toContain('min-height: var(--cta-h)')
    expect(detail).toContain('font-size: var(--fs-md)')
    // 紙は背景を刷らないことがある。白い字のまま残すと、行き先が白い紙に消える
    const print = bodyOf(blockAt(sheet, '@media print'), '.links a {')
    expect(print).toContain('background: none')
    expect(print).toContain('box-shadow: none')
    expect(print).toContain('color: var(--ink)')
  })

  it('節に tabindex のための規則を持たない。ページがスクロールするので節は止まる先ではない', () => {
    /*
      節が溢れの弁（overflow: auto）だったころは、WebKit で弁にフォーカスできない
      ために節へ tabindex="0" を付け、その輪郭を縁の内側に描き、箱を --focus-inset
      だけ広げていた。いまはページそのものが動くので、どれも要らない。
      残すと、tabindex の無い節には効かない規則と、読まれない段が残る
    */
    expect(sheet).not.toContain('[tabindex]')
    expect(sheet).not.toContain('--focus-inset')
  })

  it('目次の行き先は、どの入力手段でもほかの押す手と同じ --tap の的', () => {
    /*
      上の帯は --top-h の高さがあり、的を小さく詰める理由が無い。幅ではなく入力手段で
      --tap が 40px / 44px に変わる（iPad の横向きも指）
    */
    expect(bodyOf(sheet, '.toc a {')).toContain('min-height: var(--tap)')
    expect(bodyOf(sheet, '.admin-link {')).toContain('min-height: var(--tap)')
    expect(bodyOf(blockAt(sheet, '@media (pointer: coarse)'), ':root {')).toContain('--tap: 44px')
  })

  it('絞り込みの手は、指では幅も --tap に届く', () => {
    /*
      字の手は高さだけ --tap にしても、短い字（All は 15px ほど）の幅が足りない。指の括りで
      左右に空きを足す——空きは2つで --tap の残り（44 − 15）を超える段。手のあいだは空きが
      作るので gap を外し、先頭の字が左の軸から動かないよう、帯を同じだけ左へ引く
    */
    const coarse = blockAt(sheet, '@media (pointer: coarse)')
    expect(bodyOf(coarse, '.filters a {')).toContain('padding-inline: var(--sp-5)')
    const band = bodyOf(coarse, '.filters {')
    expect(band).toContain('column-gap: 0')
    expect(band).toContain('margin-inline-start: calc(var(--sp-5) * -1)')
    const step = Number.parseFloat(
      bodyOf(sheet, ':root {').match(/--sp-5:\s*([\d.]+)px/)?.[1] ?? '0',
    )
    expect(step * 2).toBeGreaterThanOrEqual(44 - 15)
  })

  it('管理画面の一覧の行の名前は、行の高さを変えずに的を --tap まで広げる', () => {
    /*
      編集へ入る手は行の名前だけ（「編集」の印は外した）。字の高さのままだと指の姿で 22px しか
      無かった。::after を上下へ広げる——min-height にすると一覧が行の数だけ伸びる。
      min の 0px は、2行に折り返して --tap より高くなった名前の的を縮めないため
    */
    const reach = ruleWith(adminSheet, 'inset: min(0px, (100% - var(--tap)) / 2) 0')
    expect(reach.selector).toContain('.row__title::after')
    expect(reach.body).toContain('position: absolute')
    // 広げる先（::after）の基準は名前そのもの
    const name = ruleWith(adminSheet, 'position: relative;\n  align-self: flex-start;')
    expect(name.selector).toBe('.row__title')
    expect(name.body).not.toContain('min-height')
  })

  it('管理画面への入口は目次のぼかしに触れず、字は目次の行き先と同じ', () => {
    /*
      目次は右のぼかしのぶん負の margin で右の余白へはみ出す。後ろに入口が続くときも
      はみ出すと、帯の箱が入口の手前の間を食い、溢れた行き先のぼかしが入口の字に触れた
    */
    const wide = blockAt(sheet, '@media (min-width: 600px)')
    expect(bodyOf(wide, '.toc:has(+ .admin-link) {')).toContain('margin-inline-end: 0')
    /*
      鉛筆の印と小さな和文の札だったころは、目次の仲間に見えなかった。大きさは目次と一緒に
      変わる（電話 --fs-base、600 以上 --fs-md）。管理画面の帯の同じ右端の「公開サイト ↗」も同じ字
    */
    const entry = bodyOf(sheet, '.admin-link {')
    const back = bodyOf(adminSheet, '.admin-top__site {')
    for (const same of [
      'color: var(--ink);',
      'font-family: var(--font-display);',
      'font-weight: 500;',
    ]) {
      expect(bodyOf(sheet, '.toc a {')).toContain(same)
      expect(entry).toContain(same)
      expect(back).toContain(same)
    }
    for (const selector of ['.toc a {', '.admin-link {']) {
      expect(bodyOf(sheet, selector), selector).toContain('font-size: var(--fs-base)')
    }
    for (const body of [bodyOf(wide, '.toc a {'), blockAt(wide, '.top > .admin-link {'), back]) {
      expect(body).toContain('font-size: var(--fs-md)')
    }
    expect(entry).toContain('min-width: var(--tap)')
  })

  it('電話の帯の目次は、ぼかさずに、最後の行き先の字を版面の右端にそろえる', () => {
    // ぼかすと、いまのページの四角（Contact に居るとき）の右側が薄れる
    const band = bodyOf(sheet, '.toc {')
    expect(band).toContain('margin-inline-end: calc(var(--toc-pad) * -1)')
    expect(band).not.toContain('mask-image')
    expect(bodyOf(sheet, '.toc a {')).toContain('padding-inline: var(--toc-pad)')
  })

  it('目次のいまのページは、帯の見えている幅の中で開く', () => {
    /*
      CSS だけで組む帯は、何もしなければいつも左端で開き、並びの後ろの
      節に着くと印が帯の外に出ていた
    */
    const frame = blockAt(sheet, '@media screen')
    const marker = ruleWith(frame, 'scroll-initial-target: nearest')
    expect(marker.selector).toBe(":where(body[data-site]) .toc a[aria-current='page']")
    // 右端のぼかしの下に座らせない
    expect(marker.body).toContain('scroll-margin-inline: var(--fade-w)')
    /*
      左の柱の目次も同じ（目次の長いサイトや背の低い窓では、柱の中だけを縦に送る。印が柱の下に
      隠れたまま開かない）。使うのは帯と柱の2か所だけ
    */
    const pillar = bodyOf(frame, ".pillar__nav a[aria-current='page'] {")
    expect(pillar).toContain('scroll-initial-target: nearest')
    expect(pillar).toContain('scroll-margin-block: var(--page-pad)')
    expect(sheet.split('scroll-initial-target').length).toBe(3)
  })

  it('読まれない値を :root に置かない', () => {
    // --tile: 180px は参照0。同じ意味の値は 276 / 240 / 170 / 150 と生で4か所に
    // あって4つとも違う数だった。宣言だけ残すのがいちばん悪い——「ここは :root で
    // 決まっている」と誤解させたうえで、何も決めていない
    expect(sheet).not.toContain('--tile')
  })
})

/*
  一覧の行（Projects の索引）。列の数を数える規則は持たない——1列の行を縦に並べ、
  行の中の区画の幅だけを :root の段で決める（広い画面ほど本文が細る、を起こさない）。
*/
describe('Profile と Contact の並べ方', () => {
  it('About の塊が横に並ぶとき、短いほうは帯の下に残る（長いほうは行いっぱいで動かない）', () => {
    const columns = bodyOf(sheet, '.story-parts--columns {')
    expect(columns).toContain('container: about-parts / inline-size')
    // 塊は上にそろえる（伸ばすと短いほうも行いっぱいになり、残らない）
    expect(columns).toContain('align-items: start')
    /*
      条件は2列の下限と列の間（--sp-7）の和。段の値を変えたら、クエリの数も変える。間を
      クエリと別の段にすると、2列に並んでいるのに貼り付かない幅ができる（間を --sp-6 に
      縮めたら、744〜751px で短いほうの下が白く空いた）
    */
    expect(columns).toContain('gap: var(--sp-6) var(--sp-7)')
    const root = bodyOf(sheet, ':root {')
    const px = (name: string) => Number(root.match(new RegExp(`${name}:\\s*([\\d.]+)px;`))?.[1])
    const wide = blockAt(
      sheet,
      `@container about-parts (min-width: ${px('--about-col') * 2 + px('--sp-7')}px) {`,
    )
    const rule = bodyOf(wide, '.story-parts--columns > * {')
    expect(rule).toContain('position: sticky')
    expect(rule).toContain('top: var(--top-clear)')
  })

  it('About の塊を縦に積む幅では貼らない（上の塊が残り、下の塊がその上に重なって流れた）', () => {
    const outside = sheet.replace(blockAt(sheet, '@container about-parts'), '')
    expect(outside).not.toMatch(/\.story-parts--columns > \*\s*\{[^}]*sticky/)
  })

  it('Contact の送る欄と横の列は、入る幅なら横に並び、入らなければ列が下へ回る', () => {
    // 幅の括りではなく折り返しで決める（送る欄が無いときは、受付状況と表が横に並ぶ）
    expect(bodyOf(sheet, '.contact__body {')).toContain('flex-wrap: wrap')
    expect(bodyOf(sheet, '.contact__side {')).toContain('flex: 2 1 var(--contact-side)')
    expect(bodyOf(sheet, '.contact__side {')).toContain('flex-wrap: wrap')
    expect(sheet).toMatch(/\n\.draft \{[^}]*flex: 3 1 var\(--contact-form\)/)
  })

  it('サイト設定は罫線の行。欄に枠を描かず、書いている行の下に太い線を引く', () => {
    /*
      枠の箱を並べていたころは、13 の欄が 13 の箱に見えて、どこに何を書いてあるかを拾い読み
      できなかった。枠が無いので、どの行を書いているかは行の下の線が言う
    */
    expect(bodyOf(adminSheet, '.line {')).toContain('border-top: 1px solid var(--line)')
    expect(adminSheet).toMatch(
      /\n\.line__input \{\s*flex: 1;[^}]*\bborder: 0;[^}]*background: none;/,
    )
    expect(bodyOf(adminSheet, '.line:focus-within {')).toContain('var(--rule-bold)')
    // 欄の輪郭は透明にして残す（強制色では影が消え、透明の輪郭が見える色になる）
    expect(bodyOf(adminSheet, '.line__input:focus-visible {')).toBe('outline-color: transparent;')
    // 名前と欄を横に並べるかは、画面ではなく並びの幅で決める
    expect(bodyOf(adminSheet, '.lines {')).toContain('container: lines / inline-size')
    expect(bodyOf(adminSheet, '.line {')).toContain('grid-template-columns: minmax(0, 1fr)')
    expect(blockAt(adminSheet, '@container lines (min-width: 320px) {')).toContain(
      'var(--admin-line-label) minmax(0, 1fr)',
    )
  })

  it('横に並べて1つ選ぶ手は、選んだものだけ墨の四角で、その中身だけを下に出す', () => {
    const chip = ruleWith(adminSheet, 'linear-gradient(var(--accent), var(--accent))')
    expect(chip.selector).toContain('.pick__input:checked + .pick__text')
    // 出し分けは CSS だけ（JS が無くても、選んだものの文だけが出る）
    expect(bodyOf(adminSheet, '.pick__shown {')).toContain('display: none')
    expect(bodyOf(adminSheet, '.pick__input:checked ~ .pick__shown {')).toBe('display: flex;')
    // ラジオは見せないだけで消さない（矢印のキーで移れる）
    expect(bodyOf(adminSheet, '.pick__input {')).toContain('opacity: 0')
    expect(bodyOf(adminSheet, '.pick__input {')).not.toContain('display: none')
    expect(blockAt(adminSheet, '@media (forced-colors: active)')).toContain(
      '.pick__input:checked + .pick__text',
    )
  })

  it('「プレビュー」を畳むのは、完成形が横に見えていて、補助が動いているときだけ', () => {
    // 補助が無いと完成形は空のまま——畳むと、保存前に確かめる手が1つも無くなる
    const beside = blockAt(adminSheet, '@container editor (min-width: 1080px) {')
    expect(bodyOf(beside, '.form[data-live] .form-actions > .btn--ghost {')).toBe('display: none;')
    expect(ADMIN_BEHAVIOR).toContain("form.dataset.live = ''")
    // 未保存の表示は、補助が動くまでと、公開の切り替えと並ぶ狭い帯では出さない
    expect(
      bodyOf(adminSheet, '.form-actions__state[hidden],\n.form-foot .form-actions__state {'),
    ).toBe('display: none;')
  })
})

describe('一覧の行', () => {
  it('行は1列に縦に並べる。列を数える規則も、サーバーから数を受け取る口も持たない', async () => {
    expect(sheet).not.toContain('--cols')
    expect(sheet).not.toMatch(/repeat\(auto-fill, minmax\(2\d\dpx/)
    expect(bodyOf(sheet, '.entries {')).toContain('flex-direction: column')

    await seedItem({ title: 'アプリ' })
    await seedItem({ title: '業務', type: 'work' })
    const html = await okText('/projects')
    expect(html).toContain('<div class="entries">')
    expect(html).not.toContain('--cols')
  })

  it('行の区画は行の枠の幅で組み替える。広い枠は札・本文・矢印を横に並べ、区画の幅は :root の段', () => {
    // 狭い枠は札と矢印の下に本文を積む。矢印はどの幅でも行の右端の列
    const narrow = bodyOf(sheet, '.entry {')
    expect(narrow).toContain('grid-template-columns: minmax(0, 1fr) auto')
    expect(narrow).toContain("'meta go'")
    expect(narrow).toContain("'main main'")
    /*
      画面の幅（@media）では決めない。横に見本（Peek）が出ると、画面は広いまま行の枠だけが
      狭くなり、狭い枠に3区画が詰まった。行の並び（.entries）を容器にして、その幅に聞く
    */
    expect(bodyOf(sheet, '.entries {')).toContain('container: entries / inline-size')
    expect(blockAt(sheet, '@media (min-width: 600px)')).not.toMatch(/\.entry\b/)
    const wide = blockAt(sheet, '@container entries (min-width: 660px)')
    const row = bodyOf(wide, '.entry {')
    expect(row).toContain("'meta main go'")
    for (const token of ['--entry-meta', '--entry-go']) {
      expect(row, token).toContain(`var(${token})`)
      expect(bodyOf(sheet, ':root {'), token).toMatch(new RegExp(`${token}:`))
    }
    // 本文の列が残りを受ける
    expect(row).toContain('minmax(0, 1fr)')
    // 札と矢印は題の1行目の高さにそろえる（題の行の高さを :root で持つ）
    expect(bodyOf(sheet, ':root {')).toContain('--entry-title-lh: calc(var(--fs-display-xs) * 1.3)')
  })

  it('横の見本は、補助が印を立てた広い枠でマウスのあるときだけ出す。素では枠ごと出さない', () => {
    /*
      見本（components.tsx の Peek）は補助（site-behavior.ts）が中身を写す空の枠。素で出すと、
      JavaScript の無いブラウザと電話で、空の枠が行の幅を削る。指では行に「重ねる」が無い
    */
    expect(bodyOf(sheet, '.peek {')).toContain('display: none')
    // 出すかどうかは本文の枠の幅に聞く（画面の幅ではなく。左の柱があるぶん、枠は画面より狭い）
    expect(sheet).toMatch(/\n\.screen-body \{\s*container: listing \/ inline-size;/)
    const hover = blockAt(sheet, '@media (hover: hover)')
    const wide = blockAt(hover, '@container listing (min-width: 860px)')
    const listing = bodyOf(wide, '.listing[data-peek] {')
    expect(listing).toContain('grid-template-columns: minmax(0, 1fr) var(--peek-w)')
    const pane = bodyOf(wide, '.listing[data-peek] > .peek {')
    expect(pane).toContain('display: block')
    // 行を送っても見本は帯の下に残る
    expect(pane).toContain('position: sticky')
    expect(pane).toContain('top: var(--top-clear)')
    // 枠の形は先に決める（絵に合わせない）。絵は切らない
    const shot = bodyOf(sheet, '.peek__shot {')
    expect(shot).toContain('aspect-ratio: var(--thumb-ratio)')
    expect(bodyOf(sheet, '.peek__shot :is(img, video) {')).toContain('object-fit: contain')
    for (const token of ['--peek-w', '--peek-gap', '--finder-w']) {
      expect(bodyOf(sheet, ':root {'), token).toMatch(new RegExp(`${token}:`))
    }
  })

  it('hidden で隠す行と見本の中身は、display の指定に打ち消されない', () => {
    /*
      さがす欄の語に当たらない行（.entry は grid）と、見本の絵と字の切り替え（img は block）。
      どちらも display を持つので、hidden だけでは消えない——画像の無い作品に前の作品の絵が残った
    */
    expect(bodyOf(sheet, '.entry[hidden] {')).toContain('display: none')
    expect(bodyOf(sheet, '.peek__shot > [hidden] {')).toContain('display: none')
    expect(bodyOf(sheet, '.filter-empty[hidden] {')).toContain('display: none')
  })

  it('さがす欄は箱を持たず、下の1本の罫線で欄と分かる。的の高さは --tap', () => {
    const finder = bodyOf(sheet, '.finder {')
    expect(finder).toContain('border-bottom: 1px solid var(--line-strong)')
    expect(finder).toContain('min-height: var(--tap)')
    expect(finder).not.toMatch(/border-radius|background|box-shadow/)
    // 絞り込みもさがす欄も出ないサイトでは、段ごと畳む（見出しの下に空の間を残さない）
    expect(bodyOf(sheet, '.screen-tools:empty {')).toContain('display: none')
    // 紙では押せないので落とす
    expect(blockAt(sheet, '@media print')).toMatch(/\.finder,/)
  })

  it('行と行のあいだは1本の罫線。箱（枠・面・影・角）に入れない', () => {
    const row = bodyOf(sheet, '.entry {')
    expect(row).toContain('border-bottom: 1px solid var(--line)')
    expect(row).not.toMatch(/border-radius|background|box-shadow/)
  })

  it('タグの区切りの点は札の左の外へ吊るし、並びの左端で切る。折り返した行を点から始めない', () => {
    /*
      2つ目からの札の頭に点を置いていたころは、技術が2行に折れると2行目が
      「· Core Audio」と点から始まった（1280 の一覧の技術の列）
    */
    expect(sheet).not.toContain('.tags li + li::before')
    const dot = bodyOf(sheet, '.tags li::before {')
    expect(dot).toContain('width: var(--sp-4)')
    expect(dot).toContain('margin-inline-start: calc(var(--sp-4) * -1)')
    // 行の区画の .entry > .tags ではなく、素の .tags（行の頭から書いた規則）
    const tags = bodyOf(sheet, '\n.tags {')
    // 札のあいだは点1つぶん。行の頭の札の点は並びの外に出て切られる
    expect(tags).toContain('gap: var(--sp-2) var(--sp-4)')
    expect(tags).toContain('overflow-x: clip')
  })
})

/*
  作品の星図（入口の軌道図を縮めて、その作品の天体を灯した図）は、画像の無い作品の絵として
  一覧の行にも作品のページにも置いていたが、外した（持ち主の「なんか違う」「開くとまだある」）。
  画像の無い作品は文の列だけ。規則と値の段を残すと、使われない図の決まりが残り続ける。
*/
/*
  天体の飾りは持たない。前は名前（AstLog = astro ＋ log）に合わせて、経歴の星座と四芒星・
  個人ページの顔の軌道の輪と衛星・読み込みの幕で回るロゴの O を CSS で描いていたが、
  名前を OpusMeum に替えたときに持ち主が外した。規則や段が残ると、使われない飾りの決まりが
  残り続ける。
*/
describe('天体の飾りを持たない', () => {
  it('星座・四芒星・軌道の輪・衛星・回る O の規則と値の段をどこにも残さない', () => {
    expect(sheets).not.toMatch(
      /--hang|--spark|--sparkle|--satellite|--orbit|--twinkle|--opening-turn|--ease-loader/,
    )
    expect(sheets).not.toMatch(/career__now|opening__o|twinkle-star|opening-turn|draw-y/)
    expect(sheets).not.toMatch(/\.window\b|--dawn-|--window-|sky\.svg|dawn-rise|star-fade/)
    expect(css).not.toContain('天体の飾り')
    // 顔の箱は素の丸い切り抜きのまま（輪と衛星を箱の外へ出すための上書きを持たない）
    expect(sheet).not.toContain('.nameplate .avatar::before')
    expect(sheet).not.toContain('.nameplate .avatar::after')
  })
})

describe('作品の星図を置かない', () => {
  it('星図の規則と値の段を持たない', () => {
    const left = rulesOf(sheet).filter((rule) =>
      rule.selectors.some((one) =>
        /\.chart\b|chart__|chart-depth|detail--chart|hole--still/.test(one),
      ),
    )
    expect(left).toEqual([])
    expect(sheet).not.toMatch(/--chart-|--orbit-glow|\.orbit__glow/)
  })
})

/*
  文字の大きさは :root の段だけで決める（CLAUDE.md 第1条）。宣言と実装が
  ずれていても、描いた HTML は変わらないし TypeScript も黙っている。
*/
describe('文字の段', () => {
  it('段は静的6・連動4の10だけ', () => {
    /*
      連動する段を4つに絞ったのは、残りが設計域（390 / 768 / 1440）でほとんど
      動かなかったため。--fs-card-title は 15.00 / 15.00 / 15.84px——名前は
      「連動」でも実体は静的な 15px（= --fs-md）だった。--fs-lead と
      --fs-section も同じで、3つとも静的な段に畳んである。
    */
    const steps = [...new Set(sheets.match(/--fs-[a-z-]+(?=:)/g) ?? [])].sort()
    // 段を決めるのは app.css の :root だけ。admin.css は読むだけ
    expect(adminSheet).not.toMatch(/--fs-[a-z-]+:/)
    expect(steps).toEqual(
      [
        '--fs-base',
        '--fs-display',
        '--fs-display-sm',
        '--fs-display-xl',
        '--fs-display-xs',
        '--fs-label',
        '--fs-lg',
        '--fs-md',
        '--fs-meta',
        '--fs-sm',
      ].sort(),
    )
  })

  /*
    規則ひとつずつを「セレクタ → 本文」の組にする。括り（@media など）の中の規則も
    1つの規則として数える（括りの見出しはセレクタに入らない）
  */
  const rules = [...sheets.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((found) => ({
    selector: (found[1] ?? '').trim().replace(/\s+/g, ' '),
    body: found[2] ?? '',
  }))

  it('和文の最小は --fs-meta。--fs-label（11px）は和文の入らない英字と数字の札だけ', () => {
    /*
      業界名の札・帯の件数・節の添え・経歴の期間・柱の足元が 11px（しかも等幅）
      で、和文の札がいちばん読みにくかった。11px を使ってよいのは、和文が入らない
      英大文字の小見出し（技術の LANGUAGES・管理画面の ADMIN）と、
      英字か数字だけの札（目次の英字の行き先・件数・一覧の番号）だけ。
      ここに足すときは、和文が入らないことを確かめてから
    */
    const small = rules
      .filter((rule) => /font-size:\s*var\(--fs-label\)/.test(rule.body))
      .map((rule) => rule.selector)
    expect(small.sort()).toEqual(
      [
        '.login__label',
        '.side-head:lang(en)',
        // 公開ページの数字だけの札（見出しの件数）
        '.head__count',
      ].sort(),
    )
  })

  it('About の図の字は和文の最小から。塗ったマスは強制色でも塗りを残す', () => {
    // 図の字を SVG に入れると、絵と一緒に縮んで電話の2列で 11px を割った（src/ui/pictures.tsx）
    expect(bodyOf(sheet, '.picture {')).toContain('font-size: var(--fs-meta)')
    const forced = blockAt(sheet, '@media (forced-colors: active) {')
    expect(bodyOf(forced, '.picture__grid--on > i {')).toContain('background: CanvasText')
    // 塗りより後ろで素のマスの地を決めると、同じ強さなので塗りが消える（実績の4マスが白くなった）
    expect(sheet).not.toMatch(/\.picture__grid > i \{/)
    // 図の中の白を地に合わせるのは SVG だけ。箱まで合わせると、墨の箱の字が消える
    expect(bodyOf(forced, '.picture svg {')).toContain('--bg: Canvas')
    expect(forced).not.toMatch(/\.picture(__box[\w-]*)? \{[^}]*--bg/)
  })

  it('About の話は、下の Skills の目録より小さくしない。線はどの図も 1px', () => {
    const size = (body: string) =>
      Number(
        bodyOf(sheet, ':root {').match(
          new RegExp(`${body.match(/font-size: var\((--fs-\w+)\)/)?.[1]}: (\\d+)px`),
        )?.[1],
      )
    const item = size(bodyOf(sheet, '.skill-list li {'))
    const wide = blockAt(sheet, '@container part (min-width: 260px) {')
    expect(size(bodyOf(sheet, '.picture-parts .bio :is(p, ul) {'))).toBeGreaterThanOrEqual(item)
    expect(size(bodyOf(wide, '.picture-parts .bio :is(p, ul) {'))).toBeGreaterThan(item)
    // SVG の線は絵と一緒に太るので、広い枠で箱の線の2倍になった
    for (const selector of ['.picture .picture__sheet {', '.picture__seat > * {']) {
      expect(bodyOf(sheet, selector), selector).toContain('vector-effect: non-scaling-stroke')
    }
  })

  it('等幅の書体を持たない。英大文字の見出しと札はロゴと同じ字（--font-caps）', () => {
    /*
      前は英字の札（技術の小見出し・見出しの件数・404 の番号・ADMIN）が等幅で、節の見出し
      と英字の書体が1ページに2つ並んだ。いまは字を大文字にする札と数字だけの札を、ロゴの
      OPUS・MEUM と同じ字（OpusMeum Display）1つで組む。和文が入りうる札には :lang(en) でだけ掛ける
    */
    expect(sheets).not.toContain('--font-mono')
    expect(bodyOf(sheet, ':root {')).toContain(
      "--font-caps: 'OpusMeum Display', var(--font-latin);",
    )
    const caps = rules
      .filter((rule) => /font-family:\s*var\(--font-caps\)/.test(rule.body))
      .map((rule) => rule.selector)
    expect(caps.sort()).toEqual(
      [
        '.head :is(h1, h2)',
        '.head__count',
        '.nameplate__latin',
        '.side-head:lang(en)',
        '.availability dt, .contact-list dt',
        '.draft__label',
        '.admin-nav__brand',
        '.login__label',
      ].sort(),
    )
    /*
      この書体は小文字を大文字の形で出す（大文字の札のための字）。大文字にしない見出し——
      和文の見出し（混ざる英字をそのまま見せる）と作品名——は大文字と小文字を持つ
      --font-display に戻す。戻し忘れると「iOS」が「IOS」に見える
    */
    for (const selector of ['.head--ja :is(h1, h2) {', '.head--item :is(h1, h2) {']) {
      const body = bodyOf(sheet, selector)
      expect(body, selector).toContain('text-transform: none')
      expect(body, selector).toContain('font-family: var(--font-display)')
    }
    // 年と期間は「2024 — 現在」と和文を含むので、数字の幅だけそろえる
    for (const selector of ['.entry__year {', '.career .period {']) {
      expect(bodyOf(sheet, selector), selector).toContain('font-variant-numeric: tabular-nums')
    }
  })

  it('矢印はどの書体の中でもロゴの字の矢印（--font-sans の先頭の OpusMeum Arrows）', () => {
    /*
      本文・目次・押し手・管理画面の矢印（→ ← ↗ ↑ ↓）は、それぞれの書体の細い矢印だった。
      矢印だけを拾う面（unicode-range）を本文の書体の先頭に置き、ファイルは OpusMeum Display と
      同じものを読む（別のファイルにすると、名前を書き換え忘れた片方が古い字のまま残る）
    */
    expect(bodyOf(sheet, ':root {')).toMatch(/--font-sans:\s*'OpusMeum Arrows',/)
    const faces = [...sheet.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((found) => found[1] ?? '')
    const src = (family: string, weight: number) =>
      faces
        .filter((face) => face.includes(`font-family: '${family}'`))
        .find((face) => face.includes(`font-weight: ${weight}`))
    for (const weight of [500, 700]) {
      const arrows = src('OpusMeum Arrows', weight)
      const caps = src('OpusMeum Display', weight)
      expect(arrows, `${weight}`).toContain('unicode-range: U+2190-2199')
      expect(arrows?.match(/url\('([^']+)'\)/)?.[1], `${weight}`).toBe(
        caps?.match(/url\('([^']+)'\)/)?.[1],
      )
    }
    // 書体が矢印を持っている（持たない矢印は次の書体の細い矢印に落ちる）
    const chars = GLYPHS.map((glyph) => glyph.chars).join('')
    for (const arrow of ['→', '←', '↗', '↑', '↓']) expect(chars, arrow).toContain(arrow)
  })

  it('本文の字: 一覧の行の説明は --fs-base、段落は --fs-md で1行 約40字まで', () => {
    /*
      カードの説明 13px・段落 13px で、1440 の About は1行約65字だった。
      段落の1行の長さは :root の --measure（em なので字数のまま字の大きさに追う）
    */
    expect(bodyOf(sheet, '.entry__main p {')).toContain('font-size: var(--fs-base)')
    expect(bodyOf(sheet, '.entry__main p {')).toContain('max-width: var(--measure)')
    // 箇条書き（長い文章の欄の Markdown）も段落と同じ字と行の長さ
    const bio = bodyOf(sheet, '.bio :is(p, ul) {')
    expect(bio).toContain('font-size: var(--fs-md)')
    expect(bio).toContain('max-width: var(--measure)')
    // 字のまま載せた長い URL は途中で折り返す（電話でページが横に動いた。はみ出しは check:fit が測る）
    expect(bio).toContain('overflow-wrap: anywhere')
    expect(bodyOf(sheet, ':root {')).toMatch(/--measure:\s*\d+em/)
  })

  it('見出しの段: 節と章は字間の広い名札、作品名と頭の大見出しは大きく、小節と行の題は小さく', () => {
    /*
      節の名前（Projects…）と個人ページの章（About / Skills / Career）は Cavani の名札——
      --fs-md の大文字を字間を広く取り、右へ罫線を伸ばす。ページの主役はその下の中身。
      作品のページの作品名（.head--item）は名札ではなく中身の名前なので、はしごの最上段の
      まま。個人ページの頭の大見出し（h1）は --fs-display
    */
    const label = bodyOf(sheet, '.head :is(h1, h2) {')
    expect(label).toContain('font-size: var(--fs-md)')
    expect(label).toContain('letter-spacing: var(--track-label)')
    expect(label).toContain('text-transform: uppercase')
    // 和文の見出しには英大文字の字間を掛けない（「デ ー タ ベ ー ス」と1字ずつ離れた）
    const japanese = bodyOf(sheet, '.head--ja :is(h1, h2) {')
    expect(japanese).toContain('letter-spacing: var(--track-label-ja)')
    expect(japanese).toContain('text-transform: none')
    expect(bodyOf(sheet, '.head::after {')).toContain('background: var(--line-strong)')
    expect(bodyOf(sheet, '.head--item :is(h1, h2) {')).toContain('font-size: var(--fs-display-xl)')
    expect(bodyOf(sheet, '.hero h1.hero__headline {')).toContain('font-size: var(--fs-display)')
    expect(sheet).not.toContain('.head--chapter :is(h1, h2) {')
    /*
      章（About / Skills / Career）のあいだは本文の節の間隔（--section-gap）1つ。章の見出しに
      上の余白を足すと、電話で章ごとに 100px 近く空いた
    */
    expect(sheet).not.toContain('.head--chapter {')
    expect(bodyOf(sheet, '.frame > main {')).toContain('gap: var(--section-gap)')
    /*
      小節の見出し（作品のページの Story の h2）は、節の見出しより
      ずっと小さく本文より大きい（大きくすると作品名の h1 と同じ格に見える）
    */
    expect(bodyOf(sheet, '.head--sub h2 {')).toContain('font-size: var(--fs-lg)')
    // 一覧の行の題は節の見出しから2段以上離す
    expect(bodyOf(sheet, '.entry__main h2 {')).toContain('font-size: var(--fs-display-xs)')
  })

  it('見出し・行の説明・段落は文節で折り、最後の行に1〜2字だけ落とさない', () => {
    /*
      和文はどの字の間でも折れるので「を1 / つの」のように語の途中で行が変わる。
      auto-phrase は Chromium だけの進歩的な強化で、知らないブラウザではこの
      宣言だけが捨てられる。打ち込む中身は Phrases で塊に切っておけないので、
      ここはブラウザの文節に任せる
    */
    const wrap = ruleWith(sheet, 'word-break: auto-phrase')
    for (const part of [
      '.hero h1',
      '.head :is(h1, h2, h3)',
      '.entry__main :is(h2, p)',
      '.bio :is(p, li)',
      // 画像の説明。細い列で「画 / 面」と1字だけの行が出た
      '.gallery__description',
      // 経歴の会社・学校と役割・学科。電話の幅で「人工知 / 能専攻」と語の途中で折れた
      '.career :is(.title, .org, .career__item)',
    ]) {
      expect(wrap.selector, part).toContain(part)
    }
    expect(wrap.body).toContain('text-wrap: pretty')
  })

  it('セレクタに生の文字サイズを書かない', () => {
    // .hero__headline の clamp(24px, 3vw, 38px) と .metric__value の 26px は
    // 段に寄せた。1つ残すと「ここだけ特別」が増え、段がある意味が薄れる
    const sizes = sheets.match(/font-size:\s*[^;{}]+;/g) ?? []
    const raw = sizes.filter((d) => !d.includes('var(--fs-') && !d.includes('var(--avatar-size'))
    // 残る1つは指で使う端末の書き込む欄。16px より小さいと iPhone の Safari が画面ごと拡大する
    expect(raw).toEqual(['font-size: var(--touch-field);'])
    const coarse = blockAt(sheet, '@media (pointer: coarse)')
    expect(coarse).toContain('--touch-field: 16px')
    for (const field of ['.finder__input', '.draft__from', '.draft__text'])
      expect(coarse).toContain(field)
    expect(coarse).toContain(raw[0])
  })

  it('見出しの段は幅だけでなく高さも見る', () => {
    /*
      連動する値の可変部が全部 vw だと、幅が広くて背の低い画面（横向きの電話、
      分割表示、短い窓）では見出しだけが大きくなりすぎ、1行の見出しが画面の
      大半を食う。

      svh の係数は、設計サイズの3つで今日と同じ数になるように選んである
      （いちばん厳しいのは 1440x900 で svh = 9px。上限 ÷ 9 を上回る係数にする）。
    */
    const tall = blockAt(sheet, '@supports (font-size: 1svh)')
    for (const step of ['--fs-display-xl', '--fs-display', '--fs-display-sm', '--fs-display-xs']) {
      expect(tall).toContain(`${step}: clamp(`)
    }
    expect(tall).toContain('svh')

    /*
      括りは必須。@supports で括らずに svh を書くと、svh を知らない環境で
      var() の差し替えに失敗し、見出しが本文の 14px を受け継ぐ。
    */
    expect(sheet).toContain('@supports (font-size: 1svh)')
  })
})

/*
  配色は白い地の1つで、OS が暗い配色でも黒い地に切り替えない。前は黒基調だったが、
  Cavani を下敷きにした作り替えで持ち主が明るい配色を選んだ。ページに暗い面は置かない
  （左の窓だけ黒にしたら、白いページの中で1枚だけ浮いた。その窓は、空ごと外した）。暗い面は
  入口の読み込みの幕だけで、開けば消える。紙にも画面と同じ白い地で刷る。
*/
describe('配色（白い地と墨）', () => {
  // 帯の右端のぼかしは不透明度の坂で、色の段ではない。
  const MASKS = new Set(['--fade-right'])
  const colorTokens = (body: string) =>
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)]
      .filter(
        ([, name = '', value = '']) =>
          !MASKS.has(name) && /#[0-9a-fA-F]{3,8}\b|\brgba?\(/.test(value),
      )
      .map(([, name = '']) => name)
      .sort()

  it('画面は白い地の1つ。OS の配色の申告で黒い地に切り替えない', async () => {
    expect(sheets).not.toContain('prefers-color-scheme')
    expect(bodyOf(sheet, ':root {')).toContain('color-scheme: light;')
    // 公開・404・管理画面の外枠がどれも同じ1本（components.tsx の ColorSchemeMeta）を置く
    const meta = '<meta name="color-scheme" content="light"/>'
    expect(await okText('/')).toContain(meta)
    const missing = await get('/no-such-page')
    expect(missing.status).toBe(404)
    expect(await missing.text()).toContain(meta)
    const login = await get('/admin/login')
    expect(login.status).toBe(200)
    expect(await login.text()).toContain(meta)
  })

  it('アクセントは墨の1色。リンクもボタンも字と同じ墨で、ボタンの字は白', () => {
    const root = bodyOf(sheet, ':root {')
    const value = (name: string) => root.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]
    expect(value('--accent')).toBe('var(--mono)')
    expect(value('--accent-ink')).toBe('#ffffff')
    // 墨は字の墨と同じ1色（墨を2種類持たない）
    expect(value('--mono')).toBe(value('--ink'))
  })

  it('紙は画面と同じ白い地で刷る。色の段を差し替えない', () => {
    const screen = bodyOf(sheet, ':root {')
    // 読めているか（地・面・線・字・墨と薄い地・危険・スイッチ）
    expect(colorTokens(screen).length).toBeGreaterThan(10)
    const print = blockAt(sheet, '@media print')
    expect(print).not.toContain(':root {')
  })

  it('暗い面は入口の読み込みの幕だけ。開けば消え、ページに夜の板を残さない', () => {
    /*
      左の窓を平らな夜の黒で塗ったら、白いページの中で1枚の板が浮いた（その窓は、空ごと外した）。
      暗い面を持つのは、押し手・目次のいまのページの印（墨）と、開き終えたら隠れる幕だけ。
      幕は墨ではなく真っ黒（持ち主の指定）。黒を読むのは幕の1か所だけで、字や押し手には使わない
    */
    expect(sheet).not.toContain('--night')
    expect(sheet).not.toContain('--starmap')
    const curtain = bodyOf(sheet, '.opening::before,')
    expect(curtain).toContain('background: var(--opening-ground)')
    expect(bodyOf(sheet, ':root {')).toContain('--opening-ground: #000000;')
    // 黒を読むのは幕と、幕のあいだだけ黒くする地（opening-ground）の2か所
    expect(sheets.match(/var\(--opening-ground\)/g)).toHaveLength(2)
    expect(keyframesOf('opening-ground')).toContain('background-color: var(--opening-ground)')
    expect(keyframesOf('opening-part')).toContain('visibility: hidden')
  })

  it('ロゴの素材に焼く色は、塗りの押し手の :root の段と同じ', () => {
    /*
      favicon とワードマークのファイルは貼る先の字の色を継げないので、色を決め打って
      焼く（src/ui/logo.ts の LOGO_COLORS）。段を変えた日に素材だけが前の色で残らない
      ように、ここで突き合わせる（変えたら node scripts/logo/export.mjs で焼き直す）
    */
    const root = bodyOf(sheet, ':root {')
    const value = (name: string) => root.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]
    // 共有カードとワードマークは塗りの押し手と同じ組——墨の面に白い字
    expect(value('--accent-ink')).toBe(LOGO_COLORS.ink)
    expect(value('--mono')).toBe(LOGO_COLORS.ground)
    /*
      アイコン（favicon・iPhone のホーム画面）の地は墨のグラデーション（ICON）で、輪の光も
      色相を持たない灰。青だけわずかに寄せてよい（地は --mono と同じ 4 まで、明るい灰は 7 まで）。
      地は上が明るく下が暗い
    */
    const rgb = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
    const grey = (color: string, limit: number) => {
      const [r = 0, g = 0, b = 0] = rgb(color)
      expect(g, color).toBe(r)
      expect(b - r, color).toBeGreaterThanOrEqual(0)
      expect(b - r, color).toBeLessThanOrEqual(limit)
    }
    for (const { color } of ICON.ground) grey(color, 4)
    const { large, small, clear } = ICON.rings
    for (const color of [large.light, small.light, clear.light, clear.ink].flat()) grey(color, 7)
    // 地の無いタブの輪は、薄い先までタブの地から見分けられる（図の下限 3:1。WCAG 1.4.11）
    const luminance = (hex: string) => {
      const [r = 0, g = 0, b = 0] = rgb(hex).map((value) => {
        const c = value / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (a: string, b: string) => {
      const [dark = 0, bright = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y)
      return (bright + 0.05) / (dark + 0.05)
    }
    // Chrome の明るいタブと暗いタブの地
    for (const color of clear.ink) expect(ratio(color, '#ffffff'), color).toBeGreaterThan(3)
    for (const color of clear.light) expect(ratio(color, '#3b3c40'), color).toBeGreaterThan(3)
    const [top, bottom] = ICON.ground.map(({ color }) => rgb(color)[0] ?? 0)
    expect(top).toBeGreaterThan(bottom ?? 0)
  })
})

/*
  動き（app.css の「動き」の節）。持ち主が動画で見て選んだ組。前は「装飾の動きは置かない」
  だったが、持ち主が動きを入れると決めた。崩れ方は3つ——動きを減らす設定に動きが残る／
  スクロールに連動する動きを知らないブラウザで、現れる途中の姿（透明）のまま止まる／終わらない
  動きが窓の外へ広がる——をここで止める。
*/
describe('動き', () => {
  const motion = bare(
    css.slice(css.indexOf('= 動き */'), css.indexOf('= ページの外枠（公開ページ） */')),
  )

  it('動きを減らす設定では、全部止める（animation も transition も）', () => {
    const reduce = blockAt(sheet, '@media (prefers-reduced-motion: reduce)')
    expect(reduce).toContain('animation: none !important')
    expect(reduce).toContain('transition: none !important')
  })

  it('スクロールと画面に入る動きは @supports の中だけ。知らないブラウザで透明のまま止めない', () => {
    const outside = motion.replace(
      /@supports \(animation-timeline: (?:scroll|view)\(\)\) \{[\s\S]*?\n\}/g,
      '',
    )
    expect(outside).not.toContain('animation-timeline')
    // スクロールに連動していた夜明けの窓は外した。残るのは画面に入るときの動きだけ
    expect(motion).not.toContain('animation-timeline: scroll(')
    expect(motion).toContain('@supports (animation-timeline: view())')
  })

  it('終わらない動きは、入口の打ち替える言葉と、それに合わせて移る職種の一覧の印だけ', () => {
    /*
      打ち替える言葉（言葉を打っては消す巡りと、カーソルの点滅）は、持ち主が動画で見て選んだ
      Cavani の入口。数ごとの巡り（typed-2〜4）は animation-name だけを差し替える。職種の一覧の
      印（roles-2〜4）は同じ長さ・同じ時刻で巡る。音楽の札の入れ替わりは、札ごと持ち主が外した
    */
    const forever = rulesOf(sheet)
      .filter((rule) =>
        rule.decls.some(([name, value]) => name === 'animation' && /infinite/.test(value)),
      )
      .flatMap((rule) => rule.selectors)
    expect([...new Set(forever)].sort()).toEqual(
      [
        ':is(.typed__words--2, .typed__words--3, .typed__words--4) > .typed__word',
        ':is(.typed__words--2, .typed__words--3, .typed__words--4)::after',
        ':is(.roles--2, .roles--3, .roles--4) > li',
      ].sort(),
    )
    expect(sheets).not.toMatch(/\.music|music-/)
    // 印は打ち替える言葉と同じ巡りの長さと始まり。窓の境で切り替える（色を混ぜない）
    const word = bodyOf(
      sheet,
      ':is(.typed__words--2, .typed__words--3, .typed__words--4) > .typed__word {',
    )
    const role = bodyOf(sheet, ':is(.roles--2, .roles--3, .roles--4) > li {')
    for (const part of [
      'calc(var(--typed-window) * var(--words))',
      'calc(var(--reveal-from) + var(--stagger) * 2 + var(--typed-window) * var(--k)) infinite',
    ]) {
      expect(word).toContain(part)
      expect(role).toContain(part)
    }
    expect(role).toContain('steps(1, end)')
    for (const n of [2, 3, 4]) {
      expect(bodyOf(sheet, `.roles--${n} > li {`)).toContain(`animation-name: roles-${n}`)
      expect(keyframesOf(`roles-${n}`)).toContain('color: var(--ink-weak)')
    }
    // 止まった姿（動きを減らす設定）は最初の行に印。色だけで分けず下線も
    const first = bodyOf(sheet, '.roles > li:first-child {')
    expect(first).toContain('color: var(--ink)')
    expect(first).toContain('text-decoration-color: currentColor')
  })

  it('打ち替える言葉は、止まった姿で最初の言葉を打ち終えている。行は折らず、カーソルは刷らない', () => {
    // 動きを減らす設定では animation が外れ、素の値だけが残る
    expect(bodyOf(sheet, '.typed__word {')).toContain('--typed: 0')
    expect(bodyOf(sheet, '.typed__word:first-child {')).toContain('--typed: 1')
    // 言葉の数ごとの巡り（src/site.ts の HERO_ROLES.words まで）
    for (const n of [2, 3, 4]) expect(sheet, `typed-${n}`).toContain(`@keyframes typed-${n}`)
    expect(sheet).toContain('@property --typed')
    // 打っている途中で行が変わると、下のリード文が上下に動く
    expect(bodyOf(sheet, '.typed {')).toContain('white-space: nowrap')
    expect(bodyOf(blockAt(sheet, '@media print'), '.typed__words::after {')).toContain(
      'display: none',
    )
  })

  it('個人ページの図の動きは、補助が印を付けたときだけ。紙と、動きを減らす設定と、強制色では出さない', () => {
    // 印の無い所に始まりの姿（透明・切り抜き）を書くと、補助が動かないページで図が消える
    const screen = blockAt(
      sheet,
      '@media only screen and (prefers-reduced-motion: no-preference) and (forced-colors: none) {',
    )
    const moving = rulesOf(sheet).filter((rule) =>
      rule.decls.some(([name, value]) => name === 'animation' && /picture-|--play/.test(value)),
    )
    expect(moving.length).toBeGreaterThan(10)
    for (const rule of moving) {
      const name = rule.selectors.join()
      for (const selector of rule.selectors) expect(selector).toMatch(/^\.picture\[data-motion\] /)
      expect(screen, name).toContain(rule.selectors[0])
      for (const [prop, value] of rule.decls) {
        if (prop !== 'animation') continue
        // 待つあいだは始まりの姿で止める。1つでも抜けると、見える前に動き終える
        expect(value.match(/var\(--play\)/g), name).toHaveLength(
          value.match(/picture-|rise/g)?.length ?? 0,
        )
        expect(value, name).not.toContain('infinite')
      }
    }
    expect(bodyOf(screen, ".picture[data-motion='wait'] {")).toContain('--play: paused')
  })

  it('Skills のロゴは、補助が動かすあいだだけ隠す。紙と、動きを減らす設定と、強制色では隠さない', () => {
    const prelude =
      '@media only screen and (prefers-reduced-motion: no-preference) and (forced-colors: none) {'
    const motion = blockAt(sheet, prelude)
    expect(bodyOf(motion, '.tech li[data-motion] > .tech__logo {')).toContain('visibility: hidden')
    // 括りの外に隠す規則があると、JS の無い画面と紙でロゴが消える
    const hidden = sheet.split('.tech li[data-motion]')
    expect(hidden).toHaveLength(2)
    expect(bodyOf(sheet, '.tech__motion {')).toContain('display: none')
    // 面は隣の名前に重なるので、押すのは下の行に任せる
    expect(bodyOf(motion, '.tech__motion {')).toContain('pointer-events: none')
  })

  it('ページを移るたびの動きは、現れる動きより短い段で持つ', () => {
    // 移るたびに待たされる（持ち主の「もっさり」）。切り替え 0.2 秒・目次の印 0.36 秒
    const root = bodyOf(sheet, ':root {')
    expect(root).toContain('--dur-page: 200ms')
    expect(root).toContain('--dur-chip: 360ms')
    expect(bodyOf(sheet, '::view-transition-group(*),')).toContain(
      'animation-duration: var(--dur-page)',
    )
    expect(sheet).toContain('animation: chip-fill var(--dur-chip) var(--ease) both')
  })

  /*
    札 → 大見出し（打ち替える言葉か肩書き）→ 下の線 → 職種の一覧 → リード文 → 押し手の順に、
    いつもの間で1回だけ。言葉は大見出しが現れるあいだに打ち始める（打ち終えるまでほかを
    待たせると、最初の画面が大見出しだけのまま止まって見えた）
  */
  it('入口の幕開けは1回だけ。札・大見出し・線・職種の一覧・リード文・押し手が順に現れる', () => {
    expect(bodyOf(sheet, '.hero--cover > .eyebrow,')).toContain(
      'animation: rise var(--dur-reveal) var(--ease) both',
    )
    // 大見出しは、打ち替える言葉（.typed）でも肩書きでも同じ h1 の規則で現れる
    const risen = rulesOf(sheet).find(
      (rule) =>
        rule.selectors.includes('.hero--cover > .eyebrow') &&
        rule.decls.some(([name]) => name === 'animation'),
    )
    expect(risen?.selectors).toContain('.hero--cover > h1')
    expect(risen?.selectors).toContain('.hero--cover > .roles')
    for (const [selector, decl] of [
      ['.hero--cover > .eyebrow', 'animation-delay: var(--reveal-from);'],
      ['.hero--cover > h1', 'animation-delay: calc(var(--reveal-from) + var(--stagger));'],
      ['.hero--cover h1::after', 'calc(var(--reveal-from) + var(--stagger) * 2) both'],
      ['.hero--cover > .roles', 'animation-delay: calc(var(--reveal-from) + var(--stagger) * 3)'],
      [
        '.hero--cover > .hero__lead',
        'animation-delay: calc(var(--reveal-from) + var(--stagger) * 4)',
      ],
      [
        '.hero--cover > :is(.hero__actions, .featured)',
        'animation-delay: calc(var(--reveal-from) + var(--stagger) * 5)',
      ],
    ] as const) {
      expect(ruleWith(sheet, decl).selector, selector).toBe(selector)
    }
    expect(motion).not.toMatch(/\.hero[^{]*\{[^}]*infinite/)
    // 前の大見出しを1字ずつ打つ動き（TypedHeadline）は外した
    expect(sheets).not.toMatch(/hero__char|type-in|--type-step/)
    expect(
      bodyOf(sheet, ':is(.typed__words--2, .typed__words--3, .typed__words--4)::after {'),
    ).toContain('width: var(--caret-w)')
  })

  it('入口の作品は素では畳み、本文の枠が広いときだけ出す。大見出しは2列を使う', () => {
    expect(bodyOf(sheet, '.featured {')).toContain('display: none')
    const wide = blockAt(sheet, '@container page (min-width: 760px) {')
    expect(bodyOf(wide, '.hero--cover > .featured {')).toContain('display: grid')
    expect(bodyOf(wide, '.hero--cover:has(> .featured) > h1 {')).toContain('grid-column: 1 / -1')
    expect(sheet).toMatch(/\.frame > main \{[^}]*container: page \/ inline-size/)
  })

  it('補助が出す手（写す・相談のメール）と帯の受付状況は、出すときまで畳む', () => {
    // 部品の display が hidden を打ち消すと、動かない手が見えてしまう
    expect(
      bodyOf(
        sheet,
        '.contact-list__copy[hidden],\n.draft[hidden],\n.draft__form[hidden],\n.draft__cues[hidden],\n.draft__copy[hidden],\n.draft__done[hidden] {',
      ),
    ).toContain('display: none')
    // 送る欄はページの頭にある。補助が動く画面では、出るまで場所だけを空けておく（下が押し下げられない）
    expect(bodyOf(blockAt(sheet, '@media (scripting: enabled) {'), '.draft[hidden] {')).toContain(
      'visibility: hidden',
    )
    expect(bodyOf(sheet, '.top__status {')).toContain('display: none')
  })

  it('締めの幕開け（Contact）は入口と同じ rise と間で、1文 → 送る欄 → 受付状況 → 表の順に1回だけ', () => {
    expect(
      bodyOf(sheet, '.contact__lead,\n.contact__body > .draft,\n.contact__side > * {'),
    ).toContain('animation: rise var(--dur-reveal) var(--ease) both')
    for (const [selector, delay] of [
      ['.contact__body > .draft {', 'var(--stagger)'],
      ['.contact__side > .availability {', 'calc(var(--stagger) * 2)'],
      ['.contact__side > .contact__ways {', 'calc(var(--stagger) * 3)'],
    ] as const)
      expect(bodyOf(sheet, selector)).toContain(`animation-delay: ${delay}`)
    // サポートのページの表（本文の続き）は動かさない。Contact の中の表だけ
    expect(motion).not.toMatch(/(?:^|[,}])\s*\.contact-list__row\b/)
  })

  it('読み込みの幕は入口だけ。合成だけで動き、押す手を通し、止める設定では出さない', () => {
    // 幕は .opening の2つの疑似要素（src/ui/Layout.tsx の Opening）。script は足さない
    const curtain = bodyOf(sheet, '.opening {')
    expect(curtain).toContain('position: fixed')
    expect(curtain).toContain('pointer-events: none')
    // 毎コマ動かすのは位置・倍率・透明度だけ（幅や高さを動かすと毎コマ描き直しになる）
    for (const name of ['opening-part', 'opening-dot', 'opening-word', 'opening-land']) {
      expect(keyframesOf(name), name).not.toMatch(
        /\b(width|height|top|left|bottom|right|inset)\s*:/,
      )
    }
    // 箱の位置を変えるのは 1ms で終わる1度きりの段だけ（描き直しは1回）
    for (const name of ['opening-lift', 'opening-done']) {
      expect(keyframesOf(name), name).toContain('to {')
      expect(curtain).toMatch(new RegExp(`${name} 1ms linear `))
    }
    // 1回だけ動いて終わる（幕に終わらない動きを持たせない）
    const opening = rulesOf(sheet).filter((rule) =>
      rule.selectors.some((selector) => selector.startsWith('.opening')),
    )
    expect(opening.length).toBeGreaterThan(5)
    for (const rule of opening) {
      for (const [name, value] of rule.decls) {
        if (name.startsWith('animation'))
          expect(value, rule.selectors.join()).not.toMatch(/infinite/)
      }
    }
    // 字は幕が開き始めると同時に現れ始める
    expect(bodyOf(sheet, 'body[data-opening] {')).toContain('--reveal-from: var(--opening-load)')
    // 素の動きを止めるだけだと幕が閉じたまま残るので、幕ごと出さない。入口の字も待たせない
    const off = blockAt(
      sheet,
      '@media (prefers-reduced-motion: reduce), print, (forced-colors: active)',
    )
    expect(bodyOf(off, '.opening {')).toContain('display: none')
    expect(bodyOf(off, 'body[data-opening] {')).toContain('--reveal-from: 0ms')
    expect(bodyOf(off, 'body[data-opening] {')).toContain('animation: none')
  })

  it('幕は iPhone の Safari の上下の帯を黒く残さない（縁に触れず、縁を越えず、開き始めに外れる）', () => {
    /*
      Safari 26 は画面の縁に触れる fixed の要素の色で上下の帯を塗り、下の帯は隠しても
      その要素がページにあるあいだ最初の色のまま残す。幕が全面の fixed だったころ、開いた
      あとも上下が黒く、ページが黒い枠に縮んで見えた（app.css の .opening のコメント）
    */
    const root = bodyOf(sheet, ':root {')
    expect(root).toMatch(/--opening-edge: [1-9]\d*px;/)
    const curtain = bodyOf(sheet, '.opening {')
    // 下の縁に触れない。空いた所は、幕のあいだだけ黒い地が埋める
    expect(curtain).toContain('inset: 0 0 var(--opening-edge)')
    expect(bodyOf(sheet, 'body[data-opening] {')).toContain(
      'animation: opening-ground 1ms linear var(--opening-load) backwards',
    )
    // 半分ずつ外側の縁へ縮む。滑らせて縁を越えさせない
    const part = keyframesOf('opening-part')
    expect(part).toContain('scale: 1 0')
    expect(part).not.toContain('translate')
    expect(bodyOf(sheet, '.opening::before,')).toContain('transform-origin: top')
    // 下の半分だけの規則（並べた規則の後ろ）
    expect(bodyOf(sheet, '.opening::after {\n  top:')).toContain('transform-origin: bottom')
    // 開き始め（地が白に戻るのと同じ時）に、箱の上も縁から外す
    expect(curtain).toContain('opening-lift 1ms linear var(--opening-load) forwards')
    expect(keyframesOf('opening-lift')).toContain('top: var(--opening-edge)')
    // 始まりから終わりの値にする（少しずつ動かすと、ロゴの動き出しと 1ms ずれてロゴが跳ねる）
    expect(keyframesOf('opening-lift')).toMatch(/from,\s*to \{/)
  })

  it('幕のロゴは消さずに、上の帯のロゴの位置へ縮んで移り、帯のロゴと入れ替わる', () => {
    const root = bodyOf(sheet, ':root {')
    const value = (name: string) => Number(root.match(new RegExp(`${name}: ([\\d.]+)`))?.[1])
    // 帯のロゴの幅は高さ × --wordmark-ratio。ロゴの形（viewBox）と同じ比で、着地の横の位置に使う
    const [, , width, height] = WORDMARK.viewBox.split(' ').map(Number)
    expect(value('--wordmark-ratio')).toBeCloseTo((width ?? 0) / (height ?? 1), 3)
    // 移り終えた大きさは帯のロゴと同じ（幕のロゴの高さ = 帯のロゴの高さ ÷ 倍率。狭い電話で帯のロゴが縮んでも）
    expect(root).toContain('--opening-mark-h: calc(var(--brand-h) / var(--opening-land-scale));')
    // 帯のロゴは 15px まで（幕のロゴは 26px）。狭い電話でだけ縮む
    const brand = Number(root.match(/--brand-h: clamp\([^;]*, ([\d.]+)px\);/)?.[1])
    expect(brand).toBe(15)
    expect(brand / value('--opening-land-scale')).toBeCloseTo(26, 1)
    // 道のりは幕の箱の大きさ（cqw / cqh）から出す。画面の単位はスクロールバーや Safari の道具の列でずれる
    expect(bodyOf(sheet, '.opening {')).toContain('container-type: size')
    const land = keyframesOf('opening-land')
    expect(land).toContain('50cqw')
    expect(land).toContain('50cqh')
    expect(land).not.toMatch(/\d(?:vw|vh|svh|dvh|lvh)\b/)
    expect(land).toContain('scale: var(--opening-land-scale)')
    /*
      移る途中に同じロゴが2つ見えない。帯のロゴは移り終えるまで隠し、止める設定では隠さない。
      出すのは幕が隠れる 1ms 前（あとに出すと、どちらのロゴも無いコマができうる）
    */
    expect(bodyOf(sheet, 'body[data-opening] .top > .brand {').replace(/\s+/g, ' ')).toContain(
      'opening-brand 1ms linear calc(var(--opening-load) + var(--opening-land) - 1ms) backwards',
    )
    expect(bodyOf(sheet, '.opening {')).toContain(
      'opening-done 1ms linear calc(var(--opening-load) + var(--opening-land)) forwards',
    )
    const off = blockAt(
      sheet,
      '@media (prefers-reduced-motion: reduce), print, (forced-colors: active)',
    )
    expect(bodyOf(off, 'body[data-opening] .top > .brand {')).toContain('animation: none')
  })

  it('幕のロゴは点が先に現れ、左右の語が点から外へ開く。幕が開き始めるときには開き終えている', () => {
    const root = bodyOf(sheet, ':root {')
    const value = (name: string) => Number(root.match(new RegExp(`${name}: ([\\d.]+)`))?.[1])
    // 点 → 語の順。語は幕が開き始める時刻（--opening-load）にちょうど開き終える
    expect(bodyOf(sheet, '.opening__dot {')).toContain(
      'animation: opening-dot var(--opening-dot) var(--ease) var(--stagger) backwards',
    )
    // 語を動かすのは、ぼかしを知っているブラウザだけ（知らないと、2語が点の上を横切る）
    const masked = blockAt(sheet, '@supports (mask-image: linear-gradient(#000, transparent))')
    expect(bodyOf(masked, '.opening__word > .opening__part {').replace(/\s+/g, ' ')).toContain(
      'opening-word var(--opening-words) var(--ease) calc(var(--opening-load) - var(--opening-words)) backwards',
    )
    expect(sheet.match(/animation: opening-word/g)).toHaveLength(1)
    expect(value('--stagger')).toBeLessThan(value('--opening-load') - value('--opening-words'))
    expect(keyframesOf('opening-dot')).toContain('scale: 0')
    /*
      語は点の側から出る。語の箱は点の側をぼかし、語の内側の縁（ここまでは欠けない）から
      点の縁（ここで消える）まで。どちらもロゴの幅に対する比で、形は logo.ts が正
    */
    const { opus, dot, meum } = WORDMARK.parts
    const width = Number(WORDMARK.viewBox.split(' ')[2])
    const inner = (opus.right / width) * 100
    expect(value('--opening-word')).toBeLessThanOrEqual(inner)
    expect(value('--opening-word')).toBeCloseTo(inner, 0)
    expect(value('--opening-gap')).toBeCloseTo((dot.left / width) * 100, 1)
    expect(width - meum.left).toBeCloseTo(opus.right, 3)
    for (const [word, side, from] of [
      ['opus', 'right', '50%'],
      ['meum', 'left', '-50%'],
    ]) {
      const box = bodyOf(sheet, `.opening__word--${word} {`)
      expect(box, word).toContain(
        `linear-gradient(to ${side}, #000 var(--opening-word), transparent var(--opening-gap))`,
      )
      // 始まりは、消える所より向こう（点の上に語が見えない）
      expect(box, word).toContain(`--opening-from: ${from};`)
    }
    expect(value('--opening-gap')).toBeLessThan(50)
    // 3つの部分は同じ箱の同じ所に重ねる（部分ごとに箱を分けると、画素の丸めでずれる）
    expect(bodyOf(sheet, '.opening__mark > * {')).toContain('grid-area: 1 / 1')
    // 前の、ロゴの下で満ちる線は残さない
    expect(sheets).not.toMatch(/opening__bar|opening__load|opening-fill|--opening-track/)
  })

  it('目次の印は移った先で左から満ちる。横に滑らせる名前を付けない', () => {
    expect(bodyOf(sheet, ".toc a[aria-current='page'] {")).toContain('animation: chip-fill')
    expect(sheets).not.toContain('toc-current')
  })

  it('押し手は2本とも左から色が満ちる。塗りの1本目は白、枠線の2本目は墨', () => {
    expect(bodyOf(sheet, '.cta {')).toContain('0 0 / 0% 100% no-repeat var(--accent)')
    expect(bodyOf(sheet, '.cta--quiet {')).toContain(
      'linear-gradient(var(--ink), var(--ink)) 0 0 / 0% 100%',
    )
    const hover = blockAt(sheet, '@media (hover: hover)')
    expect(bodyOf(hover, '.cta:hover {')).toContain('background-size: 100% 100%')
  })
})
