# 開発

## 構成

| 層 | 使うもの | なぜ |
| --- | --- | --- |
| 実行環境 | Cloudflare Workers | 常時起動のサーバーを持たずに済む |
| データ | D1（SQLite） | メンバーと Projects（個人開発 / 業務） |
| 画像 | KV | アバター（`avatars/`）と作品の画像（メインの画像・アイコン・ほかの画像。`items/`）だけ。R2 が未有効なので当面こちら。受けるのは中身で確かめた PNG・JPEG・WebP・AVIF・GIF だけ。JPEG・PNG・WebP は付け足しを外す。ほかに写しの版の1行（`site:version`）が同居している |
| 公開ページの写し | Cache API ＋ KV の版 | 訪問者の画面は D1 に聞かずに返し、D1 が落ちても前の写しを出す（[deploy.md](deploy.md) の「公開ページの写し」） |
| アクセスの記録 | Workers Analytics Engine（書く）＋ Analytics SQL（数える） | 訪問者の画面を待たせずに書け、期限で自分から消える。API トークンを持たずに読める。残すものは [admin.md](admin.md) の「アクセスを見る」 |
| 管理画面のログイン | GitHub / Google の OAuth。Claude は持ち主が作った鍵 | パスワードを持たない。本人は提供元の ID で照合する |
| 言語 | TypeScript | |
| ルーティング・描画 | Hono（JSX でサーバーサイドレンダリング） | クライアント側のフレームワークを持たない |
| DB | Drizzle ORM | スキーマは TypeScript が正、SQL は生成する |
| 書式・lint | Biome | `src/` `test/` `public/` `scripts/` を見る |
| テスト | Vitest（workerd 上で実行） | D1 も KV も本物で確かめる |
| レイアウトの検査 | Playwright（`npm run check:fit`） | はみ出し・切り取り・上の帯の貼り付け・見出しの錨を実際に測る |
| 管理画面の検査 | Playwright（`npm run check:admin`） | 実フォームの入力・競合・プレビュー・スマホ表示を実際に操作して測る |

ランタイム依存は Hono と Drizzle だけ。
開発ツールの間接依存（undici・ws・sharp・旧 esbuild loader）は、セキュリティ修正版へ
`package.json` の overrides で固定し、型・テスト・ビルドと Drizzle の schema export を確認する。**文・作品・連絡先はサーバーが描き、JavaScript は操作を良くするところに使う**。
動き（入口の読み込みの幕と
幕開け・画面に入るときの現れ方・ページの切り替え）は CSS だけで付ける（読み込みの幕は
外から入口へ来たときだけ）。飾りの形は持たず、字と罫線だけで組む
（`CLAUDE.md` の「動き」「飾り」）。
絞り込み・一覧をさがす欄・ページの移動は URL とサーバー、管理画面は HTML フォームと 303 で動く。
公開ページの補助（`src/ui/site-behavior.ts`。さがす欄をその場で効かせる・Projects の行の横の見本・
作品のショーケースと、画像を画面いっぱいで見る枠・入口の作品の見比べ・Contact のアドレスを写す手と相談のメール）は、
どのページも同じ1本。
相談のメールは1通のメールの姿の紙で、種類を選ぶと件名・書き出しの例・手がかりが替わり、Send で持ち主のアドレスへ
届く（`POST /contact`。サイトは中身を残さない。書いた文は、そのタブのあいだだけ読む人のブラウザに残る）。
全部の応答に CSP（公開ページと管理画面の HTML は各補助の exact SHA-256 だけ、それ以外は `script-src 'none'`）と
`X-Content-Type-Options: nosniff`・`Referrer-Policy: strict-origin-when-cross-origin`
を付ける。任意の script は許さない。管理画面は `Cache-Control: no-store` と
`Cross-Origin-Opener-Policy: same-origin`（公開ページには付けない。理由は `src/index.tsx`）。
付けているのは `src/index.tsx` のミドルウェアと、Worker を通らない `public/` の
ファイルには `public/_headers`（決まりは `CLAUDE.md` の「応答のヘッダ」）。

公開ページは節ごとに1ページ（入口・Profile・Projects・Contact）で、
骨格は1つ——上の帯（ロゴと目次）・本文・足元（著作権表示と GitHub・Instagram・X・Discord・Mail）。普通に縦にスクロールし、
上の帯はページの上に貼り付いてどこまで読んでも見えている。ページを移るときは CSS の
view transitions で短く切り替わる（一覧の行の題が作品のページの見出しへつながる）。行き来は目次とページの中のリンクだけで、画面の底の「← 前 / 次 →」は無い。
以前は「1画面に1つぶんを収め、ページはスクロールしない」を不変条件にして、入りきらない
ぶんを次の URL に割り、底の左右の手でめくっていたが、持ち主が実際に触って「底の左右の手で
しかめくれないのは面倒すぎる」と判断してやめた（`CLAUDE.md` の「公開ページは縦に読む」。
前の URL は新しい場所へ 301）。1ページ = 1ドキュメントで、どのページも `h1` をちょうど
1つ持ち、題も説明文も canonical もページごとに違う。
機械に読ませる口として `/robots.txt` と `/sitemap.xml` があり、どちらも
（手で並べた表ではなく）公開ページと同じ式から数え上げている。

公開中のメンバーが1人のあいだは、サイトはその人として名乗る。Team のページの代わりに
その人のプロフィール（`/members/<slug>` の1ページに名札・About・Skills・Career）がサイトの
並びに入り、目次では「Profile」の1行になる。入口の大見出しは職種（サイト設定の打ち替える
言葉。無ければその人の肩書き）で、名前は大見出しの上の札が出す。2人目を公開すると Team と器の名乗りに戻る（決まりは
`CLAUDE.md`）。

## 動かす

```bash
npm install
npm run db:migrate:local   # ローカル D1 にスキーマと選択肢（platforms）を作る
npm run db:seed:local      # 任意: 開発・画面検査用のデータと画像（ローカルの中身を入れ直す）
npm run dev                # http://localhost:8787
```

管理画面（`http://localhost:8787/admin`）に入るには、GitHub か Google の
OAuth クライアントが要る。作り方と `.dev.vars` の書き方は[admin.md](admin.md) の「管理画面に入る」。

### 見出しの書体を組み直す

英大文字の見出しと札の書体（OpusMeum Display）は、ロゴと同じ字の形（`src/ui/letters.ts`）から
組んだもので、組み上がった woff2 を `public/assets` に置いてある。組み直すのは字の形を変えた
ときだけ（ふだんの開発・テスト・デプロイには要らない）。線を太らせて輪郭にするのは Python の
fonttools と skia-pathops で、仮想環境はリポジトリの外に作る。

```bash
python3 -m venv ~/.venvs/opusmeum-font
~/.venvs/opusmeum-font/bin/pip install fonttools skia-pathops brotli
FONT_PYTHON=~/.venvs/opusmeum-font/bin/python node scripts/font/build.mjs
npm test   # test/headers.test.ts が名前の版と中身を突き合わせる
```

同じ字の形からは同じバイトが出る（書体の日時を固定している）ので、名前の版（SHA-256 の
頭8桁）は形を変えたときだけ変わる。変わると `build.mjs` が前のファイルを消し、`public/app.css` の
`@font-face`・`public/_headers`・`Stylesheets` の preload の名前を書き換える。

### 世界地図を組み直す

管理画面の「アクセス」の世界地図は、国の形を四角い点の格子に落としたもので、組み上がったデータを
`src/ui/world-dots.ts` に置いてある。組み直すのは点の細かさや地図の真ん中を変えたときだけ（ふだんの開発・
テスト・デプロイには要らない）。元の形は world-atlas（Natural Earth。パブリックドメイン）で、部品はリポジトリの外に
入れる。

```bash
npm install --prefix ~/.opusmeum-map world-atlas@2 topojson-client@3 d3-geo@3 i18n-iso-countries@7
MAP_MODULES=~/.opusmeum-map node scripts/map/build.mjs
npm test   # test/visits.test.ts が幅と国の記号を見る
```

## 確かめる

```bash
npm run typecheck # src/ と test/ の両方を見る
npm run lint      # 警告も落とす（--error-on-warnings）。直すなら npm run format
npm test          # workerd 上で D1・KV ごと動かす
npm run check:fit # レイアウト——はみ出し・切り取り・上の帯の貼り付け（ブラウザで実測）
npm run check:admin # 管理画面の実フォーム——入力・競合・プレビュー・スマホ表示（ブラウザで実測）
npm run check:site  # 公開ページの補助——ショーケース・画面いっぱいの画像・さがす欄・横の見本・入口の作品・個人ページの図の動き・Skills のロゴの動き（全部のロゴの終わりの姿）・写す手と相談のメール・アクセスの記録・JS 無し・CSP（ブラウザで実測）
npm run check:restore  # deploy が残す D1 の写しを、空の D1 に戻せるか
npm run check:media-restore # 削除画像の控えから戻せるか
```

`check:fit` と `check:admin` の2つだけは毛色が違う。`npm test` は workerd の中で動くので版面を組む
エンジンが居らず、レイアウトを1行も測れない。そこで `wrangler dev` を自分で立て、
3ビューポート（390x844 / 768x1024 / 1440x900。電話と板の2つは指＝
`pointer: coarse` で）× 訪問者とログインした姿（「Admin」が、電話は足元、ほかは上の帯に出る）×
`/sitemap.xml` に載った全 URL を Chromium で開いて測る。
初回は実体のブラウザが要る（Node は 22.18 以降。名前の上限を `src/blocks.ts` から
そのまま読むのに、Node の型の読み飛ばしを使う）。

測るのは箱の位置そのもの——`html` / `body` がページを止めていないか（`overflow` が
`visible`）、**横にはみ出さないか**（ページの `scrollWidth` と、見えている要素の左右）、
**切られた要素が無いか**（`overflow: hidden` / `clip` の祖先の外へ出た要素も、自分の字を
切っている箱も。行止めと1行で省く札は除く）、`h1` がちょうど1つか、上の帯が本文の上・足元が
本文の下に居るか、**帯の貼り付け**（本文の下に画面3つぶんの空きを足して一番下まで送っても
目次といまの印が画面の中にあり、帯が本文より手前に描かれ、地が透けていないか）、
**電話の帯**（320〜430 の7つの幅と、字の幅を整数に丸める・丸めないの2通りで、ロゴと行き先の全部が送らずに見え、ロゴに触れず、最後の行き先の字の
右端が版面の右端にそろうか）、
**送った先**（`main` の中の id へ送ると、上端が帯の下端より下に来るか）、押す的
（目次の行き先）が `--tap` 以上か、**見出しの錨**（どのページでも節の見出しが同じ高さに居るか）。あわせて、
**目次の印**（いまのページの行き先）が帯の見えている幅の中にあるか——帯の最初の位置は
読み込んだときに決まるので、ここだけはページごとに開き直して測る。

中身は3つで、どれも使い捨ての D1 に入れて測る（手元の D1 には触らない。migrate や
seed を先に流さなくてよい）。

| 中身 | 何か | URL |
|---|---|---|
| seed | `seed.sql`。本人のサイトと同じ形の見本（1人・作品の文書のページ2本を含む。中身は作り話） | 13 |
| fixture（複数人） | `scripts/lib/fit-fixture.mjs` が作る、重い中身のサイト。6人の Team・長い肩書き・上限の大見出し・長い紹介文と経歴・いちばん重い一覧の行（説明 100 字・実績値・タグとリンク5つずつ・担当者名・画像・アイコン・横長と正方形と寸法の分からない画像を混ぜたほかの画像。いちばん重い作品は上限の 8 枚）・長い本文・上限の作品名（一覧の行と作品のページの題） | 17 |
| fixture（1人） | 同じ中身で公開中のメンバーを1人にしたもの（Team の位置にプロフィール・入口の札が名前と所在地で名乗る） | 11 |

入口の打ち替える言葉は、seed が3つ、fixture が上限の4つ（1つ目が上限の長さ）。終わらない動きは
外して止まった姿（1つ目を打ち終えたところと、職種の一覧の1つ目の印）で測る。

成功行は中身ごとに1行出る。

```
✓ seed（1人のサイト）: 78 通り（13 URL × 3寸法 × 2姿）。横のはみ出し 0・
  切られた要素 0・h1 はどれも1つ・一番下まで送っても目次が見え、送った先は帯の下。
  いちばん長いページ 2499px（Poppins 390x844 指 /members/mihon）。
  見出しの錨のずれ 最大 0px。目次の印 37 ページが帯の中（うち 0 ページは送って開いた）
```

読むのは3つ。**URL の数**（上の表より減っていたら、測れていない。検査は seed が 13 本
より少ないとき・fixture から生えるはずのページが1本でも欠けたときに自分で止まる）、
**いちばん長いページ**（どこがいちばん長いか。目次を貼り付けたまま読める長さか）、
**見出しの錨のずれ**（1px を超えたら落ちる）。「目次の印 N ページが帯の中（うち M ページは
送って開いた）」の M はいまどの中身でも 0（目次は3つまでなので帯が溢れない）。

貼り付けは、いまの中身が1画面に収まるページでも必ず試す（本文の下に空きを足して送る）。
中身しだいで「送れないから試せない」ページを作らないため。fixture の中身が公開の関門
（`publishErrors`）を通らないと、作る時点で止まる（公開できない中身を測らない）。

```bash
npx playwright install chromium   # 一度だけ
FIT_ONLY=many,solo npm run check:fit                     # 中身を絞って測る（seed / many / solo）
FIT_BASE=http://localhost:8787 npm run check:fit        # 立てっぱなしの dev に向けて測る（その D1 のまま・訪問者の姿だけ）
```

`check:admin` は使い捨ての D1 と KV に見本を入れ、3寸法の主要画面・キーボード・競合（409）・
保存前プレビュー・横の完成形の動く先・移る前の確認・画像の並べ替えとまとめて足す手・JS 無効時の操作・アバターの調整ダイアログ（開く・ドラッグ・拡大・やめる・適用）を、実際にフォームを送って確かめる。

2つとも `wrangler dev` を自分で立てる（ポートは `FIT_PORT` / `ADMIN_PORT`。既定は
8788 / 8816）。**そのポートを誰かが使っていたら、立てずに止まる**。wrangler は
「Address already in use」ですぐ終わるのに、待つ側がそのポートの別のサーバ（別の
ワークツリーの dev や検査）の返事を受け、相手の画面を測って緑を出していたため。
いくつものワークツリーで並べて回すときは、ポートを分けること。準備ができる前に
wrangler が終わったときも同じく止まる（`scripts/lib/dev-server.mjs`）。

立てる Worker の入口は `scripts/fixtures/check-entry.mjs`。中身は本物の `src/index.tsx` で、手元に実装の無い
アクセスの記録の書く口と読む口だけを差し替える（書いたものは `/__check/visits` で読め、管理画面の「アクセス」には
見本の数が出る）。`wrangler dev` を `--local` で立てるのも同じ理由で、外すと Analytics SQL がログインを求めて止まる。

`check:restore` は、deploy が本番の D1 から取る写しと同じ形（定義と中身の2本）を、
使い捨ての D1（seed と check:fit の fixture と、ログインまわり・転送表の行を入れたもの）
から取り、別の空の D1 にdeploy.md の「戻す」の順で流して、全部の表の全部の行・表と索引の定義・
AUTOINCREMENT の続き番号（`sqlite_sequence`）・当たった移行の記録が元と同じかを突き合わせる。手元の D1 には触らない。

push すると GitHub Actions が同じものを走らせる（`check` と `fit` の2つの job。
`check:restore` と `check:media-restore` は `check` の job、`check:admin` は `fit` の job で）。

## どこに何があるか

```
src/
  index.tsx          入口。応答のヘッダ（CSP など）を全部に付け、ルートを束ねて 404 / 500 を出す
  site.ts            ブランド・公開先と、サイト設定の初期値・検査
  domain.ts          作品の区分（ITEM_KINDS: データの値・URL の語・呼び名の対応）と、
                     UI と DB が共有する作品の型（ItemView・ItemFilter）
  blocks.ts          サイトのページの種類と並び（BLOCK_KEYS）。ここが正。
                     公開ページに出るか（blockShown）、
                     個人ページの中身の開き方（memberUnits）、名前の長さの上限と公開の関門も
  env.ts             バインディングの型
  db/
    schema.ts        テーブル定義。ここが正
    queries.ts       公開ページが読む問い合わせと、サイト設定の読み書き
  lib/
    auth.ts          セッションと Claude の鍵（D1 にはハッシュで置く）、通してよいアカウントの判定
    oauth.ts         GitHub / Google との約束（認可 URL・トークンの交換・id_token の検査）
    format.ts        テキストの解釈とフォーム値の受け取り（と、配列を束に分ける chunk）
    figure.ts        紹介文の段落のうち、図で見せるもの（マス目・作品の並び・小見出しに載せる絵）の見分けと検査
    page-cache.ts    公開ページの写し（Cache API）と、その版（KV の site:version）の上げ方
    sequence.ts      サイトのページの並びから目次と印を組む（tableOfContents。重なりは例外）
    image.ts         受け取る画像の種類（IMAGE_FORMATS。中身の先頭のバイトで決める）
    image-metadata.ts 置く前に外す写真の付け足し（撮った場所など）と、位置を持つ AVIF・動画の判定
    media-retention.ts 消した画像の控え（archive/）を残す期間
    visits.ts        アクセスの記録（数える条件・残す列）と、期間ごとの集計
  routes/
    public/          公開ページ
      routes.ts      URL の登録だけ（登録順の決まり。catch-all は最後）
      data.ts        サイトの今の姿（1人か・一覧への1本・絞り込みの読み方と効くページ）
      meta.ts        題・説明文・構造化データの組み方
      site.ts        サイトのページの並び（ブロック1つ＝1ページにし、目次の行に写す）
      blocks.tsx     ブロック1つを節に描く（renderBlock）
      page.tsx       サイトの1ページを描く（screenPage）・転送（movedTo）・管理画面への入口
      top.tsx        トップのページ（/ と /:screen）
      member-page.tsx  個人ページの中身（名札・About・Skills・Career）と URL
      member.tsx     個人ページ（/members/:slug）と前の続きの URL の転送
      item.tsx       作品1件の恒久リンク（本文の小節つき）と前の本文の画面の転送
      crawl.ts       /robots.txt・/sitemap.xml・/.well-known/security.txt
      images.ts      /images/*（KV の画像。キーの形の検査と配るときのヘッダ）
    admin/           管理画面（/admin/*）
      index.ts       組み立て（送り元の検査 → ログインの往復 → 認証の壁 → 資源ごと）
      session.ts     送り元の検査（sameOrigin）と認証の壁（requireAuth）
      request.ts     要求の読み方（id・並び順・slug・札）と保存の知らせ
      auth.tsx       ログインの往復（/admin/login・/admin/auth/*・ログアウト）
      preview.tsx    管理者専用の保存済み/保存前プレビュー（保存しない）
      images.ts      画像の取り込み（pickImage / putImage）と KV・D1 の順序
      item-images.ts 作品の画像を1本の並びとして読む・置く・書く（先頭が image_url、残りが item_shots）
      members.tsx    プロフィール（メンバー）
      items.tsx      作品（個人開発・業務）
      platforms.tsx  プラットフォームの選択肢（足す・直す・消す）
      media.tsx      画像と容量（使っている容量・外した画像の控え）
      visits.tsx     アクセス（期間ごとの訪問・地域・参照元・ページ）
      site-settings.tsx 公開する文言と連絡先
      account.tsx    アカウント
  ui/
    Layout.tsx       公開ページの外枠（上の帯・本文・足元）
    AdminLayout.tsx  管理画面の外枠
    PreviewLayout.tsx プレビューの案内と公開ページの外枠
    AdminForm.tsx    管理画面のフォームの部品（罫線の行の欄・書き方・部品の切り替え・公開のトグル・さがす欄・確認）
    AdminImages.tsx  画像を扱う行（アイコン・アバターの1行と、作品の画像の並び）
    AdminVisits.tsx  アクセスの画面の棒グラフ・地図・多い順の並び
    world-dots.ts    世界地図の点（国ごと）。scripts/map/build.mjs が書く
    admin-behavior.ts 保存前プレビュー・横の完成形・移る前の確認・エラー導線の最小補助・CSPの固定ハッシュ
    site-behavior.ts 公開ページの補助（さがす欄・横の見本・ショーケース・入口の作品・Contact の手）・CSPの固定ハッシュ
    tech-behavior.ts Skills のロゴの動き（ロゴごとに1つ）・CSPの固定ハッシュ。動くロゴのある個人ページにだけ載る
    viewer-behavior.ts 画像を画面いっぱいで見る枠（site-behavior.ts の1本に入る）
    form-behavior.ts 編集画面の部品の切り替え・字数・一覧をさがす欄（admin-behavior.ts の1本に入る）
    order-behavior.ts 作品の一覧の並べ替え（長押し・つかむ・↑↓。同じく1本に入る）
    shots-behavior.ts 画像の並べ替え・差し替えの見本・まとめて足す（同じく1本に入る）
    components.tsx   画面を組む部品。main の直接の子は Screen / Hero だけが作る
                     外枠はどれも HtmlDocument で <html> を開く（DOCTYPE を出す）
    pictures.tsx     個人ページの About の小見出しに載せる絵（ロゴ・マス目・流れ・問答・発表・アプリ）
    tech-logos.ts    Skills に出す技術のロゴの表（名前・形・動きの名前・出どころ）。足すのも外すのもここ
    icons.tsx        インライン SVG（ロゴの Wordmark。上の帯・ログイン・管理画面が同じ1つを描き、
                     読み込みの幕は左の語・点・右の語に分けて重ねる）
    letters.ts       字の形の正（ロゴの OPUS・MEUM と英大文字の書体 OpusMeum Display の同じ1組。JSX を持たない）
    logo.ts          ロゴの字の並びと点・印・共有カードと素材に焼く色の正（印はねじれた輪の O。JSX を持たない）
public/
  app.css            全画面のスタイル。値は :root のトークンだけで決める
                     末尾の「ページの外枠」が足元の位置と貼り付く上の帯、900 以上の左の柱
                     （名札・目次・行き先）と本文の並びを作る。
                     「動き」の節（入口の読み込みの幕も）と、ページを移るときの切り替え（@view-transition）もここ
  admin.css          管理画面だけの規則。管理画面は app.css のあとにこれを読み、
                     公開ページは読まない（:root は持たず、app.css の段を読む）
  preview.css        管理プレビューの案内。公開の部品は app.css を使う
  BingSiteAuth.xml   Bing Webmaster Tools の所有の確認（Bing が決めた名前と形。中の値は
                     Bing の管理画面が出したもの。消すと Bing の確認が外れる）
  _headers           静的なファイルに付けるヘッダ（Worker を通らないので、ここで付ける）。
                     HSTS と Permissions-Policy は Worker の応答と同じ値（src/lib/headers.ts）
                     Workers Static Assets が読む規則で、ファイルとしては配られない
                     3枚の CSS は 1年・immutable（中身の版つきの URL
                     /app.css?v=… などで読むので、変えてデプロイすれば URL が変わる）
  assets/            ロゴの素材と、見出しの書体だけ。favicon（favicon.svg・favicon-32.png・
                     検索結果の印の favicon-96.png・apple-touch-icon.png）・ページの外で使うワードマーク（opusmeum-wordmark.svg）・共有カード
                     （opusmeum-card.png。1200×630）——ここまでは
                     scripts/logo/export.mjs が src/ui/logo.ts から書く。
                     見出しの欧文の Poppins（poppins-400/500/600/700.<版>.woff2。欧文だけに
                     絞ったもの）とそのライセンス（poppins-OFL.txt）は手で置いたもの。
                     英大文字の見出しと札の OpusMeum Display（opusmeum-display-500/700.<版>.woff2）は
                     scripts/font/build.mjs が src/ui/letters.ts から組む。
                     書体は名前に中身の版（SHA-256 の頭8桁）を持ち、1年・immutable。
                     ほかは版を持たないので既定のキャッシュ（毎回確かめる）のまま。
                     ※ ここに robots.txt や sitemap.xml を置かないこと。
                       public/ は Worker より先に配られるので、置くと
                       Worker が組み立てているほうが静かに届かなくなる
scripts/
  check-fit.mjs      npm run check:fit の中身。ブラウザでレイアウトを測る（seed と、上限ちょうどの fixture）
  check-admin.mjs   3寸法の管理画面・実フォーム・競合・プレビュー・縮小画像を検証
  check-media-restore.mjs 削除画像の控えと復元の実証
  media-backup.mjs  KV画像・メタデータの控え、D1の写しとの照合、復元
  setup-production.mjs production環境とmain保護の設定内容・適用
  check-restore.mjs  npm run check:restore の中身。deploy の写し（定義と中身の2本）を空の D1 に戻して突き合わせる
  check-ids.mjs      本番に触れる前の番兵。wrangler.toml の id がプレースホルダなら止める
  check-backup-recipients.mjs  deploy の番兵。写しを暗号化する公開鍵が無ければ止める
  seed-local.mjs     ローカルにだけ検査用のデータと画像を入れる
  fixtures/media/    検査用の作品画像とプロフィール素材。本番には配らない
  touch-site.mjs     公開ページの写しの版を上げる（npm run site:touch / db:seed:local の最後）
  font/              build.mjs と outline.py。英大文字の書体 OpusMeum Display を src/ui/letters.ts から
                     組む（線を太らせて輪郭にするのは Python。上の「見出しの書体を組み直す」）
  map/               build.mjs。アクセスの世界地図の点（src/ui/world-dots.ts）を国の形から組む（上の「世界地図を組み直す」）
  logo/              export.mjs。ロゴの素材（SVG と favicon・iPhone のホーム画面・共有カード・README の印の PNG）を
                     src/ui/logo.ts から書く（node scripts/logo/export.mjs。PNG は Playwright の Chromium で撮る）
  lib/               check-fit と check-admin の共通部分。dev サーバの立て方と使い捨ての D1（dev-server.mjs）、
                     設計サイズ（viewports.mjs）。写しを2本持たない
                     wrangler.toml の id の読み方（wrangler-ids.mjs）も
                     fit-fixture.mjs は check:fit の上限ちょうどの中身を src/blocks.ts の
                     上限から作る。ts-import.mjs は src/ の .ts を Node からそのまま読む口
.github/backup-recipients.txt  deploy の写しを暗号化する age の公開鍵（秘密鍵は置かない）
.github/dependabot.yml  依存の更新（月に1度、npm と action をそれぞれ1本の PR に）。脆弱性の修正はリポジトリの設定の Dependabot が出す
.github/workflows/
  check.yml          PR ごとの門。deploy からも同じものを呼ぶ（workflow_call）
  deploy.yml         本番へ出す道（版のタグの中身だけ・門 → 写し → 移行 → deploy）
drizzle/             生成されたマイグレーション（手で書かない）
test/                workerd 上で動くテスト
docs/                画面一覧と画面遷移図
seed.sql             ローカルの開発・画面検査用の見本（全部消してから入れ直す。本番へは流さない）
```

書き方の約束は `CLAUDE.md` に置いてある。
