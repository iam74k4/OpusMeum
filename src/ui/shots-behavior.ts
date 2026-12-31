/*
  画像を扱う行（AdminImages.tsx）を動かす。管理画面の補助（admin-behavior.ts）が1度だけ呼ぶ。

  - 替える（[data-swap]）: 選んだ絵をその場で行の見本（[data-figure]）に出す。選び直しをやめたら
    （ファイルが空に戻ったら）前の絵に戻す。替えた画像は、外す印より強い（保存の側と同じ）
  - 並び（[data-shots]）: ↑↓ で行を動かし、行の順どおりに並び順の欄（[data-order]）へ 10 刻みで書く。
    番号（[data-no]）と、行の欄と手の読み上げの名前も書き直す。1枚目は動かない画像だけなので、動画を先頭へ
    送る手は押せなくする（保存の側 item-images.ts も、動画が先に来たら前の画像を先頭へ出す）
  - 足す（[data-pick]）: まとめて選んだファイルを1つずつ、足す行の型（[data-blank]）を写した行に入れる。
    大きすぎるもの・受け取らない種類は、その場で名前を挙げて断る

  書き換えたら input を1度投げる。未保存の表示と横の完成形（admin-behavior.ts）がそれで動く。
  型の行は、補助が動いたら隠して送らない（disabled）。DataTransfer の無いブラウザでは、型の行を
  そのまま使う（1枚ずつ足せる）。

  ユーザーの入力をコードへ埋め込まない（ファイル名は textContent で出す）
*/
export const SHOTS_INIT = `(document) => {
  document.body.dataset.swaps = ''
  const figureOf = (input) => input.closest('[data-shot], [data-picture]')?.querySelector('[data-figure]')
  const before = new WeakMap()
  const show = (input) => {
    const figure = figureOf(input)
    if (!figure) return
    if (!before.has(figure)) before.set(figure, [...figure.childNodes])
    figure.querySelectorAll('[src^="blob:"]').forEach((image) => URL.revokeObjectURL(image.src))
    const file = input.files[0]
    const row = input.closest('[data-shot]')
    if (!file) {
      figure.replaceChildren(...before.get(figure))
      row?.toggleAttribute('data-video', Boolean(figure.querySelector('video')))
      return
    }
    const video = file.type.startsWith('video/')
    let made
    if (video) {
      made = document.createElement('span')
      made.className = 'image-row__clip'
      made.textContent = '動画'
    } else {
      made = document.createElement('img')
      made.alt = ''
      made.src = URL.createObjectURL(file)
    }
    figure.replaceChildren(made)
    row?.toggleAttribute('data-video', video)
    const drop = input.closest('[data-shot], [data-picture]').querySelector('[data-drop]')
    if (drop) drop.checked = false
  }
  const box = document.querySelector('[data-shots]')
  const list = box?.querySelector('[data-rows]')
  const blank = list?.querySelector('[data-blank]')
  const rows = () => [...list.children].filter((row) => row !== blank)
  const dropped = (row) => Boolean(row.querySelector('[data-drop]')?.checked)
  const video = (row) => Boolean(row?.hasAttribute('data-video'))
  const settle = () => {
    let kept = rows().filter((row) => !dropped(row))
    const lead = kept.find((row) => !video(row))
    if (lead && lead !== kept[0]) kept[0].before(lead)
    kept = rows().filter((row) => !dropped(row))
    rows().forEach((row, index) => {
      row.querySelector('[data-order]').value = String((index + 1) * 10)
      const at = kept.indexOf(row)
      const [up, down] = row.querySelectorAll('[data-step]')
      row.querySelector('[data-no]').textContent = at < 0 ? '保存すると外れます' : at === 0 && !video(row) ? box.dataset.lead : String(at + 1) + (video(row) ? ' · 動画' : '')
      up.disabled = at < 1 || (at === 1 && video(row))
      down.disabled = at < 0 || at === kept.length - 1 || (at === 0 && video(kept[1]))
      const name = at < 0 ? 'この画像' : (at + 1) + ' 枚目'
      const say = (selector, does) => row.querySelector(selector)?.setAttribute('aria-label', name + does)
      up.setAttribute('aria-label', name + 'を前へ')
      down.setAttribute('aria-label', name + 'を後ろへ')
      say('[data-alt]', 'の説明')
      say('[data-swap]', 'を替える')
      say('[data-drop], [data-cut]', 'を外す')
    })
    return kept
  }
  const tell = () => box.dispatchEvent(new Event('input', { bubbles: true }))
  document.addEventListener('change', (event) => {
    if (event.target.matches('[data-swap]')) show(event.target)
    if (box?.contains(event.target)) settle()
  })
  if (!box) return
  box.dataset.ready = ''
  box.addEventListener('click', (event) => {
    const step = event.target.closest('[data-step]')
    const cut = event.target.closest('[data-cut]')
    const row = event.target.closest('[data-shot]')
    if (step) {
      const kept = rows().filter((one) => !dropped(one))
      const other = kept[kept.indexOf(row) + Number(step.dataset.step)]
      if (!other) return
      if (step.dataset.step === '1') other.after(row)
      else other.before(row)
      settle()
      const still = step.disabled ? [...row.querySelectorAll('[data-step]')].find((one) => !one.disabled) : step
      still?.focus({ preventScroll: true })
      tell()
    }
    if (cut) {
      const next = row.nextElementSibling !== blank && row.nextElementSibling || row.previousElementSibling
      row.remove()
      settle()
      ;(next?.querySelector('[data-alt]') ?? box.querySelector('[data-pick]'))?.focus()
      tell()
    }
  })
  const ready = (row) => row.querySelectorAll('[data-step], [data-cut]').forEach((button) => {
    button.hidden = false
  })
  rows().forEach(ready)
  settle()
  const pick = box.querySelector('[data-pick]')
  if (!window.DataTransfer) return
  box.querySelector('[data-add]').hidden = false
  const model = blank.cloneNode(true)
  blank.hidden = true
  blank.querySelectorAll('input, textarea').forEach((field) => {
    field.disabled = true
  })
  const kinds = pick.accept.split(',')
  const size = (bytes) => (bytes / 1000000).toFixed(1) + 'MB'
  pick.addEventListener('change', (event) => {
    event.stopPropagation()
    const refused = []
    let first = null
    for (const file of pick.files) {
      const limit = Number(file.type === 'image/gif' ? pick.dataset.gifMax : file.type.startsWith('video/') ? pick.dataset.videoMax : pick.dataset.imageMax)
      if (!kinds.includes(file.type)) refused.push(file.name + ' は受け取れない種類です')
      else if (file.size > limit) refused.push(file.name + ' は ' + size(file.size) + ' あります（' + size(limit) + ' まで）')
      else if (rows().filter((row) => !dropped(row)).length >= Number(box.dataset.max)) refused.push(file.name + ' は足せません（' + box.dataset.max + ' 枚まで）')
      else {
        const row = model.cloneNode(true)
        row.removeAttribute('data-blank')
        const input = row.querySelector('[data-swap]')
        const transfer = new DataTransfer()
        transfer.items.add(file)
        input.files = transfer.files
        row.querySelector('.swap__text').textContent = '替える'
        list.insertBefore(row, blank)
        ready(row)
        show(input)
        first ??= row
      }
    }
    pick.value = ''
    box.querySelector('[data-refused]').textContent = refused.join('。')
    settle()
    first?.querySelector('[data-alt]').focus()
    if (first) tell()
  })
}`
