<img src="docs/images/icon.png" width="96" alt="">

# OpusMeum

**つくったものを置く [opusmeum.dev](https://opusmeum.dev) の、公開ページと管理画面。**

![platform: Cloudflare Workers](https://img.shields.io/badge/platform-Cloudflare%20Workers-222226?style=flat-square&logo=cloudflareworkers&logoColor=white)
![language: TypeScript](https://img.shields.io/badge/language-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![license: All Rights Reserved](https://img.shields.io/badge/license-All%20Rights%20Reserved-555555?style=flat-square)

![OpusMeum のロゴと、公開先 opusmeum.dev](docs/images/screen.png)

## 機能

- 公開ページは節ごとに1ページ（入口・Projects・Profile・Contact と、打ち込むブロック）
- 作品（個人開発・業務）、プロフィール、ページの構成、文言と連絡先を管理画面（`/admin`）で編集する
- 保存する前に、公開ページの見た目をプレビューする
- Contact のページから、持ち主のアドレスへメールを送る
- 公開ページの写しを持ち、データベースが落ちても前の写しを出す

## 動作要件

- Node.js と npm
- 本番に出すには Cloudflare のアカウント（Workers・D1・KV）
- 管理画面に入るには GitHub か Google の OAuth クライアント

## 開発

```bash
npm install
npm run db:migrate:local    # ローカル D1 にスキーマと選択肢（platforms）を作る
npm run db:seed:local       # 任意: 開発・画面検査用のデータと画像（ローカルの中身を入れ直す）
npm run dev                 # http://localhost:8787
npm run check:fit           # 公開ページのレイアウトの検査
npm run check:admin         # 管理画面の検査
npm test
```

## ドキュメント

| 文書 | 中身 |
|---|---|
| [docs/development.md](docs/development.md) | 構成、動かし方、検査、見出しの書体、どこに何があるか |
| [docs/admin.md](docs/admin.md) | 管理画面への入り方、OAuth、公開する文言と連絡先 |
| [docs/deploy.md](docs/deploy.md) | 本番に出す、戻す、公開ページの写し |
| [docs/screens.md](docs/screens.md) | 画面一覧 |
| [docs/flow.md](docs/flow.md) | 画面遷移図 |
| [CLAUDE.md](CLAUDE.md) | 書き方の約束 |

## ライセンス

Copyright © 2026 iam74k4. All Rights Reserved.
