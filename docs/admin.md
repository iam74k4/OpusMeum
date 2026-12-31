# 管理画面

## 管理画面に入る

人のログインは GitHub か Google の OAuth だけ（パスワードは無い）。Claude に運用を任せるときは、
下の「[Claude に運用を任せる](#claude-に運用を任せる)」の鍵を使う。owner として
最初に紐づくのは、`wrangler.toml` の `[vars]` に書いたアカウントだけ。

- `OWNER_GITHUB_ID` — GitHub の**数値の**ユーザー id（ログイン名ではない。
  `https://api.github.com/users/<ログイン名>` の `id`）。いまは `118629892`
- `OWNER_GOOGLE_EMAIL` — Google アカウントのメールアドレス（Google が確認済みの
  もの。大小は無視する）。いまは管理者として指定したアドレスを
  入れてある。**別の Google アカウントで入るなら、ここを書き換える**

そのアカウントで一度ログインすると D1 の `user_identities` に紐づき、以後は
提供元の ID（GitHub の id / Google の sub）で照合する。ログイン名やアドレスを
変えても入れる。`[vars]` の値が効くのは**値ごとに1度だけ**で、使った値は D1 の
`owner_claims` に残る（同じ確認済みアドレスを持つ別の Google アカウントも、外したあとの
同じアカウントも、その値ではもう紐づかない）。どちらにも当たらないアカウントは「このアカウントでは入れません」
（403）になり、その画面にそのアカウント自身の ID が出る——設定を間違えたときは、
それを `[vars]` に写せばよい。

管理画面に入れるのは owner だけ。`users.role` は `member` も取れるが、権限の分け方が
まだ無いので、member のセッションは管理画面のどこでも 403 になる（`src/routes/admin/session.ts`
の `requireAuth`）。

### OAuth のクライアントを作る

GitHub（OAuth App。コールバック URL を1つしか持てないので、本番用と開発用の2つを作る）

1. GitHub の Settings → Developer settings → OAuth Apps → New OAuth App
2. 本番用: Homepage URL `https://opusmeum.dev`、Authorization callback URL
   `https://opusmeum.dev/admin/auth/github/callback`
3. 開発用: Homepage URL `http://localhost:8787`、Authorization callback URL
   `http://localhost:8787/admin/auth/github/callback`
4. それぞれの Client ID と、Generate a new client secret で出るシークレットを控える。
   スコープは頼まない（公開プロフィールの id だけを見る）

Google（ウェブ アプリケーションの OAuth クライアントを1つ）

現在は [Google Cloud のクライアント画面](https://console.cloud.google.com/auth/clients?project=gothic-concept-510617-g4)
にある「OpusHall Admin」を使う（前の名前のころに作ったもの。表示名を OpusMeum Admin に替えても、クライアント ID と
シークレットは変わらない）。Google の同意画面は「テスト中」で、テストユーザーには
管理者として指定したアドレスを登録してある。本番 Worker の `GOOGLE_CLIENT_ID` と
`GOOGLE_CLIENT_SECRET` は Cloudflare の Secrets に保存する。管理者として通すかの判定は、
Google の設定とは別に、上の許可設定と登録済みの固有 ID で行う。

1. Google Cloud Console の「API とサービス」→ OAuth 同意画面を作る。スコープは
   `openid` と `email` だけ。公開前（テスト中）のままなら、テストユーザーに自分を足す
2. 「認証情報」→「認証情報を作成」→「OAuth クライアント ID」→ 種類は
   「ウェブ アプリケーション」
3. 承認済みのリダイレクト URI に2つ足す:
   `https://opusmeum.dev/admin/auth/google/callback` と
   `http://localhost:8787/admin/auth/google/callback`

開発では `.dev.vars`（コミットしない）に、開発用の値を書く。

```
GITHUB_CLIENT_ID=開発用 OAuth App の Client ID
GITHUB_CLIENT_SECRET=開発用 OAuth App のシークレット
GOOGLE_CLIENT_ID=….apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=…
OAUTH_REDIRECT_ORIGIN=http://localhost:8787
```

`OAUTH_REDIRECT_ORIGIN` は開発でだけ要る。`wrangler.toml` に `routes`（opusmeum.dev）が
あると、`wrangler dev` は Worker に見せる URL を `http://opusmeum.dev/…` に書き換える
ので、リクエストから組んだコールバックが登録したもの（`http://localhost:8787/…`）と
食い違う。本番では入れない（リクエストの origin＝`https://opusmeum.dev` を使う）。

本番では同じ4つを secret で入れる（GitHub は本番用の OAuth App の値）。

```bash
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
```

片方の提供元だけでもよい。ログイン画面には、ID とシークレットがそろった提供元だけが出る。

### 紐づけを外す・端末を締め出す

紐づいたアカウントは、`[vars]` を書き換えても外れない（ID で照合しているため）。
外すときは D1 の行を消す。`[vars]` がそのままでも、同じアカウントで入り直して紐づき
直ることは無い（その値はもう使ってある。`owner_claims`）。

```bash
npx wrangler d1 execute opusmeum --remote --command "DELETE FROM user_identities WHERE provider = 'github'"
npx wrangler d1 execute opusmeum --remote --command "DELETE FROM sessions"
```

外したアカウントを**また使う**ときは、使った記録の行も消してから、そのアカウントで
ログインする（`[vars]` の値がそのアカウントのものであること）。

```bash
npx wrangler d1 execute opusmeum --remote --command "DELETE FROM owner_claims WHERE provider = 'github'"
```

別のアカウントに替えるなら、`[vars]` をそのアカウントの値に書き換えてデプロイする
（新しい値として1度だけ効く）。

ログインの入口（`/admin/auth/<提供元>/start`）は、同じ IP から 60 秒に 10 回まで
（`wrangler.toml` の `[[ratelimits]]`。作っておくものは無い）。超えると 1 分ほど 429 になる。
IPv6 は /64 ごと。多くの IP からの分はこれでは止まらない。止めるならダッシュボードで WAF のカスタムルール（`/admin/auth/*/start` に Managed Challenge）か Cloudflare Access を置く（WAF のレート制限は IP ごとに数えるので、1つの IP の速さを下げるだけ）。

端末を失くした・共用の端末でログアウトし忘れたときは、管理画面の「アカウント」
（左ナビの足元の名前）→「すべての端末からログアウト」。管理画面に入れないときは、

```bash
npx wrangler d1 execute opusmeum --remote --command "DELETE FROM sessions"
```

### Claude に運用を任せる

Claude は GitHub / Google のログインを通れないので、管理画面で作った鍵で入る。
鍵で入った Claude は、人と同じ画面で作品・プロフィール・サイト設定を編集し、公開・削除もできる。
「アカウント」の画面（鍵とログアウト）だけは開けない。

1. 管理画面の「サイト設定」の足元の「アカウントと Claude の鍵 →」→「Claude に運用を任せる鍵」→「鍵を作る」。
   ログインから10分を過ぎていたら、その場でログインし直す
2. 出てきた鍵（`opusmeum_…`）を、Claude Code の環境の Network secrets に入れる。Claude が
   入力欄を出すので、そこへ貼る（**チャットには貼らない**）。ホストは `opusmeum.dev`、
   ヘッダは `Authorization: Bearer`。鍵は通信の途中で付くので、Claude からも値は見えない
3. Claude に管理画面を開かせて、入れることを確かめる

- 鍵は1本だけで、90日で切れる。切れたら「鍵を作り直す」で同じことをする
- 使うのをやめるときは「鍵を止める」。「すべての端末からログアウト」でも止まる
- 最後に使った時刻が「アカウント」に出る。覚えのない時刻なら、まず止める
- 環境の Network secrets に入れた鍵は、その環境を使うどのセッションからも使える。このリポジトリ
  専用の環境に入れ、ほかの人と共有する環境には入れない
- 通らない鍵には 401（違う・期限切れ・止めた）を返す

## Contact から届くメール

Contact の「Write an email」から送られた1通は、Cloudflare Email Service で持ち主のアドレスへ届く
（`src/routes/public/contact.ts`）。差出人は `contact@opusmeum.dev`、返信先は書いた人のアドレスなので、
届いたメールにそのまま返信できる。中身は D1 にもログにも残さない。

- 宛先は `wrangler.toml` の `[[send_email]]` の `destination_address` と `[vars]` の `CONTACT_TO`（同じ値）。
  替えるなら、先に Cloudflare の Email Routing の宛先で確認を済ませる。確認済みの宛先へは無料プランで送れる
- 最初に1度だけ、差出人のドメインを登録する（DNS に SPF・DKIM などの記録が足される）。
  `npx wrangler email sending enable opusmeum.dev`
- 同じ IP からは 60 秒に 3 回まで。自動の送信は、人には見えない欄と送り元の検査で断る。それでも
  迷惑な送信が続くなら、サイト設定の受付を「停止中」にすると、送る欄ごと消える
- 手元の `npm run dev` では送信は模擬だけで、外へは出ない

## 公開する文言と連絡先を設定する

管理画面（`/admin`）に入ると作品の一覧が開く。目次は作品・プロフィール・サイト設定の3つで、公開ページと同じく広い画面では左の柱、900px 未満では上の帯に並ぶ。
たまにしか開かない「画像と容量」「アカウント」は、サイト設定の足元から開く。
一覧の名前を押すと編集画面が開き、メンバーが1人のあいだは「プロフィール」がそのまま編集画面を開く。
編集画面の頭は、一覧へ戻る「← 作品」と「公開ページを見る ↗」、その下に題。1人のサイトのプロフィールは題と
同じ行に「公開ページを見る ↗」だけを置く。欄はどれも罫線の行（左に名前、右に値。狭ければ名前を上に積む）で、
本文や紹介文の書き方は「書き方」を押すと開く。
編集画面は部品に分かれている（作品は 基本・画像・本文・リンク・規約・設定、プロフィールは 名札・About・
Skills・Career・設定）。頭の切り替えで選んだ部品だけを出し、
切り替えの名前の横にいま入っている数（画像 5）を添える。名前と目録の文の欄は、頭に上限までの字数
（12 / 32）を出す。JS 無効時は切り替えが出ず、部品が上から順に並ぶ（基本より後ろは畳んだ欄で、頭を押して開く）。
サイト設定は部品に分けず、トップ・Contact・リンクの3つの節を1枚に並べる。
![管理画面の作品の一覧](admin-items.png)

作品の一覧は公開ページと同じ並び（区分を混ぜた順）の1つだけで、頭に公開/非公開の件数を出す。行の手は
「見る」（公開中は公開ページ、非公開は保存済みのプレビュー）と公開 / 非公開のスイッチの2つ（メンバーの
一覧も同じ）。電話の行は2段に収め、「見る」と「公開」の字を出さない（編集画面の頭と保存の帯に同じ手がある）。スイッチは押すとその場で切り替わる（JS 無効時は、送ってその行へ戻る）。編集は名前、削除は編集画面の「設定」の足元、同じ年の中の順は編集画面の「並び順」の数で決める。
作品が 8 件を超えたら、一覧の頭に「作品をさがす」欄が出る（題・説明・区分・技術の名前・公開/非公開で絞る）。
区分（個人開発 / 業務）は「＋ 追加」のフォームの頭で選ぶ。プラットフォームの選択肢（作品の一覧の足元 →
プラットフォームの選択肢）と、使っている容量・外した画像の控え（サイト設定 → 画像と容量）も管理画面から扱う。

画像（アイコンは別の1行）は1枚ずつの行に並び、絵・番号・説明・順を変える ↑↓・「替える」「外す」を持つ。
1枚目が共有カードにも使われる（動画は1枚目にできない）。「＋ 画像・動画を足す」はまとめて選べ、選んだ数だけ
行が増える。受け取れない種類と大きすぎるものは、その場で名前を挙げて断る。「外す」は保存するまで「戻す」で
取り消せる。JS 無効時は ↑↓ の代わりに並び順の数を書き、足すのは1枚ずつ。

保存操作（公開の切り替え・プレビュー・保存の1段。広い画面では「プレビュー」の代わりに、未保存の変更があるかを出す）はスクロール中も下部に残り、入力エラーは先頭の一覧から該当欄へ移れる（その欄のある部品へ切り替わる）。保存すると同じ編集画面の同じ位置へ戻る（開いていた欄も開いたまま）。
同じ内容を複数のタブで編集した場合、古い版の保存は409で止めて入力を残す。「最新の編集画面と比較する」から新しいタブで最新を開き、必要な変更を反映する。
書きかけのまま別の画面へ移ろうとすると「保存していない変更は消えます」と確かめる（変更が無ければ訊かない）。
2人目のメンバーは、プロフィールの「設定」の足元の「＋ メンバーを追加」から足す。
見た目（色と書体）は1つに決めてあり、選ぶ画面は無い。ページの並び（入口・Profile・Projects・Contact）も決まりで、中身の無いページは自動で消える。
`npm run check:admin` で3寸法の主要画面、部品の切り替え、字数、さがす欄、キーボード、競合、保存前プレビュー、JS無効時の操作を検証する。

各編集フォームの「プレビュー」で、入力中の文章・選んだ画像を同じ画面のダイアログに表示する。広い画面では、ダイアログの頭の「PC / スマホ」で枠の幅を替えて電話の姿も見られる。閉じると入力とフォーカスが戻る。JS無効時は別タブで開く。
保存・公開はせず、元のフォームも残る。広い画面では、フォームの右に完成形がいつも出るので「プレビュー」の押し手は出さない
（JS 無効時は完成形が出ないので、押し手を残す）。
完成形は、選んだ部品と触った欄の出る所へ動き、頭にその名前（Screenshots・Skills など）と、保存済みの内容か入力中かを出す。
「規約」を選ぶと、その文書のページに替わる。
サイト設定で見る画面（トップ / Contact）は完成形の頭で選び、欄に触れてもその欄の出る画面へ替わる（JS 無効時は画面を選ぶ欄を出す）。
プレビューは認証・送り元検査・
`no-store`・`noindex` で守り、公開ページのキャッシュの版を変えない。

管理画面の「サイト設定」（`/admin/site`）で編集するもの:

- トップ: 大見出し（1行に1つ、4つまで。順に打ち替わる）・紹介文
- Contact: 案内文・受付（受付中 / 着手は先 / 停止中 / 出さない。選ぶと公開ページに出る文が下に出る。
  「停止中」では送る欄も消える）・返信の目安・連絡のつく時間・進め方
- リンク: メール・GitHub・Instagram・X・Discord のユーザー名と開く先（プロフィールか招待リンク。
  入れると足元の印と Contact の行から Discord を開ける）。GitHub・Instagram・X はユーザー名だけを書けばよく、URL を貼っても
  受け取る（どちらも同じ URL で保存する。`src/site.ts` の `linkUrl`）

保存の帯の左に「未保存の変更があります / ありません」が出る（元の値に戻せば「ありません」に戻る）。
保存した値は D1 の `settings` の `site.*` に入り、公開ページと説明文・構造化データに反映される。空にした連絡先は掲載しない。
紹介文も空にでき、空なら入口のリード文を出さない。
メール・GitHub・Discord（名前か URL）がどれも未設定なら Contact のページは作らない（目次にも sitemap にも出ない。送る手の無い
ページを置かない）。どちらかを入れると、次の表示から Contact が並びの最後に出る。

空の D1 には個人のプロフィール・作品・メール・GitHub を入れない。メンバーと作品はそれぞれの
管理画面から追加する。ローカルの `seed.sql` は見本用で、本番の初期設定には使わない。
サイトの名前と公開先（`https://opusmeum.dev`）は `src/site.ts` のブランド・デプロイ設定として固定する。
ログインできるアカウントは公開する連絡先とは独立している。
