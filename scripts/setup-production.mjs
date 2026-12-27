// GitHub の外部設定を再現する。既定は設定内容の表示だけ。--apply で実際に設定する。
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const repository = 'iam74k4/Web-OpusMeum'
const api = async (path, method = 'GET', body) => {
  const args = ['api', `repos/${repository}/${path}`, '-X', method]
  if (body) args.push('--input', '-')
  // execFile は stdin を渡せないため、body がある要求だけ spawn で送る。
  if (!body) return JSON.parse((await exec('gh', args)).stdout)
  const { spawn } = await import('node:child_process')
  return new Promise((resolve, reject) => {
    const child = spawn('gh', args, { stdio: ['pipe', 'pipe', 'pipe'] })
    const out = [],
      err = []
    child.stdout.on('data', (chunk) => out.push(chunk))
    child.stderr.on('data', (chunk) => err.push(chunk))
    child.once('error', reject)
    child.once('close', (code) =>
      code === 0
        ? resolve(JSON.parse(Buffer.concat(out).toString()))
        : reject(new Error(Buffer.concat(err).toString())),
    )
    child.stdin.end(JSON.stringify(body))
  })
}
const environment = {
  wait_timer: 0,
  prevent_self_review: false,
  reviewers: [{ type: 'User', id: 118629892 }],
  deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
}
// 版のタグ（v*）は付け替えも削除も誰にも許さず、作るのは管理者（RepositoryRole の 5）だけにする。
// タグはどのブランチのコミットにも打てるので、production に v* を許す前に守っておく
const versionTags = { ref_name: { include: ['refs/tags/v*'], exclude: [] } }
const tagRulesets = [
  {
    name: '版のタグは動かさない',
    target: 'tag',
    enforcement: 'active',
    conditions: versionTags,
    rules: [{ type: 'update' }, { type: 'deletion' }, { type: 'non_fast_forward' }],
    bypass_actors: [],
  },
  {
    name: '版のタグは管理者だけが打つ',
    target: 'tag',
    enforcement: 'active',
    conditions: versionTags,
    rules: [{ type: 'creation' }],
    bypass_actors: [{ actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'always' }],
  },
]
const allowedTag = { name: 'v*', type: 'tag' }
const protection = {
  required_status_checks: { strict: true, contexts: ['check', 'fit'] },
  enforce_admins: true,
  required_pull_request_reviews: {
    dismiss_stale_reviews: true,
    require_code_owner_reviews: false,
    required_approving_review_count: 0,
  },
  restrictions: null,
  required_conversation_resolution: true,
  allow_force_pushes: false,
  allow_deletions: false,
}
if (!process.argv.includes('--apply')) {
  console.log(
    JSON.stringify(
      { repository, tagRulesets, production: environment, allowedTag, main: protection },
      null,
      2,
    ),
  )
  console.log(
    '適用: node scripts/setup-production.mjs --apply（GitHub の Administration / Environments の書き込み権限が必要）',
  )
} else {
  const rulesets = await api('rulesets')
  for (const ruleset of tagRulesets)
    if (!rulesets.some((one) => one.name === ruleset.name)) await api('rulesets', 'POST', ruleset)
  await api('environments/production', 'PUT', environment)
  const { branch_policies: policies } = await api(
    'environments/production/deployment-branch-policies',
  )
  const isAllowed = (policy) => policy.name === allowedTag.name && policy.type === allowedTag.type
  if (policies.some((policy) => !isAllowed(policy)))
    throw new Error(
      'production に v* のタグ以外の許可ルールがあります（前の設定の main など）。Settings → Environments → production で外してから、もう一度実行してください',
    )
  if (!policies.length)
    await api('environments/production/deployment-branch-policies', 'POST', allowedTag)
  await api('branches/main/protection', 'PUT', protection)
  const saved = await api('environments/production')
  const branch = await api('branches/main/protection')
  const savedRulesets = await api('rulesets')
  if (
    !tagRulesets.every((ruleset) =>
      savedRulesets.some((one) => one.name === ruleset.name && one.enforcement === 'active'),
    ) ||
    !saved.protection_rules.some((rule) => rule.type === 'required_reviewers') ||
    !branch.enforce_admins.enabled
  )
    throw new Error('設定の読み戻しが一致しません')
  console.log(
    '✓ 版のタグ: 付け替え / 削除を禁止・作成は管理者のみ。production: 本人の承認・版のタグのみ。main: PR・最新の check / fit・会話解決を必須化。強制 push / 削除を禁止',
  )
  console.log(
    'CLOUDFLARE_API_TOKEN は production の Environment secrets に設定してください（このスクリプトでは読み書きしません）',
  )
}
