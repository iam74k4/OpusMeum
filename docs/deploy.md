# 本番

## 本番に出す

最初の一度だけ、器を作る。

```bash
npx wrangler d1 create opusmeum          # 出力の database_id を wrangler.toml へ
npx wrangler kv namespace create MEDIA   # 出力の id を wrangler.toml へ
```

2つの id は秘密ではないので、`wrangler.toml` に書いて**コミットする**。
`TO_BE_CREATED` のままだと、本番に触れる入口（deploy ワークフロー・`npm run deploy`・
`npm run db:migrate`）は `scripts/check-ids.mjs` が直し方を言って止める
（`npm run check:ids` で先に確かめられる）。check の「ビルド」（`wrangler deploy --dry-run`）
は id を見ないので、プレースホルダでも緑のまま。

OAuth のクライアントの secret も入れる（[admin.md](admin.md) の「管理画面に入る」）。

アクセスの記録（`wrangler.toml` の `[[analytics_engine_datasets]]` と `[analytics]`）は、器を先に作らなくてよい
（最初の1件で自分でできる）。Analytics Engine を使ったことの無いアカウントで、deploy が「有効にするように」と
言って止まったら、Cloudflare のダッシュボードの Workers の Analytics Engine を1度開いて有効にし、出し直す。
止まっているあいだは、前の版が動き続ける。

本番の写しを暗号化する鍵も作る。deploy は本番の D1 と画像の写しを artifact に残すが
（下の「出す」）、このリポジトリは公開で、artifact は GitHub に入れる人なら誰でも落とせる。
写しには非公開の作品・削除した画像の控え・メンバーの連絡先が入るので、[age](https://age-encryption.org)
の公開鍵で暗号化した1つのファイルだけを置く。

```bash
brew install age
age-keygen -o opusmeum-backup.key   # 秘密鍵。パスワードマネージャーへ移し、手元のファイルは消す
age-keygen -y opusmeum-backup.key   # 公開鍵（age1…）。.github/backup-recipients.txt に書いてコミットする
```

公開鍵は秘密ではない。秘密鍵（`AGE-SECRET-KEY-1…`）はリポジトリにも GitHub の secret にも
置かない——Actions の中で写しを開く場面は無く、開くのは戻すときの手元だけ（下の「戻す」）。
秘密鍵を失うと artifact の写しは誰にも開けない（Time Travel では戻せる）ので、別の場所に
しまった2本目の鍵の公開鍵も並べておくとよい（1行に1本。どちらの秘密鍵でも開ける）。
公開鍵が1本も無ければ、deploy は本番の写しを取る前に `scripts/check-backup-recipients.mjs`
で止まる。

本番にはスキーマと選択肢だけを入れる。

```bash
npm run db:migrate    # スキーマとプラットフォームの選択肢
```

`seed.sql` はローカルの開発・画面検査専用で、本番へ流すコマンドはない。
Worker を出して `/admin` にログインしたら、サイト設定・プロフィール・作品・画像を
管理画面から登録する。公開内容の設定が済んだものから公開する。
ローカル用の作品画像は `scripts/fixtures/media/` から KV に入れ、本番の静的素材には含めない。

### 出す

`develop` から `main` へのプルリクエストをマージすると（Create a merge commit）、`auto-release.yml` が
版のタグ `vX.Y.Z` を打ち、**deploy** ワークフローを `main` から始める。出る版は、プルリクエストの
`version` のチェックに表示される。`develop` を通さずに `main` へ入れた直しは、`scripts/version.sh check` で
確かめ、`scripts/version.sh tag` でタグを打つと、同じように始まる。

版の決まりは全リポジトリで同じで、`scripts/version.sh`（どこでも同じ中身）が守る。
このリポジトリの設定は `scripts/version.conf`。

- 版は `X.Y.Z`（`package.json`）。本番に出すたびに上げる。出したら、次のプルリクエストで
  `npm version minor --no-git-tag-version` のように次の版へ上げておく
- タグは版と同じ番号で1回だけ。連番で、打ち直しも付け替えもしない。途中で落ちたら、
  Actions の画面からその実行をやり直す。中身を直すなら、版を1つ上げて出す

ワークフローがやることは決まっていて、選ぶものは無い。

1. 版のタグが正しいか（`main` にあるか・連番か・`package.json` と同じか）、`wrangler.toml` の
   id が入っているか、写しを暗号化する公開鍵（`.github/backup-recipients.txt`）があるかを見る
   （違えば止まる。ただし守りは、下の environment の設定のほう）
2. check と同じ門を通す（型・lint・テスト・`check:restore`・`check:media-restore`・ビルド・
   `check:fit`・`check:admin`。`check.yml` をそのまま呼ぶ）
3. 本番 D1 の写し（`wrangler d1 export` の定義 `schema-<sha>.sql` と中身
   `data-<sha>.sql` の2本）と Time Travel の栞（`bookmark.json`）を取り、
   画像の実体・メタデータ・SHA-256を含む `media/` とともに、artifact `site-backup-<run id>` に残す（90日）。取得済み D1 の全画像参照と控えの一致を確かめ、欠落があれば移行前に止める。
   置くのは、全部を age の公開鍵で暗号化した1つのファイル（`site-backup-<sha>.tar.age`）だけ
4. **マイグレーションを流す**（`wrangler d1 migrations apply --remote`。当てた移行は D1 に
   記録されていて、未適用のものだけが当たる。何も無ければ何もしない）
5. `wrangler deploy`

マイグレーションは「スキーマを変えたときだけ」ではなく**毎回**流す。`drizzle/` に
ファイルが増えていれば必ず当たる。流さずに出すと、表を足した移行（`0017` など）の
あとでは作品の画面が「no such table」で 500 になり、列を足しただけの移行（`0018` など）の
あとでは落ちずに、列の名前そのもの（`story_background`）が作品のページに字で出る——drizzle は
表と列を名指しで読み、SQLite は見つからない列の名前を文字列として読むので、前の D1 のままでは
今のコードが正しく動かない（`test/deploy.test.ts` がこの事実を確かめている）。

使う前に、リポジトリの設定を用意する。**どれも必須で、最初に deploy を実行するより前に**
済ませる（environment が無いまま実行すると、GitHub は保護の無い `production` を自動で作る。
承認も「main だけ」も、YAML ではなくこの設定が守っている）。

1. Settings → Rules → Rulesets で `v*` のタグを守る。付け替えと削除は誰にも許さない（bypass は空）。
   作成は制限しない（`auto-release.yml` がタグを打てなくなる）
2. Settings → Environments → New environment で `production` を作り、Deployment protection rules で
   **Required reviewers** に自分を付ける。deploy の最後の job はこの environment で動くので、
   承認するまで本番に触れない
3. **Deployment branches and tags** を「Selected branches and tags」にし、**ブランチの `main`** だけを
   足す。タグは足さない——どのブランチのコミットにも打てるので、足すと main に入っていない YAML を
   本番の environment で動かせる
4. `CLOUDFLARE_API_TOKEN`（対象アカウントの D1・Workers Scripts・Workers KV Storage の編集と、デプロイに必要な設定権限を持つトークン）を、この
   environment の **Environment secrets にだけ**置く。**リポジトリの secret
   （Settings → Secrets and variables → Actions → Repository secrets）には置かない**——
   そこに置くと、environment を外した workflow をどのブランチにでも書けば、承認も
   ブランチの制限も通らずに読める。前にリポジトリの secret に置いていたなら、
   environment の側に置き直してからリポジトリの側を消す
5. Settings → Branches で `main` を保護する。PR、`check` / `fit` / `version` の成功、会話の解決を必須にし（「最新の `main` を取り込んでいること」は付けない。
   `develop` → `main` のマージが2回目から止まる）、管理者にも適用。強制 push と削除は禁止。1人運用のためレビュー人数は0（本番の承認は production 側）。

設定内容は `node scripts/setup-production.mjs` で表示し、`--apply` で適用できる。
GitHub 連携に Administration / Environments の書き込み権限が必要。403 の場合は設定できていない。
トークンはスクリプトに渡さず、production の Environment secrets にだけ置く。

deploy.yml の中でも、トークンは wrangler を呼ぶ step にだけ渡し（`npm ci` や action からは
読めない。deploy の job の `npm ci` は `--ignore-scripts`）、`permissions: contents: read`、
action は commit の SHA で固定してある（上げるときは `git ls-remote --tags
https://github.com/actions/<名前>` で引き直し、行末のタグ名も直す）。

続けて2つ出しても並んでは走らない（2本目は1本目が終わるまで待つ）。

手元から出すなら、版のタグを打ったコミットか（`scripts/version.sh at-tag`）を確かめてから `npm run db:migrate && npm run deploy`（どちらも先に id の番兵を通る）。
門は通らないので、先に `npm run typecheck` `npm run lint` `npm test`
`npm run check:restore` `npm run check:media-restore` `npm run check:fit` `npm run check:admin`
を自分で通すこと。
写しも自分で取る（下の「戻す」の2本の `d1 export`）。

### 前の名前から移ったこと

AstLog から OpusHall へ 2026-12-17 に、OpusHall から OpusMeum へ 2026-12-25 に移った。リポジトリ・
Worker・D1・KV の名前はどれも opusmeum で、前の Worker `opushall` と前の D1 `astlog`・`opushall` は
もう無い（D1 は名前を替えられないので、`opusmeum` を作って中身を写した。写した手順は、この節の
前の版を git の履歴で見る）。

前の名前で残しているものは、使っているから残している。

- **ドメイン `opushall.dev` と `astlog.dev`**: 前の URL を同じパスへ 301 で送る。Nonet の販売ページと
  アップデートの配信（`nonet.opushall.dev`）、問い合わせのメール（`support@astlog.dev`）も、この
  ドメインの下にある。登録を切らすと、301 だけでなく、配ったアプリに更新が届かなくなる
- **Search Console の `astlog.dev`**: 「アドレス変更」で `opusmeum.dev` へ移ったことを届けてある
  （2026-12-26）。Google は届け出から 180 日、前のプロパティと 301 を見るので、そのあいだは外さない。
  `opusmeum.dev` と `astlog.dev` の DNS の TXT（`google-site-verification`）は所有権の確認なので消さない
- **Worker `opusmeum-placeholder`**: `www.opusmeum.dev` を `opusmeum.dev` へ送る

写しを暗号化する鍵は、名前を替える前に作ったもので、そのまま開ける（この README は手元のファイルを
`opusmeum-backup.key` と書く）。

### 公開ページの写し

訪問者（管理画面にログインしていない人）の公開ページは、そのデータセンターの Cache API に
写しを置き、次からは D1 に聞かずに返す（`src/lib/page-cache.ts`）。D1 が落ちている間も、
写しのある画面は前の姿で出る（写しの無い画面は 500）。

- **管理画面で保存すると、写しは外れる。** 保存が KV の `site:version` を新しくし、写しは
  置いたときの版と違えば使われない。ただし版の読みは KV のエッジのキャッシュ（60秒）を
  通すので、**保存から最大 60 秒ほど**、ほかの場所の訪問者には前の画面が出る。
  ログインしている自分にはすぐ見える
- **デプロイすると、写しは全部外れる**（鍵に Worker の版が入っている）
- **D1 が落ちている間に出すのは、いまの版の写しだけ。** 管理画面で何かを書いたあと
  （非公開に戻した・消した、を含む）の写しは、障害の間も出さない——取り下げた作品が
  障害のたびに戻ってくることは無い。版（KV）が読めないときも出さない。保存から 60 秒
  ほどは版の読みがエッジのキャッシュを通るので、その間だけは前の版の写しが出うる。
  すぐに全部を確実に外したいときは、デプロイし直す
- **D1 を管理画面の外から変えたら、版を自分で上げる。** D1 を手で直した・Time Travel で
  戻した、のあとに

  ```bash
  npm run site:touch   # 本番の site:version を新しくする（id の番兵を通る）
  ```

  上げ忘れても、写しは1時間で引き直される。ローカルの `db:seed:local` は最後に自分で上げる
- 写しを通ったかは応答の `x-opusmeum-cache`（`hit` / `miss` / `stale`）で分かる

### 戻す

コードは `npx wrangler rollback`（前の版の Worker に戻す）。D1 は戻らないので、
移行が中身や列を変えていたら、D1 も移行の前へ戻す（下の「前の版の Worker へ戻すときの
注意」）。D1 を戻したら、下記の画像復元を済ませてから `npm run site:touch`（公開ページの写しの版を上げる。上の
「公開ページの写し」）。

deploy が残した artifact は暗号化してある。落としてから、手元で秘密鍵（上の「本番に出す」）で
開く。

```bash
gh run download <run id> -n site-backup-<run id>   # site-backup-<sha>.tar.age が落ちる
mkdir backup
age --decrypt -i opusmeum-backup.key site-backup-<sha>.tar.age | tar -xf - -C backup
# backup/ に bookmark.json・schema-<sha>.sql・data-<sha>.sql・media/ が出る
```

Time Travel で戻すのがふつう。開いた `backup/bookmark.json` の `"bookmark"` を使う。

```bash
npx wrangler d1 time-travel restore opusmeum --bookmark=<bookmark>
# 栞が無ければ時刻で
npx wrangler d1 time-travel restore opusmeum --timestamp=2026-09-27T09:00:00Z
```

Time Travel は D1 に最初から入っていて、過去の任意の時点に戻せる（Workers の有料プランで
30日、無料で7日まで。戻すこと自体も取り消せる——restore は戻す直前の bookmark を出す）。
それより前へ戻す・別の D1 に写す（ステージングを作る・別のアカウントへ移す）なら、
artifact の写し（90日残る）を**新しい空の D1 に、定義 → 中身の順で**流す。

```bash
npx wrangler d1 create opusmeum-restore
npx wrangler d1 execute opusmeum-restore --remote --file=backup/schema-<sha>.sql   # 表と索引・移行の記録の表
npx wrangler d1 execute opusmeum-restore --remote --file=backup/data-<sha>.sql     # 行（d1_migrations の行も）
{ echo 'DELETE FROM "sqlite_sequence";'; grep '^INSERT INTO "sqlite_sequence"' backup/data-<sha>.sql; } > sequence.sql
npx wrangler d1 execute opusmeum-restore --remote --file=sequence.sql              # 続き番号を写しの値に
# 中身を確かめてから、wrangler.toml の database_id をこちらへ差し替えて出す
```

最後の2行を省かないこと。行を入れると SQLite が AUTOINCREMENT の続き番号（`sqlite_sequence`）を
自分で作り、写しの末尾の続き番号がそこへもう1行ずつ重なる（一意の制約が無い）。自分で作った
ほうは残っている行の最大の id なので、消した行の id を次の行が使い直すことがある。

**1つの SQL にまとめた写し（`d1 export` を `--no-data` / `--no-schema` なしで取ったもの）は
流せない。** 写しは表を作った順に書くので、先に作った子の表（`item_links`・`item_tags`）の
行が親の `items` の CREATE TABLE より前に来て、`no such table: main.items` で止まる（D1 は
外部キーをいつも効かせる）。この手順（続き番号の置き直しまで）は `npm run check:restore` が
CI で毎回通している。
写しには `d1_migrations` の行も入るので、戻した D1 にはそのとき当たっていた移行が記録
されたままになる（次の deploy は、そのあとの移行だけを当てる）。

手元で写しを取るのも同じ2本。

```bash
npx wrangler d1 export opusmeum --remote --no-data --output=schema.sql
npx wrangler d1 export opusmeum --remote --no-schema --output=data.sql
```

写しにはメンバーの連絡先とログインの紐づけ（セッションの id は D1 にもハッシュでしか
無い）が入るので、置き場所に気をつけること。

**画像も一緒に戻す。** D1 / Time Travel は KV を戻さない。差し替え・削除画像は非公開の `archive/` に90日保持し、デプロイの控えにも含める。通常の画像URLからは控えを読めない。控えを作れない場合は原本を残してエラーを記録する。

D1 を復元して、`wrangler.toml` の DB が復元先を指すことを確認してから実行する。復元中は管理画面での更新を止める。

```bash
# artifact の media/ を指定する。D1 が参照する画像だけを元の公開キーへ復元し、実体のSHAを照合する
node scripts/media-backup.mjs restore --directory backup/media
npm run site:touch
```

Time Travel の時点に合う artifact が無い場合は、削除画像の控えが90日で消える前に `node scripts/media-backup.mjs export --directory backup/media` で現在の KV（控えを含む）を取り出してから同じ手順で戻す。参照画像が欠落・破損していたら、書き込む前に止まる。改修前に削除された画像や保持期限切れの画像は復元できない。
手元のバックアップにも `media-backup.mjs export` と `verify --schema schema.sql --data data.sql` を加える。
`npm run check:media-restore` がバイナリ・メタデータ・削除画像・破損拒否を検証する。

**前の版の Worker へ戻すときの注意。** 移行を流したあとの D1 の上で、その移行より前の
コードが動くと壊れるものがある。前の版へ `wrangler rollback` するなら、D1 もその版の
deploy が残した栞（その移行を流す**前**に取ったもの）まで戻す。**D1 を戻すと、その栞から
あとに管理画面で書いたものは消える**（戻す前に上の2本で写しを取っておけば、あとで手で
拾える）。戻さずに直すなら、前へ進める（直したコードをもう一度 deploy する）ほうが
何も失わない。

- `0006_oauth_identities` と `0007_hash_sessions`（パスワードのログインから OAuth へ）。
  0006 は `users` から `email` と `password_hash` の列を落とし、0007 はセッションを全部
  消す。この2本を流したあとの D1 の上で、それより前のコード（5627c08 まで。`users` を
  メールアドレスで引き、行を丸ごと読む）へ rollback すると、**管理画面はログインもできずに
  500 になる**（公開ページは出続ける）。移行と `wrangler deploy` のあいだ・deploy の失敗の
  あとも同じ姿になる。どちらも、今の版を deploy し直せば直る
- `0004_merge_apps_works`（Apps と Works を Projects に畳む構成の行の書き換え）。流した
  あとの D1 は、Projects を知らない版（それより前のコード）では作品の一覧が出ない。
  0004 を流す前の D1（`apps` / `works` の行）を読み替える口は、本番に 0004 が当たって
  いることを確かめてから外した（2026-11-12）。いまのコードでその D1 を開くと、Projects の
  節が出ない——移行を流せば直る
- `0025_drop_member_celestial`（使わなくなった `members.celestial_body` / `celestial_accent` を
  落とす）。読む側から外した版（PR #69）を先に出し、本番に出たあとで流した。それより前の
  コードは2つの列を SELECT するので、流したあとの D1 の上へ rollback すると、メンバーを
  読む管理画面が 500 になる（公開ページは列を名指しで引くので出続ける）
- `0029_drop_blocks_and_principles`（外したページ構成の表 `blocks` と、Principles の列
  `members.principles_text` を落とす）と `0030_drop_unused_settings`（外した設定 `site.tagline`・
  `theme.*` の行を消す）。どれも読まなくした版（v1.1.0 まで）を先に出してから流す。v1.0.0 は
  `blocks` を読むので、流したあとの D1 の上へ rollback すると公開ページが 500 になる

この先、データを書き換える移行は2回のリリースに分ける（先に読む側を広げ、次に
書き換える。`CLAUDE.md` の「移行」）。

`items.slug`（作品の恒久リンク `/apps/item/<slug>`）だけは、マイグレーションでは
埋まらない。SQLite の `ALTER TABLE ADD COLUMN` は `NOT NULL` に定数の既定値を
要求し、その1つの値が既存行で重なって unique を張れないため、列は nullable で
入る。既にある作品は `slug` が `null` のまま——サイトは壊れず、その一覧の行が
押せる面にならない（題は素の字のまま、ホバーでも応えない）うえ、作品のページが
無いだけ。管理画面から一度保存すれば埋まり、一覧には
「恒久リンクなし（保存すると付く）」と出る。

`items.body`（作品の本文）・`items.image_url`（スクリーンショット）・`items.image_alt`
（その代替テキスト）はマイグレーションで入り、既にある作品は本文と代替テキストが
空、画像は無しのまま——作品のページに `figure` も本文の小節（Story）も無く、
一覧にサムネイルも出ないだけ（代わりの絵は置かない）。`seed.sql` は本文を書かない。
検査用の画像（見本の画面5枚・アイコン3つ・アバター。どれも検査のために描いた絵）は `scripts/fixtures/media/` からローカル KV にだけ入れる。
本番の作品・画像・本文は管理画面から登録する。本文を書いた作品は説明の下に
小節（`#story`）を持つ。以前の `/apps/item/<slug>/story` はそこへ 301。
画像は KV の `items/` に置かれ、`/images/items/…` から出る。画像を公開するときは
代替テキストが要る。

`items.icon_url`（アイコン）と表 `item_shots`（ほかの画像。代替テキスト・寸法・並び順を
1枚ずつ）は `0017_item_shots` で入る。どちらも足すだけの移行で、既にある作品はアイコンも
ほかの画像も無いまま（作品のページは今までどおり）。前の版の Worker へ戻しても、前の版は
この列と表を読まないので壊れない。画像がメインの画像と合わせて2枚以上ある作品は、作品の
ページのショーケース（`#screenshots`）で、大きな1枚とサムネイルにする。前後ボタン・
サムネイルの左右矢印と Home / End・指の横の払いで切り替え、番号と説明を添える。公開ページでは画像を押すと
画面いっぱいに開く（`src/ui/viewer-behavior.ts`。前後・拡大・Esc で閉じる。画像が1枚の作品も同じ）。
修飾キー付きの押下・JS無効・管理のプレビューでは、原寸が別タブで開く。
画像は切らず、動画を切り替えると停止する。JS無効・単独プレビュー・印刷では全画像を縦に見せる。
管理画面内の保存済み・保存前・横のプレビューも同じショーケース。親画面が共通処理で初期化し、
プレビュー内の script 禁止と sandbox は維持する。横のプレビューは編集中の選択位置を保つ。
`npm run check:site` と `npm run check:admin` で公開・管理の操作を確認する。

本文のテンプレートの欄（`items.story_background` / `story_approach` / `story_highlights` /
`story_results`。背景・取り組み・工夫・成果）は `0018_item_story` で入る。足すだけの移行で、
既にある作品はどの欄も空のまま——書いてある本文（`items.body`）は Story の頭に見出しの無い
段落で出たまま変わらない。管理画面はその本文の欄を中身があるときだけ出すので、欄へ移して
空にすれば、その作品はテンプレートだけになる。前の版の Worker へ戻すと、テンプレートの欄に
書いた中身は作品のページに出なくなる（列は残る。もう一度出せば戻る）。

seed に本文が無いので、seed の `check:fit` は本文の小節を1つも測らない。本文の小節は
`check:fit` の fixture（長い本文を持つ2件。1件は作品名も上限ちょうど。テンプレートの欄を
4つとも埋めた作品・1つだけの作品・欄だけの作品）が測る。

`items.image_width` / `image_height`（画像の寸法。共有カードの `og:image:width` /
`height` と `twitter:card` の大きさと、画像そのものの縦横比に使う）は `0008_item_image_size` で入る。
既にある画像は寸法が `null` のまま——作品のページの共有カードは寸法を名乗らず、
小さい札（`summary`）になるだけ。画像を選び直して保存すれば読み取って入る。

`0009_one_fixed_block` 〜 `0010_permalinks_and_order` で入るもの。どれも既にある行を
壊さない。

- 決まった中身のブロック（hero / projects / team / contact）が二重送信で2行に
  なっていたら、0009 が種類ごとに1行へ畳む（公開中の行を先に、並びの先頭を残す）。
  そのあと 0010 が「1つだけ」の部分一意索引 `blocks_fixed_once` を張る。重複を
  残したまま索引を張ると移行ごと止まるので、この順は崩さないこと
- `items.year_from`（並べるための年）は year から DB が作る列（生成列・VIRTUAL）で、
  既にある作品にもそのまま効く。埋め直しの移行は要らない。頭が数字4桁でない年の
  作品は、一覧の最後に回る（管理画面が「並びに使われません」と知らせる）
- `item_slug_redirects` / `member_slug_redirects`（前の slug の転送表）は空で入る。
  管理画面で slug を変えた日から、前の URL がいまの URL へ 301 で寄る
- `form_key`（追加のフォームの一度きりの札。members・items・blocks）は既にある行では
  `null` のまま（札を持たない行は何行でも入る）

`0013_halfwidth_year` 〜 `0016_owner_claims_backfill` で入るもの。

- 0013 は作品の年（`items.year`）の全角の数字を半角に直す。年の欄を保存するときに半角へ
  直すより前に「２０２４」と保存した作品は、並べる年（`year_from`）が無く一覧の最後に
  落ちていた。数字以外の字には触らない
- 0014 は owner（`users.role = 'owner'`）が2人いる D1 を、いちばん古い1人に寄せる
  （もう1人の紐づけとセッションを移してから消す。どちらのアカウントでも同じ1人として
  入れる）。そのあと 0015 が「owner は1人」の部分一意索引 `users_one_owner` を張る。
  この順は崩さないこと（2人のまま索引を張ると移行ごと止まる）
- 0015 は `owner_claims`（`[vars]` の値を使った記録）も作り、0016 が、既に owner に
  紐づいているアカウントの記録を書き戻す（GitHub は id、Google は紐づけたアドレス）

受け取る画像は中身の先頭のバイトで決めた PNG・JPEG・WebP・AVIF・GIF だけで、
SVG と HEIC は弾く。この検査より前に上げた SVG / HEIC が KV に残っていても、
`/images/*` は画像としてではなく添付（`application/octet-stream`）で返すので、
そのアバター・作品の画像は壊れて見える。管理画面から画像を選び直せば直る
（前の画像はそのとき KV から消える）。

JPEG・PNG・WebP は撮った場所・日時・機種などの付け足し（EXIF・XMP ほか）を外してから置き、
外せない AVIF と動画は位置を持てば断る（`src/lib/image-metadata.ts`）。これより前に置いた
画像は付け足しを持ったままなので、気になるものは選び直して保存する。

パスワードのログインから OAuth へ移す移行（`0006_oauth_identities` と
`0007_hash_sessions`）を当てると、`users` からメールアドレスとパスワードの
ハッシュが外れ、ログイン中のセッションは全部消える（セッションの id を D1 には
ハッシュで置くようになったため）。owner の行は id もメンバーとの紐づけもそのまま
残り、`[vars]` と一致するアカウントで最初にログインしたときに、その行へ紐づく。
前に入れた `SETUP_TOKEN` はもう使わないので `npx wrangler secret delete SETUP_TOKEN`
で消してよい。この2本は前のコードが読む列を同じリリースで落とすので、流したあとで
前の版へ戻すときは、上の「前の版の Worker へ戻すときの注意」を読むこと。

プラットフォームの選択肢（`platforms`）の初めの5つは `0011_platforms_reference` が入れる
（`INSERT OR IGNORE`。前に seed で入った行・運用で直した表示名や並び順は書き換えない）。
`seed.sql` はもう platforms に触らない。足す・直す・消すのは管理画面（作品 → プラットフォーム。
作品のフォームの「選択肢に無いとき」に書いて保存しても足せる）。

`0012_item_indexes` は索引だけを張り替える（行には触らない）。公開の一覧の3つの
引き方（全部・区分・担当）に、公開の並び（`year_from` の新しい順 → 並び順 → id）の
順の索引を1本ずつと、タグ・リンクの作品ごとの索引。一覧が、公開中の全件を並べ直して
（TEMP B-TREE）から読む形から、索引の順のまま読む形になる（入れた日は1画面2件ずつ
引いていて、200 件で約 1,200 行 → 24 行だった。いまの一覧は全件を1ページに引く）。
並び（`src/db/queries.ts` の `itemOrder`）を
変えるときは、この索引も一緒に変えること（`test/queries.test.ts` の「索引」が
EXPLAIN QUERY PLAN で並べ直しが無いことを見ている）。
