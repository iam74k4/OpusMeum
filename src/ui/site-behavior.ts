import { GALLERY_INIT } from './gallery-behavior'
import { VIEWER_INIT } from './viewer-behavior'

/*
  公開ページの補助（1本）。文・作品・連絡先は HTML で出し、ここは操作を良くする
  （CLAUDE.md「JavaScript とリンク」）。作品のページのショーケース（gallery-behavior.ts）と、
  画像を画面いっぱいで見る枠（viewer-behavior.ts）、入口の作品・個人ページの図・Contact（この下）と、
  次の2つ。

  - さがす欄（components.tsx の Finder）: 打つたびに、語に当たらない行をその場で隠す。規則は
    サーバーと同じ（lib/format.ts の findWords / findHit。全角と半角・大文字と小文字を区別せず、
    空白で区切った語が全部入っていれば当たり）。語は URL（?q=）と絞り込みの手の行き先にも
    持たせる——読み込み直しても、区分を替えても、貼っても同じ一覧になる
  - 横の見本（components.tsx の Peek）: 行に重ねるか題に止まると、その作品の画像（無ければ
    大きな字）と題を横の枠に出す。動画を持つ作品は、0.4 秒とどまったら動画に替えて1回だけ流す（音なし。
    終わるか、一覧を離れるか、次の行へ移ると、止めて絵に戻す）。動きを減らす設定と、通信を節約する設定では
    動かさない。枠を出すかどうかは CSS が決める（広い枠でマウスのあるとき
    だけ）ので、見えていないあいだは絵を読みに行かず、絵の要素も作らない（src の無い img を
    ページに置かない）

  どのページにも同じ全文を置く（該当する部品が無ければ何もしない）。CSP は下の全文の
  SHA-256 だけを許す。ユーザーの入力をコードへ埋め込まない。プレビューでは実行しない。
*/
export const FIND_INIT = `(document) => {
  const list = document.querySelector('[data-listing]');
  if (!list) return;
  const view = document.defaultView;
  const rows = [...list.querySelectorAll('[data-find]')];
  const pane = list.querySelector('[data-peek-pane]');
  const shot = pane.querySelector('[data-peek-shot]');
  let image = null;
  const big = pane.querySelector('[data-peek-big]');
  const title = pane.querySelector('[data-peek-title]');
  const note = pane.querySelector('[data-peek-note]');
  let current = null;
  let filled = null;
  let clip = null;
  let wait = 0;
  const still = view.matchMedia('(prefers-reduced-motion: reduce)');
  const stop = () => {
    view.clearTimeout(wait);
    if (!clip) return;
    clip.pause();
    clip.remove();
    clip.removeAttribute('src');
    clip = null;
    note.textContent = current?.dataset.peekAlt || '';
  };
  const play = () => {
    stop();
    const row = current;
    const src = row?.dataset.peekClip;
    if (!src || still.matches || view.navigator.connection?.saveData || !pane.offsetWidth) return;
    wait = view.setTimeout(() => {
      const video = document.createElement('video');
      Object.assign(video, {muted: true, playsInline: true, src});
      video.addEventListener('playing', () => {
        if (clip !== video) return;
        video.dataset.playing = '';
        note.textContent = row.dataset.peekClipAlt || '';
      }, {once: true});
      video.addEventListener('ended', stop);
      clip = video;
      shot.append(video);
      video.play().catch(stop);
    }, 400);
  };
  const fill = () => {
    if (!current || filled === current || !pane.offsetWidth) return;
    filled = current;
    const src = current.dataset.peek;
    if (src && !image) {
      image = document.createElement('img');
      image.alt = '';
      image.decoding = 'async';
      shot.prepend(image);
    }
    if (image) image.hidden = !src;
    big.hidden = Boolean(src);
    if (src && image.getAttribute('src') !== src) image.src = src;
    big.textContent = current.dataset.peekText || '';
    title.textContent = current.querySelector('a').textContent;
    note.textContent = current.dataset.peekAlt || '';
  };
  const peek = row => {
    if (row === current) return;
    stop();
    if (current) delete current.dataset.peeked;
    current = row;
    list.toggleAttribute('data-peek', Boolean(row));
    if (!row) return;
    row.dataset.peeked = '';
    fill();
  };
  const first = () => { if (!current || current.hidden) peek(rows.find(row => !row.hidden) || null); };
  let playing = null;
  const over = event => {
    const row = event.target.closest('[data-find]');
    if (!row || row.hidden || (row === current && playing === row)) return;
    peek(row);
    playing = row;
    play();
  };
  list.addEventListener('mouseover', over);
  list.addEventListener('focusin', over);
  const leave = event => {
    if (list.contains(event.relatedTarget)) return;
    playing = null;
    stop();
  };
  list.addEventListener('mouseleave', leave);
  list.addEventListener('focusout', leave);
  view.addEventListener('resize', fill);
  first();

  const form = document.querySelector('[data-finder]');
  if (!form) return;
  const input = form.querySelector('input[type="search"]');
  const count = document.querySelector('[data-find-count]');
  const none = document.querySelector('[data-find-none]');
  const hands = [...document.querySelectorAll('[data-find-keep] a')];
  const fold = text => text.normalize('NFKC').toLowerCase();
  const texts = rows.map(row => fold(row.dataset.find));
  const two = value => String(value).padStart(2, '0');
  let timer;
  const keep = () => {
    const query = input.value.trim();
    const put = url => {
      if (query) url.searchParams.set('q', query);
      else url.searchParams.delete('q');
      return url;
    };
    try { view.history.replaceState(view.history.state, '', put(new URL(view.location.href))); } catch {}
    hands.forEach(hand => { hand.href = put(new URL(hand.href)).href; });
  };
  const apply = () => {
    const words = fold(input.value).split(/\\s+/).filter(Boolean);
    let shown = 0;
    rows.forEach((row, index) => {
      const hit = words.every(word => texts[index].includes(word));
      row.hidden = !hit;
      if (hit) shown += 1;
    });
    if (count) count.textContent = shown === rows.length ? two(shown) : two(shown) + ' / ' + two(rows.length);
    if (none) none.hidden = shown > 0;
    first();
    view.clearTimeout(timer);
    timer = view.setTimeout(keep, 300);
  };
  input.addEventListener('input', apply);
  form.addEventListener('submit', event => { event.preventDefault(); apply(); });
  view.addEventListener('pageshow', apply);
}`

/*
  入口の作品（components.tsx の Featured）。番号に重ねる・止まる・押すと、その作品に替える。
  絵は見えたときに読みに行くので（loading="lazy" と hidden）、番号に触れるまで先頭の1枚しか取らない
*/
const FEATURED_INIT = `root => {
  const hands = root.querySelector('[data-featured-hands]');
  if (!hands) return;
  const items = [...root.querySelectorAll('.featured__item')];
  const buttons = [...hands.querySelectorAll('button')];
  const select = index => {
    items.forEach((item, i) => { item.hidden = i !== index; });
    buttons.forEach((button, i) => { button.setAttribute('aria-pressed', String(i === index)); });
  };
  buttons.forEach((button, index) => ['mouseenter', 'focus', 'click'].forEach(type => button.addEventListener(type, () => select(index))));
  hands.hidden = false;
}`

/*
  個人ページの図（pictures.tsx）。画面に入ったら1回だけ動かし、押すともう一度動かす。動きそのものは
  app.css の [data-motion] が持ち、ここは始まりと終わりを決めるだけ。

  - 待つあいだ（wait）は始まりの姿で止めておき、4割見えたら動かす（play）。終わったら印を外すので、
    残るのはサーバーが描いた姿そのもの。並んだ図は少しずつずらす（一度に動くと、どれも見られない）
  - マスと客席は、何番目かを --at（0〜1）で渡す。数字は最初のマスと一緒に出て、マスが出るたびに
    数え上げる
  - 動きを減らす設定では何もしない。途中で設定が変わったら、動きが消えて終わりの姿になる
*/
const PICTURES_INIT = `root => {
  const view = root.defaultView;
  const pictures = [...root.querySelectorAll('.picture')];
  if (!view.IntersectionObserver || view.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const play = async picture => {
    picture.dataset.motion = 'play';
    await Promise.allSettled(picture.getAnimations({subtree: true}).map(one => one.finished));
    picture.querySelectorAll('.picture__amount').forEach(row => count(row));
    delete picture.dataset.motion;
  };
  const count = (row, shown) => {
    const cells = row.querySelector('.picture__grid').children;
    row.querySelector('.picture__count > span').textContent = shown || cells.length;
  };
  let next = 0;
  const seen = new view.IntersectionObserver(entries => entries.forEach(({isIntersecting, target}) => {
    if (!isIntersecting) return;
    seen.unobserve(target);
    const now = view.performance.now();
    next = Math.max(now, next + 350);
    view.setTimeout(play, next - now, target);
  }), {threshold: 0.4});
  pictures.forEach(picture => {
    picture.querySelectorAll('.picture__grid, .picture__audience').forEach(group => {
      [...group.children].forEach((one, index, all) => one.style.setProperty('--at', (index + 1) / all.length));
    });
    picture.querySelectorAll('.picture__amount').forEach(row => {
      row.querySelector('.picture__count').style.setProperty('--at', row.querySelector('i').style.getPropertyValue('--at'));
    });
    picture.addEventListener('animationstart', ({target}) => {
      if (target.localName === 'i') count(target.closest('.picture__amount'), [...target.parentNode.children].indexOf(target) + 1);
    });
    picture.addEventListener('click', () => { if (!picture.dataset.motion) play(picture); });
    picture.dataset.replay = '';
    picture.dataset.motion = 'wait';
    seen.observe(picture);
  });
}`

/*
  Contact の補助。写す手（data-copy。連絡先の表のアドレスと、書いた文面）と、相談のメール
  （data-draft。components.tsx の MailForm）。どちらも HTML では hidden で、ここが動くときだけ現れる。

  - 送るのは POST /contact（src/routes/public/contact.ts）。返ってきた文をそのまま出す。届いたら本文を
    空にして、欄ごと結果に替え（Write another で欄へ戻る）、フォーカスも結果へ移す。届かなければ
    書いた文を残し、Send のすぐ上に理由を、横に文面を写す手（data-copy）を出す。答えが返らないときは、
    届いたかどうかが分からないと言う（黙って送り直さない）
  - 書いた文・選んだ種類・返信先は、このタブのあいだだけ覚える（sessionStorage）——作品を見に行って
    戻っても消えない
  - 手がかりは本文の終わりに「いまの手順：」の行を足し、続きから打てるようにする。もう書いてある
    手がかりは押せなくする
*/
const CONTACT_INIT = `root => {
  const view = root.defaultView;
  const clipboard = view.navigator.clipboard;
  if (clipboard) root.querySelectorAll('[data-copy]').forEach(copy => {
    const text = copy.querySelector('[data-copy-text]');
    const label = text.textContent;
    let timer = 0;
    copy.hidden = Boolean(copy.closest('[data-draft]'));
    copy.addEventListener('click', async () => {
      try {
        await clipboard.writeText(copy.dataset.copy);
        text.textContent = 'Copied';
      } catch {
        text.textContent = 'Failed';
      }
      view.clearTimeout(timer);
      timer = view.setTimeout(() => { text.textContent = label; }, 2000);
    });
  });
  const draft = root.querySelector('[data-draft]');
  if (!draft) return;
  const to = draft.dataset.draft;
  const key = 'opusmeum:draft';
  const area = draft.querySelector('textarea');
  const topics = [...draft.querySelectorAll('[name=topic]')];
  const from = draft.querySelector('[name=email]');
  const cues = [...draft.querySelectorAll('[data-cue]')];
  const send = draft.querySelector('[data-draft-send]');
  const label = send.querySelector('[data-send-text]');
  const copy = draft.querySelector('[data-copy]');
  const count = draft.querySelector('[data-draft-count]');
  const help = draft.querySelector('[data-draft-help]');
  const fields = draft.querySelector('[data-draft-form]');
  const done = draft.querySelector('[data-draft-done]');
  let busy = false;
  const write = () => {
    const topic = topics.find(one => one.checked);
    const text = area.value.trim();
    copy.dataset.copy = 'To: ' + to + '\\nSubject: ' + topic.value + (text && '\\n\\n' + text);
    area.placeholder = topic.dataset.example;
    count.textContent = area.value.length;
    draft.querySelectorAll('[data-cues]').forEach(list => { list.hidden = list.dataset.cues !== topic.value; });
    const lines = area.value.split('\\n');
    cues.forEach(cue => { cue.disabled = lines.some(line => line.startsWith(cue.dataset.cue + '：')); });
    try { view.sessionStorage.setItem(key, JSON.stringify([topics.indexOf(topic), area.value, from.value])); } catch {}
  };
  cues.forEach(cue => cue.addEventListener('click', () => {
    const before = area.value.trimEnd();
    const next = before + (before && '\\n') + cue.dataset.cue + '：';
    if (next.length <= area.maxLength) area.value = next;
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
    write();
  }));
  draft.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    send.setAttribute('aria-disabled', 'true');
    label.textContent = 'Sending';
    help.textContent = '';
    copy.hidden = true;
    let sent = false;
    let answer = '届いたかどうかを確かめられませんでした。通信を確かめて、返事が無ければ、もう一度お送りください。';
    try {
      const response = await view.fetch(draft.action, {
        method: 'POST',
        body: new view.URLSearchParams(new view.FormData(draft)),
        signal: view.AbortSignal.timeout(20000),
      });
      sent = response.ok;
      if (/^text\\/plain/.test(response.headers.get('content-type'))) answer = await response.text();
    } catch {}
    label.textContent = 'Send';
    send.removeAttribute('aria-disabled');
    busy = false;
    if (!sent) {
      help.textContent = answer;
      copy.hidden = !clipboard;
      send.scrollIntoView({ block: 'nearest' });
      return;
    }
    area.value = '';
    write();
    done.querySelector('[data-draft-answer]').textContent = answer;
    fields.hidden = true;
    done.hidden = false;
    done.focus();
  });
  draft.querySelector('[data-draft-again]').addEventListener('click', () => {
    done.hidden = true;
    fields.hidden = false;
    area.focus();
  });
  try {
    const [index, text, address] = JSON.parse(view.sessionStorage.getItem(key));
    topics[index].checked = true;
    if (!area.value) area.value = text;
    if (!from.value) from.value = address || '';
  } catch {}
  draft.addEventListener('input', write);
  view.addEventListener('pageshow', write);
  write();
  draft.hidden = false;
}`

export const SITE_BEHAVIOR = `(()=>{(${GALLERY_INIT})(document);(${VIEWER_INIT})(document);(${FIND_INIT})(document);(${FEATURED_INIT})(document);(${PICTURES_INIT})(document);(${CONTACT_INIT})(document);})();`

export const SITE_CSP = 'sha256-AVajYB+iR4qH9u62WT2+T59mXT4YyX/a6WJ7czGcXL0='
