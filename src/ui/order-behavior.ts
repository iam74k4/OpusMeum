/*
  作品の一覧の並べ替え（src/routes/admin/items.tsx）。管理画面の補助（admin-behavior.ts）が1度だけ呼ぶ。
  動かなくても、順は編集画面の「並び順」の数で変えられる。

  - 動かし方は3つ。指は行を長押ししてから、マウスは行をつかんでそのまま、キーボードはつかむ所
    （.row__grip）を選んで ↑↓
  - 動かせるのは同じ年（data-year）の行のあいだだけ。並びは年が先に効く（src/db/queries.ts の
    itemOrder）ので、年をまたいで置いても、読み直すと元の年の所へ戻る
  - 持っているあいだは行を組み直さず、見た目だけ（transform）をずらす。指の下の行を DOM の中で
    動かすと、その指の続きが届かなくなるブラウザがある。離したときに1度だけ組み直す
  - 送るのは「どの作品を、どの作品の前へ」。全部の順を送ると、ほかの画面で変えたばかりの順を、この
    画面の古い順で上書きする。送る列は公開のスイッチと同じ1本（form-behavior.ts の send）
  - 指の長押しは、リンクの吹き出し・字の選択・リンクを引きずる動きとぶつかるので、どれも止める。
    スクロールを止めるのは持ち上げたあとだけ（長押しの前に動いた指は、ふつうのスクロール）。離した直後の
    クリックも受けない（quiet）——つかんだのが名前だと、置いたとたんに編集画面へ移る

  ユーザーの入力をコードへ埋め込まない（言うのは順番の数だけ）
*/
export const ORDER_INIT = `(document, send) => {
  const list = document.querySelector('[data-reorder]')
  const note = document.querySelector('[data-reorder-note]')
  if (!list || !note) return
  const peers = (row) => [...list.children].filter((one) => !one.hidden && one.dataset.year === row.dataset.year)
  let press = null
  let held = null
  let quiet = 0

  const save = (row) => {
    const next = row.nextElementSibling
    const body = new URLSearchParams({
      id: row.id.split('-').pop(),
      before: next?.dataset.year === row.dataset.year ? next.id.split('-').pop() : '',
    })
    send(list.dataset.reorder, body, row.id, () => {
      note.textContent = [...list.children].indexOf(row) + 1 + ' 番目に移して保存しました'
    })
  }
  const put = (row, rows, to) => {
    const from = rows.indexOf(row)
    if (to === from || !rows[to]) return false
    rows[to][to < from ? 'before' : 'after'](row)
    save(row)
    return true
  }

  const place = () => {
    const { row, rows, boxes, from } = held
    const box = boxes[from]
    const last = boxes[boxes.length - 1]
    const moved = Math.min(last.bottom - box.bottom, Math.max(boxes[0].top - box.top, held.y + scrollY - held.start))
    let to = from
    rows.forEach((one, index) => {
      if (one === row) return
      const middle = (boxes[index].top + boxes[index].bottom) / 2
      const up = index > from && box.bottom + moved > middle
      const down = index < from && box.top + moved < middle
      if (up) to += 1
      if (down) to -= 1
      one.style.transform = up || down ? 'translateY(' + (up ? -1 : 1) * (box.bottom - box.top) + 'px)' : ''
    })
    row.style.transform = 'translateY(' + moved + 'px)'
    held.to = to
  }
  const roll = () => {
    if (!held) return
    const top = list.closest('main').getBoundingClientRect().top + scrollY + 40
    const over = held.y < top ? held.y - top : Math.max(0, held.y - innerHeight + 64)
    if (over) {
      scrollBy({ top: Math.max(-12, Math.min(12, over / 4)), behavior: 'instant' })
      place()
    }
    requestAnimationFrame(roll)
  }
  const lift = () => {
    const { row, y, id } = press
    clearTimeout(press.timer)
    press = null
    const rows = peers(row)
    if (rows.length < 2) return
    const boxes = rows.map((one) => {
      const { top, bottom } = one.getBoundingClientRect()
      return { top: top + scrollY, bottom: bottom + scrollY }
    })
    held = { row, rows, boxes, from: rows.indexOf(row), y, start: y + scrollY, id }
    row.setPointerCapture(id)
    row.dataset.held = ''
    list.dataset.sorting = ''
    navigator.vibrate?.(10)
    place()
    requestAnimationFrame(roll)
  }
  const drop = (keep) => {
    clearTimeout(press?.timer)
    press = null
    if (!held) return
    const { row, rows, to } = held
    held = null
    quiet = performance.now() + 300
    const before = row.getBoundingClientRect().top
    delete list.dataset.sorting
    delete row.dataset.held
    rows.forEach((one) => {
      one.style.transform = ''
    })
    if (keep) put(row, rows, to)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const slide = before - row.getBoundingClientRect().top
    row.animate([{ transform: 'translateY(' + slide + 'px)' }, { transform: 'none' }], { duration: 160, easing: 'ease-out' })
  }

  list.addEventListener('pointerdown', (event) => {
    if (held || press || !event.isPrimary || event.button !== 0 || event.target.closest('.row__actions')) return
    const row = event.target.closest('.row')
    if (!row || peers(row).length < 2) return
    const touch = event.pointerType !== 'mouse'
    press = { row, x: event.clientX, y: event.clientY, id: event.pointerId, touch }
    if (touch) press.timer = setTimeout(lift, 400)
  })
  document.addEventListener('pointermove', (event) => {
    if (held?.id === event.pointerId) {
      held.y = event.clientY
      place()
    } else if (press?.id === event.pointerId) {
      const far = Math.hypot(event.clientX - press.x, event.clientY - press.y)
      if (press.touch) far > 10 && drop()
      else if (far > 4) lift()
    }
  })
  document.addEventListener('pointerup', (event) => {
    if ((held ?? press)?.id === event.pointerId) drop(true)
  })
  document.addEventListener('pointercancel', (event) => {
    if ((held ?? press)?.id === event.pointerId) drop()
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') drop()
  })
  list.addEventListener('touchmove', (event) => {
    if (held) event.preventDefault()
  }, { passive: false })
  list.addEventListener('contextmenu', (event) => {
    if (held || press?.touch) event.preventDefault()
  })
  list.addEventListener('dragstart', (event) => event.preventDefault())
  list.addEventListener('click', (event) => {
    if (!held && performance.now() > quiet) return
    event.preventDefault()
    event.stopPropagation()
  }, true)
  list.addEventListener('keydown', (event) => {
    const grip = event.target.closest('.row__grip')
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key]
    if (!grip || !step || held) return
    event.preventDefault()
    const row = grip.closest('.row')
    const rows = peers(row)
    if (put(row, rows, rows.indexOf(row) + step)) grip.focus()
  })
  list.dataset.movable = ''
  note.hidden = false
}`
