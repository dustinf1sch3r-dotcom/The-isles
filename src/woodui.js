// The wooden look of the panels, bars, buttons, menus and cards (Dustin 2026-12-02): boards of planks with grain
// and knots, held in dark iron bands with round bolts and brass studs, all drawn here in code as pixel art
// (2 screen px to an art px, as the map at zoom 1). Wood all through, cream letters. Every line of text sits on
// one plank: a plank is P css px high, lines are P high, and every gap, heading and button is a whole number of planks,
// so text and breaks fall on the seams. Only looks: no game state. Call woodUI() once; its rules win over the
// others by a 'html body' prefix.

export const P = 22;           // a plank (and a line of text), css px
const A = 2;                   // css px to an art px
const PA = P / A;              // a plank in art px

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const NZ = Array.from({ length: 512 }, rnd);
const nz = x => { const i = Math.floor(x), f = x - i, a = NZ[i & 511], b = NZ[(i + 1) & 511]; return a + (b - a) * f * f * (3 - 2 * f); };

// boards of planks ph art px high: grain wanders along each plank, bends round knots; each plank has its own tone and a butt joint;
// a dark seam on top of each plank, a lit lip under it, a shaded bottom row
function planks(W, H, ph, base, o = {}) {
  const [c, x] = cv(W, H), img = x.createImageData(W, H), d = img.data, rows = Math.ceil(H / ph);
  const knots = [];
  for (let r = 0; r < rows; r++) {
    const n = o.knots ?? (rnd() < 0.6 ? 1 : rnd() < 0.5 ? 2 : 0);
    for (let k = 0; k < n; k++) knots.push({ x: rnd() * W, y: r * ph + 3 + rnd() * Math.max(1, ph - 6), rx: 2.5 + rnd() * 3, ry: 1.3 + rnd() * 1.1 });
  }
  const tone = Array.from({ length: rows }, () => 0.86 + rnd() * 0.26), joint = Array.from({ length: rows }, () => (rnd() * W) | 0);
  for (let y = 0; y < H; y++) {
    const r = Math.floor(y / ph), yy = y - r * ph;
    for (let X = 0; X < W; X++) {
      let k = tone[r], gy = y + nz(X * 0.05 + r * 31) * 4 + nz(X * 0.013 + r * 7) * 6;
      for (const kn of knots) { const dx = (X - kn.x) / kn.rx, dy = (y - kn.y) / kn.ry, dd = dx * dx + dy * dy; if (dd < 9) gy += (3 - Math.sqrt(dd)) * 1.6 * (y < kn.y ? -1 : 1); }
      const g = Math.sin(gy * 1.9 + nz(y * 0.7 + r * 13) * 3);
      k *= g > 0.55 ? 0.82 : g > 0.1 ? 0.93 : 1;
      if (nz(X * 0.3 + y * 5.1) > 0.92) k *= 0.86;
      for (const kn of knots) { const dx = (X - kn.x) / kn.rx, dy = (y - kn.y) / kn.ry, dd = dx * dx + dy * dy; if (dd < 1) k *= dd < 0.35 ? 0.45 : 0.62; }
      if (yy === 0) k *= o.seam ?? 0.32; else if (yy === 1) k *= 1.16; else if (yy === ph - 1) k *= 0.76;
      if (o.joints !== false && X === joint[r] && yy > 0) k *= 0.42;
      const i = (y * W + X) * 4; d[i] = base[0] * k; d[i + 1] = base[1] * k; d[i + 2] = base[2] * k; d[i + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  return c;
}

// a round bolt head (iron) or stud (brass), lit from the top left
function bolt(x, X, Y, r, brass) {
  const pal = brass ? ['#3a2a10', '#7a5a22', '#b8913f', '#f0d48a'] : ['#1f1c19', '#55524d', '#8d8a84', '#d2cfc8'];
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const dd = i * i + j * j; if (dd > r * r + r * 0.6) continue;
    const l = (-i - j) / (r * 1.6), edge = dd > (r - 1) * (r - 1) + 0.5;
    x.fillStyle = edge ? pal[0] : l > 0.35 ? pal[3] : l > -0.2 ? pal[2] : pal[1];
    x.fillRect(X + i, Y + j, 1, 1);
  }
}

// an iron band for border-image: S art px a side (slice S), edge pieces E long with a brass stud (studs) in the middle,
// bolts at the corners (big when the band is wide)
function ironFrame(S, E, studs) {
  const W = S * 2 + E, [c, x] = cv(W, W), band = S - 2;
  const iron = (X, Y, w, h) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const n = nz((X + i) * 0.4 + (Y + j) * 1.3) * 0.25 + nz((X + i) * 3.1 + (Y + j) * 2.7) * 0.15, v = 62 + n * 120;
      x.fillStyle = `rgb(${v * 0.93 | 0},${v * 0.92 | 0},${v | 0})`; x.fillRect(X + i, Y + j, 1, 1);
    }
  };
  iron(1, 1, W - 2, band); iron(1, W - 1 - band, W - 2, band); iron(1, 1, band, W - 2); iron(W - 1 - band, 1, band, W - 2);
  x.fillStyle = '#120e0b';
  x.fillRect(0, 0, W, 1); x.fillRect(0, W - 1, W, 1); x.fillRect(0, 0, 1, W); x.fillRect(W - 1, 0, 1, W);
  const a = band + 1, b = W - band - 2;
  x.fillRect(a, a, b - a + 1, 1); x.fillRect(a, b, b - a + 1, 1); x.fillRect(a, a, 1, b - a + 1); x.fillRect(b, a, 1, b - a + 1);
  x.fillStyle = 'rgba(255,255,255,.2)'; x.fillRect(1, 1, W - 2, 1); x.fillRect(1, 1, 1, W - 2);
  x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(1, W - 2, W - 2, 1); x.fillRect(W - 2, 1, 1, W - 2);
  // the wood shows between the bands: dark, so the inner edge reads
  const m = Math.floor((band + 2) / 2), r = Math.max(1, Math.floor(band / 2) - (band > 6 ? 0 : 1));
  for (const [X, Y] of [[m, m], [W - 1 - m, m], [m, W - 1 - m], [W - 1 - m, W - 1 - m]]) bolt(x, X, Y, r, false);
  if (studs) { const h = Math.floor(W / 2); for (const [X, Y] of [[h, m], [h, W - 1 - m], [m, h], [W - 1 - m, h]]) bolt(x, X, Y, studs, true); }
  return c;
}

const url = c => `url(${c.toDataURL()})`;
const sz = c => `${c.width * A}px ${c.height * A}px`;

export function woodUI() {
  if (typeof document === 'undefined' || document.getElementById('woodui')) return;
  seed = 7;
  const BOARD = planks(240, PA * 22, PA, [104, 66, 38], { joints: false }); // panels and cards: each plank runs the width, no joint across a line
  const BEAM = planks(400, PA * 2, PA * 2, [96, 60, 34], { knots: 0, joints: false }); // the top bar: boards two planks high, joined between the readings
  const BTN = planks(400, 64, 64, [150, 102, 60], { joints: false, seam: 1 });
  const BTN_ON = planks(400, 64, 64, [78, 48, 28], { joints: false, seam: 1 });
  const TAB = planks(200, 32, 32, [132, 88, 50], { joints: false, seam: 1 });
  const FRAME = ironFrame(11, 30, 2);   // the panel, menus, cards: 22 css px band
  const STRAP = ironFrame(5, 16, 0);    // the top bar and hover boxes: 10 css px strap

  const cream = '#f3e6c6', dim = '#dcc597', faint = '#c8ae7e', dark = '#1a110a', gold = '#ffdf8e';
  const shade = `text-shadow: 0 1px 0 ${dark}, 1px 0 0 rgba(26,17,10,.55), 0 0 3px rgba(26,17,10,.7);`;
  const board = `background: ${url(BOARD)} 0 0 / ${sz(BOARD)}; background-origin: padding-box; background-attachment: local; image-rendering: pixelated;`;
  const framed = (img, s, w) => `border-style: solid; border-width: ${w}px; border-radius: 0; border-image: ${url(img)} ${s} / ${w}px round;`;
  const wbtn = `background: ${url(BTN)} 0 0 / ${sz(BTN)}; border: 2px solid ${dark}; border-radius: 2px; color: ${cream}; ${shade}
    box-shadow: inset 0 1px 0 rgba(255,225,175,.28), inset 0 -2px 0 rgba(0,0,0,.32), 0 1px 0 rgba(0,0,0,.35);`;
  const won = `background: ${url(BTN_ON)} 0 0 / ${sz(BTN_ON)}; color: ${gold}; box-shadow: inset 0 2px 3px rgba(0,0,0,.65);`;
  const H = 'html body';
  const pick = Array.from({ length: 24 }, (_, i) => `:nth-child(${i + 1})`);

  const css = `
${H} { background: #1b140f; }
:root { --panel: 336px; }
${H} #view { box-shadow: 0 0 0 2px ${dark}; border-radius: 0; }

/* --- the top bar: one beam held by an iron strap --- */
${H} .bar.top { ${framed(STRAP, 5, 10)} background: ${url(BEAM)} 0 0 / ${sz(BEAM)}; image-rendering: pixelated;
  padding: 0 4px 0 14px; height: ${2 * P}px; box-sizing: content-box; color: ${cream}; ${shade} font-size: 16px; line-height: ${2 * P}px;
  box-shadow: 0 3px 8px rgba(0,0,0,.5); }
/* each reading (folk, stores, season, heart) on a board of its own, the joints between them */
${H} .bar.top .cells { gap: 0; align-self: stretch; }
${H} .bar.top .cell { padding: 0 14px; border-right: 2px solid ${dark}; box-shadow: 1px 0 0 rgba(255, 214, 150, .18);
  background: ${url(BEAM)} 0 0 / ${sz(BEAM)}; image-rendering: pixelated; }
${H} .bar.top .cell:first-child { margin-left: -14px; }
${pick.slice(0, 8).map((n, i) => `${H} .bar.top .cell${n} { background-position: ${-((i * 151) % 700)}px 0; }`).join('\n')}
${H} .bar .group { gap: 3px; align-items: center; }
${H} .bar .btn { min-height: 0; height: ${P + 10}px; padding: 0 9px; line-height: ${P + 6}px; }
${H} .group .btn { ${wbtn} min-width: 36px; padding: 0 6px; }
${H} .group .btn.menu { margin-left: 10px; padding: 0 12px; border: 2px solid ${dark}; }

/* --- buttons everywhere --- */
${H} .btn, ${H} .start .choice { ${wbtn} font-family: Georgia, "Times New Roman", serif; }
${H} .btn:hover, ${H} .start .choice:hover:not(:disabled) { background-color: transparent; filter: brightness(1.13); }
${H} .btn.on, ${H} .btn.on:hover, ${H} .group .btn.on, ${H} .row.fr .btn.on, ${H} .btn.settle, ${H} .query .btn.yes { ${won} border-color: ${dark}; }
${H} .btn:disabled { filter: saturate(.4) brightness(.8); }
${H} .btn small, ${H} .btn .what, ${H} .start .choice span, ${H} .rstart .choice span, ${H} .btn.ration small { color: ${dim}; }
${H} .btn.on small, ${H} .btn.on .what { color: #e9cf8c; }
${pick.map((n, i) => `${H} .btn${n}:not(.on), ${H} .choice${n} { background-position: ${-((i * 97) % 600)}px ${-((i * 37) % 70)}px; }`).join('\n')}

/* --- the side panel: a board of planks in an iron band; tabs are boards of their own --- */
${H} .panel { ${framed(FRAME, 11, 22)} ${board} color: ${cream}; ${shade} top: 4px; bottom: 4px; right: 4px;
  box-shadow: 0 4px 12px rgba(0,0,0,.55); font: 15px/${P}px Georgia, "Times New Roman", serif; }
${H} #view { top: 4px; bottom: 4px; left: 4px; right: calc(var(--panel) + 8px); }
${H} .panel .tabs { background: transparent; border-bottom: 0; gap: 3px; padding: 0; height: ${2 * P}px; box-sizing: border-box; }
${H} .panel .tab { background: ${url(TAB)} 0 0 / ${sz(TAB)}; border: 2px solid ${dark}; border-bottom-width: 3px; border-radius: 2px;
  color: ${cream}; ${shade} font-size: 15px; padding: 0; height: ${2 * P}px; line-height: ${2 * P - 5}px; }
${H} .panel .tab + .tab { border-left: 2px solid ${dark}; }
${H} .panel .tab:hover { background-color: transparent; filter: brightness(1.13); }
${H} .panel .tab.on { ${won} font-weight: bold; }
${H} .panel .pbody { padding: 0 8px ${P}px 10px; background: ${url(BOARD)} 0 0 / ${sz(BOARD)}; background-attachment: local; image-rendering: pixelated;
  scrollbar-color: #4a3422 #23170e; }

/* every block in the panel is whole planks: lines P high, gaps P */
${H} .pbody, ${H} .pbody * { line-height: ${P}px; }
${H} .pbody p, ${H} .pbody h2, ${H} .pbody h3 { margin: 0; }
${H} .ledger h2 { font-size: 19px; line-height: ${P}px; padding-top: ${P}px; }
${H} .ledger .shead { min-height: ${2 * P}px; }
${H} .ledger h3 { font-size: 15px; margin: ${P}px 0 0; border-bottom: 0; padding: 0; color: ${gold}; letter-spacing: .03em; }
${H} .ledger .sub, ${H} .workspane .hint, ${H} .workspane .note { margin: 0; color: ${dim}; }
${H} .workspane .hint, ${H} .workspane .note { margin-top: ${P}px; line-height: ${P}px; }
${H} .rows .hd, ${H} .jobgrid .hd, ${H} .rows .d { color: ${faint}; }
${H} .rows .d.up { color: #a9d47e; } ${H} .rows .d.down { color: #f08a6c; }
${H} .jobs .sub.warn, ${H} .jobgrid .camp.thin, ${H} .query .small.warn { color: #ff9a78; }
${H} .ledger .chron p { margin: 0; }
${H} .ledger canvas.spark { height: ${3 * P}px; }
${H} .breadbar { height: 12px; padding: 5px 0; margin: 0; border: 0; background: #2a1a0e content-box; box-sizing: content-box; }
${H} .breadkey { color: ${dim}; margin: 0; }

/* Works tab: each choice a board two planks high, boards edge to edge */
${H} .workspane { gap: 0; }
${H} .workspane .btn { height: ${2 * P}px; min-height: 0; box-sizing: border-box; padding: 0 10px; }
${H} .btn.ration { align-items: center; }
${H} .marksbox, ${H} .worksrow { gap: 0; margin-top: ${P}px; }
${H} .marksbox .btn.pick, ${H} .worksrow .btn.pick { height: ${2 * P}px; min-height: 0; padding: 1px 10px; justify-content: center; }
${H} .marksbox .btn.pick, ${H} .worksrow .btn.pick, ${H} .marksbox .btn.pick *, ${H} .worksrow .btn.pick * { line-height: 19px; }
${H} .marksbox .btn.pick .what, ${H} .worksrow .btn.pick .what { color: ${dim}; }
/* the works list is one plank a work, so all eighteen fit at 900 px; the line about each work is in its hover box */
/* each work is written on a plank of the panel itself; hover lights the plank, the chosen one is pressed in */
${H} .worksrow .btn.pick { height: ${P}px; padding: 0 10px; background: transparent; border: 0; border-radius: 0; box-shadow: none; filter: none; }
${H} .worksrow .btn.pick:hover { background: rgba(255, 214, 150, .14); }
${H} .worksrow .btn.pick.on { ${won} }
${H} .worksrow .btn.pick .what { display: none; }
${H} .worksrow .btn.pick .nm { line-height: ${P}px; font-size: 15px; }
${H} .marksrow { margin: 0 0 0 12px; }

/* Jobs: rows a plank high, small buttons fit a plank */
${H} .jobs .btn.small { height: ${P}px; min-height: 0; padding: 0 7px; line-height: ${P - 4}px; box-sizing: border-box; font-size: 13px; }
${H} .jobs .btn.tiny { height: ${P}px; min-height: 0; min-width: 18px; padding: 0 3px; line-height: ${P - 4}px; font-size: 11px; }
${H} .jobs .jline { margin-top: 0; height: ${P}px; }
${H} .jobs .aims { gap: 0 3px; margin: 0; grid-auto-rows: ${P}px; }
${H} .jobs .aims .btn { white-space: nowrap; font-size: 13px; height: ${P}px; }
${H} .jobgrid { row-gap: 0; grid-auto-rows: minmax(${P}px, auto); }
${H} .jobgrid .c em, ${H} .jobgrid .camp, ${H} .jobgrid .jnote { color: ${faint}; }
${H} .jobgrid .jnote { margin: 0; }

/* Trade and Folk */
${H} .trade .trow, ${H} .folk .voice { margin-top: ${P}px; border-left: 2px solid #b88a4c; }
${H} .trade .tline + .tline { margin-top: 0; }
${H} .trade .tline { min-height: ${P}px; }
${H} .trade .tline .about, ${H} .trade .tline .carry, ${H} .trade .last, ${H} .folk .small { color: ${dim}; }
${H} .trade .last, ${H} .folk .small { margin: 0; }
${H} .trade .vil, ${H} .trade .newrun { margin-top: ${P}px; }
${H} .trade .vil.ruin { color: ${faint}; }
${H} .trade .news p, ${H} .folk .news p { margin: 0; }
${H} .trade .keep { gap: 0 8px; }
${H} .trade .mgrid { row-gap: 0; }
${H} .trade .mgrid > span { min-height: ${P}px; line-height: ${P}px; }
${H} .folk .mbar { height: 10px; padding: 6px 0; margin: 0; border: 0; background: #2a1a0e content-box; box-sizing: content-box; }
${H} .folk .prop { margin-top: 0; min-height: ${P}px; align-items: flex-start; }
${H} .folk .toggle { margin-top: ${P}px; }
${H} .pbody .row.fr { margin: 0; gap: 0 4px; min-height: ${P}px; }
${H} .pbody .row.fr .btn, ${H} .trade .btn, ${H} .folk .btn { height: ${P}px; min-height: 0; padding: 0 7px; line-height: ${P - 4}px; box-sizing: border-box; font-size: 13px; }

/* --- hover boxes: a small board on a strap --- */
${H} .worktip, ${H} .ghosttip { ${framed(STRAP, 5, 10)} ${board} color: ${cream}; ${shade} padding: 0 8px; line-height: ${P}px; box-shadow: 0 3px 8px rgba(0,0,0,.5); }
${H} .worktip * { line-height: ${P}px; }
${H} .worktip strong { margin: 0; color: ${gold}; } ${H} .worktip p { margin: 0; }
${H} .ghosttip.no { color: #ffb093; }

/* --- the menu, start card, banners and cards: framed boards, lines on planks --- */
${H} .start .startcard, ${H} .banner, ${H} .query, ${H} .rstart .rside { ${framed(FRAME, 11, 22)} ${board} color: ${cream}; ${shade}
  box-shadow: 0 6px 18px rgba(0,0,0,.6); line-height: ${P}px; }
${H} .start .startcard { padding: 0 16px; }
${H} .start .startcard *, ${H} .banner *, ${H} .query *, ${H} .rstart .rside * { line-height: ${P}px; }
${H} .start h2 { font-size: 23px; line-height: ${P}px; padding-top: ${P}px; margin: 0; color: ${gold}; }
${H} .start .sub { margin: 0 0 ${P}px; color: ${dim}; }
${H} .start .choice, ${H} .rstart .choice { height: auto; min-height: ${2 * P}px; margin-top: 0; padding: ${P / 2 - 2}px 13px; justify-content: center; gap: 0; box-sizing: border-box; }
${H} .start .choice + .choice { margin-top: ${P}px; }
${H} .start .choice span { color: ${dim}; }
${H} .menu .mitem { height: ${2 * P}px; margin-top: 0; font-size: 17px; }
${H} .menu .mitem + .mitem { margin-top: ${P}px; }
${H} .menu .back { margin-top: ${P}px; height: ${2 * P}px; min-height: 0; padding: 0 16px; }
${H} .menu .ask { margin-top: ${P}px; padding: 0 10px; border: 2px solid ${dark}; background: rgba(0,0,0,.18); }
${H} .menu .ask p { margin: 0 0 ${P}px; }
${H} .menu .askbtns .btn { height: ${2 * P}px; }
${H} .menu .toggle { margin-top: ${P}px; height: ${P}px; }
${H} .menu .toggle + .toggle { margin-top: 0; }
${H} input[type=checkbox] { accent-color: #9a6a36; }
${H} .menu .help { margin-top: ${P}px; row-gap: 0; }
${H} .menu .help .k { color: ${gold}; }
${H} .banner { padding: 0 12px; gap: 0; top: 34%; }
${H} .banner strong { font-size: 19px; line-height: ${P}px; color: ${gold}; }
${H} .query { padding: 0 12px; gap: 0; }
${H} .query > span, ${H} .query > strong { display: block; }
${H} .query > strong { font-size: 17px; line-height: ${P}px; color: ${gold}; }
${H} .query > .row:last-child { margin-top: ${P}px; }
${H} .query .row:not(.fr) .btn { height: ${2 * P}px; min-height: 0; padding: 0 14px; }
${H} .query .row.fr { margin: 0; gap: 0 5px; min-height: ${P}px; }
${H} .query .row.fr .btn { height: ${P}px; min-height: 0; padding: 0 7px; line-height: ${P - 4}px; font-size: 13px; }
${H} .query .small, ${H} .query.voicecard .advise { color: ${dim}; }
${H} .query.voicecard { gap: 0; }

/* --- the start screen's side --- */
${H} .rstart { background: #1b140f; }
${H} .rstart .rside { padding: 0 18px; }
${H} .rstart h2 { font-size: 23px; line-height: ${P}px; padding-top: ${P}px; margin: 0; color: ${gold}; }
${H} .rstart h3 { font-size: 19px; line-height: ${P}px; padding-top: ${P}px; margin: 0; color: ${gold}; }
${H} .rstart .sub { margin: 0 0 ${P}px; color: ${dim}; }
${H} .rstart p { margin: 0; }
${H} .rstart .note { color: ${dim}; }
${H} .rstart .choice + .choice, ${H} .rstart p + .choice { margin-top: ${P}px; }
${H} .rstart .choice.fit { border-color: ${gold}; }
${H} .rstart .choice em { color: #ffb093; }
${H} .rstart .mark b { color: ${gold}; }
${H} .rstart button { ${wbtn} }
${H} .rstart .mark { margin-top: ${P}px; height: ${2 * P}px; padding: 0 10px; }
${H} .rstart .small { margin-top: ${P}px; height: ${P}px; padding: 0 10px; line-height: ${P - 4}px; }
${H} .rstart .row { margin-top: 0; }
${H} .rstart .row .small { margin-top: ${P}px; }
`;
  const st = document.createElement('style');
  st.id = 'woodui';
  st.textContent = css;
  document.head.append(st);
}
