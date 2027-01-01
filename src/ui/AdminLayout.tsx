import { raw } from 'hono/html'
import type { Child } from 'hono/jsx'
import { FormErrors, Pick } from './AdminForm'
import { ADMIN_BEHAVIOR } from './admin-behavior'
import { ColorSchemeMeta, FaviconLinks, HtmlDocument, Stylesheets } from './components'
import { Wordmark } from './icons'

/*
  管理画面の外枠。公開ページと同じ骨格で、目次は 900px 以上で左の柱、それ未満では上の帯に出る（CSS 側）。
  節の名前は日本語の1行（画面の見出しも同じ名前）。英語の名前と日本語の添えの2行にして
  いたころは、どれが名前か分からなかった。狭い画面でも3つが1行に並ぶ。

  色と書体は公開ページと同じ1つ（app.css の段）。選ばせる口は持たない。
*/
/*
  管理画面の <head>。壁の中（AdminLayout）と外（AdminBare・ログインと初期設定）で
  1文字も違わなかったので1本にする。noindex も viewport も同じ。

  **props の口はまだ開けない。** 壁の外だけ head を変えたくなったら、
  ここに1つ足す——呼ぶ側で <head> を書き直さないこと。2枚に戻ると、
  次に足すメタタグが片方だけに入る。
*/
const AdminHead = ({ title }: { title: string }) => (
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <ColorSchemeMeta />
    <meta name="robots" content="noindex" />
    <title>{title} — OpusMeum Admin</title>
    <FaviconLinks />
    <Stylesheets admin />
  </head>
)

type Active = 'members' | 'items' | 'site' | 'account' | 'none'

/*
  目次。行き先は3つ——作品・プロフィール・サイト設定。入ってすぐの画面は作品の一覧で、概要の
  画面は持たない（中身がほかの画面の写しで、目次と同じ行き先のカードを並べていた）。アクセス・画像の容量・
  アカウントは、毎回は開かないのでサイト設定の足元から入る。
  上の帯と左の柱に1組ずつ置き、見えるのは片方だけ（admin.css が幅で切り替える。公開ページの
  Pillar と同じ形）
*/
const AdminLinks = ({ active }: { active: Active }) => (
  <nav class="admin-nav__links" aria-label="管理画面の移動">
    <a href="/admin/items" aria-current={active === 'items' ? 'page' : undefined}>
      作品
    </a>
    <a href="/admin/members" aria-current={active === 'members' ? 'page' : undefined}>
      プロフィール
    </a>
    <a href="/admin/site" aria-current={active === 'site' ? 'page' : undefined}>
      サイト設定
    </a>
  </nav>
)

/*
  底の手。いま誰として入っているか（そのままアカウントの画面への入口）とログアウト。目次とは役割が
  違うので、柱の底（900 未満は足元）に置く。目次と同じく2組。サイトを見る手は上の帯の
  「公開サイト ↗」1つだけ（保存済みのプレビューをここにも置いていたが、出る中身が同じだった）
*/
const AdminTools = ({ active, account }: { active: Active; account: string }) => (
  <div class="admin-tools">
    <a
      class="admin-nav__account"
      href="/admin/account"
      aria-current={active === 'account' ? 'page' : undefined}
    >
      <span class="sr-only">アカウント: </span>
      {account}
    </a>
    <form method="post" action="/admin/logout">
      <button type="submit">ログアウト</button>
    </form>
  </div>
)

/*
  中身を1つ開いた画面の頭（作品・メンバーの編集・アクセス・画像と容量・プラットフォーム）。戻る手と、公開ページを
  見る手を字のリンクで1行に置き、その下に大きな題。1人のサイトのプロフィールは一覧を通らないので
  戻る手が無く、題と見る手が1行に並ぶ
*/
export const EditHead = (props: {
  title: string
  back?: { href: string; label: string }
  publicHref?: string | null
}) => (
  <div
    class={
      props.back ? 'admin-head admin-head--item' : 'admin-head admin-head--item admin-head--top'
    }
  >
    {props.back ? (
      <a class="admin-head__link" href={props.back.href}>
        ← {props.back.label}
      </a>
    ) : null}
    {props.publicHref ? (
      <a
        class="admin-head__link admin-head__see"
        href={props.publicHref}
        target="_blank"
        rel="noreferrer"
      >
        公開ページを見る ↗
      </a>
    ) : null}
    <h1>{props.title}</h1>
  </div>
)

export const AdminLayout = (props: {
  title: string
  // 目次のどの行にも印を付けない画面（管理画面の中の 404）は 'none'
  active: Active
  // いま誰として入っているか（最後にログインしたアカウントの @ログイン名かメールアドレス）
  account: string
  flash?: string | null
  errors?: Record<string, string> | null
  latestHref?: string
  /*
    書くそばから横で完成形が変わる編集画面（保存の前に完成形を見られるフォームの画面）。
    編集の枠が広いときだけ右に完成形を置き、入力が止まるたびに描き直す（admin-behavior.ts。
    送り先はフォームの「プレビュー」と同じ）。狭いときはダイアログで見る。枠の頭の左は、いま出して
    いる所の名前（部品を選ぶと変わる。AdminForm.tsx の See）か、下の views の切り替え
  */
  live?: boolean
  /*
    横の完成形で見る画面の切り替え（サイト設定。トップと Contact）。フォームの欄の1つ（previewScreen）
    だが、見る先を選ぶ手なので、フォームではなく完成形の頭に置く（form 属性で結ぶ。form はその id）。
    補助が動くまで hidden
  */
  views?: { form: string; options: readonly { value: string; label: string }[] }
  children?: Child
}) => (
  <HtmlDocument>
    <AdminHead title={props.title} />
    <body>
      <a class="skip" href="#admin-main">
        管理内容へスキップ
      </a>
      {/*
        上の帯。公開ページと同じ帯の、同じ右端に「公開サイト ↗」を置く（公開ページの帯では、ここが
        「Admin」の入口）。どの画面からも、直した結果をすぐ見に行けるように
      */}
      <header class="admin-top">
        <span class="admin-nav__brand">
          <Wordmark class="brand__word" />
          <span>ADMIN</span>
        </span>
        <AdminLinks active={props.active} />
        <a class="admin-top__site" href="/" target="_blank" rel="noreferrer">
          公開サイト ↗
        </a>
      </header>
      <div class="admin-shell">
        <aside class="admin-nav">
          <AdminLinks active={props.active} />
          <AdminTools active={props.active} account={props.account} />
        </aside>
        <main
          class={props.live ? 'admin-main admin-main--live' : 'admin-main'}
          id="admin-main"
          tabindex={-1}
        >
          {props.live ? (
            <div class="live">
              <div class="live__edit">
                <FormErrors errors={props.errors} latestHref={props.latestHref} />
                {props.flash ? <p class="flash">{props.flash}</p> : null}
                {props.children}
              </div>
              <aside class="live__preview" aria-label="入力中の内容の完成形">
                <div class="live__head">
                  {props.views ? (
                    <fieldset class="live__views" data-views="" hidden>
                      <legend class="sr-only">プレビューする画面</legend>
                      {props.views.options.map((view, index) => (
                        <Pick
                          name="previewScreen"
                          form={props.views?.form}
                          value={view.value}
                          label={view.label}
                          checked={index === 0}
                          key={view.value}
                        />
                      ))}
                    </fieldset>
                  ) : (
                    <strong class="live__where" data-where="" />
                  )}
                  <p class="live__status" role="status">
                    入力中の内容・まだ保存されていません
                  </p>
                </div>
                <iframe
                  name="live-preview"
                  title="入力中の内容の完成形（保存前）"
                  sandbox="allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
                />
              </aside>
            </div>
          ) : (
            <>
              <FormErrors errors={props.errors} latestHref={props.latestHref} />
              {props.flash ? <p class="flash">{props.flash}</p> : null}
              {props.children}
            </>
          )}
        </main>
      </div>
      <footer class="admin-foot">
        <AdminTools active={props.active} account={props.account} />
      </footer>
      <dialog id="editor-preview" class="editor-preview" aria-labelledby="editor-preview-title">
        <div class="editor-preview__head">
          <div>
            <h2 id="editor-preview-title">完成形を確認</h2>
            <p role="status">入力中の内容・まだ保存されていません</p>
          </div>
          {/*
            見る幅の切り替え。枠（iframe）の幅を替えるだけで、公開ページは枠の幅で組み直る
            （admin-behavior.ts）。広い画面でだけ出す——狭い画面ではダイアログがもう電話の幅。
            何を替える手かは、手それぞれの読み上げの名前が言う（見た目の字を含める。WCAG 2.5.3）
          */}
          <div class="editor-preview__views">
            <button
              type="button"
              class="btn btn--ghost"
              data-view="wide"
              aria-pressed="true"
              aria-label="PC の幅で見る"
            >
              PC
            </button>
            <button
              type="button"
              class="btn btn--ghost"
              data-view="phone"
              aria-pressed="false"
              aria-label="スマホの幅で見る"
            >
              スマホ
            </button>
          </div>
          <button type="button" class="btn btn--ghost" data-close-preview>
            プレビューを閉じる
          </button>
        </div>
        <iframe
          name="draft-preview"
          title="入力中の内容のプレビュー"
          sandbox="allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
        />
      </dialog>
      <script>{raw(ADMIN_BEHAVIOR)}</script>
    </body>
  </HtmlDocument>
)

export const AdminBare = (props: { title: string; children?: Child }) => (
  <HtmlDocument>
    <AdminHead title={props.title} />
    <body class="admin--bare">{props.children}</body>
  </HtmlDocument>
)
