/*
  Skills のロゴの動き（個人ページ。components.tsx の TechList）。塊が画面に入ると、ロゴが1つずつ
  順に1回だけ動く。押す・マウスを重ねると、もう一度動く。

  動きはロゴごとに別——形と意味から決めてある（Docker はコンテナが吊り下ろされて積まれ、TypeScript は
  JavaScript の字が入れ替わり、Swift は鳥が飛び込んで四角に抜ける）。どのロゴにも同じ動きを当てると、
  並んだ形の違いが見えなくなる。

  - 動いているあいだだけ、ロゴの上に重ねた canvas に描く（data-motion="play"）。終わったら canvas を
    外して印も外すので、残るのはサーバーが描いた SVG そのもの——ロゴの形は変えない（CLAUDE.md
    「Skills はロゴの格子」）。待つあいだ（wait）は SVG を隠すだけ（app.css の「動き」）
  - 動きを減らす設定と強制色では何もしない。途中で設定が変わったら、その場で終わりにする
  - 形は画面の SVG から読む（tech-logos.ts の path を部品ごとに切る）。ここに写しを持たない

  公開ページの補助（site-behavior.ts）と別の1本にしてあるのは、ロゴのある個人ページにしか要らない
  から（Layout の logos）。ほかのページの HTML を 20KB 以上重くしない。CSP は下の全文の SHA-256 を
  公開ページの全部で許す（src/index.tsx）——ページごとに許すものを変えると、URL から決めることになる。

  動きの書き方: 座標はどのロゴも枠（viewBox）の 0〜100、t は始まりからの秒。部品は path の中の順番で
  呼ぶ（0 から）。終わりの時刻には元の形と同じ絵になっていること——ずれていると、SVG に戻る瞬間に
  跳ねる（scripts/check-site.mjs が全部のロゴで見る）
*/

/*
  動きが使う言葉。fill / cut は部品を塗る・抜く、even は重なりを抜いて塗る、trace は部品の縁を
  from〜to（0〜1）だけなぞる。keep の中で掛けた位置・枠は、外へ漏れない。
  out は勢いよく出て静かに止まる、io は静かに出て静かに止まる
*/
const KIT = `
const TURN = Math.PI * 2;
const DEG = Math.PI / 180;
const clamp = x => Math.min(1, Math.max(0, x));
const line = x => x;
const out = x => 1 - (1 - x) ** 5;
const io = x => x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2;
const soft = x => .5 - Math.cos(x * Math.PI) / 2;
const at = (t, start, span, ease = out) => ease(clamp((t - start) / span));
const off = (t, ...times) => times.some(time => t > time && t < time + .11);
const noise = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const kit = (c, {whole, rule, parts}, hair) => {
  const each = k => [].concat(k).map(i => parts[i]);
  const k = {
    c, hair, parts,
    whole: () => c.fill(whole, rule),
    fill(list, alpha = 1) {
      c.globalAlpha = alpha;
      each(list).forEach(({path}) => c.fill(path));
      c.globalAlpha = 1;
    },
    cut(list, alpha) {
      c.globalCompositeOperation = 'destination-out';
      k.fill(list, alpha);
      c.globalCompositeOperation = 'source-over';
    },
    even(list) {
      const path = new Path2D();
      each(list).forEach(one => path.addPath(one.path));
      c.fill(path, 'evenodd');
    },
    trace(i, from, to, width = hair, alpha = 1) {
      if (to <= from) return;
      const {path, length} = parts[i];
      c.globalAlpha = alpha;
      c.lineWidth = width;
      c.setLineDash([length * (to - from), length]);
      c.lineDashOffset = -length * from;
      c.stroke(path);
      c.setLineDash([]);
      c.globalAlpha = 1;
    },
    keep(draw) { c.save(); draw(); c.restore(); },
    move: (x, y) => c.translate(x, y),
    turn(angle, x, y) { c.translate(x, y); c.rotate(angle * DEG); c.translate(-x, -y); },
    scale(sx, sy, x, y) { c.translate(x, y); c.scale(sx || 1e-4, sy || 1e-4); c.translate(-x, -y); },
    box(x, y, w, h) { c.beginPath(); c.rect(x, y, Math.max(0, w), Math.max(0, h)); c.clip(); },
    shape(points) {
      c.beginPath();
      points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    },
    poly(points) { k.shape(points); c.closePath(); c.clip(); },
    circles(...list) {
      c.beginPath();
      list.forEach(([x, y, r]) => { c.moveTo(x + Math.max(0, r), y); c.arc(x, y, Math.max(0, r), 0, TURN); });
      c.clip();
    },
    pie(x, y, list) {
      c.beginPath();
      list.forEach(([from, to]) => {
        if (Math.abs(to - from) < .01) return;
        c.moveTo(x, y);
        c.arc(x, y, 160, from * DEG, to * DEG, to < from);
        c.closePath();
      });
      c.clip();
    },
    draw(points, width = hair, alpha = 1) {
      c.globalAlpha = alpha;
      c.lineWidth = width;
      k.shape(points);
      c.stroke();
      c.globalAlpha = 1;
    },
    ring(x, y, r, width = hair, alpha = 1, from = 0, to = TURN) {
      if (r <= 0) return;
      c.globalAlpha = alpha;
      c.lineWidth = width;
      c.beginPath();
      c.arc(x, y, r, from, to);
      c.stroke();
      c.globalAlpha = 1;
    },
    dot(x, y, r, alpha = 1) {
      if (r <= 0) return;
      c.globalAlpha = alpha;
      c.beginPath();
      c.arc(x, y, r, 0, TURN);
      c.fill();
      c.globalAlpha = 1;
    },
    shine(q, angle, alpha) {
      if (q <= 0 || q >= 1) return;
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.globalAlpha = alpha * Math.sin(q * Math.PI);
      c.translate(50, 50);
      c.rotate(angle * DEG);
      const x = 190 * q - 95;
      const light = c.createLinearGradient(x - 16, 0, x + 16, 0);
      light.addColorStop(0, 'rgba(0,0,0,0)');
      light.addColorStop(.5, '#000');
      light.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = light;
      c.fillRect(x - 16, -110, 32, 220);
      c.restore();
    },
    letters(t, list, start, from, gap, span = .7) {
      list.forEach((i, n) => {
        const q = at(t, start + n * gap, span);
        if (q > 0) k.keep(() => { k.move(0, from * (1 - q)); k.cut(i); });
      });
    },
  };
  return k;
};`

/*
  ロゴごとの動き。[長さ（秒）, (t, 上の言葉) => 描く]。鍵は tech-logos.ts の motion
*/
export const TECH_MOTIONS = {
  // 六角形を立方体の3面に割って寄せ、C を弧で切り抜き、# が右から差さる
  csharp: `[1.7, (t, {fill, cut, keep, move, poly, pie, box}) => {
    const corners = [[43.5, -2], [89, 24], [89, 76], [43.5, 101], [-2, 76], [-2, 24]];
    if (t > .95) fill(0);
    else [[[5, 0, 1], 0, -1], [[1, 2, 3], .87, .5], [[3, 4, 5], -.87, .5]].forEach(([face, x, y], n) => {
      const q = at(t, n * .1, .8);
      keep(() => {
        move(46 * (1 - q) * x, 46 * (1 - q) * y);
        poly([[43.5, 50], ...face.map(i => corners[i])]);
        fill(0, clamp(q * 1.4));
      });
    });
    keep(() => { pie(44, 50, [[-16, -16 - 328 * at(t, .6, .75, io)]]); cut(1); });
    const q = at(t, 1.1, .5);
    if (q > 0) keep(() => { box(66, 38, 20, 24); move(20 * (1 - q), 0); cut(2); fill(3); });
  }]`,
  // 円筒が下から押し出され、段の切れ目が左右から入る
  sql: `[1.5, (t, {c, fill, cut, keep, box, shine}) => {
    const top = 84 * (1 - at(t, 0, .85, io)) + 14;
    keep(() => {
      c.beginPath();
      c.rect(-5, top, 110, 100);
      c.ellipse(43, top, 43.2, 14.5, 0, 0, TURN);
      c.clip();
      fill(0);
    });
    keep(() => { box(5, 0, 80 * at(t, .5, .75), 100); cut(1); });
    keep(() => { const q = at(t, .64, .75); box(86 - 80 * q, 0, 80 * q, 100); cut(2); });
    shine(clamp((t - .95) / .55), 90, .4);
  }]`,
  // 枠を線で引き、下から満ち、J と S が下からせり上がる
  javascript: `[1.4, (t, {fill, trace, keep, box, letters, hair}) => {
    trace(0, 0, at(t, 0, .6, io), hair, 1 - at(t, .6, .2, line));
    const q = at(t, .3, .6);
    keep(() => { box(-2, 98 - 96 * q, 97, 96); fill(0); });
    keep(() => { box(0, 4, 93, 93); letters(t, [2, 1], .6, 58, .12); });
  }]`,
  // JavaScript の字が上へ抜け、T と S に入れ替わる（JavaScript のロゴがページに無ければ、T と S が入るだけ）
  typescript: `[1.7, (t, {c, fill, keep, move, box, letters}, other) => {
    const from = other('javascript');
    const wide = 97 * at(t, 0, .45);
    keep(() => { box(-2, 2, wide, 97); fill(0); });
    keep(() => {
      box(0, 4, 93, 93);
      if (from) keep(() => {
        box(-2, 2, wide, 97);
        c.globalCompositeOperation = 'destination-out';
        [2, 1].forEach((i, n) => {
          const q = clamp((t - .62 - n * .08) / .55) ** 3;
          if (q < 1) keep(() => { move(0, -98 * q); c.fill(from.parts[i].path); });
        });
      });
      letters(t, [2, 1], .92, 60, .1);
    });
  }]`,
  // < と > が左右に開き、あいだから盾が広がって、5 が上から書かれる
  html: `[1.6, (t, {fill, cut, keep, box, draw}) => {
    const half = 62 * at(t, .1, .85, io);
    keep(() => {
      box(51.5 - half, 0, 2 * half - 16, 100);
      fill(0);
      keep(() => { box(0, 16, 100, 67 * at(t, .75, .75, io)); cut(1); });
    });
    const alpha = at(t, 0, .3) * (1 - at(t, .72, .25, line));
    [-1, 1].forEach(side => draw([[43.5 + side * (half - 2), 28], [43.5 + side * (half + 16), 50], [43.5 + side * (half - 2), 72]], 7, alpha));
  }]`,
  // 余白・枠・詰め物（箱の入れ子）が縮んで1つの箱になり、3字が上から順に落ちる
  css: `[1.6, (t, {fill, trace, keep, scale, box, letters, hair}) => {
    [1.5, 1.32, 1.15].forEach((from, n) => {
      const size = from + (1 - from) * at(t, n * .07, .95, io);
      const alpha = at(t, n * .07, .2) * (1 - at(t, .95, .15, line));
      keep(() => { scale(size, size, 46.5, 50.5); trace(0, 0, 1, hair * 1.4 / size, alpha); });
    });
    const q = at(t, .15, .85, io);
    if (q > 0) keep(() => { scale(q, q, 46.5, 50.5); fill(0); });
    keep(() => { box(0, 4, 93, 93); letters(t, [3, 1, 2], .8, -92, .1, .65); });
  }]`,
  // 2匹の輪郭を線が走りながら太り、絡んだまま塗りになって、目が開く
  python: `[1.9, (t, {c, parts, fill, cut, trace, keep, scale, hair}) => {
    const run = at(t, 0, .95, io);
    const thick = at(t, .3, .95, io);
    [0, 2].forEach(i => keep(() => {
      if (thick === 1) return fill(i);
      c.clip(parts[i].path);
      trace(i, 0, run, hair * 2 + 30 * thick);
    }));
    const open = off(t, 1.68) ? 0 : at(t, 1.15, .35);
    if (open > 0) [[1, 33, 14], [3, 58, 85]].forEach(([i, x, y]) => keep(() => { scale(1, open, x, y); cut(i); }));
  }]`,
  // 面が傾いたまま走り、> が残像を引いて差さり、_ が打たれて点滅する
  powershell: `[1.7, (t, {fill, cut, keep, move, poly, box}) => {
    const x = 145 * at(t, 0, .6) - 5;
    keep(() => { poly([[-30, 0], [x + 4, 0], [x - 22, 100], [-30, 100]]); fill(0); });
    const q = at(t, .35, .6);
    if (q > 0) keep(() => {
      poly([[22, 11], [106, 11], [86, 89], [2, 89]]);
      [[2.1, .25], [1.5, .5], [1, 1]].forEach(([behind, alpha]) => {
        if (alpha === 1 || q < .97) keep(() => { move(-62 * (1 - q) * behind, 0); cut(1, alpha); });
      });
    });
    if (!off(t, 1.25, 1.47)) keep(() => { box(48, 70, 31 * at(t, .8, .35), 11); cut(2); });
  }]`,
  // 六角の線が両側から閉じ、暗い面が開いて、$ が出て _ が点滅する
  shell: `[1.9, (t, {c, parts, cut, even, trace, keep, poly, box}) => {
    const q = at(t, 0, .8, io);
    const right = 42 + 46 * at(t, .55, .6, io);
    if (right < 88) {
      keep(() => { c.clip(parts[0].path); trace(0, 0, q / 2, 4.4); trace(0, 1 - q / 2, 1, 4.4); });
      keep(() => { poly([[42, 0], [right, 0], [right, 100], [42, 100]]); even([0, 3]); });
    } else even([0, 3]);
    const sign = at(t, 1, .4);
    keep(() => { box(49, 84 - 30 * sign, 12, 30); cut(1); });
    if (t > 1.25 && !off(t, 1.48, 1.7)) cut(2);
  }]`,
  // 鳥が外から墨で飛び込み、四角に入ったところから白く抜ける（重なりを反転して描く）
  swift: `[1.5, (t, {c, fill, keep, move, turn, scale}) => {
    const size = at(t, 0, .45);
    keep(() => { scale(.86 + .14 * size, .86 + .14 * size, 46.5, 50.5); fill(0, size); });
    const q = at(t, .15, 1.1, io);
    if (q > 0) keep(() => {
      const u = 1 - q;
      move(-74 * u, 50 * u * u + 9 * Math.sin(q * Math.PI));
      turn(-46 * u, 44, 48);
      scale(1 - .35 * u, 1 - .35 * u, 44, 48);
      c.globalCompositeOperation = 'xor';
      fill(1, clamp(q * 9));
    });
  }]`,
  // 画面の層が3枚、斜めに浮いて重なり、起き上がって1枚になる
  swiftui: `[1.9, (t, {c, fill, cut, trace, keep, poly}) => {
    const tilt = 1 - at(t, 1.05, .7, io);
    const gap = 27 * at(t, .2, .7) * tilt;
    [0, 1, 2].forEach(n => keep(() => {
      c.translate(46.5, 50.5 + (1 - n) * gap);
      c.transform((1 - .16 * tilt) * (1 - .1 * tilt), .38 * tilt, -.76 * tilt, (1 - .58 * tilt) * (1 - .1 * tilt), 0, 0);
      c.translate(-46.5, -50.5);
      if (n) {
        c.globalCompositeOperation = 'destination-out';
        trace(0, 0, 1, 7 * tilt);
        c.globalCompositeOperation = 'source-over';
      }
      fill(0, at(t, 0, .5));
      const q = at(t, .5, .4);
      if (n === 2) keep(() => { poly([[0, 100], [0, 100 - 200 * q], [200 * q, 100]]); cut(1); });
    }));
  }]`,
  // 皿とカップの線が左右から引かれ、湯気が揺れながら立ち上る
  java: `[2, (t, {parts, fill, keep, move, box}) => {
    [[7, 0, 1], [3, .1], [0, .25, 1], [1, .35], [4, .5, 1], [5, .62]].forEach(([i, start, right]) => {
      const q = at(t, start, .65);
      const [x, y, w, h] = parts[i].box;
      if (q > 0) keep(() => { box(right ? x + w * (1 - q) - 1 : x - 1, y - 1, w * q + 2, h + 2); fill(i); });
    });
    [[2, .7], [6, .85]].forEach(([i, start]) => {
      const q = at(t, start, .95, soft);
      const [x, y, w, h] = parts[i].box;
      if (q === 1) return fill(i);
      for (let n = 0; n < 18; n++) {
        const down = n / 18;
        if (down < 1 - q * 1.05) continue;
        keep(() => {
          box(x - 10, y + h * down, w + 20, h / 18 + .35);
          move(Math.sin(down * 7 + t * 9) * 5 * (1 - q), 0);
          fill(i, clamp((down - 1 + q * 1.05) * 6));
        });
      }
    });
  }]`,
  // 円が線で閉じ、縁から中心へ満ちて、V が上から、B が下から入る
  vbnet: `[1.5, (t, {c, fill, cut, keep, move, circles, ring}) => {
    const q = at(t, .35, .65, io);
    if (q === 1) fill(0);
    else {
      ring(46.5, 50.5, 45.8, 1.6, 1, -TURN / 4, TURN * (at(t, 0, .7, io) - .25));
      keep(() => {
        c.beginPath();
        c.arc(46.5, 50.5, 60, 0, TURN);
        c.arc(46.5, 50.5, 46.5 * (1 - q), 0, TURN, true);
        c.clip();
        if (q > 0) fill(0);
      });
    }
    keep(() => {
      circles([46.5, 50.5, 46.5]);
      const v = at(t, .75, .65);
      const b = at(t, .85, .65);
      if (v > 0) keep(() => { move(0, -78 * (1 - v)); cut(1); });
      if (b > 0) keep(() => { move(0, 78 * (1 - b)); cut(2); fill([3, 4]); });
    });
  }]`,
  // 表が開き、X の札が裏から出て、マスが順に埋まっていく。最後に X を2画で書く
  vba: `[1.9, (t, {parts, fill, cut, keep, poly, box}) => {
    const left = 25 - 26 * at(t, .35, .55);
    const right = 25 + 76 * at(t, 0, .6);
    keep(() => { box(left, 0, right - left, 100); fill(0); });
    keep(() => {
      box(25, 0, right - 25, 100);
      [5, 9, 8, 4, 3, 7, 6, 2].forEach((i, n) => {
        const q = at(t, .45 + n * .1, .32);
        const [x, y, w, h] = parts[i].box;
        if (q > 0) keep(() => { box(x - .5, y - .5, (w + 1) * q, h + 1); cut(i); });
      });
    });
    const one = at(t, .85, .35);
    if (one > 0) keep(() => { poly([[9, 34], [9 + 21 * one, 34], [9 + 32 * one, 34 + 34 * one], [21, 34 + 34 * one]]); cut(1); });
    keep(() => { box(9, 34, 33, 35 * at(t, 1.05, .35)); cut(1); });
  }]`,
  // 点が右から左へ走り、通ったあとに T・E・N が残る
  dotnet: `[1.4, (t, {fill, keep, move, scale, box}) => {
    const q = at(t, .1, 1, io);
    const x = 104 * (1 - q);
    const speed = Math.sin(q * Math.PI);
    keep(() => { box(x + 9, 0, 140, 110); fill([0, 1, 2]); });
    keep(() => { move(x, 0); scale(1 + 3.2 * speed, 1 - .25 * speed, 0, 67); fill(3, at(t, 0, .2)); });
  }]`,
  // 範囲を引いて画面の枠を置き、塗り、縦と横に仕切る（フォームを組む手つき）
  forms: `[1.6, (t, {c, parts, hair}) => {
    const [x, y, w, h] = parts[3].box;
    const last = parts[0].box;
    const right = last[0] + last[2];
    const bottom = last[1] + last[3];
    const q = at(t, .1, .8, io);
    const across = (right - x) * q;
    const down = (bottom - y) * q;
    c.globalAlpha = at(t, .45, .5, io);
    c.fillRect(x, y, across, down);
    c.globalAlpha = 1;
    c.clearRect(x + w, y - 1, last[0] - x - w, (bottom - y + 2) * at(t, .85, .5, io));
    c.clearRect(x - 1, y + h, (right - x + 2) * at(t, 1, .5, io), last[1] - y - h);
    const alpha = 1 - at(t, .95, .2, line);
    if (alpha === 0) return;
    c.globalAlpha = alpha;
    c.lineWidth = hair;
    c.strokeRect(x, y, across, down);
    [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([i, j]) => c.fillRect(x + across * i - 2.4, y + down * j - 2.4, 4.8, 4.8));
    c.globalAlpha = 1;
  }]`,
  // 奥へ並んだ4枚の板がこちらを向いてそろい、動作中の灯りが順に移る
  server: `[1.8, (t, {c, parts, shape}) => {
    const q = 1 - at(t, 0, 1.15, io);
    const cos = Math.cos(1.15 * q);
    const sin = Math.sin(1.15 * q);
    [3, 2, 1, 0].forEach((i, n) => {
      const [x, y, w, h] = parts[i].box;
      const z = q * ((n % 2 ? 26 : -18) + (n > 1 ? 9 : 0));
      const lit = t > 1.1 && t < 1.64 && Math.floor((t - 1.1) / .09) % 4 === [0, 1, 3, 2][n];
      c.globalAlpha = at(t, n * .06, .35) * (lit ? .35 : 1);
      shape([[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([px, py]) => {
        const near = 150 / (150 + (px - 46.5) * sin + z * cos);
        return [46.5 + ((px - 46.5) * cos - z * sin) * near, 50.5 + (py - 50.5) * near];
      }));
      c.closePath();
      c.fill();
    });
    c.globalAlpha = 1;
  }]`,
  // 6つの電子が走り、そのあとが3本の軌道になる。核がともり、電子はもう半周して消える
  react: `[2.1, (t, {c, fill, even, keep, turn, scale, dot}) => {
    const q = at(t, 0, 1.05, io);
    const done = at(t, 1, .22, line);
    const around = Math.PI * (q + (t < 1.05 ? 0 : at(t, 1.05, .95, io)));
    const orbit = n => draw => keep(() => { turn(n * 60, 49, 50); [0, Math.PI].forEach(side => draw(side + n)); });
    if (done < 1) [0, 1, 2].forEach(n => orbit(n)(from => {
      c.lineWidth = 4.2;
      c.globalAlpha = 1 - done;
      c.beginPath();
      c.ellipse(49, 50, 47, 17.3, 0, from, from + Math.PI * q + .001);
      c.stroke();
      c.globalAlpha = 1;
    }));
    if (done > 0) even([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    const core = at(t, .55, .6);
    if (core > 0) keep(() => { scale(core, core, 49, 50); fill(0); });
    [0, 1, 2].forEach(n => orbit(n)(from => dot(49 + 47 * Math.cos(from + around), 50 + 17.3 * Math.sin(from + around), 4.6 * (1 - at(t, 1.75, .3, line)))));
  }]`,
  // 円が一回りして閉じ、N を3画で切る。斜めの1画は円の外まで抜ける
  next: `[1.7, (t, {c, fill, cut, keep, box, poly, pie}) => {
    const disc = () => { c.beginPath(); c.arc(46.5, 50.5, 46.5, 0, TURN); c.fill(); };
    if (t < .72) return keep(() => { pie(46.5, 50.5, [[-90, 360 * at(t, 0, .7, io) - 90]]); disc(); });
    fill(0);
    cut(1);
    const stem = at(t, .72, .3);
    const slash = at(t, .9, .45, io);
    const last = at(t, 1.33, .37);
    if (stem < 1) keep(() => { box(27, 30, 10.3, 40 * (1 - stem)); disc(); });
    const along = (u, v) => [30 + .62 * u - .785 * v, 34 + .785 * u + .62 * v];
    const u = 92 * slash - 4;
    if (slash < 1) keep(() => { box(36.2, 0, 70, 110); poly([along(u, -26), along(99, -26), along(99, 22), along(u, 22)]); disc(); });
    if (last < 1) keep(() => { box(58, 31 + 34 * last, 8, 34 * (1 - last)); disc(); });
  }]`,
  // 2つの灯りが左右から仮面を探し、重なったところで広がる
  playwright: `[1.9, (t, {whole, keep, circles, ring, hair}) => {
    const q = at(t, 0, .8, io);
    const wide = 70 * at(t, .95, .8, io);
    const lights = [[48 * q - 20, 20 + 32 * q, 21 + wide], [130 - 60 * q, 12 + 44 * q, 24 + wide]];
    keep(() => { circles(...lights); whole(); });
    const alpha = 1 - at(t, 1, .35, line);
    lights.forEach(([x, y, r]) => ring(x, y, r, hair, alpha));
  }]`,
  // 散らばった点が境の線で2つに分かれて集まり、そのまま2つの面になる
  scikit: `[2, (t, {whole, keep, circles, draw, dot, hair}) => {
    const q = at(t, .25, .85, io);
    const alpha = 1 - at(t, 1.1, .3, line);
    if (alpha > 0) for (let i = 0; i < 46; i++) {
      const [x, y, r] = i % 3 ? [66, 50, 27] : [17, 62, 15];
      const angle = noise(i) * TURN;
      const reach = Math.sqrt(noise(i + 90)) * r;
      const from = [noise(i + 200) * 104, 12 + noise(i + 300) * 78];
      dot(from[0] + (x + reach * Math.cos(angle) - from[0]) * q, from[1] + (y + reach * Math.sin(angle) - from[1]) * q, 2.3 * at(t, noise(i + 5) * .25, .2), alpha);
    }
    const border = at(t, .3, .5, io);
    draw([[40 - 6 * border, 50 - 44 * border], [40 + 2 * border, 50 + 44 * border]], hair, border * (1 - at(t, .95, .25, line)));
    const grow = at(t, .85, .75, io);
    if (grow > 0) keep(() => { circles([17, 62, 26 * grow], [66, 50, 58 * grow]); whole(); });
  }]`,
  // 棒が列ごとに上下から伸び、あいだの四角が埋まる
  pandas: `[1.5, (t, {parts, fill, keep, move, scale, box}) => {
    [[4, 0, 1], [0, .13, -1], [7, .32, -1], [5, .49, 0], [6, .39, 1], [2, .45, -1], [1, .55, 0], [3, .5, 1]].forEach(([i, start, side]) => {
      const q = at(t, start, .95);
      const [x, y, w, h] = parts[i].box;
      if (q > 0) keep(() => {
        if (side) {
          move(0, side * 34 * (1 - q));
          box(x - 1, side > 0 ? y + h * (1 - q) - 1 : y - 1, w + 2, h * q + 2);
        } else scale(q, q, x + w / 2, y + h / 2);
        fill(i);
      });
    });
  }]`,
  // 線の立方体へ、面が1枚ずつそれぞれの向きからはまる
  numpy: `[1.7, (t, {fill, keep, move, draw, hair}) => {
    const alpha = .7 * at(t, 0, .3) * (1 - at(t, 1, .35, line));
    draw([[45, 2], [90, 28], [90, 72], [45, 98], [0, 72], [0, 28], [45, 2]], hair, alpha);
    draw([[0, 28], [45, 52], [90, 28]], hair, alpha);
    draw([[45, 52], [45, 98]], hair, alpha);
    [[8, -.87, .5], [5, -.6, .5], [4, -.3, 1], [7, .87, -.3], [6, .87, .5], [1, 0, 1], [0, -.87, -.5], [2, .87, -.5], [3, 0, -1]].forEach(([i, x, y], n) => {
      const q = at(t, .1 + n * .075, .85);
      if (q > 0) keep(() => { move(48 * (1 - q) * x, 48 * (1 - q) * y); fill(i, clamp(q * 1.5)); });
    });
  }]`,
  // 骨組みの線が走り、下から波のように肉が付く
  sqlserver: `[2, (t, {c, parts, whole, trace, keep, hair}) => {
    parts.forEach((_, i) => trace(i, 0, at(t, i % 9 * .05, 1, io), hair, 1 - at(t, 1.55, .3, line)));
    const q = at(t, .6, 1.2, io);
    keep(() => {
      c.beginPath();
      c.moveTo(-10, 112);
      for (let n = 0; n <= 20; n++) c.lineTo(n * 6 - 10, 112 - 140 * q + Math.sin(n * .5 + t * 5) * 7 * (1 - q) + (n * 6 - 50) * .25);
      c.lineTo(112, 112);
      c.closePath();
      c.clip();
      whole();
    });
  }]`,
  // 2本の帯が競走路を反対向きに走って輪を閉じ、光が1周する
  oracle: `[1.6, (t, {c, whole}) => {
    const r = 29;
    const length = 2 * (98 - 2 * r) + TURN * r;
    const track = new Path2D();
    track.moveTo(56, 21.3);
    track.lineTo(105.5 - r, 21.3);
    track.arc(105.5 - r, 50.3, r, -TURN / 4, TURN / 4);
    track.lineTo(6.5 + r, 79.3);
    track.arc(6.5 + r, 50.3, r, TURN / 4, TURN * .75);
    track.lineTo(56, 21.3);
    if (t < 1.02) {
      c.lineWidth = 12.4;
      c.setLineDash([length / 2 * at(t, 0, 1, io) + .01, length]);
      [0, .5].forEach(side => { c.lineDashOffset = -length * side; c.stroke(track); });
    } else {
      whole();
      const q = at(t, 1.02, .56, soft);
      c.globalCompositeOperation = 'destination-out';
      c.lineWidth = 13.5;
      c.globalAlpha = .13 * Math.sin(q * Math.PI);
      if (q < 1) for (let n = 0; n < 8; n++) {
        c.setLineDash([44 - n * 5, length]);
        c.lineDashOffset = -length * q - n * 2.5;
        c.stroke(track);
      }
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
    }
    c.setLineDash([]);
  }]`,
  // ひし形から枝が伸び、節に着くたびに輪が広がる
  git: `[1.6, (t, {c, fill, keep, ring}) => {
    const diamond = size => {
      const half = 49 * size;
      const points = [[46.5, 50.5 - half], [46.5 + half, 50.5], [46.5, 50.5 + half], [46.5 - half, 50.5]];
      c.beginPath();
      c.moveTo(46.5 + half / 2, 50.5 - half / 2);
      [1, 2, 3, 0].forEach(n => c.arcTo(...points[n], ...points[(n + 1) % 4], 6 * size));
      c.closePath();
    };
    if (t < .45) { diamond(at(t, 0, .55)); return c.fill(); }
    fill(0);
    const reach = 92 * at(t, .4, 1.15, io);
    if (reach < 92) keep(() => {
      c.beginPath();
      c.rect(-20, -20, 150, 150);
      c.arc(31, 15, reach, 0, TURN, true);
      c.clip();
      diamond(1);
      c.fill();
    });
    [[47, 30, .84], [66, 50, 1.06], [47, 69, 1.12]].forEach(([x, y, start]) => {
      const q = at(t, start, .5);
      if (q > 0 && q < 1) keep(() => { c.globalCompositeOperation = 'destination-out'; ring(x, y, 7 + 12 * q, 2.4 * (1 - q)); });
    });
  }]`,
  // 実行の印から線が流れて次の段へ着き、済んだ段に印が付く
  actions: `[2.1, (t, {parts, fill, even, keep, scale, box, circles, pie}) => {
    keep(() => {
      if (t < .4) pie(19.5, 23, [[-90, 360 * at(t, 0, .5, io) - 90]]);
      circles([19.5, 23, 20 + 90 * at(t, .35, 1.15, io)]);
      even([4, 5, 6, 7, 8]);
      even([11, 12]);
    });
    const play = at(t, .25, .35);
    if (play > 0) keep(() => { scale(play, play, 20, 23); even([2, 3]); });
    [[0, .95], [1, 1.25]].forEach(([i, start]) => {
      const [x, y, w, h] = parts[i].box;
      keep(() => { box(x - 1, y - 1, (w + 2) * at(t, start, .35, io), h + 2); fill(i); });
    });
    [9, 10].forEach((i, n) => {
      if (t > 1.3 + n * .12 && (t > 1.95 || Math.floor((t - 1.3) / .14) % 2 === n)) fill(i);
    });
  }]`,
  // クジラが水面から上がり、コンテナが1つずつ吊り下ろされて積まれる
  docker: `[2, (t, {c, parts, fill, keep, move, draw, hair}) => {
    const wave = 3 * (1 - at(t, .6, .5));
    keep(() => {
      if (wave > 0) {
        c.beginPath();
        c.moveTo(-10, -20);
        c.lineTo(120, -20);
        for (let x = 120; x >= -12; x -= 5.5) c.lineTo(x, 90 + Math.sin(x * .11 + t * 6) * wave);
        c.closePath();
        c.clip();
      }
      move(0, 62 * (1 - at(t, 0, .8)));
      fill(9);
    });
    [8, 7, 6, 5, 0, 4, 3, 2, 1].forEach((i, n) => {
      const q = at(t, .42 + n * .1, .5);
      const [x, y, w] = parts[i].box;
      const up = -70 * (1 - q);
      if (q > 0) keep(() => {
        if (q < .985) draw([[x + w / 2, -40], [x + w / 2, y + up]], hair, .6);
        move(0, up);
        fill(i, clamp(q * 3));
      });
    });
  }]`,
  // 折れた線を光が走る。左の1本は上へ、右の2本は下へ。通ったあとに残像が残る
  cloudflare: `[1.5, (t, {fill, trace, keep, move, box, hair}) => {
    [[2, -.1, -1], [0, 0, 1], [1, .1, 1]].forEach(([i, start, side]) => {
      const q = at(t, start, .75, io);
      const fade = at(t, start + .3, .9);
      if (fade > 0 && fade < 1) [1, 2, 3].forEach(n => keep(() => {
        move(side * n * 13 * (1 - fade) * Math.sin(clamp((t - start - .3) / .5) * Math.PI / 2), 0);
        trace(i, 0, 1, hair, .7 * (1 - fade));
      }));
      keep(() => { box(-10, side > 0 ? 0 : 100 - 100 * q, 130, 100 * q); fill(i); });
    });
  }]`,
  // 雲の元になる3つの円を引き、帯が下から一回りする
  googlecloud: `[1.8, (t, {even, keep, pie, ring, hair}) => {
    const alpha = .8 * at(t, 0, .3) * (1 - at(t, 1.2, .35, line));
    [[52, 48, 39], [27.5, 64.5, 27.5], [75.5, 64.5, 27.5]].forEach(([x, y, r], n) => ring(x, y, r, hair, alpha, -TURN / 4, TURN * (at(t, n * .1, .7, io) - .25)));
    const q = at(t, .15, 1.15, io);
    keep(() => { if (q < 1) pie(52, 56, [[95, 95 + 360 * q]]); even([0, 1]); });
  }]`,
  // 4つの円がふくらんでつながり、雲になる
  cloudkit: `[1.6, (t, {fill, keep, box, circles, ring, shine, hair}) => {
    const lobes = [[65, 44.5, 30.5], [30.5, 44, 16], [22.5, 64, 22.5], [90.5, 64.5, 21.5]];
    const alpha = .8 * (1 - at(t, .95, .3, line));
    lobes.forEach(([x, y, r], n) => ring(x, y, r * at(t, n * .1, .7), hair, alpha));
    if (t > 1.15) fill(0);
    else {
      keep(() => { circles(...lobes.map(([x, y, r], n) => [x, y, r * 1.04 * at(t, .25 + n * .1, .7)])); fill(0); });
      const rise = 44 * at(t, .55, .55, io);
      keep(() => { box(20, 88 - rise, 73, rise); fill(0); });
    }
    shine(clamp((t - 1.05) / .55), 20, .4);
  }]`,
  // マス目に1つずつ点が打たれて姿になり、左右を見て、まばたきする
  claude: `[1.9, (t, {c, fill, cut, keep, move}) => {
    keep(() => {
      if (t < 1.2) {
        c.beginPath();
        for (let x = 0; x < 16; x++) for (let y = 0; y < 10; y++) {
          if (t > .02 + Math.hypot(x - 7.5, (y - 4.5) * 1.3) * .07 + noise(x * 17 + y * 31) * .16) c.rect(x * 7.02 - .05, 14.9 + y * 7.02, 7.15, 7.15);
        }
        c.clip();
      }
      fill(0);
    });
    const look = t > 1 && t < 1.25 ? -7 : t >= 1.25 && t < 1.5 ? 7 : 0;
    if (t > .5 && !off(t, 1.65)) keep(() => { move(look, 0); cut([1, 2]); });
  }]`,
  // 線で立方体を引き、面を順に塗って、左上の角から光の面が開く
  cursor: `[1.7, (t, {fill, cut, trace, keep, poly, pie, draw, hair}) => {
    const q = at(t, 0, .7, io);
    const alpha = 1 - at(t, .85, .2, line);
    trace(0, 0, q / 2, hair, alpha);
    trace(0, 1 - q / 2, 1, hair, alpha);
    [[1, 26], [86, 26], [43.5, 99]].forEach(([x, y]) => draw([[43.5, 50], [43.5 + (x - 43.5) * q, 50 + (y - 50) * q]], hair, alpha));
    if (t >= 1.05) fill(0);
    else [[[-3, 24], [43.5, -3], [90, 24]], [[-3, 24], [-3, 80], [43.5, 102]], [[90, 24], [90, 80], [43.5, 102]]].forEach((face, n) => {
      const shade = at(t, .5 + n * .12, .35, line);
      if (shade > 0) keep(() => { poly([[43.5, 50], ...face]); fill(0, shade); });
    });
    const open = at(t, .9, .75, io);
    if (open > 0) keep(() => { pie(3, 26, [[-2, 66 * open - 2]]); cut(1); });
  }]`,
  // 輪郭が両側から閉じ、覆いが開いてゴーグルのガラスが入り、目が左右を見てまばたきする
  copilot: `[2, (t, {fill, cut, trace, keep, move, scale, box}) => {
    const q = at(t, 0, .7, io);
    if (t < .8) { trace(0, 0, q / 2); trace(0, 1 - q / 2, 1); }
    const half = 53 * at(t, .35, .6, io);
    if (half > 0) keep(() => { box(50.5 - half, 0, 2 * half, 100); fill(0); });
    keep(() => { box(16, 45, 70, 43 * at(t, .75, .5)); cut(1); });
    [[5, 33.5], [4, 67.5]].forEach(([i, x], n) => {
      const open = at(t, .9 + n * .07, .5);
      if (open > 0) keep(() => { scale(open, open, x, 35); cut(i); });
    });
    const look = t > 1.3 && t < 1.5 ? -6 : t >= 1.5 && t < 1.7 ? 6 : 0;
    if (t > 1.12 && !off(t, 1.82)) keep(() => { move(look, 0); fill([2, 3]); });
  }]`,
  // 6つの弧が同時に伸び、回りながら1つに結ばれる
  chatgpt: `[1.8, (t, {whole, keep, turn, scale, pie, shine}) => {
    const q = at(t, 0, 1.25, io);
    const size = .72 + .28 * at(t, 0, 1.1);
    keep(() => {
      scale(size, size, 46.5, 50);
      turn(70 * (q - 1), 46.5, 50);
      if (q < 1) pie(46.5, 50, [0, 1, 2, 3, 4, 5].map(n => [n * 60 - 90, n * 60 - 90 + 60.4 * q]));
      if (q > 0) whole();
    });
    shine(clamp((t - 1.15) / .65), 20, .45);
  }]`,
  // 6枚の花びらが回りながら開き、> が差さって _ が点滅する
  codex: `[1.9, (t, {c, parts, fill, cut, keep, move, box, circles}) => {
    const q = at(t, 0, .95, io);
    if (q === 1) fill(0);
    else keep(() => {
      circles([46.2, 50.1, 26 * q], ...[0, 1, 2, 3, 4, 5].map(n => {
        const angle = (n * 60 - 45 - 120 * (1 - q)) * DEG;
        return [46.2 + 23.7 * q * Math.cos(angle), 50.1 + 23.7 * q * Math.sin(angle), 23.4 * q];
      }));
      c.fillRect(-20, -20, 140, 140);
    });
    const sign = at(t, .8, .5);
    if (sign > 0) keep(() => { c.clip(parts[0].path); move(-40 * (1 - sign), 0); cut(1); });
    if (!off(t, 1.5, 1.7)) keep(() => { box(45, 59, 27 * at(t, 1.1, .3), 9); cut(2); });
  }]`,
  // 2本の帯が上下から残像を引いてすれ違い、かみ合ったところを光が抜ける
  copilotstudio: `[1.5, (t, {fill, keep, move, shine}) => {
    const q = at(t, 0, .95, io);
    [-1, 1].forEach((side, i) => [[1.35, .18], [1.17, .35], [1, 1]].forEach(([behind, alpha]) => {
      const far = side * 46 * (1 - q) * behind;
      if (alpha === 1 || q < .98) keep(() => { move(-.25 * far, far); fill(i, alpha * clamp(q * 2.5)); });
    }));
    shine(clamp((t - .85) / .65), 14, .5);
  }]`,
} as const

export type TechMotion = keyof typeof TECH_MOTIONS

/*
  始まりと終わり。塊（.skill-group）が3割見えたら、その中のロゴを 130ms ずつずらして動かす
  （一度に動くと、どれも見られない）。canvas はロゴより四方に広く、外から入る部品を
  そこで見せる（広さは app.css の .tech__motion が決め、ここは置いた寸法を読む）。マウスを重ねても、動いているロゴは始めから
  やり直さない——動きの途中で指やマウスが揺れるたびに、同じ始まりだけを見ることになる
*/
const TECH_INIT = `root => {
  const view = root.defaultView;
  const still = view.matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  if (!view.IntersectionObserver || still.matches) return;
  const logos = [...root.querySelectorAll('[data-logo]')].map(svg => ({svg, item: svg.closest('li'), name: svg.dataset.logo}));
  const other = name => { const found = logos.find(logo => logo.name === name); return found && read(found); };
  const read = logo => {
    if (logo.shape) return logo.shape;
    const source = logo.svg.querySelector('path');
    const {x, y, width, height} = logo.svg.viewBox.baseVal;
    const fit = new DOMMatrix([100 / width, 0, 0, 100 / height, -x * 100 / width, -y * 100 / height]);
    const path = d => { const one = new Path2D(); one.addPath(new Path2D(d), fit); return one; };
    const d = source.getAttribute('d');
    const parts = d.split(/(?=M)/).map(part => {
      const probe = source.cloneNode();
      probe.setAttribute('d', part);
      logo.svg.append(probe);
      const box = probe.getBBox();
      const length = probe.getTotalLength() * 100 / width;
      probe.remove();
      return {path: path(part), length, box: [(box.x - x) * 100 / width, (box.y - y) * 100 / height, box.width * 100 / width, box.height * 100 / height]};
    });
    return logo.shape = {whole: path(d), rule: source.getAttribute('fill-rule') || 'nonzero', parts};
  };
  const running = new Set();
  const end = logo => {
    running.delete(logo);
    logo.canvas.remove();
    delete logo.item.dataset.motion;
  };
  const paint = (logo, t) => {
    const {canvas, svg, size} = logo;
    const c = canvas.getContext('2d');
    const edge = (canvas.width - size) / 2;
    c.clearRect(0, 0, canvas.width, canvas.width);
    c.fillStyle = c.strokeStyle = view.getComputedStyle(svg).color;
    c.save();
    c.translate(edge, edge);
    c.scale(size / 100, size / 100);
    c.lineJoin = 'round';
    MOTIONS[logo.name][1](t, kit(c, read(logo), Math.max(.55, 110 / size)), other);
    c.restore();
  };
  const tick = now => {
    running.forEach(logo => {
      const t = (now - logo.start) / 1000;
      if (still.matches || t >= MOTIONS[logo.name][0]) end(logo);
      else if (t >= 0) paint(logo, t);
    });
    if (running.size) view.requestAnimationFrame(tick);
  };
  const play = (logo, wait = 0) => {
    if (running.has(logo) || still.matches) return;
    logo.canvas ||= Object.assign(root.createElement('canvas'), {className: 'tech__motion'});
    logo.item.append(logo.canvas);
    logo.item.dataset.motion = 'play';
    const dots = Math.min(3, view.devicePixelRatio);
    logo.size = logo.svg.getBoundingClientRect().width * dots;
    logo.canvas.width = logo.canvas.height = Math.round(logo.canvas.getBoundingClientRect().width * dots);
    logo.start = view.performance.now() + wait;
    if (!running.size) view.requestAnimationFrame(tick);
    running.add(logo);
  };
  const seen = new view.IntersectionObserver(entries => entries.forEach(({isIntersecting, target}) => {
    if (!isIntersecting) return;
    seen.unobserve(target);
    logos.filter(({item}) => target.contains(item)).forEach((logo, n) => play(logo, 120 + n * 130));
  }), {threshold: .3});
  logos.forEach(logo => {
    logo.item.dataset.replay = '';
    logo.item.dataset.motion = 'wait';
    const again = () => { if (logo.item.dataset.motion !== 'wait') play(logo); };
    logo.item.addEventListener('click', again);
    logo.item.addEventListener('pointerenter', ({pointerType}) => { if (pointerType === 'mouse') again(); });
  });
  new Set(logos.map(({item}) => item.closest('.skill-group'))).forEach(group => seen.observe(group));
}`

const ENTRIES = Object.entries(TECH_MOTIONS).map(([name, motion]) => `${name}: ${motion}`)

export const TECH_BEHAVIOR = `(()=>{${KIT}
const MOTIONS = {${ENTRIES.join(',\n')}};
(${TECH_INIT})(document);})();`

export const TECH_CSP = 'sha256-er8Zhug+6LpLuRX6ugrDGR2tA2odGw+K0DZdOSuWbWU='
