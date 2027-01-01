import { CROP_INIT } from './crop-behavior'
import { FORM_INIT } from './form-behavior'
import { GALLERY_INIT } from './gallery-behavior'
import { ORDER_INIT } from './order-behavior'
import { SHOTS_INIT } from './shots-behavior'

/*
  管理画面の補助。**どれも上に乗せるだけで、動かなくてもフォームは送れて、保存は 303 で終わる。**
  フォームの部品の切り替え・字数・一覧をさがす欄は form-behavior.ts、作品の並べ替えは
  order-behavior.ts、画像の行は shots-behavior.ts、
  顔の切り抜きは crop-behavior.ts（切り抜いた画像でファイル欄を入れ直すので、画像の行より先に動かす）。
  ここが受けるのは、プレビューと、書きかけの扱い。

  - 押して開くプレビュー: 送り先はダイアログの枠（JS 無効時は別タブ）。保存済みのプレビュー
    （a[data-saved-preview]。一覧の、非公開の行）も同じダイアログで開く。「PC / スマホ」は枠の幅を
    替えるだけ（data-view。公開ページは枠の幅で組み直る）
  - 横の完成形（AdminLayout の live）: 編集の枠が広いあいだ、入力が止まるたびに同じフォームを横の枠へ
    送る（?live=1 で動きを止めて描く）。頭の右は、まだ何も直していなければ「保存済みの内容」（入力
    エラーで描き直した画面と、追加のフォーム（一度きりの札 formKey を持つ）は、保存したものがまだ無い）
    - 押して開くプレビューと、フォームは同じで枠が違う。フォームが予定している送信は1つだけで、後から
      送ると前の予定が取り消される——押した直後に横の描き直しが走ると、ダイアログが空のまま開いた
      （逆は横の枠が二度と描き直されなくなる）。押してからダイアログが読み込まれるまで（pressing）、横の
      描き直しは待たせ、読み込まれたら続きを送る（hold / resume）
    - 動画は送らない（1本 10MB まで。入力が止まるたびに上げることになる）。足す行の動画は、説明と
      並び順ごと外す——同じ名前の欄を並んだ順に組にして読む（item-images.ts）ので、1つだけ抜くとずれる
  - 完成形で見せる所（look。AdminForm.tsx の See）: 部品を選ぶ・欄に入ると、そこで書いたものが出る
    所へ完成形を動かし、名前を枠の頭に出す。別のページに出る欄（作品の文書）は previewView にその鍵を
    入れて描き直す。描き直しでは、見せる所からのずれを保つ——頭からの px で戻すと、上の段落を書き足した
    ぶんだけ、見ていた所が下へ逃げる。サイト設定は画面ごと替える（previewScreen。AdminForm.tsx の
    FormSection の preview）
  - 保存していない変更（unsaved）: どの欄も読み込んだときの値（defaultValue ほか）と比べて言う。
    触ったかどうかで言うと、元の値に戻しても「あります」のままになる。帯の表示と、完成形の頭と、
    移る前の確認が同じ答えを使う
  - 移る前の確認（leaving）: 変更があるまま画面の中のリンク・ほかのフォーム（ログアウト）で移ろうと
    したら confirm、タブを閉じる・読み直すときは beforeunload。リンクに confirm を使うのは、iPhone の
    Safari が beforeunload を出さないため。公開の関門が止めて開いた画面（?publish=blocked）は、書くまで
    出さない（切り替えが「公開」なのは画面が付けたもので、人の書いたものは無い）
  - 保存したら、戻ってきた編集画面（?saved=）で、最後に触った欄を保存前と同じ高さへ戻し、選んでいた
    部品と開いていた畳んだ欄も戻す（sessionStorage に1度だけ置く。知らせが画面の外なら .flash--pinned）
  - 「＋ 行を足す」（AdminForm.tsx の AddRow）: いちばん後ろの行を空にして写す

  プレビュー自体のスクリプトは禁止のまま、ショーケースは親の許可済みコードから初期化する。iframe の
  キーイベントは親へ伝わらないので、Esc はダイアログへ渡す。

  ユーザーの入力をコードへ埋め込まない。CSP は ADMIN_BEHAVIOR 全文の SHA-256 だけを許すので、ここか
  組み込んだ補助を変えたら ADMIN_CSP も直す（test/headers.test.ts が突き合わせる）
*/
export const ADMIN_BEHAVIOR = `(() => {
  const initGallery = ${GALLERY_INIT};
  (${CROP_INIT})(document);
  (${SHOTS_INIT})(document);
  const parts = (${FORM_INIT})(document);
  (${ORDER_INIT})(document, parts.send);

  let look = {};
  const spot = (frame) => {
    const page = frame.contentDocument;
    const target = look.seeAt && page.querySelector(look.seeAt);
    if (!target) return 0;
    const bar = parseFloat(getComputedStyle(page.documentElement).scrollPaddingTop) || 0;
    return Math.max(0, target.getBoundingClientRect().top + frame.contentWindow.scrollY - bar);
  };
  const go = (frame, top) => frame.contentWindow.scrollTo({ top, behavior: 'instant' });

  document.querySelectorAll('iframe[name="live-preview"],iframe[name="draft-preview"]').forEach((frame) => {
    let selected = 0;
    frame.addEventListener('load', () => {
      try {
        const page = frame.contentDocument;
        if (!page || !new URL(page.URL).pathname.startsWith('/admin/preview')) return;
        initGallery(page);
        page.addEventListener('keydown', (event) => {
          if (event.key === 'Escape' && !event.defaultPrevented && !page.fullscreenElement && frame.name === 'draft-preview') {
            event.preventDefault();
            frame.closest('dialog')?.close();
          }
        });
        const thumbs = [...page.querySelectorAll('.gallery__thumb')];
        if (frame.name === 'live-preview' && thumbs.length) {
          thumbs[Math.min(selected, thumbs.length - 1)].click();
          const remember = () => {
            selected = thumbs.findIndex((thumb) => thumb.getAttribute('aria-pressed') === 'true');
          };
          page.addEventListener('click', remember);
          page.addEventListener('keydown', remember);
        }
      } catch {}
    });
  });

  let living = false;
  let pressing = false;
  let hold = null;
  let resume = null;
  const panel = document.querySelector('#editor-preview');
  if (panel && panel.showModal) {
    const frame = panel.querySelector('iframe');
    const say = (text) => {
      panel.querySelector('[role=status]').textContent = text;
    };
    let trigger;
    let saved = false;
    const widths = [...panel.querySelectorAll('button[data-view]')];
    widths.forEach((button) => button.addEventListener('click', () => {
      panel.dataset.view = button.dataset.view;
      widths.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    }));
    document.addEventListener('click', (event) => {
      const link = event.target.closest('a[data-saved-preview]');
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      trigger = link;
      saved = true;
      panel.showModal();
      say('保存済みの内容を表示しています…');
      frame.src = link.href;
    });
    document.addEventListener('submit', (event) => {
      const button = event.submitter;
      if (living || !button || !button.getAttribute('formaction')?.startsWith('/admin/preview/')) return;
      trigger = button;
      saved = false;
      pressing = true;
      hold && hold();
      button.formTarget = 'draft-preview';
      panel.showModal();
      say('入力中の内容を表示しています…');
    });
    frame.addEventListener('load', () => {
      say(saved ? '保存済みの内容' : '入力中の内容・まだ保存されていません');
      try {
        if (pressing) go(frame, spot(frame));
      } catch {}
      pressing = false;
      resume && resume();
    });
    panel.querySelector('[data-close-preview]').addEventListener('click', () => panel.close());
    panel.addEventListener('close', () => {
      pressing = false;
      resume && resume();
      try {
        frame.contentDocument.querySelectorAll('video').forEach((video) => video.pause());
      } catch {}
      if (trigger) {
        if (trigger.hasAttribute('formaction')) trigger.formTarget = '_blank';
        trigger.focus();
      }
    });
  }

  document.querySelectorAll('[data-add-row]').forEach((button) => {
    button.hidden = false;
    button.addEventListener('click', () => {
      const rows = button.closest('.lines').querySelectorAll(button.dataset.addRow);
      const last = rows[rows.length - 1];
      if (!last) return;
      const row = last.cloneNode(true);
      row.classList.remove('line--error');
      row.querySelectorAll('input, textarea').forEach((field) => {
        field.removeAttribute('value');
        field.removeAttribute('aria-invalid');
        field.value = '';
        const label = field.getAttribute('aria-label');
        if (label) field.setAttribute('aria-label', label.replace(/\\d+/, String(rows.length + 1)));
      });
      last.after(row);
      row.querySelector('input, textarea')?.focus();
    });
  });

  document.querySelectorAll('.form-errors a[href^="#"]').forEach((link) => link.addEventListener('click', () => {
    const target = document.querySelector(link.getAttribute('href'));
    if (target) parts.show(target);
  }));

  const form = document.querySelector('#admin-main form[method=post] .form-actions')?.closest('form');
  if (!form) return;

  const views = form.elements.namedItem('previewScreen') instanceof RadioNodeList ? form.elements.namedItem('previewScreen') : null;
  const scope = new URL(form.action).pathname.split('/').slice(0, 3).join('/');
  const named = (name) => [...form.elements].filter((element) => element.name === name);
  let last = null;
  form.addEventListener('focusin', (event) => {
    const field = event.target;
    if (field.name && !field.closest('.form-foot,.form-actions')) last = field;
  });
  form.addEventListener('submit', (event) => {
    if (living || event.submitter?.hasAttribute('formaction')) return;
    const field = last && form.contains(last) ? last : null;
    try {
      sessionStorage.setItem('opusmeum:return', JSON.stringify({
        scope,
        at: Date.now(),
        y: scrollY,
        part: parts.now(form)?.dataset.tab,
        screen: views?.value,
        open: [...form.querySelectorAll('details')].map((details) => details.open),
        name: field?.name,
        index: field ? named(field.name).indexOf(field) : 0,
        top: field?.getBoundingClientRect().top,
      }));
    } catch {}
  });
  let back = null;
  try {
    back = JSON.parse(sessionStorage.getItem('opusmeum:return'));
    sessionStorage.removeItem('opusmeum:return');
  } catch {}
  if (back?.scope === scope && Date.now() - back.at < 600000 && new URLSearchParams(location.search).has('saved')) {
    form.querySelectorAll('details').forEach((details, index) => {
      if (back.open?.[index]) details.open = true;
    });
    if (back.part) parts.pick(form, back.part);
    if (back.screen && views) views.value = back.screen;
    const align = () => {
      const field = back.name && named(back.name)[back.index];
      if (field && typeof back.top === 'number') scrollTo(0, scrollY + field.getBoundingClientRect().top - back.top);
      else scrollTo(0, back.y);
      const flash = document.querySelector('.flash');
      if (flash && flash.getBoundingClientRect().bottom < 0) flash.classList.add('flash--pinned');
    };
    align();
    addEventListener('load', align, { once: true });
  }

  const changed = (field) => {
    if (field.name === 'previewScreen' || field.disabled) return false;
    if (field instanceof HTMLSelectElement) return field.selectedIndex !== Math.max(0, [...field.options].findIndex((option) => option.defaultSelected));
    if (field.type === 'file') return field.files.length > 0;
    if (field.type === 'checkbox' || field.type === 'radio') return field.checked !== field.defaultChecked;
    return 'defaultValue' in field && field.value !== field.defaultValue;
  };
  const rejected = Boolean(document.querySelector('.form-errors, .banner--error'));
  const blocked = new URLSearchParams(location.search).has('publish');
  const unsaved = () => rejected || [...form.elements].some(changed);
  const written = () => (rejected && !blocked) || [...form.elements].some(changed);
  const state = form.querySelector('[data-state]');
  const tell = () => {
    if (!state) return;
    const yes = unsaved();
    const text = yes ? '未保存の変更があります' : '未保存の変更はありません';
    state.hidden = false;
    state.classList.toggle('form-actions__state--on', yes);
    if (state.textContent !== text) state.textContent = text;
  };
  tell();
  form.addEventListener('input', tell);
  form.addEventListener('change', tell);

  let leaving = false;
  addEventListener('pageshow', () => {
    leaving = false;
    tell();
  });
  addEventListener('beforeunload', (event) => {
    if (!leaving && written()) event.preventDefault();
  });
  const stay = (event) => {
    if (!written()) return;
    if (confirm('保存していない変更は消えます。このまま移りますか？')) leaving = true;
    else event.preventDefault();
  };
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    if (link.href.split('#')[0] === location.href.split('#')[0] && link.hash) return;
    stay(event);
  });
  document.addEventListener('submit', (event) => {
    if (event.defaultPrevented || living || event.submitter?.hasAttribute('formaction')) return;
    if (event.target === form) leaving = true;
    else if (event.target.method !== 'dialog') stay(event);
  });

  const live = document.querySelector('iframe[name=live-preview]');
  const send = live && form.querySelector('button[formaction^="/admin/preview/"]');
  const view = form.elements.namedItem('previewView');
  const where = document.querySelector('[data-where]');
  let redraw = () => {};
  let jump = true;
  const aim = (from) => {
    if (!from || from.dataset.see === undefined || from.dataset === look) return;
    look = from.dataset;
    if (where) where.textContent = look.see;
    const page = look.seeView ?? '';
    jump = true;
    if (view && view.value !== page) {
      view.value = page;
      redraw();
    } else if (live) {
      try {
        go(live, spot(live));
      } catch {}
    }
  };
  aim(parts.now(form));
  parts.picked = () => aim(parts.now(form));
  form.addEventListener('focusin', (event) => {
    aim(event.target.closest('.line[data-see]'));
    const section = event.target.closest('[data-preview-screen]');
    if (section && views && views.value !== section.dataset.previewScreen) {
      views.value = section.dataset.previewScreen;
      redraw();
    }
  });

  if (!send) return;
  const status = document.querySelector('.live__status');
  form.dataset.live = '';
  let timer;
  let busy = false;
  let again = false;
  let drift = 0;
  const refresh = () => {
    if (!live.offsetParent) return;
    if (busy || pressing) {
      again = true;
      return;
    }
    busy = true;
    try {
      if (!jump) drift = live.contentWindow.scrollY - spot(live);
    } catch {}
    const action = send.getAttribute('formaction');
    const target = send.formTarget;
    const clips = [...form.querySelectorAll('input[type=file]')]
      .filter((input) => !input.disabled && [...input.files].some((file) => file.type.startsWith('video/')))
      .flatMap((input) => input.closest('[data-new]') ? [...input.closest('[data-new]').querySelectorAll('input, textarea')] : [input]);
    clips.forEach((field) => {
      field.disabled = true;
    });
    living = true;
    send.formTarget = 'live-preview';
    send.setAttribute('formaction', \`\${action}?live=1\`);
    try {
      form.requestSubmit(send);
    } finally {
      living = false;
      send.setAttribute('formaction', action);
      send.formTarget = target;
      clips.forEach((field) => {
        field.disabled = false;
      });
    }
    status.textContent = '入力中の内容で描き直しています…';
  };
  live.addEventListener('load', () => {
    busy = false;
    try {
      go(live, spot(live) + (jump ? 0 : drift));
      jump = false;
    } catch {}
    status.textContent = unsaved() || form.elements.formKey ? '入力中の内容・まだ保存されていません' : '保存済みの内容';
    if (again) {
      again = false;
      refresh();
    }
  });
  hold = () => {
    if (busy) {
      busy = false;
      again = true;
    }
  };
  resume = () => {
    if (again) {
      again = false;
      refresh();
    }
  };
  redraw = () => {
    clearTimeout(timer);
    refresh();
  };
  document.querySelectorAll('[data-views]').forEach((set) => {
    set.hidden = false;
    set.addEventListener('change', redraw);
  });
  form.addEventListener('input', (event) => {
    if (event.target.type === 'file') return;
    clearTimeout(timer);
    timer = setTimeout(refresh, 600);
  });
  form.addEventListener('change', (event) => {
    if (event.target.matches('select,[type=checkbox],[type=radio],[type=file]')) redraw();
  });
  addEventListener('resize', () => {
    if (live.offsetParent && !live.contentDocument?.body?.childElementCount) refresh();
  });
  refresh();
})();`

export const ADMIN_CSP = 'sha256-KNiDcBbym+p0FN1WpIA0P66S0WKK3J10/71JbkbOLNg='
