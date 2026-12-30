import type { Item, Member } from './db/schema'
import { type ItemDocumentKey, STORY_SECTIONS, type StoryColumn, type StoryPart } from './domain'
import { headlineLines, paragraphs, parseCareer, parseSkills } from './lib/format'
import { type DocumentBlock, documentBlocks, prose } from './lib/markdown'

/*
  サイトを組むブロック（ページごとの URL では1つが1ページ、/all では1つの節）。並びはこの順。

  4つで決まっていて、管理画面から足す・外す・並べ替える手は無い。以前は並びを D1 の blocks
  表に持ち、打ち込む6種類（ひとこと・数字・リンク集 …）も足せたが、どれも使わないまま、画面と
  検査だけが増えていた。

  中身の無いブロックは出ない（blockShown）。作品が0件なら Projects が、連絡先が無ければ
  Contact が、ページごと無くなる——公開の切り替えを別に持たなくても足りる。

  種類を足すときは、ここに1語 → このファイルの blockShown に1分岐 → components.tsx に部品 →
  src/routes/public/blocks.tsx の renderBlock に1分岐。2つの分岐は switch に default を
  置いていないので、足し忘れると TS2366 で落ちる。
*/
export const BLOCK_KEYS = ['hero', 'team', 'projects', 'contact'] as const

export type BlockKey = (typeof BLOCK_KEYS)[number]

/*
  書く場所の上限。どれも「名前」か「目録の1文」の長さで、ページの高さの都合ではない
  （ページは縦にスクロールするので、段落や行の数には上限を置かない）。

    itemTitle       作品名。一覧の行の題・作品のページの見出し・<title> と
                    共有カードの題に出る名前。32 字は、行の題が 390 の電話で2行に収まる長さ
    itemSummary     一覧の行の説明（目録の文。「何であるか。何をしたか。」の2文）。行は
                    説明を行数で切らずに全部出すので、長いと一覧が縦に伸びる。2文ぶんの
                    100 字で止める
    memberHeadline  個人ページの大見出し。連動の大きな段で出る1つの文で、長いと
                    見出しがページの頭を何行も食う

  非公開では見ない。公開になるときだけ（publishErrors）。
*/
export const MAX_CHARS = {
  itemTitle: 32,
  itemSummary: 100,
  memberHeadline: 80,
} as const

/* ------------------------------------------------------------- 公開の関門 */

// 「字」で数える。絵文字や異体字を2字と数えないように、コードポイントで数える
export const chars = (text: string) => [...text].length

/*
  公開の関門。**published が 1 になる書き込みは、どれもこの1本を通す**——作品の保存・
  メンバーの保存・一覧の行のスイッチ。非公開に戻す方向（published が 0 になる書き込み）
  は通さない。

  関門が入口ごとに書いてあったころは、2本の入口のうち1本でしか守られていなかった（一覧の
  スイッチが検査を通らなかった）。逆に、非公開の保存でも長さを見ていた欄は、上限より前に
  保存された長い中身の行が「公開を外すことすらできない」行き止まりになった。検査を入口では
  なく状態の変わり目に付ければ、どちらも起きない。

  止める理由は全部まとめて返す（1つずつ返すと、直すたびに次の理由が出る）。
  非公開でも止める「受け取れない値」（題が空・通らない URL・画像の種類）は
  それぞれの保存の側が見る。
*/
export type PublishTarget =
  | {
      kind: 'item'
      title: string
      summary: string
      imageAlt: string
      // 保存したあとに画像が残るか（新しく選んだ・いまの画像を外さずに残す）
      hasImage: boolean
      /*
        保存したあとに残るほかの画像の代替テキストと、フォームでの呼び名（「2 枚目」
        「足す画像（1）」。止めるときにどの欄かをそのまま言うため）。外す画像は入れない
      */
      shots: readonly { alt: string; name: string }[]
    }
  | { kind: 'member'; headline: string }

export function publishErrors(target: PublishTarget): Record<string, string> | null {
  const errors = target.kind === 'item' ? itemPublishErrors(target) : memberPublishErrors(target)
  return Object.keys(errors).length ? errors : null
}

/*
  作品。作品名と説明は長さで止める（MAX_CHARS の itemTitle / itemSummary）。

  説明文は公開するときは必須。一覧の行の本文で、作品のページの説明文（description）
  でもある——空のまま公開すると、そのページの description が入口と同じサイトの
  紹介文になり、検索結果でも共有カードでもどの作品か見分けられなかった。

  画像があるのに代替テキストが空なら止める。作品のページではこの画像が
  作品の見た目を伝える唯一の手段で、名前の無い画像は読み上げでは「画像」と
  しか言えない。ほかの画像（スクリーンショット）も1枚ずつ同じ。何枚目かで言う。
*/
function itemPublishErrors(target: Extract<PublishTarget, { kind: 'item' }>) {
  const errors: Record<string, string> = {}
  const title = chars(target.title)
  if (title > MAX_CHARS.itemTitle) {
    errors.title = `作品名は ${MAX_CHARS.itemTitle} 字までです（いま ${title} 字）`
  }
  const summary = chars(target.summary)
  if (!summary) {
    errors.summary = '公開するときは説明文が要ります。一覧と作品のページの説明文になります'
  } else if (summary > MAX_CHARS.itemSummary) {
    errors.summary = `説明文は ${MAX_CHARS.itemSummary} 字までです（いま ${summary} 字）。一覧に出る2文です`
  }
  if (target.hasImage && !target.imageAlt) {
    errors.imageAlt = '画像を公開するときは、代替テキストが要ります'
  }
  const unnamed = target.shots.flatMap((shot) => (shot.alt ? [] : [shot.name]))
  if (unnamed.length) {
    errors.shots = `ほかの画像を公開するときは、1枚ずつ代替テキストが要ります（${unnamed.join('・')}）`
  }
  return errors
}

/*
  メンバー。大見出しは個人ページの頭に大きく出る1つの文（MAX_CHARS.memberHeadline）。
  数えるのは字だけで、打った改行は数えない（改行は行の変わり目の印で、出る字ではない）。
  止める理由は全部まとめて返す（publishErrors の決まり）。
*/
function memberPublishErrors(target: Extract<PublishTarget, { kind: 'member' }>) {
  const errors: Record<string, string> = {}
  const headline = chars(headlineLines(target.headline).join(''))
  if (headline > MAX_CHARS.memberHeadline) {
    errors.headline = `大見出しは ${MAX_CHARS.memberHeadline} 字までです（いま ${headline} 字）`
  }
  return errors
}

/*
  紹介文（members.bio）を、小見出しと段落の塊（src/domain.ts の StoryPart。作品の Story と
  同じ形）の並びに開く。

  - 前後を空行で挟んだ1行の段落で、末尾が : のもの（「Work:」「Personal:」）は次の塊の
    小見出し。末尾の : は技術・経歴の欄の見出しと同じ印だが、こちらは段落の欄なので1行で
    段落を成すものだけ——仕事と個人開発の話が1つの段落の列に混ざると、どこからが個人の話か
    読み分けられなかった
  - 小見出しと見なすのは ABOUT_HEADING_MAX 字まで。長い文の末尾がたまたま : でも、文のまま
  - 小見出しは字だけ。Markdown の印（太字・リンク・行頭の「- 」）を含む段落は、末尾が : でも
    段落のまま描く（見出しは字のまま出るので、「**Work**:」の * が見出しに残った）。どれが印かは
    描く側と同じ prose に聞く（行頭の「-　」のように全角の空白が続く箇条書きも、描く側と同じく
    箇条書き）
  - 最初の小見出しより前の段落は、見出しの無い塊として先頭に。段落の無い小見出しは塊にしない
    （見出しだけ残さない）
*/
export const ABOUT_HEADING_MAX = 24
const aboutHeading = (block: string) => {
  if (block.includes('\n') || !block.endsWith(':') || [...block].length > ABOUT_HEADING_MAX + 1) {
    return null
  }
  const [only, ...rest] = prose(block)
  const plain =
    !rest.length &&
    only?.kind === 'paragraph' &&
    only.inlines.length === 1 &&
    only.inlines[0]?.kind === 'text'
  return plain ? block.slice(0, -1).trim() || null : null
}

export function aboutParts(text: string): StoryPart[] {
  const parts: StoryPart[] = []
  let current: StoryPart = { heading: null, paragraphs: [] }
  for (const block of paragraphs(text)) {
    const heading = aboutHeading(block)
    if (heading === null) {
      current.paragraphs.push(block)
      continue
    }
    if (current.paragraphs.length) parts.push(current)
    current = { heading, paragraphs: [] }
  }
  if (current.paragraphs.length) parts.push(current)
  return parts
}

/*
  個人ページの中身を開く。紹介は小見出しと段落の塊、技術は塊（小見出しひとそろい）、経歴は行。
  公開ページ（src/routes/public/member-page.tsx の memberPage と、全体ページの
  ProfileWhole）はこの列を描く。開き方を2か所に書くと、個人ページと全体ページで
  同じ人の中身が違って見える。
*/
export function memberUnits(member: Pick<Member, 'bio' | 'skillsText' | 'careerText'>) {
  return {
    about: aboutParts(member.bio),
    skills: parseSkills(member.skillsText),
    career: parseCareer(member.careerText),
  }
}

/*
  作品の本文を、見出しと段落の塊（src/domain.ts の StoryPart）の並びに開く。塊が1つでも
  あれば、作品のページに小節「Story」（#story）が付く。

  - テンプレートより前に書いた本文（items.body）は、見出しの無い塊として先頭に
  - テンプレートの欄（STORY_SECTIONS）は決まった順に、英語の小見出しを付けて続ける
  - 段落は空行で分ける。空白と空行だけの欄は塊にしない（見出しだけ残さない）

  開く式はこの1本——公開ページ（src/routes/public/ の item.tsx と、全体ページの
  blocks.tsx）が小節を出すかどうかを決めるのも、前の本文の URL（…/story）を
  #story へ送るか作品のページの頭へ送るかを決めるのも、ここを読む。
*/
export function itemStory(item: Pick<Item, 'body' | StoryColumn>): StoryPart[] {
  const lead = paragraphs(item.body)
  return [
    ...(lead.length ? [{ heading: null, paragraphs: lead }] : []),
    ...STORY_SECTIONS.flatMap((section) => {
      const texts = paragraphs(item[section.column])
      return texts.length ? [{ heading: section.heading, paragraphs: texts }] : []
    }),
  ]
}

/*
  作品の文書（プライバシーポリシー・サポート。src/domain.ts の ITEM_DOCUMENTS）を、見出しと
  段落の並びに開く（src/lib/markdown.ts の documentBlocks）。空なら、その文書のページは無い。

  開く式はこの1本——公開ページ（src/routes/public/item.tsx）がページを 404 にするか、作品の
  ページに行き先を置くか、sitemap に載せるかも、管理画面がいくつ書いたかを数えるのも、
  ここを読む。空白と空行だけの欄と、見出しだけで段落の無い欄は、書いていないのと同じ
  （見出しだけのページを作らない）。
*/
export function itemDocument(
  item: Pick<Item, ItemDocumentKey>,
  key: ItemDocumentKey,
): DocumentBlock[] {
  const blocks = documentBlocks(item[key])
  return blocks.some((block) => block.kind === 'part') ? blocks : []
}

// 公開ページに出るかを決める、サイトの件数（src/routes/public/data.ts の siteCountsOf）
export type SiteCounts = {
  // 公開中の項目の数（絞り込む前）
  items: number
  // 公開中のメンバーの数
  members: number
  // サイト設定に連絡先があるか（src/site.ts の hasContact）
  contact: boolean
}

/*
  そのブロックが公開ページに出るか。false なら節ごと出さない（URL も目次の行も
  生まれない）。

  種類を足し忘れる方向は型が守る（switch に default を置かないので TS2366 で落ちる）。

  - Projects は、公開中が0件なら出ない。絞り込んで0件になっただけなら出す（絞り込みを
    残して、外す手をページに置く。こちらは件数を絞り込む前で数える）
  - 1人のサイトの Team は、その人のプロフィールのページに置き換わって出る
    （src/routes/public/site.ts の pageList）
  - Contact は、サイト設定に連絡先が無ければ出ない。連絡の手が1つも無いのに
    「こちらからお願いします」と誘うページになる（本番でそうなっていた）
*/
export function blockShown(key: BlockKey, counts: SiteCounts): boolean {
  switch (key) {
    case 'hero':
      return true
    case 'team':
      return counts.members > 0
    case 'projects':
      return counts.items > 0
    case 'contact':
      return counts.contact
  }
}
