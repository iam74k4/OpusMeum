import { asc, eq } from 'drizzle-orm'
import type { Context } from 'hono'
import { Hono } from 'hono'
import { deleteCookie, getCookie } from 'hono/cookie'
import * as schema from '../../db/schema'
import type { AppEnv } from '../../env'
import {
  ACCESS_KEY_DAYS,
  createAccessKey,
  destroyAccessKey,
  destroyUserSessions,
  sessionCookie,
  signedInRecently,
} from '../../lib/auth'
import { timeInJapan } from '../../lib/format'
import { clientFor, PROVIDER_KEYS, PROVIDER_LABEL, type ProviderKey } from '../../lib/oauth'
import { AdminLayout } from '../../ui/AdminLayout'
import { db } from './request'
import { isHttps } from './session'

export const accountRoutes = new Hono<AppEnv>()

/*
  この画面は人だけが開く。Claude の鍵で開けると、漏れた鍵が自分を作り直して期限を延ばし、
  「すべての端末からログアウト」で持ち主のほうを追い出せる
*/
accountRoutes.use('/account/*', async (c, next) => {
  if (c.get('byKey')) {
    return c.text('この画面は鍵では開けません。持ち主がログインして開いてください', 403)
  }
  await next()
})

const freshSignIn = async (c: Context<AppEnv>) => {
  const token = getCookie(c, sessionCookie(c.req.url))
  return token ? signedInRecently(db(c), token) : false
}

/*
  Claude に運用を任せる鍵の枠。作った直後の応答でだけ鍵そのもの（issued）を出す——D1 には
  ハッシュしか無いので、あとからは出せない。

  作る手はログインから10分のあいだだけ出し（src/lib/auth.ts の signedInRecently）、過ぎたら
  ログインし直すリンクに替える。止める手はいつでも出す
*/
const AccessKeySection = (props: {
  row: typeof schema.accessKeys.$inferSelect | undefined
  issued?: string
  fresh: boolean
  providers: ProviderKey[]
}) => {
  const { row, issued } = props
  const expired = row !== undefined && !(new Date(row.expiresAt).getTime() > Date.now())
  return (
    <section class="catalog" id="access-key">
      <h2 class="catalog__title">Claude に運用を任せる鍵</h2>
      <p class="catalog__note">
        {`Claude がこの管理画面を操作するための鍵です。作品・プロフィール・サイト設定の編集と、公開・削除ができます。この「アカウント」の画面は開けません。${ACCESS_KEY_DAYS}日で切れます。`}
      </p>
      {issued ? (
        <>
          <p class="flash" role="status">
            鍵を作りました。表示はこの1度だけです。Claude が開く入力欄に貼ってください。
          </p>
          <output class="access-key">{issued}</output>
          <p class="catalog__note">
            チャットには貼らないでください。この画面を読み込み直すと、鍵が新しいものに替わります。
          </p>
          <div class="row__actions">
            <a class="btn btn--ghost" href="/admin/account">
              貼り終えたので表示を閉じる
            </a>
          </div>
        </>
      ) : null}
      {row ? (
        <p class="form-note">
          {expired ? '期限が切れています。' : `期限 ${timeInJapan(row.expiresAt)}。`}
          {row.lastUsedAt
            ? `最後に使ったのは ${timeInJapan(row.lastUsedAt)}。`
            : 'まだ使われていません。'}
        </p>
      ) : null}
      {issued ? null : props.fresh ? (
        <form method="post" action="/admin/account/key">
          <button class="btn btn--ghost" type="submit">
            {row ? '鍵を作り直す（前の鍵は止まります）' : '鍵を作る'}
          </button>
        </form>
      ) : (
        <>
          <p class="form-note">
            鍵を{row ? '作り直す' : '作る'}には、本人の確認のためにログインし直してください。
          </p>
          <div class="row__actions">
            {props.providers.map((provider) => (
              <a
                key={provider}
                class="btn btn--ghost"
                href={`/admin/auth/${provider}/start?next=/admin/account`}
              >
                {PROVIDER_LABEL[provider]} でログイン
              </a>
            ))}
          </div>
        </>
      )}
      {row ? (
        <form method="post" action="/admin/account/key/stop">
          <button class="btn btn--danger" type="submit">
            鍵を止める
          </button>
        </form>
      ) : null}
    </section>
  )
}

/*
  ログインに使えるアカウントの一覧と、Claude の鍵、「すべての端末からログアウト」。

  アカウントの紐づけも外しもここからはしない。紐づくのは OWNER_… と一致するアカウントで
  初めてログインしたときだけで、外すのは D1 の行を消す（docs/admin.md）。画面から
  外せると、セッションを盗んだ人が持ち主のアカウントを外して締め出せる。
*/
async function accountPage(c: Context<AppEnv>, issued?: string) {
  const userId = c.get('user').id
  const identities = await db(c)
    .select()
    .from(schema.userIdentities)
    .where(eq(schema.userIdentities.userId, userId))
    .orderBy(asc(schema.userIdentities.provider), asc(schema.userIdentities.id))
  const [accessKey] = await db(c)
    .select()
    .from(schema.accessKeys)
    .where(eq(schema.accessKeys.userId, userId))
  const linked = (provider: ProviderKey) =>
    identities.some((identity) => identity.provider === provider)
  const configured = PROVIDER_KEYS.filter((provider) => clientFor(c.env, provider))

  return c.html(
    <AdminLayout
      title="アカウント"
      active="account"
      account={c.get('account')}
      flash={c.req.query('key') === 'stopped' ? 'Claude の鍵を止めました' : null}
    >
      <div class="admin-head">
        <h1>アカウント</h1>
      </div>
      <p class="form-note">
        この管理画面に入れるアカウントです。どれでログインしても、同じ管理画面に入ります。
      </p>
      <ul class="rows">
        {identities.map((identity) => (
          <li class="row" key={identity.id}>
            <span class="row__main">
              <strong>{PROVIDER_LABEL[identity.provider]}</strong>
              <span class="row__sub">{identity.label}</span>
            </span>
            <span class="row__col">最後のログイン {timeInJapan(identity.lastLoginAt)}</span>
          </li>
        ))}
      </ul>
      {configured
        .filter((provider) => !linked(provider))
        .map((provider) => (
          <p class="form-note" key={provider}>
            {PROVIDER_LABEL[provider]} はまだ登録されていません。ログイン用として設定した
            {PROVIDER_LABEL[provider]} アカウントでログインすると、ここに表示されます。
          </p>
        ))}
      <p class="form-note">
        ログイン方法の追加・変更には認証設定の変更が必要です。サイトに公開する連絡先は
        <a href="/admin/site">サイト設定</a>で変更できます。
      </p>
      <AccessKeySection
        row={accessKey}
        issued={issued}
        fresh={await freshSignIn(c)}
        providers={configured.filter(linked)}
      />
      <section class="catalog">
        <h2 class="catalog__title">すべての端末からログアウト</h2>
        <p class="catalog__note">
          この端末も含めて、ログインしている端末をすべてログアウトし、Claude
          の鍵も止めます。端末を失くした・共用の端末でログアウトし忘れたときに使います。
        </p>
        <form method="post" action="/admin/account/logout-all">
          <button class="btn btn--danger" type="submit">
            すべての端末からログアウト
          </button>
        </form>
      </section>
    </AdminLayout>,
  )
}

accountRoutes.get('/account', (c) => accountPage(c))

// 鍵はこの応答にだけ出す（303 で送ると、鍵を URL かどこかに置いて渡すことになる）
accountRoutes.post('/account/key', async (c) => {
  if (!(await freshSignIn(c))) return c.redirect('/admin/account#access-key', 303)
  return accountPage(c, await createAccessKey(db(c), c.get('user').id))
})

accountRoutes.post('/account/key/stop', async (c) => {
  await destroyAccessKey(db(c), c.get('user').id)
  return c.redirect('/admin/account?key=stopped', 303)
})

accountRoutes.post('/account/logout-all', async (c) => {
  await destroyUserSessions(db(c), c.get('user').id)
  deleteCookie(c, sessionCookie(c.req.url), { path: '/', secure: isHttps(c) })
  return c.redirect('/admin/login?out=all', 303)
})
