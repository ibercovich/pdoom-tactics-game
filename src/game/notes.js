// Field notes: the dialogue box that explains a kind of machine the first time
// one is met and a weapon the first time it is carried, and the panel that
// keeps every note already shown. The words are in src/defs/notes.js; the
// numbers are read from src/defs/units.js as a box is drawn.

import { ENEMY, SKILLS } from '../defs/units.js';
import { ENEMY_NOTES, WEAPON_NOTES, ENEMY_ORDER, WEAPON_ORDER, MARK, fill } from '../defs/notes.js';
import { drawCamera } from '../render/units.js';

const ICON = {
  plug: '<svg viewBox="0 0 32 32"><path d="M16 5v10"/><path d="M9.5 9a10 10 0 1 0 13 0"/></svg>',
  clip: '<svg viewBox="0 0 32 32"><path d="M21 9l-9.5 9.5a3 3 0 0 0 4.2 4.2L25 13.5a5.2 5.2 0 0 0-7.4-7.4L8 15.7a7.5 7.5 0 0 0 10.6 10.6L25 20"/></svg>',
  pad: '<svg viewBox="0 0 32 32"><rect x="8" y="4" width="16" height="24" rx="2"/><path d="M12 10h8M12 14h8M12 18h5"/></svg>',
  emp: '<svg viewBox="0 0 32 32"><path d="M18 3L8 18h7l-2 11 11-16h-7z"/></svg>',
  eye: '<svg viewBox="0 0 32 32"><path d="M3 16s5-8 13-8 13 8 13 8-5 8-13 8S3 16 3 16z"/><circle cx="16" cy="16" r="3.5"/></svg>',
  ear: '<svg viewBox="0 0 32 32"><path d="M4 13v6h5l7 6V7l-7 6z"/><path d="M21 12a6 6 0 0 1 0 8M24.5 8.5a11 11 0 0 1 0 15"/></svg>',
  warn: '<svg viewBox="0 0 32 32"><path d="M16 5l12 21H4z"/><path d="M16 13v6M16 22.5v.5"/></svg>',
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class Notes {
  /**
   * @param assets  loaded Assets (sprites and illustrations)
   * @param known   { enemies: Set, weapons: Set }: what the player has been told about so far
   */
  constructor(assets, known) {
    this.assets = assets;
    this.known = known;
    this.el = document.getElementById('note');
    this.queue = [];
    this.onDone = null;
    this.panel = null; // which entry the Notes panel is showing, when it is open
    this.carried = () => false; // (weapon) => is it in his pockets on this mission? Set by the game.
  }

  get open() {
    return this.el.classList.contains('on');
  }

  // --------------------------------------------------------------- pictures

  /** A machine's portrait: its sprite, large. */
  enemyPicture(kind) {
    const c = document.createElement('canvas');
    c.width = 300;
    c.height = 320;
    const g = c.getContext('2d');
    const glow = g.createRadialGradient(150, 200, 10, 150, 200, 170);
    glow.addColorStop(0, kind === 'overseer' ? 'rgba(255,59,208,0.22)' : kind === 'enforcer' ? 'rgba(255,176,32,0.2)' : 'rgba(40,224,255,0.2)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 300, 320);
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.beginPath();
    g.ellipse(150, 280, 70, 16, 0, 0, 6.3);
    g.fill();
    const sh = this.assets.chars[kind === 'overseer' ? 'overseer_front' : `${kind}_walk_front`];
    if (ENEMY[kind].fixed) {
      g.strokeStyle = '#1b222b';
      g.lineWidth = 9;
      g.beginPath();
      g.moveTo(150, 280);
      g.lineTo(150, 120);
      g.stroke();
      g.save();
      g.translate(150, 96);
      g.scale(6, 6);
      drawCamera(g, { lx: 0.8, ly: 0.35, tone: 'calm', off: false });
      g.restore();
    } else if (sh) {
      const cw = sh.cw * 2;
      const ch = sh.ch * 2;
      const k = Math.min(250 / ch, 260 / cw);
      g.imageSmoothingQuality = 'high';
      g.drawImage(sh.img, sh.idle * cw, 0, cw, ch, 150 - (cw * k) / 2, 284 - ch * k, cw * k, ch * k);
    }
    return c;
  }

  /** Its view cone seen from above, drawn to the same scale for every machine so they can be compared. */
  coneDiagram(kind) {
    const K = ENEMY[kind];
    const all = Object.values(ENEMY);
    const maxR = Math.max(...all.map((q) => q.range));
    const maxH = Math.max(...all.map((q) => q.range * Math.sin((Math.min(q.fov, 180) * Math.PI) / 360)));
    const c = document.createElement('canvas');
    c.width = 300;
    c.height = 232;
    const g = c.getContext('2d');
    const ox = 26;
    const axis = c.height - 18; // the scale along the bottom
    const px = Math.min((c.width - ox - 12) / maxR, (axis - 10) / 2 / maxH); // pixels per tile
    const oy = (axis - 4) / 2;
    const half = (K.fov * Math.PI) / 360;
    const wedge = (r0, r1) => {
      g.beginPath();
      g.arc(ox, oy, r1 * px, -half, half);
      g.arc(ox, oy, r0 * px, half, -half, true);
      g.closePath();
    };
    // A ring and a tick every four tiles.
    g.font = '10px Menlo, monospace';
    g.textAlign = 'center';
    g.lineWidth = 1;
    for (let r = 0; r <= maxR; r += 4) {
      g.strokeStyle = 'rgba(160,200,230,0.13)';
      if (r) {
        g.beginPath();
        g.arc(ox, oy, r * px, -1.25, 1.25);
        g.stroke();
      }
      g.strokeStyle = 'rgba(160,200,230,0.45)';
      g.beginPath();
      g.moveTo(ox + r * px, axis - 3);
      g.lineTo(ox + r * px, axis + 3);
      g.stroke();
      g.fillStyle = 'rgba(160,200,230,0.6)';
      g.fillText(String(r), ox + r * px, axis + 14);
    }
    g.strokeStyle = 'rgba(160,200,230,0.45)';
    g.beginPath();
    g.moveTo(ox, axis);
    g.lineTo(ox + maxR * px, axis);
    g.stroke();
    wedge(0, K.near * K.range);
    g.fillStyle = 'rgba(60,255,160,0.34)';
    g.fill();
    wedge(K.near * K.range, K.range);
    g.save();
    g.clip();
    g.strokeStyle = 'rgba(60,255,160,0.5)';
    g.lineWidth = 2;
    g.beginPath();
    for (let x = -c.height; x < c.width + c.height; x += 8) {
      g.moveTo(x, c.height);
      g.lineTo(x + c.height, 0);
    }
    g.stroke();
    g.restore();
    wedge(0, K.range);
    g.strokeStyle = 'rgba(60,255,160,0.8)';
    g.lineWidth = 1.2;
    g.stroke();
    // How far its gun reaches, if it has one.
    if (K.weaponRange) {
      g.setLineDash([3, 4]);
      g.strokeStyle = 'rgba(255,90,90,0.75)';
      g.beginPath();
      g.arc(ox, oy, K.weaponRange * px, -half, half);
      g.stroke();
      g.setLineDash([]);
    }
    g.fillStyle = '#eaf7ff';
    g.beginPath();
    g.arc(ox, oy, 4, 0, 6.3);
    g.fill();
    return c;
  }

  // ------------------------------------------------------------------ boxes

  /** The inside of a box: { kind: 'enemy' | 'weapon', id }. `fresh` adds the "NEW" tag. */
  render(note, fresh) {
    const wrap = document.createElement('div');
    wrap.className = `note-box ${note.kind}`;
    const pic = document.createElement('div');
    pic.className = 'note-pic';
    const body = document.createElement('div');
    body.className = 'note-body';
    wrap.append(pic, body);
    const row = (icon, title, text, cls = '') => `<div class="note-row ${cls}"><span class="ico">${icon}</span><div><b>${esc(title)}</b>${text}</div></div>`;
    const mark = (m) => `<i class="mark ${m}">${MARK[m]}</i>`;

    if (note.kind === 'enemy') {
      const N = ENEMY_NOTES[note.id];
      const K = ENEMY[note.id];
      pic.append(this.enemyPicture(note.id), this.coneDiagram(note.id));
      const cap = document.createElement('div');
      cap.className = 'note-cap';
      cap.innerHTML = `Its view cone from above, in tiles. Solid: sees anything. Striped: sees only a figure standing up.${K.weaponRange ? ' <span class="red">Red line:</span> how far it shoots.' : ''}`;
      pic.append(cap);
      const stats = [
        [K.range, 'tiles of sight'],
        [K.fov + '°', 'cone'],
        [K.detect + ' s', 'to be sure, at range'],
        [K.weaponRange ? K.weaponRange : '—', K.weaponRange ? 'tiles of fire' : 'unarmed'],
      ];
      // Compared with what he carries now, and anything he has carried before.
      const known = WEAPON_ORDER.filter((w) => this.carried(w) || this.known.weapons.has(w));
      body.innerHTML =
        `${fresh ? '<div class="note-tag">NEW MACHINE</div>' : ''}<h3>${esc(N.title)}</h3><div class="note-kind">${esc(N.kind)}</div>` +
        `<p class="note-line">${esc(N.tagline)}</p>` +
        `<div class="note-stats">${stats.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>` +
        row(ICON.eye, 'Sees', ' ' + esc(N.sees)) +
        row(ICON.ear, 'Hears', ' ' + esc(N.hears)) +
        (known.length ? '<div class="note-sub">YOUR WEAPONS AGAINST IT</div>' : '') +
        known.map((w) => row(ICON[w], WEAPON_NOTES[w].title, `${mark(N.versus[w][0])} ${esc(N.versus[w][1])}`, 'vs')).join('') +
        row(ICON.warn, 'Danger', ' ' + esc(N.danger), 'danger') +
        `<p class="note-advice">${esc(N.advice)}</p>`;
    } else {
      const N = WEAPON_NOTES[note.id];
      const art = this.assets.ui[`weapon_${note.id}`];
      pic.innerHTML =
        (art ? `<img src="${art}" alt="">` : `<div class="note-bigicon">${ICON[note.id]}</div>`) +
        `<div class="note-stats three">${N.stats.map(([v, l]) => `<div><b>${esc(fill(v))}</b><span>${esc(l)}</span></div>`).join('')}</div>`;
      const met = ENEMY_ORDER.filter((k) => this.known.enemies.has(k));
      body.innerHTML =
        `${fresh ? '<div class="note-tag">NEW WEAPON</div>' : ''}<h3>${esc(N.title)} <kbd>${SKILLS[note.id].key}</kbd></h3>` +
        `<p class="note-line quote">${esc(N.tagline)}</p>` +
        `<p class="note-how">${esc(fill(N.how))}</p>` +
        `<ul class="note-rules">${N.rules.map((r) => `<li>${esc(fill(r))}</li>`).join('')}</ul>` +
        (met.length ? '<div class="note-sub">AGAINST THE MACHINES YOU HAVE MET</div>' : '') +
        met.map((k) => `<div class="note-row who"><span>${esc(ENEMY_NOTES[k].title)}</span><div>${mark(ENEMY_NOTES[k].versus[note.id][0])} ${esc(ENEMY_NOTES[k].versus[note.id][1])}</div></div>`).join('');
    }
    return wrap;
  }

  /** Show these notes one after another as "new"; call `done` when the last is dismissed. */
  show(list, done) {
    this.queue = list.slice();
    this.total = list.length;
    this.onDone = done;
    this.panel = null;
    this.next();
  }

  next() {
    const note = this.queue.shift();
    if (!note) {
      this.close();
      return;
    }
    const n = this.total - this.queue.length;
    this.el.innerHTML = '';
    this.el.className = 'on';
    this.el.append(this.render(note, true));
    const foot = document.createElement('div');
    foot.className = 'note-foot';
    foot.innerHTML = `<span>${this.total > 1 ? `${n} of ${this.total} · ` : ''}kept under NOTES (N)</span><button class="btn">${this.queue.length ? 'Next' : 'Continue'} ⏎</button>`;
    foot.querySelector('button').addEventListener('click', () => this.next());
    this.el.querySelector('.note-box').append(foot);
    this.current = note;
    if (this.onShow) this.onShow(note);
  }

  /** The panel of everything met so far. `done` is called when it is closed. */
  showPanel(done, first = null) {
    this.onDone = done;
    this.queue = [];
    const entries = [...ENEMY_ORDER.map((id) => ({ kind: 'enemy', id })), ...WEAPON_ORDER.map((id) => ({ kind: 'weapon', id }))];
    const has = (e) => (e.kind === 'enemy' ? this.known.enemies : this.known.weapons).has(e.id);
    const pick = first && has(first) ? first : entries.find(has) || null;
    this.panel = pick;
    this.el.innerHTML = '';
    this.el.className = 'on panel';
    const frame = document.createElement('div');
    frame.className = 'note-panel';
    const list = document.createElement('div');
    list.className = 'note-list';
    const detail = document.createElement('div');
    detail.className = 'note-detail';
    const draw = (e) => {
      this.panel = e;
      detail.innerHTML = '';
      if (e) detail.append(this.render(e, false));
      else detail.innerHTML = '<p class="note-line">Nothing met yet.</p>';
      for (const b of list.querySelectorAll('button')) b.classList.toggle('on', !!e && b.dataset.k === `${e.kind}:${e.id}`);
    };
    const section = (title, kind) => {
      const h = document.createElement('div');
      h.className = 'note-sub';
      h.textContent = title;
      list.append(h);
      for (const e of entries.filter((q) => q.kind === kind)) {
        const b = document.createElement('button');
        b.dataset.k = `${e.kind}:${e.id}`;
        if (has(e)) {
          b.textContent = (kind === 'enemy' ? ENEMY_NOTES : WEAPON_NOTES)[e.id].title;
          b.addEventListener('click', () => draw(e));
        } else {
          b.textContent = '? ? ?';
          b.disabled = true;
          b.title = kind === 'enemy' ? 'Not met yet' : 'Not carried yet';
        }
        list.append(b);
      }
    };
    section('MACHINES', 'enemy');
    section('WEAPONS', 'weapon');
    const close = document.createElement('button');
    close.className = 'btn';
    close.textContent = 'Close (Esc)';
    close.addEventListener('click', () => this.close());
    list.append(close);
    frame.append(list, detail);
    this.el.append(frame);
    draw(pick);
  }

  close() {
    this.el.className = '';
    this.el.innerHTML = '';
    this.current = null;
    this.panel = null;
    const done = this.onDone;
    this.onDone = null;
    if (done) done();
  }

  /** Enter, space or escape: on to the next box, or shut the panel. */
  key(k) {
    if (!this.open) return false;
    if (k === 'Enter' || k === ' ' || k === 'Escape' || k === 'n') {
      if (this.panel || !this.queue.length) this.close();
      else this.next();
      return true;
    }
    return true; // swallow everything else while a box is up
  }
}
