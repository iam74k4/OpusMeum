import { Hono } from 'hono'
import { EDIT_CONFLICT, isEditConflict, settingsVersion } from '../../db/edit'
import { loadSiteSettings, saveSiteSettings } from '../../db/queries'
import type { AppEnv } from '../../env'
import { str } from '../../lib/format'
import {
  LINK_FIELD_KEYS,
  LINK_FIELDS,
  type LinkField,
  linkShown,
  linkUrl,
  SITE_SETTING_KEYS,
  SITE_SETTING_LIMITS,
  type SiteSettings,
  siteSettingsErrors,
} from '../../site'
import {
  AvailabilityLine,
  FormActions,
  FormSection,
  FormVersion,
  LineArea,
  LineField,
  LineSelect,
} from '../../ui/AdminForm'
import { AdminLayout } from '../../ui/AdminLayout'
import { DiscordIcon, GithubIcon, InstagramIcon, MailIcon, XIcon } from '../../ui/icons'
import { db } from './request'

export const siteSettingsRoutes = new Hono<AppEnv>()

/*
  サイト設定のフォームを読む（保存とプレビューの2か所が読む）。欄の名前は設定の鍵のままで、行き先の
  欄だけはユーザー名でも URL でも受け取り、ここで URL にそろえる（src/site.ts の linkUrl）
*/
export function readSiteForm(form: FormData): {
  site: SiteSettings
  errors: Record<string, string> | null
} {
  const site = Object.fromEntries(
    SITE_SETTING_KEYS.map((key) => [key, str(form.get(key))]),
  ) as SiteSettings
  for (const key of LINK_FIELD_KEYS) site[key] = linkUrl(key, site[key])
  return { site, errors: siteSettingsErrors(site) }
}

const FORM_ID = 'site-form'
// 完成形で見る画面。サイト設定の欄が出るのはこの2つ（行き先は足元にも出るので、どちらでも見える）
const VIEWS = [
  { value: 'hero', label: 'トップ' },
  { value: 'contact', label: 'Contact' },
] as const

/*
  行き先の1行。欄に出すのは、前置き（github.com/）の後ろのユーザー名だけ。前置きに収まらない URL を
  書いてあるときは URL のまま見せ、前置きを出さない
*/
const linkLine = (site: SiteSettings, name: LinkField) => {
  const value = linkShown(name, site[name])
  return {
    name,
    value,
    prefix: value.includes('://') ? undefined : LINK_FIELDS[name].host || undefined,
    inputmode: 'url' as const,
    maxlength: SITE_SETTING_LIMITS[name],
  }
}

const SiteSettingsPage = (props: {
  account: string
  site: SiteSettings
  version: string
  flash?: string | null
  errors?: Record<string, string> | null
}) => (
  <AdminLayout
    title="サイト設定"
    active="site"
    account={props.account}
    flash={props.flash}
    errors={props.errors}
    latestHref="/admin/site"
    live
    views={{ form: FORM_ID, options: VIEWS }}
  >
    <div class="admin-head">
      <h1>サイト設定</h1>
    </div>
    <form method="post" action="/admin/site" class="form form--lines" id={FORM_ID}>
      <FormVersion value={props.version} />
      {/* 完成形の画面を選ぶ手は完成形の頭にある。JavaScript が無いと完成形が出ないので、欄で選ぶ */}
      <noscript>
        <LineSelect label="プレビューする画面" name="previewScreen" value="hero" options={VIEWS} />
      </noscript>
      {/*
        節は公開ページの画面ごとに上から並べる。部品の切り替え（FormParts）に分けていたころは、欄が
        13 しかないのに、受付を直してメールを直すのに画面を行き来していた
      */}
      <FormSection title="トップ" preview="hero">
        <LineArea
          rows={3}
          label="大見出し"
          name="heroRoles"
          value={props.site.heroRoles}
          placeholder={'System Engineer\nWeb Developer'}
          hint="1行に1つ、4つまで"
          maxlength={SITE_SETTING_LIMITS.heroRoles}
          error={props.errors?.heroRoles}
        />
        <LineArea
          rows={2}
          label="紹介文"
          name="heroLead"
          value={props.site.heroLead}
          placeholder="空なら出しません"
          maxlength={SITE_SETTING_LIMITS.heroLead}
          count
          error={props.errors?.heroLead}
        />
      </FormSection>
      <FormSection title="Contact" preview="contact">
        <LineArea
          rows={2}
          label="案内文"
          name="contactLead"
          value={props.site.contactLead}
          required
          maxlength={SITE_SETTING_LIMITS.contactLead}
          count
          error={props.errors?.contactLead}
        />
        <AvailabilityLine value={props.site.availability} error={props.errors?.availability} />
        <LineField
          label="返信の目安"
          name="availabilityReply"
          value={props.site.availabilityReply}
          placeholder="例: 2日以内"
          maxlength={SITE_SETTING_LIMITS.availabilityReply}
          error={props.errors?.availabilityReply}
        />
        <LineField
          label="連絡のつく時間"
          name="availabilityHours"
          value={props.site.availabilityHours}
          placeholder="例: 平日の夜と土日"
          maxlength={SITE_SETTING_LIMITS.availabilityHours}
          error={props.errors?.availabilityHours}
        />
        <LineField
          label="進め方"
          name="availabilityFormat"
          value={props.site.availabilityFormat}
          placeholder="例: オンライン"
          maxlength={SITE_SETTING_LIMITS.availabilityFormat}
          error={props.errors?.availabilityFormat}
        />
      </FormSection>
      <FormSection title="リンク" preview="contact">
        <LineField
          label="メール"
          name="email"
          Icon={MailIcon}
          type="email"
          inputmode="email"
          value={props.site.email}
          maxlength={SITE_SETTING_LIMITS.email}
          error={props.errors?.email}
        />
        <LineField
          label="GitHub"
          Icon={GithubIcon}
          {...linkLine(props.site, 'github')}
          error={props.errors?.github}
        />
        <LineField
          label="Instagram"
          Icon={InstagramIcon}
          {...linkLine(props.site, 'instagram')}
          error={props.errors?.instagram}
        />
        <LineField label="X" Icon={XIcon} {...linkLine(props.site, 'x')} error={props.errors?.x} />
        <LineField
          label="Discord"
          name="discord"
          Icon={DiscordIcon}
          inputmode="url"
          value={props.site.discord}
          placeholder="ユーザー名"
          maxlength={SITE_SETTING_LIMITS.discord}
          error={props.errors?.discord}
        />
        <LineField
          label="開く先"
          sub
          {...linkLine(props.site, 'discordUrl')}
          placeholder="discord.com/users/… か招待リンク"
          error={props.errors?.discordUrl}
        />
      </FormSection>
      <FormActions previewAction="/admin/preview/site" />
    </form>
    {/*
      たまにしか開かない画面への入口。目次には並べない（目次は毎回使う3つだけ）。アカウントは
      左の柱の底にもあるが、そちらは自分の名前だけで、鍵を作りに来た人には行き先が分からない
    */}
    <nav class="more-links" aria-label="そのほかの設定">
      <a href="/admin/visits">アクセス →</a>
      <a href="/admin/media">画像と容量 →</a>
      <a href="/admin/account">アカウントと Claude の鍵 →</a>
    </nav>
  </AdminLayout>
)

siteSettingsRoutes.get('/site', async (c) =>
  c.html(
    <SiteSettingsPage
      account={c.get('account')}
      version={await settingsVersion(db(c), 'site.')}
      site={await loadSiteSettings(db(c))}
      flash={c.req.query('saved') ? '保存しました' : null}
    />,
  ),
)

siteSettingsRoutes.post('/site', async (c) => {
  const form = await c.req.formData()
  const { site, errors } = readSiteForm(form)
  const version = String(form.get('_version') ?? '')
  const back = (errors: Record<string, string>, status: 400 | 409) =>
    c.html(
      <SiteSettingsPage account={c.get('account')} site={site} version={version} errors={errors} />,
      status,
    )
  if (version !== (await settingsVersion(db(c), 'site.')))
    return back({ _version: EDIT_CONFLICT }, 409)
  if (errors) return back(errors, 400)
  try {
    await saveSiteSettings(db(c), site, version)
  } catch (error) {
    if (isEditConflict(error)) return back({ _version: EDIT_CONFLICT }, 409)
    throw error
  }
  return c.redirect('/admin/site?saved=1', 303)
})
