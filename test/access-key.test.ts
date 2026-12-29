import { env, SELF } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import * as schema from '../src/db/schema'
import {
  createAccessKey,
  createSession,
  FRESH_SIGN_IN_MS,
  HOST_SESSION_COOKIE,
  sessionKey,
} from '../src/lib/auth'
import { SITE_VERSION_KEY } from '../src/lib/page-cache'
import { db, ensureOwner, form, resetDb, seedMember, signIn, withCookie } from './helpers'

/*
  Claude に運用を任せる鍵（src/db/schema.ts の access_keys）。管理画面へ入る2つ目の口なので、
  通るものと同じだけ、通らないものを見る。
*/
const withKey =
  (key: string) =>
  (path: string, init: RequestInit = {}) =>
    SELF.fetch(`https://opusmeum.test${path}`, {
      ...init,
      redirect: 'manual',
      headers: { ...init.headers, authorization: `Bearer ${key}` },
    })

const keyRows = () => db().select().from(schema.accessKeys)
const issue = async () => createAccessKey(db(), (await ensureOwner()).id)

beforeEach(resetDb)

describe('鍵を作る', () => {
  it('ログインしたばかりの人が作れる。鍵はその応答にだけ出し、D1 にはハッシュだけを置く', async () => {
    const signed = await signIn()
    expect(await (await signed('/admin/account')).text()).toContain('action="/admin/account/key"')

    const response = await signed('/admin/account/key', { method: 'POST' })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const key = (await response.text()).match(/opusmeum_[0-9a-f]{64}/)?.[0] ?? ''
    const rows = await keyRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.keyHash).toBe(await sessionKey(key))
    expect(JSON.stringify(rows)).not.toContain(key)
    expect((await withKey(key)('/admin/items')).status).toBe(200)

    const later = await (await signed('/admin/account')).text()
    expect(later).not.toContain(key)
    expect(later).toContain('action="/admin/account/key/stop"')
  })

  it('ログインから10分を過ぎたセッションでは作れない。ログインし直すリンクを出す', async () => {
    const signed = await signIn()
    await db()
      .update(schema.sessions)
      .set({ createdAt: new Date(Date.now() - FRESH_SIGN_IN_MS - 1000).toISOString() })
    const response = await signed('/admin/account/key', { method: 'POST' })
    expect(response.status).toBe(303)
    expect(await keyRows()).toHaveLength(0)
    const html = await (await signed('/admin/account')).text()
    expect(html).not.toContain('action="/admin/account/key"')
    expect(html).toContain('/admin/auth/github/start?next=/admin/account')
  })

  it('1人に1本。作り直すと前の鍵は使えない', async () => {
    const before = await issue()
    const after = await issue()
    expect(await keyRows()).toHaveLength(1)
    expect((await withKey(before)('/admin/items')).status).toBe(401)
    expect((await withKey(after)('/admin/items')).status).toBe(200)
  })
})

describe('鍵で入る', () => {
  it('クッキー無しで読めて、保存もでき、公開ページの写しの版が上がる。クッキーは渡さない', async () => {
    const member = await seedMember({ published: 0 })
    const byKey = withKey(await issue())
    const page = await byKey('/admin/items')
    expect(page.status).toBe(200)
    expect(page.headers.get('set-cookie')).toBeNull()
    expect(await page.text()).toContain('Claude の鍵</a>')

    const version = await env.MEDIA.get(SITE_VERSION_KEY)
    const saved = await byKey(`/admin/members/${member.id}/publish`, {
      method: 'POST',
      body: form({ published: '1' }),
    })
    expect(saved.status).toBe(303)
    expect((await db().select().from(schema.members))[0]?.published).toBe(1)
    expect(await env.MEDIA.get(SITE_VERSION_KEY)).not.toBe(version)
    expect((await keyRows())[0]?.lastUsedAt).not.toBeNull()
    expect(await db().select().from(schema.sessions)).toHaveLength(0)
  })

  it('アカウントの画面は開けない。鍵を延ばすことも、持ち主を追い出すこともできない', async () => {
    const byKey = withKey(await issue())
    const owner = await ensureOwner()
    await createSession(db(), owner.id)
    const before = await keyRows()
    expect((await byKey('/admin/account')).status).toBe(403)
    for (const path of ['key', 'key/stop', 'logout-all']) {
      const response = await byKey(`/admin/account/${path}`, { method: 'POST' })
      expect(response.status, path).toBe(403)
    }
    const after = await keyRows()
    expect(after.map((row) => [row.keyHash, row.expiresAt])).toEqual(
      before.map((row) => [row.keyHash, row.expiresAt]),
    )
    expect(await db().select().from(schema.sessions)).toHaveLength(1)
  })

  it('違う鍵・形の合わない鍵・期限切れ・止めた鍵は 401。ログイン画面へは送らない', async () => {
    const key = await issue()
    for (const wrong of [`opusmeum_${'0'.repeat(64)}`, 'x', key.toUpperCase(), `${key}0`]) {
      const response = await withKey(wrong)('/admin/items')
      expect(response.status, wrong).toBe(401)
      expect(response.headers.get('www-authenticate')).toBe('Bearer')
    }
    // 読めない期限も切れたとして扱う（無期限で通さない）
    for (const expiresAt of [new Date(Date.now() - 1000).toISOString(), 'いつか']) {
      await db().update(schema.accessKeys).set({ expiresAt })
      expect((await withKey(key)('/admin/items')).status, expiresAt).toBe(401)
    }

    const again = await issue()
    const signed = await signIn()
    const stopped = await signed('/admin/account/key/stop', { method: 'POST' })
    expect(stopped.headers.get('location')).toBe('/admin/account?key=stopped')
    expect(await keyRows()).toHaveLength(0)
    expect((await withKey(again)('/admin/items')).status).toBe(401)
  })

  it('「すべての端末からログアウト」で鍵も止まる', async () => {
    const key = await issue()
    const signed = await signIn()
    await signed('/admin/account/logout-all', { method: 'POST' })
    expect(await keyRows()).toHaveLength(0)
    expect((await withKey(key)('/admin/items')).status).toBe(401)
  })

  it('別のサイトからの POST は、鍵があっても 403', async () => {
    const response = await withKey(await issue())('/admin/site', {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
      body: form({}),
    })
    expect(response.status).toBe(403)
  })

  it('member の鍵では入れない。クッキーが通るなら、鍵は見ない', async () => {
    const [member] = await db().insert(schema.users).values({ role: 'member' }).returning()
    const key = await createAccessKey(db(), member?.id ?? 0)
    expect((await withKey(key)('/admin/items')).status).toBe(403)

    const { token } = await createSession(db(), (await ensureOwner()).id)
    const both = await withCookie(`${HOST_SESSION_COOKIE}=${token}`)('/admin/account', {
      headers: { authorization: 'Bearer x' },
    })
    expect(both.status).toBe(200)
  })

  it('公開ページは鍵を見ない（管理画面の入口を出さず、訪問者と同じ応答）', async () => {
    const response = await withKey(await issue())('/')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control') ?? '').not.toContain('private')
    expect(await response.text()).not.toContain('href="/admin')
  })
})
