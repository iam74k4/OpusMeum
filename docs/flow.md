# 画面遷移図

GitHub 上でそのまま図として表示される（Mermaid）。画面の一覧は
[screens.md](./screens.md)。

## 公開側

公開ページは節ごとに1ページ（入口・Profile・Projects・Contact）で、
普通に縦にスクロールする。骨格は上の帯（ロゴと目次）・本文・足元で、目次の1行が1ページ、
上の帯はページの上に貼り付いていつでも押せる。ページからページへの移動は普通のフルページ遷移
（CSS の view transitions で短く切り替わる）。見る人は目次で飛ぶか、入口の「Projects →」から
入るか、一覧の行から作品1件へ入るか、Team のカードから個人ページへ入るかの
4つだけ。**画面の底のページャ（← 前 / 次 →）は無い**——以前は「1画面に収めてスクロール
させない」ために節を画面ごとに割り、底の左右の手でめくっていた。持ち主が触って「面倒すぎる」と
判断してやめた。個人ページも上の帯と足元はサイトのまま。

個人ページへの入り方は人数で変わる。

- **1人のサイト**: Team のページは無い。その位置にその人のページ
  （`/members/<slug>`。名札 → About → Skills → Career を縦に並べた1ページ）が並び、目次では
  「Profile」の1行。`/team` と `/profile` はそこへ 301
- **2人以上のサイト**: Team のカードから入る（目次の印は Team）

下の図は両方の形を1枚に載せ、片方にしか無い矢印には（2人以上）（1人のサイト）と
添えてある。

```mermaid
flowchart LR
    Top["入口<br>GET /"]
    Screen["ページ<br>GET /:screen"]
    OldPage["割っていたころの続き<br>/:screen/:page"]
    Filtered["絞り込んだ一覧<br>/projects?kind= ・ ?member="]
    Moved["以前の一覧<br>/apps ・ /works（続きも）"]
    Item["作品1件（恒久リンク）<br>/apps/item/:slug ・ /works/item/:slug<br>本文は小節 #story"]
    OldStory["前の本文の画面<br>…/item/:slug/story"]
    Docs["作品の文書のページ<br>…/item/:slug/privacy ・ …/support"]
    Whole["前の全体ページ<br>/all"]
    Profile["メンバー個別<br>/members/:slug<br>小節 #about ・ #skills ・ #career"]
    OldTeam["1人のサイトの Team<br>/team"]
    ProfileAlias["プロフィールの別名<br>/profile"]
    OldMember["前の個人ページの続き<br>/about ・ /skills ・ /career（…/:page も）"]
    Contact["サイトの Contact<br>/contact"]
    Mail["メールソフト"]
    NotFound["404"]
    Admin["管理画面（そのページを直す場所）"]

    Top -->|"上の帯の目次"| Screen
    Screen -->|"上の帯の目次（入口へはロゴ）"| Screen
    Screen -->|"上の帯のロゴ"| Top
    Top -->|"Projects →"| Screen
    Top -->|"Profile →（1人のサイト）"| Profile
    OldPage -->|"301（同じページへ。query は付けたまま）"| Screen
    Moved -->|"301。同じ区分で絞る"| Filtered

    Screen -->|"絞り込みを押す"| Filtered
    Filtered -->|"「All」で外す"| Screen

    Screen -->|"一覧の行（面ごと押せる）"| Item
    Item -->|"← Projects（一覧のその行 #item-slug）"| Screen
    Item -->|"目次（Projects に印）"| Screen
    Item -->|"行き先の「担当 名前 →」（2人以上）"| Profile
    Item -->|"前の slug・前の区分の URL → 301（いまの URL へ）"| Item
    OldStory -->|"301（#story へ。本文が無ければページの頭へ）"| Item
    Item -->|"行き先の「Privacy Policy →」「Support →」（書いた文書だけ）"| Docs
    Docs -->|"← 作品名"| Item
    Docs -->|"前の slug・前の区分の URL → 301（いまの文書へ）"| Docs
    Docs -->|"サポートの連絡先の表（メール）"| Mail
    Profile -->|"前の slug → 301（いまの URL へ）"| Profile
    OldMember -->|"301（#about などの小節へ。無ければページの頭へ）"| Profile

    Screen -->|"Team のカード / Profile →（2人以上）"| Profile
    Screen -->|"目次の Profile（1人のサイト）"| Profile
    OldTeam -->|"301（1人のサイト）"| Profile
    ProfileAlias -->|"301（1人のサイト。ほかは 404）"| Profile
    Screen -->|"一覧の行の担当者名（2人以上）"| Profile
    Profile -->|"上の帯のロゴ"| Top
    Profile -->|"目次（サイトのもの。Team に印／1人のサイトは Profile に印）"| Screen
    Profile -->|"このメンバーのつくったものの帯（2人以上のサイト）"| Filtered
    Profile -->|"/members/:slug/contact → 301"| Contact

    Whole -->|"301"| Top

    Contact -->|"連絡先の表（Email / GitHub / X / Instagram / Discord）"| Mail
    Profile -.->|"非公開 / 存在しない slug"| NotFound
    OldMember -.->|"知らない続きの名前"| NotFound
    Screen -.->|"ページの名前でない（D1 に聞かずに）"| NotFound
    Item -.->|"非公開 / 知らない slug"| NotFound
    Docs -.->|"文書が空 / 非公開 / 知らない slug"| NotFound
    NotFound -->|"Home"| Top

    Top -.->|"「Admin」（ログイン中だけ）"| Admin
    Screen -.->|"「Admin」（ログイン中だけ）"| Admin
    Item -.->|"「Admin」（ログイン中だけ）"| Admin
    Profile -.->|"「Admin」（ログイン中だけ）"| Admin
```

目次には番号を振らない。目次は `src/lib/sequence.ts` の `tableOfContents` が、サイトの
ページの並び（`src/routes/public/site.ts` の `sitePageLinks`）から1本で組み、トップも個人
ページも作品のページも同じところを通る。いまのページの行に印が付く（作品のページは
Projects、個人ページは Profile か Team）。入口へはロゴで戻り、ほかは
目次から開ける。

絞り込み（区分・メンバー）は**ページを移る**。絞り込みの手はリンクで、押すと絞り込んだ一覧の
ページへ遷移する。絞り込みは目次の Projects の行き先にも同じ query が付いて、目次から
一覧へ戻っても外れない。もう一度同じ手を押すとその軸だけ外れる（「All」は両方）。
文・作品・連絡先は SSR で描く。その上で公開ページの補助（`src/ui/site-behavior.ts`。Skills の
ロゴの動きだけは `src/ui/tech-behavior.ts`）が操作を良くする——Projects のさがす欄は、補助があれば打つたびにその場で行を隠し、無ければ Enter で
`?q=` の付いた同じページへ移る（サーバーが同じ規則で行を隠して描く）。広い画面でマウスがあれば、
行に重ねた作品の画像と題が行の横の見本に出る（動画のある作品は、とどまると1回流れる）。入口では、番号に
重ねるか押すと右下の作品が替わる。作品のページでは、画像を押すと画面いっぱいに開き、前後・拡大ができる
（無ければ原寸が別タブで開く）。Contact では、アドレスを写す手と、相談のメールの
欄が出る（無ければ連絡先の表のメールから）。

```
種類を選ぶ → 書き出しの例・手がかりが替わる（件名は種類で決まり、紙には出さない）
  → 本文を書く（手がかりを押すと「いまの手順：」の行が足される。押した手がかりは ✓）
  → 返信先のアドレスを書いて Send → POST /contact → 持ち主のアドレスへ1通
      届いた: 欄が「お送りしました」と返信の目安に替わる。Write another で、返信先を残した空の欄へ戻る
      届かなかった: 書いた文は残り、Send のすぐ上に理由が出る。横に出る Copy text（宛先・件名・
        本文を写す）で、いつものメールから送る
```

書いた文・種類・返信先は、そのタブのあいだだけブラウザに残る（作品を見に行って戻っても消えない）。
答えが返らないときは、届いたかどうかが分からないと伝え、黙って送り直さない。サイトは中身を残さない
（`src/routes/public/contact.ts`）。

作品1件のページ（`/apps/item/<slug>` ・ `/works/item/<slug>`）は、一覧の行を開いたものと、
本文を書いた作品なら説明の下の小節「Story」（`#story`）。画像（あれば）はここに大きく出る
（2枚以上なら、小節「Screenshots」（`#screenshots`）で先頭を大きく見せ、
続きは番号と説明を添えたギャラリーに並べる）。
頭の「← Projects」は一覧のその作品の行（`/projects#item-<slug>`）へ戻す——一覧は
全件を1ページに並べるので、開いた行の所から読み続けられる。作品同士をめくる手は無い
（隣の作品は、戻った一覧の隣の行）。目次の印は Projects に付く。一覧の行は面ごと
ここへのリンクで（中の Repository と担当者名はそれぞれの行き先へ）、出る条件は「その作品が
公開中」の1つだけ——Projects の節を外しても、貼られたリンクは死なない（そのときは
「← Projects」を出さない）。以前の本文の画面（`…/<slug>/story`）は `#story` へ 301。
作品の文書（プライバシーポリシーとサポート。管理画面で作品ごとに書く）は、作品の URL の下の
1ページずつ（`…/<slug>/privacy`・`…/<slug>/support`）。作品のページの行き先に、書いた文書だけ
「Privacy Policy →」「Support →」で並び、文書のページの頭の「← 作品名」で作品へ戻る。
サポートのページは本文の下にサイト設定の連絡先の表を置く。書いていない文書は 404。
「## 日本語」「## English」で分けた文書は、見出しの下の「日本語 / English」で言語を切り替える
（素の URL が日本語、`?lang=en` が英語。どちらもサーバーが描き、script は持たない）。
管理画面で slug を変えた作品・メンバーの前の URL と、区分を変えた作品の前の区分の URL は、
いまの URL へ 301 で寄せる（前の slug は `item_slug_redirects` / `member_slug_redirects`
に残っている）。変えた日に名刺や SNS に貼ったリンクが切れる、を起こさない。
この 301（と1人のサイトの `/team` と `/profile`・個人ページの Contact・前の個人ページの続き・
前の本文の画面の 301）は行き先がデータで変わるので、`Cache-Control: no-cache` でブラウザに覚えさせない
——slug を元に戻した日に、前の転送を覚えたブラウザがリダイレクトの無限ループにならないように。

個人開発と業務は、公開ページでは Projects の1つの一覧（新しい順・全件）。以前の一覧の URL
（`/apps` `/works` とその続き）は、同じ区分で絞った `/projects` へ 301 で寄せる。割って
いたころの続き（`/projects/2`）も `/projects` へ 301（絞り込みは付けたまま）。

作品や人が0件でも、行き止まりを作らない。

- 入口の「Projects →」と件数、2人以上のサイトの個人ページの帯は Projects へ送り、件数は
  区分ごとに数える（`個人開発 5 · 業務 2`。項目の無い区分は数えない）。作品が無ければ出さない
- 一覧の行の担当者名（個人ページへのリンク）は、2人以上いるときに出す（1人なら目次の
  Profile が同じページへ送る）。作品1件のページの「担当」も同じ条件
- `?member=` は名前の絞り込みが並ぶとき（2人以上）だけ効く。1人のサイトでは読まず、
  個人ページの帯も付けない。効かせると「All」にも名前にも印が付かないまま
  一覧だけが絞られる

全部の節を1枚に積んだページ（前の `/all`）は無い。画面ごとに分かれているはずのものが1枚に
まとまって見えるのでやめ、URL は入口へ送る。

管理画面へは、**ログインしている人にだけ**上の帯（電話は足元）に出る「Admin」から行く（訪問者の
見た目は変わらない）。目次のすぐ後ろ（帯の右端）に置く。
行き先は「いま見ているページを直す場所」で、`src/routes/public/page.tsx` の `blockAdminPath`
が決める。

| 見ているページ | 行き先 |
|---|---|
| 入口（Hero） | サイト設定（大見出し・紹介文。札の名前と所在地はプロフィールから、その人の編集で直す） |
| Projects | 作品の一覧（`/admin/items`） |
| Team（2人以上のサイト） | プロフィールの一覧 |
| Contact | サイト設定（`/admin/site`。文言・公開する宛先・受付状況を編集） |
| 作品1件 | その項目の編集 |
| 個人ページ（1人のサイトのプロフィールも） | その人の編集 |

同じタブで開く（管理画面の「公開サイト ↗」は別タブ。両方を別タブにすると、
直して見に行くたびにタブが増える）。

機械に読ませる `/robots.txt` と `/sitemap.xml` は、人の導線には出てこない。
どちらも Worker が公開ページと同じ式から組み立てる。

## 管理側

ログイン後は作品の一覧が開く（`/admin` は `/admin/items` へ送る）。左の並びは日本語の3つ
（作品・プロフィール・サイト設定）で、画面の見出しも同じ名前。毎回は開かない
「アクセス」・「画像と容量」・アカウントは、サイト設定の足元から開く。メンバーと作品は「一覧 → フォーム」で開き、
保存するとその編集画面へ戻る（追加なら足した行の編集画面。続けて直せる）。削除は確認を挟んで一覧へ。一覧の行の名前を押すと、その行の編集画面が開く。メンバーが1人のあいだは
「プロフィール」が一覧を飛ばしてその人の編集画面を開く（保存のあとの知らせもそこで出し、2人目を
足す手もそこに置く）。一覧の「見る」は、公開中の行は公開ページ、非公開の行は保存済みのプレビュー。
メンバー・作品・サイト設定の入力中の内容も、選んだ画像とともにダイアログで確認してから保存できる。編集の枠が
広い画面では、フォームの右に完成形を置き、書くそばから描き直す（保存はしない）。

```mermaid
flowchart TD
    Login["ログイン<br>GET /admin/login"]
    Preview["管理者専用プレビュー<br>/admin/preview/*<br>保存・公開はしない"]
    Members["プロフィールの一覧<br>GET /admin/members<br>1人なら 303 でその人の編集へ"]
    Account["アカウント<br>GET /admin/account"]
    Items["作品（個人開発 / 業務を1つの一覧）<br>GET /admin/items<br>GET /admin はここへ 302"]
    MForm["Member フォーム<br>/members/new ・ /:id/edit"]
    IForm["Item フォーム<br>/items/new ・ /:id/edit"]
    MDel["削除の確認<br>GET /members/:id/delete"]
    IDel["削除の確認<br>GET /items/:id/delete"]
    Visits["アクセス<br>GET /admin/visits（?days=7 / 30 / 90）"]
    Media["画像と容量<br>GET /admin/media"]
    SiteSettings["サイト設定<br>GET /admin/site"]
    Public["公開ページ"]

    Login -->|"GitHub / Google でログイン（認証の節）<br>成功 → 303（?next= があればそこへ）"| Items
    Items -->|"非公開の行の「プレビュー」（ダイアログ）"| Preview
    Members -->|"非公開の行の「プレビュー」（ダイアログ）"| Preview
    MForm -->|"入力中の内容をダイアログで"| Preview
    IForm -->|"入力中の内容をダイアログで"| Preview
    SiteSettings -->|"フォームをプレビューに POST・保存しない"| Preview
    Members <-->|"左ナビの足元の名前"| Account
    Account -->|"Claude の鍵を作る POST /admin/account/key → 200（鍵を1度だけ出す）<br>止める POST /admin/account/key/stop → 303 ?key=stopped"| Account
    Account -->|"すべての端末からログアウト<br>POST /admin/account/logout-all → 303 ?out=all"| Login
    Members <-->|"左ナビ"| Items
    Members <-->|"左ナビ"| SiteSettings
    SiteSettings <-->|"足元の「アクセス →」 / 「← サイト設定」"| Visits
    SiteSettings <-->|"足元の「画像と容量 →」 / 「← サイト設定」"| Media
    SiteSettings -->|"足元の「アカウントと Claude の鍵 →」"| Account
    SiteSettings -->|"POST → 303 ?saved=1<br>不正な値なら 400"| SiteSettings

    Items -->|"公開ページ ↗（公開中の行）"| Public
    Members -->|"公開ページ ↗（公開中の行）"| Public
    Public -->|"「Admin」（ログイン中だけ。その画面を直す場所へ）"| Members

    Members -->|"名前 / ＋ 追加（1人のあいだは編集画面の「設定」の足元の「＋ メンバーを追加」）"| MForm
    MForm -->|"POST → 303 /:id/edit?saved=1 / ?saved=draft<br>（同じ編集画面の同じ位置へ）"| MForm
    MForm -->|"← プロフィール（頭の戻る手）"| Members
    MForm -->|"入力エラー → 400<br>打った内容は残したまま描き直す"| MForm

    Items -->|"名前 / ＋ 追加（区分はフォームの頭で選ぶ）"| IForm
    IForm -->|"POST → 303 /:id/edit?saved=1 / ?saved=draft<br>（同じ編集画面の同じ位置へ）"| IForm
    IForm -->|"← 作品（頭の戻る手）"| Items
    IForm -->|"入力エラー → 400"| IForm

    MForm -->|"削除（「設定」の足元）"| MDel
    MDel -->|"POST → 303 ?deleted=1"| Members
    MDel -->|"キャンセル（来た画面へ）"| Members

    IForm -->|"削除（「設定」の足元）"| IDel
    IDel -->|"POST → 303 ?deleted=1"| Items
    IDel -->|"キャンセル（来た画面へ）"| Items
```

保存に成功すると 303 リダイレクトで終わるので、リロードしても二重に登録されない。
送信ボタンの2度押し（遅い回線・送り直し）は、追加のフォームが描くときに持つ
一度きりの札（`formKey`）で止める——同じ札の2度目は新しい行を作らず、1度目がその札で
作った行がまだ編集されていなければその行への保存になる（編集後の古い送信は409で拒否。中身が同じなら書き直すだけ、「戻る」で開き直して
直した・公開に印を付けたなら、それを反映して公開の関門も通す。知らせは
「1度目に作ったものに書きました」まで言う）。JS の有無にかかわらずサーバーで重複を止める。

左ナビの足元の「公開サイト ↗」は、どの画面からも公開ページを別タブで開く。

非公開で保存したときは `?saved=draft` を返し、「非公開で保存しました。サイトには
出ていません」と言い分ける。「保存しました」だけだと、サイトに出たと思われる。

編集フォームにキャンセルの押し手は無い（保存の帯は公開の切り替え・プレビュー・保存の1段。完成形が横に
見えている広い画面では、プレビューの代わりに未保存の変更があるかを出す。サイト設定に公開の切り替えは無い）。
やめるときは頭の「← 作品」か左の並びで出る。書きかけなら「保存していない変更は消えます」と確かめてから移る
（タブを閉じる・読み直すときはブラウザの確認。管理画面の補助が動くときだけ）。

削除の確認は、来た画面へキャンセルで戻す。メンバーと作品の削除は編集フォームの「設定」の足元からで、
`?from=edit` が付いていて、キャンセルで編集フォームへ戻る（一覧へ飛ばすと、
直しかけていた行を探し直すことになる）。

作品・メンバーの一覧の「公開／非公開」は、行ごとのスイッチ（`PublishSwitch`。中身は送信ボタン1つの
フォーム）。管理画面の補助が動けば画面を移らずに送り、変わった行と件数だけを描き直す（さがす欄の語と
見ている位置が残る。続けて押したぶんは順に送る）。動かなければふつうに送って一覧に戻る。
戻り先には行の id（作品は `#item-row-<id>`）を付け、触った行へ着地させる（行の枠が
アクセント色になる）。

作品の行は、長押し（マウスはつかんでそのまま、キーボードはつかむ所で ↑↓）で同じ年の中を動かせる
（`src/ui/order-behavior.ts`）。離すと「この作品を、この作品の前へ」を `POST /admin/items/order` に送り、画面は
移らない。送る列は公開のスイッチと同じ1本で、返ってきた一覧の順に合わせて描き直す。前に置く相手がもう同じ年に
居なければ 409 で、一覧を読み直す。補助が動かなければつかむ所も案内も出ず、順は編集画面の「並び順」の数で変える。
メンバーの順は編集画面の数だけ。

**公開の関門は「published が 1 になるとき」に1か所**（`src/blocks.ts` の
`publishErrors`）。一覧のスイッチ・作品の保存・メンバーの保存が、どれも同じ関数を通る。一覧のスイッチが止められたら、
303 でその行の編集画面へ送り（`?publish=blocked`）、理由と「公開する」の印を付けて描く
——直して保存すれば公開になる。

非公開に戻す方向（一覧のスイッチと、「公開する」を外した保存）は、中身の長さを
検査しない。検査すると、上限より前に保存された長い中身を持つ行が「引っ込めることすら
できない」行き止まりになる（残る手が本文ごと削除だけになる）。上限は公開するものに掛ける
（以前はメンバーの紹介文だけが非公開でも長さを見ていて、その行き止まりが残っていた）。

長さではなく**値そのもの**が受け取れないものは、非公開の保存でも 400 で止める——
画像（中身が PNG・JPEG・WebP・AVIF・GIF のどれでもない、1MB（GIF は 3MB）を超える。作品の
ほかの画像の欄では H.264 の動画（MP4・MOV。MOV も MP4 として置く）も受け、HEVC は理由を言って止め、10MB まで。全体の
容量 300MB を超える。撮った場所を持つ AVIF・動画と、並びが途中で読めず付け足しを外せない写真。JPEG・PNG・WebP の場所などの付け足しは止めずに外して置く）と、URL
（作品のリンクの `javascript:`・頭を省いた相対 URL・ラベルか URL の片方だけの行、
メンバーの GitHub の `https://` 以外）と、
数として読めない並び順（全角の数字は読む）と、消えた担当メンバー・プラットフォーム。
どれも公開ページが落とすか、DB が受け取れないもので、直すのは同じフォームの中で済む
（リンクは何行目かを言う）。画像を選んで別の欄で止められたときは
「画像はまだ保存していません」と添える。

作品の保存は、行・タグ・リンク・転送表を**1つの batch**で書く（全部書けるか何も
書かない）。1本ずつ書いていたころは、タグを 34 個付けると D1 の束縛変数の上限で
途中の INSERT が落ち、前のタグとリンクはもう消えていた。

画像のある保存は、検査が全部通ってから KV に置き、そのあと D1 を書く。D1 で
落ちたら置いた画像を消してから 500 を返す（どの行からも指されない画像を残さない）。
差し替えた前の画像を消すのは、D1 が通ったあと。

ログインした POST は、終わったあとで公開ページの写しの版（KV の `site:version`）を
上げる（`src/lib/page-cache.ts` の `touchSiteOnWrite`）。上げないのは 4xx で止めた保存
だけ。訪問者の画面が新しくなるのは、ほかの場所では版の読みのキャッシュが切れる
最大 60 秒ほどあと。保存した本人はクッキーで写しを通らないので、公開ページへ
行けばすぐ新しい画面が出る。

サイト設定は一覧を持たず、保存すると同じ画面に戻る。固定の項目を
編集するので、「どれを編集中か」を示す一覧が要らない。

保存して同じ編集画面へ戻ったときは、選んでいた部品（切り替え。`src/ui/form-behavior.ts`）のまま、最後に
触った欄を保存前と同じ高さに戻し、開いていた畳んだ欄も開き直す（`src/ui/admin-behavior.ts`。JS が無ければ
画面の頭から）。頭の「保存しました」が画面の外に
出るので、そのときは上に貼り付ける。

## 認証

人のログインは GitHub / Google の OAuth だけ（パスワードは無い）。Claude は持ち主が作った鍵で
入る（下の箇条書きの最後）。ログイン画面の2つは
フォームではなく GET のリンクで、往復は `/admin/auth/:provider/start` と `callback`。

```mermaid
flowchart TD
    Any["/admin/* を開く"]
    Check{"Cookie の<br>セッションは有効か<br>（D1 にはハッシュで引く）"}
    Login["ログイン画面<br>GET /admin/login"]
    Start["GET /admin/auth/:provider/start<br>D1 に state・verifier・nonce（10分）<br>同じ state をクッキーに"]
    Busy["429<br>ログインの試行が多すぎます"]
    Provider["GitHub / Google<br>（本人が許可する）"]
    Callback["GET /admin/auth/:provider/callback<br>state の札を先に消す"]
    State{"クッキーと query の state が一致し<br>期限内で、提供元も同じか"}
    Exchange{"code をトークンに換え<br>本人の ID を引けたか"}
    Who{"user_identities に<br>（提供元, ID）があるか"}
    Owner{"OWNER_GITHUB_ID と同じ id か<br>確認済みの OWNER_GOOGLE_EMAIL か<br>その値はまだ使っていないか（owner_claims）"}
    Link["owner に紐づける<br>（owner の行が無ければ作る。owner は1人）"]
    Admin["管理画面<br>（前のセッションを捨てて発行し直す）"]
    Refuse["403<br>このアカウントでは入れません"]
    Broken["502<br>提供元との通信に失敗"]

    Any --> Check
    Check -->|"はい"| Admin
    Check -->|"いいえ → 303 ?next=開いた画面"| Login
    Login -->|"GitHub でログイン / Google でログイン"| Start
    Start -->|"同じ IP（IPv6 は /64）から 60 秒に 10 回を超えた<br>（D1 に書かない）"| Busy
    Start -->|"302（PKCE・state。Google は nonce も）"| Provider
    Provider -->|"断った → ?error=denied"| Login
    Provider -->|"?code&state"| Callback
    Callback --> State
    State -->|"いいえ → ?error=expired"| Login
    State -->|"はい"| Exchange
    Exchange -->|"いいえ"| Broken
    Exchange -->|"はい"| Who
    Who -->|"はい"| Admin
    Who -->|"いいえ"| Owner
    Owner -->|"はい"| Link
    Link --> Admin
    Owner -->|"いいえ"| Refuse
    Admin -->|"POST /admin/logout<br>セッションを消す"| Login
```

- 本人は提供元の ID で照合する（GitHub は数値の id、Google は sub）。ログイン名や
  メールアドレスを見るのは、最初の紐づけのときだけ
- ログインの入口は、同じ IP（IPv6 は /64）から 60 秒に 10 回まで（Workers の Rate
  Limiting）。超えたぶんは D1 に書かずに 429。多くの IP からの分はこれでは止まらない
  （止めるならダッシュボードで WAF のカスタムルールを置く。docs/admin.md「管理画面に入る」）
- セッションは発行から14日で切れ、管理画面を12時間使わなければその前に切れる（最後に
  使った時刻は5分に1度だけ書き直す。公開ページを見ても書き直さない）
- state は D1 で1回きり。成功しても弾いても、差し出された札（クッキーの側と
  query の側）はその場で消える。同じ URL をもう一度開いてもやり直しになる
- Google の id_token は iss・aud・exp・nonce を確かめ、合わなければ 400。署名は、
  トークンエンドポイントから TLS で直接受け取ったものなので確かめない（OIDC Core 3.1.3.7）
- アクセストークンは本人の ID を引いたら捨てる。保存しない・ログに出さない
- `POST` は送り元も確認する（Origin → Sec-Fetch-Site → Referer。`Origin: null` は 403）。
  ログアウトも対象
- ログインし直したら `?next=` の画面へ戻す。受け付けるのは `/admin/` の中だけで、
  外の URL・`//`・`..`・ログインの往復やログアウト自身は捨てて `/admin` へ送る
- 有効なクッキーが無く `Authorization: Bearer` があれば、鍵として D1 のハッシュと照合する
  （`src/lib/auth.ts` の `getKeyUser`）。通れば人と同じ画面（「アカウント」だけは 403）、通らなければ
  303 ではなく 401。セッションは作らず、クッキーも渡さない

## 最初の紐づけ

最初の owner を作る入口（`/admin/setup`）は無い。`wrangler.toml` の `[vars]` と
一致するアカウントで初めてログインしたとき、そのアカウントが owner に紐づく。
`[vars]` の値が効くのは値ごとに1度だけ（使った値は `owner_claims` に残る）。

```mermaid
flowchart LR
    First["初めてのログイン<br>（user_identities に行が無い）"]
    Gate{"GitHub: id = OWNER_GITHUB_ID<br>Google: 確認済みで<br>アドレス = OWNER_GOOGLE_EMAIL"}
    Used{"その値はもう使ったか<br>（owner_claims に行があるか）"}
    Existing{"owner の行があるか"}
    Keep["その行に紐づける<br>（id もメンバーも変えない）"]
    Create["owner を1件作って紐づける"]
    Admin["管理画面<br>/admin"]
    Refuse["403"]

    First --> Gate
    Gate -->|"はい"| Used
    Used -->|"いいえ（記録を残す）"| Existing
    Used -->|"はい"| Refuse
    Existing -->|"はい（パスワードの頃から居る）"| Keep
    Existing -->|"いいえ"| Create
    Keep --> Admin
    Create --> Admin
    Gate -->|"いいえ"| Refuse
```

GitHub と Google の両方を、同じ owner に紐づけられる（片方で入ったあと、もう片方でも
一度ログインする。同時に初めて入っても owner は1人——部分一意索引 `users_one_owner`）。
紐づいたあとは `[vars]` を書き換えても外れない。外すのは `user_identities` の行を
消すこと（docs/admin.md の「管理画面に入る」）。外したアカウントは、同じアカウントで入り直しても
紐づき直らない（その値はもう使ってある）。また使うときは `owner_claims` の行も消す。
同じ確認済みのアドレスを持つ別の Google アカウント（別の sub）も、同じ値では紐づかない。
