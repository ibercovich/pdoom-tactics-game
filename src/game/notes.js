// Field notes: the dialogue box that explains a kind of machine the first time
// one is met and a weapon the first time it is carried, and the panel that
// keeps every note already shown. The words are in src/defs/notes.js; the
// numbers are read from src/defs/units.js as a box is drawn.

import { ENEMY, SKILLS } from '../defs/units.js';
import { FIELD_NOTES, ENEMY_NOTES, WEAPON_NOTES, ENEMY_ORDER, WEAPON_ORDER, MARK, ADVICE_FOR, fill } from '../defs/notes.js';
import { drawCamera } from '../render/units.js';
import { SKILL_ICONS } from './icons.js';

const ICON = {
  ...SKILL_ICONS,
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
    this.who = () => ({ id: 'eliezer', name: 'Eliezer', kit: 'CARRYING' }); // the man being played. Set by the game.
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
    const sh = this.assets.chars[kind === 'overseer' ? 'overseer_front' : ENEMY[kind].human ? `${kind}_a_walk_front` : `${kind}_walk_front`];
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

    if (note.kind === 'field') {
      const n = FIELD_NOTES[note.id];
      const art = this.assets.ui[n.art] || this.assets.props[n.art]?.img.src;
      if (art) pic.innerHTML = `<img src="${art}" alt="">`;
      body.innerHTML = `<h3>${esc(n.title)}</h3><p class="note-how">${esc(n.text)}</p>`;
    } else if (note.kind === 'enemy') {
      const N = ENEMY_NOTES[note.id];
      const K = ENEMY[note.id];
      pic.append(this.enemyPicture(note.id), this.coneDiagram(note.id));
      const cap = document.createElement('div');
      cap.className = 'note-cap';
      cap.innerHTML = `${K.inspector ? 'The official’s' : K.human ? 'Her' : 'Its'} view cone from above, in tiles. Solid: sees anything. Striped: sees only a figure standing up.${K.weaponRange ? ' <span class="red">Red line:</span> how far it shoots.' : ''}`;
      pic.append(cap);
      const stats = [
        [K.range, 'tiles of sight'],
        [K.fov + '°', 'cone'],
        [K.detect + ' s', 'to be sure, at range'],
        [K.weaponRange ? K.weaponRange : '—', K.weaponRange ? 'tiles of fire' : 'unarmed'],
      ];
      // Compared with what the man being played has on this mission: not with another character's things.
      const known = WEAPON_ORDER.filter((w) => !SKILLS[w].self && this.carried(w));
      body.innerHTML =
        `${fresh ? `<div class="note-tag">${K.human ? 'NEW: A PERSON' : 'NEW MACHINE'}</div>` : ''}<h3>${esc(N.title)}</h3><div class="note-kind">${esc(N.kind)}</div>` +
        `<p class="note-line">${esc(N.tagline)}</p>` +
        `<div class="note-stats">${stats.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>` +
        row(ICON.eye, 'Sees', ' ' + esc(N.sees)) +
        row(ICON.ear, 'Hears', ' ' + esc(N.hears)) +
        (known.length ? `<div class="note-sub">${this.who().name.toUpperCase()}'S ${this.who().kit === 'SKILLS' ? 'SKILLS' : 'WEAPONS'} AGAINST ${K.inspector ? 'AN OFFICIAL' : K.human ? 'HER' : 'IT'}</div>` : '') +
        known.map((w) => row(ICON[w], WEAPON_NOTES[w].title, `${mark(N.versus[w][0])} ${esc(N.versus[w][1])}`, 'vs')).join('') +
        row(ICON.warn, 'Danger', ' ' + esc(N.danger), 'danger') +
        `<p class="note-advice">${esc((ADVICE_FOR[this.who().id] || {})[note.id] || N.advice)}</p>`;
    } else {
      const N = WEAPON_NOTES[note.id];
      const art = this.assets.ui[`weapon_${note.id}`];
      pic.innerHTML =
        (art ? `<img src="${art}" alt="">` : `<div class="note-bigicon">${ICON[note.id]}</div>`) +
        `<div class="note-stats three">${N.stats.map(([v, l]) => `<div><b>${esc(fill(v))}</b><span>${esc(l)}</span></div>`).join('')}</div>`;
      const met = SKILLS[note.id].self ? [] : ENEMY_ORDER.filter((k) => this.known.enemies.has(k));
      body.innerHTML =
        `${fresh ? `<div class="note-tag">NEW ${SKILLS[note.id].label || 'WEAPON'}</div>` : ''}<h3>${esc(N.title)} <kbd>${SKILLS[note.id].key}</kbd></h3>` +
        `<p class="note-line quote">${esc(N.tagline)}</p>` +
        `<p class="note-how">${esc(fill(N.how))}</p>` +
        `<ul class="note-rules">${N.rules.map((r) => `<li>${esc(fill(r))}</li>`).join('')}</ul>` +
        (met.length ? `<div class="note-sub">AGAINST ${met.some((k) => ENEMY[k].human) ? 'WHAT' : 'THE MACHINES'} YOU HAVE MET</div>` : '') +
        met.map((k) => `<div class="note-row who"><span>${esc(ENEMY_NOTES[k].title)}</span><div>${mark(ENEMY_NOTES[k].versus[note.id][0])} ${esc(ENEMY_NOTES[k].versus[note.id][1])}</div></div>`).join('');
    }
    return wrap;
  }

  /**
   * New notes, as they come up in play: the Field Notes window opens on the first of them, with every new one
   * marked in its list, and Enter goes on to the next. `done` is called when it is closed.
   */
  show(list, done) {
    this.fresh = list.map((n) => `${n.kind}:${n.id}`);
    this.seen = new Set();
    this.window(done, list[0]);
  }

  /** The Field Notes window on N or the NOTES button: everything met so far. */
  showPanel(done, first = null) {
    this.fresh = [];
    this.seen = new Set();
    this.window(done, first);
  }

  /** Go on to the next new note not yet read, or close when there is none. */
  next() {
    const k = this.fresh.find((f) => !this.seen.has(f));
    if (!k) return this.close();
    const [kind, id] = k.split(':');
    this.draw({ kind, id });
  }

  /** The one window every note is shown in: one size, in the middle of the screen. */
  window(done, first) {
    this.onDone = done;
    this.queue = [];
    // A note being introduced counts as met, whatever the record of this browser says.
    const isFresh = (kind, id) => this.fresh.includes(`${kind}:${id}`);
    const fieldIds = [...new Set([...this.known.field, ...this.fresh.filter((f) => f.startsWith('field:')).map((f) => f.slice(6))])];
    const entries = [
      ...fieldIds.map((id) => ({ kind: 'field', id })),
      ...ENEMY_ORDER.filter((id) => id !== 'official' || this.known.enemies.has(id) || isFresh('enemy', id)).map((id) => ({ kind: 'enemy', id })),
      ...WEAPON_ORDER.filter((id) => this.carried(id) || this.known.weapons.has(id) || isFresh('weapon', id)).map((id) => ({ kind: 'weapon', id })),
    ];
    const has = (e) => isFresh(e.kind, e.id) || (e.kind === 'field' ? this.known.field : e.kind === 'enemy' ? this.known.enemies : this.known.weapons).has(e.id);
    const pick = first && has(first) ? first : entries.find(has) || null;
    this.el.innerHTML = '';
    this.el.className = 'on panel';
    this.el.style.justifyContent = '';
    this.el.style.padding = '';
    const win = document.createElement('div');
    win.className = 'note-window';
    win.innerHTML = `<header class="nw-head"><span class="nw-title">FIELD NOTES</span><span class="nw-sub"></span></header>
      <div class="note-list"></div><div class="note-detail"></div>
      <footer class="nw-foot"><span class="nw-where"></span><span class="nw-btns"></span></footer>`;
    const list = win.querySelector('.note-list');
    this.detail = win.querySelector('.note-detail');
    this.listEl = list;
    const section = (title, kind) => {
      const these = entries.filter((q) => q.kind === kind);
      if (!these.length) return;
      const h = document.createElement('div');
      h.className = 'note-sub';
      h.textContent = title;
      list.append(h);
      for (const e of these) {
        const b = document.createElement('button');
        b.dataset.k = `${e.kind}:${e.id}`;
        if (has(e)) {
          const title = (kind === 'field' ? FIELD_NOTES : kind === 'enemy' ? ENEMY_NOTES : WEAPON_NOTES)[e.id].title;
          b.innerHTML = `${esc(title)}${this.fresh.includes(b.dataset.k) ? '<i class="new">NEW</i>' : ''}`;
          b.addEventListener('click', () => this.draw(e));
        } else {
          b.textContent = '? ? ?';
          b.disabled = true;
          b.title = kind === 'enemy' ? 'Not met yet' : 'Not carried yet';
        }
        list.append(b);
      }
    };
    section('FIELDCRAFT', 'field');
    section('MACHINES AND PEOPLE', 'enemy');
    section(this.who().kit === 'SKILLS' ? 'SKILLS' : 'WEAPONS AND SKILLS', 'weapon');
    this.el.append(win);
    this.draw(pick);
  }

  /** Show one note in the window, and set the footer for where we are. */
  draw(e) {
    this.panel = e;
    this.current = e;
    const k = e ? `${e.kind}:${e.id}` : null;
    const fresh = !!k && this.fresh.includes(k);
    if (k) this.seen.add(k);
    this.detail.innerHTML = '';
    if (e) this.detail.append(this.render(e, fresh));
    else this.detail.innerHTML = '<p class="note-line">Nothing met yet.</p>';
    this.detail.scrollTop = 0;
    for (const b of this.listEl.querySelectorAll('button')) {
      b.classList.toggle('on', b.dataset.k === k);
      b.classList.toggle('read', this.seen.has(b.dataset.k));
    }
    const sel = this.listEl.querySelector('button.on');
    if (sel) sel.scrollIntoView({ block: 'nearest' });
    const left = this.fresh.filter((f) => !this.seen.has(f)).length;
    const n = this.fresh.length;
    this.el.querySelector('.nw-sub').textContent = n ? `${n} new` : '';
    this.el.querySelector('.nw-where').textContent = n
      ? `New: ${this.fresh.indexOf(k) + 1 || '–'} of ${n} · they stay here under NOTES (N)`
      : 'Everything met so far · N or Esc closes';
    const btns = this.el.querySelector('.nw-btns');
    btns.innerHTML = '';
    const button = (label, cls, fn) => {
      const b = document.createElement('button');
      b.className = `btn ${cls}`;
      b.innerHTML = label;
      b.addEventListener('click', fn);
      btns.append(b);
    };
    if (left) button('Next new ▸', '', () => this.next());
    button(left ? 'Close' : n ? 'Continue ⏎' : 'Close (Esc)', left ? 'alt' : '', () => this.close());
    if (this.onShow && fresh) this.onShow(e);
  }

  close() {
    this.el.className = '';
    this.el.innerHTML = '';
    this.current = null;
    this.panel = null;
    this.fresh = [];
    const done = this.onDone;
    this.onDone = null;
    if (done) done();
  }

  /** Enter or space: on to the next new note, or close; Esc or N closes. Nothing else gets through. */
  key(k) {
    if (!this.open) return false;
    if (k === 'Enter' || k === ' ') this.next();
    else if (k === 'Escape' || k === 'n') this.close();
    return true;
  }
}
