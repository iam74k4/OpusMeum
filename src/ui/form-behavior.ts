/*
  管理画面のフォームの補助（部品の切り替え・字数・一覧をさがす・公開のスイッチ）。admin-behavior.ts が、管理画面の
  補助の頭で1度だけ動かす。**どれも上に乗せる補助で、動かなくてもフォームは今までどおり使える**
  （切り替えとさがす欄は初め hidden。動いてから出す）。

  - 部品の切り替え（AdminForm.tsx の FormParts / FormPart）: 選んだ部品だけを出す（タブ。矢印と
    Home / End でも移る）。部品の中の畳んだ欄（FormDetails）は開いておき、頭（summary）は CSS が
    隠す（data-parted）。**隠した部品の欄も送られる**（hidden でも form の一部）。
    - 弾かれて描き直した画面は、直す欄のある部品から開く
    - ブラウザが送信を止めた欄（required）が隠れた部品に居たら、その部品へ替える——隠れたままだと、
      ブラウザは欄へ移れず、保存を押しても何も起きないように見える
  - 字数（AdminForm.tsx の LineCount の data-count）: 「32 字まで」を、打つたびに「12 / 32」へ。
    数えるのはサーバーと同じコードポイント
  - 一覧をさがす（data-filter）: 打った語（空白で区切って全部）を含む行だけを残す。全角と半角・
    大文字と小文字は区別しない。当てる字は行の data-search（行に出していない説明や技術も入る）で、
    無ければ行の字

  - 公開のスイッチ（AdminForm.tsx の PublishSwitch）: 一覧の行で押したら、画面を移らずに送り、返って
    きた一覧（303 の行き先）から変わった行と件数だけを写す——さがす欄に打った語と、見ている位置が残る。
    つまみは押した瞬間に動かす。続けて押したぶんは1つずつ順に送り、最後の返事で描き直す（途中の
    返事で描くと、まだ送っていない行が前の姿に戻る）。行の並びも返事に合わせる。関門で止まった（行き先が編集画面）・ログインが
    切れていたときは、その行き先へ移る。届かなかったら読み直して、本当の状態を出す

  返すのは、部品を外から扱う口（show: その要素が見えるように部品を選び、畳んだ欄を開く /
  now: いま選んでいる部品の手 / pick: 名前で選ぶ / picked: 選んだときに呼ぶもの。置くのは
  admin-behavior.ts で、横の完成形をその部品の出る所へ動かす）と、一覧の行の変更を送る口（send。
  並べ替えの order-behavior.ts も同じ列に並ぶ——別々に送ると、追い越した返事が前の姿を描く）。

  ユーザーの入力をコードへ埋め込まない。CSP は ADMIN_BEHAVIOR 全文の SHA-256 だけを許すので、
  ここを変えたら ADMIN_CSP も直す（test/headers.test.ts が突き合わせる）
*/
export const FORM_INIT = `(document) => {
  const sets = new Map()
  const api = {}
  document.querySelectorAll('[data-parts]').forEach((list) => {
    const form = list.closest('form')
    const tabs = [...list.querySelectorAll('[data-tab]')]
    const panel = (tab) => document.getElementById('part-' + tab.dataset.tab)
    if (!form || tabs.length < 2 || !tabs.every(panel)) return
    let now = tabs[0]
    const holding = (node) => tabs.find((tab) => panel(tab).contains(node))
    const pick = (tab, by) => {
      now = tab
      tabs.forEach((one) => {
        const on = one === tab
        one.setAttribute('aria-selected', String(on))
        one.tabIndex = on ? 0 : -1
        panel(one).hidden = !on
      })
      if (by === 'key') tab.focus()
      api.picked?.(form)
    }
    tabs.forEach((tab, index) => {
      const part = panel(tab)
      part.setAttribute('role', 'tabpanel')
      part.setAttribute('aria-labelledby', tab.id)
      part.querySelectorAll(':scope > details').forEach((details) => {
        details.open = true
      })
      tab.addEventListener('click', () => pick(tab))
      tab.addEventListener('keydown', (event) => {
        const to = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key]
        if (to === undefined) return
        event.preventDefault()
        pick(tabs[(to + tabs.length) % tabs.length], 'key')
      })
    })
    form.dataset.parted = ''
    list.hidden = false
    const bad = form.querySelector('[aria-invalid="true"], .field__error:not(:empty)')
    pick((bad && holding(bad)) || tabs[0])
    form.addEventListener('invalid', (event) => {
      const tab = holding(event.target)
      if (tab) pick(tab)
    }, true)
    sets.set(form, { tabs, pick, holding, now: () => now })
  })
  document.querySelectorAll('[data-count]').forEach((out) => {
    const field = out.closest('.line')?.querySelector('input, textarea')
    const max = Number(out.dataset.count)
    if (!field || !max) return
    const show = () => {
      const size = [...field.value].length
      out.textContent = size + ' / ' + max
      out.classList.toggle('field__count--over', size > max)
    }
    field.addEventListener('input', show)
    show()
  })
  document.querySelectorAll('[data-filter]').forEach((box) => {
    const input = box.querySelector('input')
    const none = box.querySelector('[data-filter-none]')
    const rows = [...document.querySelectorAll(box.dataset.filter)]
    if (!input || !rows.length) return
    const fold = (text) => text.normalize('NFKC').toLowerCase()
    input.addEventListener('input', () => {
      const words = fold(input.value).split(/\\s+/).filter(Boolean)
      let shown = 0
      rows.forEach((row) => {
        const text = fold(row.dataset.search || row.textContent)
        row.hidden = !words.every((word) => text.includes(word))
        if (!row.hidden) shown += 1
      })
      if (none) none.hidden = shown > 0
    })
    box.hidden = false
  })
  let queue = Promise.resolve()
  let waiting = 0
  let page = null
  let leave = null
  const send = (action, body, id, done) => {
    waiting += 1
    queue = queue.then(async () => {
      try {
        const response = await fetch(action, { method: 'POST', body })
        if (!response.ok) throw response
        page = new DOMParser().parseFromString(await response.text(), 'text/html')
        if (page.getElementById(id)) done?.()
        else leave = () => location.assign(response.url)
      } catch {
        leave = () => location.reload()
      }
      waiting -= 1
      if (waiting) return
      if (leave) return leave()
      const held = document.activeElement?.closest('.row__publish, .row__grip')
      const back = held && [held.closest('.row').id, held.matches('.row__grip') ? '.row__grip' : '.row__publish button']
      const copy = (old, fresh) => {
        if (old && fresh && old.innerHTML !== fresh.innerHTML) old.replaceChildren(...fresh.childNodes)
      }
      for (const name of ['.crumbs', '.form-note']) copy(document.querySelector(name), page.querySelector(name))
      page.querySelectorAll('.row[id]').forEach((fresh) => {
        const row = document.getElementById(fresh.id)
        if (row && fresh.dataset.search) row.dataset.search = fresh.dataset.search
        copy(row, fresh)
      })
      const rows = [...page.querySelectorAll('.row[id]')].map((fresh) => document.getElementById(fresh.id)).filter(Boolean)
      if (rows.some((row, index) => row.parentElement.children[index] !== row)) rows[0].parentElement.append(...rows)
      if (back) document.getElementById(back[0])?.querySelector(back[1])?.focus({ preventScroll: true })
    })
  }
  document.addEventListener('submit', (event) => {
    const form = event.target.closest('.row__publish')
    if (!form) return
    event.preventDefault()
    const action = form.action
    const body = new URLSearchParams(new FormData(form))
    const field = form.elements.published
    form.querySelector('button').setAttribute('aria-checked', String(field.value === '1'))
    field.value = field.value ? '' : '1'
    send(action, body, form.closest('.row').id)
  })
  return Object.assign(api, {
    send,
    show: (node) => {
      const set = sets.get(node.closest('form'))
      const tab = set?.holding(node)
      if (tab) set.pick(tab)
      for (let details = node.closest('details'); details; details = details.parentElement?.closest('details')) details.open = true
    },
    now: (form) => sets.get(form)?.now() ?? null,
    pick: (form, id) => {
      const set = sets.get(form)
      const tab = set?.tabs.find((one) => one.dataset.tab === id)
      if (tab) set.pick(tab)
    },
  })
}`
