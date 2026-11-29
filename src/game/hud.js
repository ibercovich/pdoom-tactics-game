// The heads-up display and the full-screen menus, as plain DOM over the canvas.

import { SKILLS, PLAYER } from '../defs/units.js';
import { ENEMY_NOTES, WEAPON_NOTES, WEAPON_ORDER, MARK } from '../defs/notes.js';

const ICONS = {
  plug: '<svg viewBox="0 0 32 32"><path d="M16 5v10"/><path d="M9.5 9a10 10 0 1 0 13 0"/></svg>',
  clip: '<svg viewBox="0 0 32 32"><path d="M21 9l-9.5 9.5a3 3 0 0 0 4.2 4.2L25 13.5a5.2 5.2 0 0 0-7.4-7.4L8 15.7a7.5 7.5 0 0 0 10.6 10.6L25 20"/></svg>',
  pad: '<svg viewBox="0 0 32 32"><rect x="8" y="4" width="16" height="24" rx="2"/><path d="M12 10h8M12 14h8M12 18h5"/></svg>',
  emp: '<svg viewBox="0 0 32 32"><path d="M18 3L8 18h7l-2 11 11-16h-7z"/></svg>',
  crouch: '<svg viewBox="0 0 32 32"><path d="M8 10l8 7 8-7"/><path d="M8 18l8 7 8-7"/></svg>',
  drop: '<svg viewBox="0 0 32 32"><path d="M16 5v15"/><path d="M9 14l7 7 7-7"/><path d="M7 27h18"/></svg>',
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function doomPercent(stats) {
  return Math.max(5, Math.min(99, 20 + stats.alarms * 15 + stats.bodiesFound * 8 + stats.hits * 4));
}

export class Hud {
  /** handlers: skill(name), crouch(), drop(), act(name) for the small buttons. */
  constructor(handlers, assets) {
    this.h = handlers;
    this.assets = assets;
    this.root = $('hud');
    this.screen = $('screen');
    this.last = {};
    this.toastTimer = 0;

    const skills = $('skills');
    const mk = (name, key, label, tip, small, short) => {
      const b = document.createElement('button');
      b.className = 'skill' + (small ? ' small' : '');
      b.dataset.skill = name;
      b.innerHTML = `<span class="key">${key}</span>${ICONS[name]}<span class="nm">${short || label}</span><span class="count"></span><i class="cd"></i><span class="tip"><b>${label}</b>${tip}</span>`;
      b.addEventListener('mousedown', (ev) => ev.stopPropagation());
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (name === 'crouch') this.h.crouch();
        else if (name === 'drop') this.h.drop();
        else this.h.skill(name);
      });
      skills.appendChild(b);
      return b;
    };
    this.btn = {};
    for (const name of ['plug', 'clip', 'pad', 'emp']) this.btn[name] = mk(name, SKILLS[name].key, SKILLS[name].name, SKILLS[name].desc, false, SKILLS[name].short);
    this.btn.crouch = mk('crouch', '␣', 'Crouch', 'Slower, silent, and seen only in the solid part of a cone. Crouched in a bush you are not seen at all.', true);
    this.btn.drop = mk('drop', 'X', 'Drop', 'Put down the body you are carrying.', true);

    for (const b of this.root.querySelectorAll('.btns button')) {
      b.addEventListener('mousedown', (ev) => ev.stopPropagation());
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.h.act(b.dataset.act);
      });
    }
    // His portrait: a click brings the view back to him, and he answers.
    const face = this.root.querySelector('.portrait');
    face.title = 'Eliezer (click: centre the view on him)';
    face.addEventListener('mousedown', (ev) => ev.stopPropagation());
    face.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.h.act('hero');
    });
  }

  show(on) {
    if (on && this.assets.ui.portrait && !$('portrait').getAttribute('src')) $('portrait').src = this.assets.ui.portrait;
    this.root.hidden = !on;
  }

  setLevel(json) {
    $('m-title').textContent = json.title;
    $('m-source').textContent = json.source;
    this.last = {};
    $('subtitles').innerHTML = '';
  }

  set(key, value, apply) {
    if (this.last[key] === value) return;
    this.last[key] = value;
    apply(value);
  }

  update(game) {
    const w = game.world;
    if (!w) return;
    const s = w.state;
    const p = s.player;
    const json = w.level.json;

    this.set('hp', p.hp, (hp) => {
      $('hp').innerHTML = Array.from({ length: PLAYER.hp }, (_, n) => `<i class="${n < hp ? '' : 'lost'}"></i>`).join('');
    });
    const hidden = p.crouch && w.level.hide[Math.floor(p.y) * w.W + Math.floor(p.x)];
    const state = p.slowT > 0 ? 'hit: limping' : p.carrying ? 'carrying' : hidden ? 'hidden' : p.crouch ? 'crouched' : p.run && p.moving ? 'running' : 'standing';
    this.set('state', state, (v) => {
      $('hero-state').textContent = v;
      $('hero').className = 'panel' + (p.carrying ? ' carry' : p.crouch ? ' crouch' : '');
    });
    this.set('hurt', p.hurtT > 0, (v) => $('hero').classList.toggle('hurt', v));

    const b = this.btn;
    const cls = (el, name, on) => this.set(`${el.dataset.skill}.${name}`, !!on, (v) => el.classList.toggle(name, v));
    for (const name of ['plug', 'clip', 'pad', 'emp']) {
      cls(b[name], 'active', game.ui.mode === name);
      // A weapon he has not been given yet has no button at all.
      cls(b[name], 'locked', !!p.skills && !p.skills[name]);
    }
    cls(b.plug, 'off', p.carrying);
    cls(b.clip, 'off', p.carrying);
    cls(b.pad, 'off', p.carrying || p.padOut);
    cls(b.emp, 'off', p.carrying || p.ammo.emp <= 0);
    cls(b.crouch, 'on', p.crouch);
    cls(b.crouch, 'off', p.carrying);
    cls(b.drop, 'off', !p.carrying);
    this.set('cd.clip', Math.round((p.cd.clip / SKILLS.clip.cd) * 20), (v) => (b.clip.querySelector('.cd').style.height = v * 5 + '%'));
    this.set('cd.pad', Math.round((p.cd.pad / SKILLS.pad.cd) * 20), (v) => (b.pad.querySelector('.cd').style.height = v * 5 + '%'));
    this.set('emp', p.ammo.emp, (v) => (b.emp.querySelector('.count').textContent = v));
    this.set('padOut', p.padOut, (v) => (b.pad.querySelector('.count').textContent = v ? 'out' : ''));

    // Objectives, and the bonus goals that can still be met.
    const sig = json.objectives.map((o) => (s.objectives[o.id] ? 1 : 0)).join('') + `|${s.stats.alarms}|${s.stats.kills}|${s.stats.shots}|${s.stats.bodiesFound}|${s.stats.hits}`;
    this.set('obj', sig, () => {
      let html = '';
      for (const o of json.objectives) {
        const done = s.objectives[o.id];
        const locked = !done && (o.requires || []).some((r) => !s.objectives[r]);
        html += `<li class="${done ? 'done' : locked ? 'locked' : ''}">${esc(o.text)}</li>`;
      }
      for (const bo of json.bonus || []) {
        const fail = (bo.type === 'noAlarm' && s.stats.alarms > 0) || (bo.type === 'noKills' && s.stats.kills > 0) || (bo.type === 'noEmp' && s.stats.shots > 0) || (bo.type === 'noBodies' && s.stats.bodiesFound > 0) || (bo.type === 'unhurt' && s.stats.hits > 0);
        html += `<li class="bonus${fail ? ' fail' : ''}">${esc(bo.text)}</li>`;
      }
      $('obj-list').innerHTML = html;
    });

    const doom = doomPercent(s.stats);
    this.set('doom', doom, (v) => {
      $('doom-val').textContent = v + '%';
      $('doom-bar').style.width = v + '%';
    });
    const secs = Math.floor(s.t);
    this.set('clock', secs, (v) => ($('clock').textContent = `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`));
    this.set('alarm', s.alarmT > 0, (v) => $('alarm').classList.toggle('on', v));
    this.set('speed', game.speed, (v) => $('clock').style.color = v > 1 ? 'var(--amber)' : '');
  }

  /** Draw the eye to a weapon's button when it has just been handed over. */
  flash(name) {
    const el = this.btn[name];
    if (!el) return;
    el.classList.remove('fresh');
    void el.offsetWidth;
    el.classList.add('fresh');
    setTimeout(() => el.classList.remove('fresh'), 3600);
  }

  /** The short note on a kind of machine, beside the portrait; null hides it. `weapons`: the ones he carries, in order. */
  inspect(kind, weapons) {
    const key = kind ? `${kind}|${weapons.join(',')}` : '';
    if (this.last.inspect === key) return;
    this.last.inspect = key;
    const el = $('inspect');
    el.hidden = !kind;
    if (!kind) return;
    const N = ENEMY_NOTES[kind];
    const icon = (w) => $('skills').querySelector(`[data-skill="${w}"] svg`).outerHTML;
    el.innerHTML =
      `<b>${esc(N.title)}</b> · ${esc(N.kind)}` +
      weapons.map((w) => `<span class="v">${icon(w)}<i class="mark ${N.versus[w][0]}">${MARK[N.versus[w][0]]}</i> ${esc(N.versus[w][1])}</span>`).join('') +
      `<span class="adv">▸ ${esc(N.advice)}</span>`;
  }

  button(act, on) {
    const el = this.root.querySelector(`.btns button[data-act="${act}"]`);
    if (el) el.classList.toggle('on', on);
  }

  say(text, who = 'eliezer') {
    const box = $('subtitles');
    const line = document.createElement('div');
    line.className = `line ${who}`;
    line.textContent = text;
    box.appendChild(line);
    while (box.children.length > 3) box.firstChild.remove();
    const life = 3500 + text.length * 55;
    setTimeout(() => line.classList.add('out'), life);
    setTimeout(() => line.remove(), life + 700);
  }

  toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('on'), 1400);
  }

  // -------------------------------------------------------------- screens

  open(html, cls = '') {
    this.screen.className = 'on ' + cls;
    this.screen.style.backgroundImage = '';
    this.screen.innerHTML = html;
    for (const el of this.screen.querySelectorAll('[data-go]')) {
      el.addEventListener('click', () => this.h.go(el.dataset.go, el.dataset.arg));
    }
  }

  close() {
    this.screen.className = '';
    this.screen.innerHTML = '';
  }

  get isOpen() {
    return this.screen.classList.contains('on');
  }

  title(index, progress, mine = []) {
    let cards = '';
    const edited = new Set(mine.map((l) => l.id));
    const builtIn = new Set(index.levels.map((l) => l.id));
    index.levels.forEach((l, n) => {
      const done = progress[l.id];
      cards += `<button class="mission-card" data-go="brief" data-arg="${esc(l.id)}">
        ${done ? `<span class="done">DONE · ${done.bonus || 0} ★</span>` : ''}
        <div class="n">MISSION ${String(n + 1).padStart(2, '0')}${edited.has(l.id) ? ' · YOUR EDITED COPY' : ''}</div>
        <div class="t">${esc(l.title)}</div><div class="s">${esc(l.source || '')}</div><div class="b">${esc(l.blurb || '')}</div></button>`;
    });
    // Levels made in the editor and saved in this browser.
    for (const l of mine) {
      if (builtIn.has(l.id)) continue;
      const done = progress[l.id];
      cards += `<button class="mission-card" data-go="brief" data-arg="${esc(l.id)}">
        ${done ? `<span class="done">DONE · ${done.bonus || 0} ★</span>` : ''}
        <div class="n">YOUR LEVEL · SAVED IN THIS BROWSER</div>
        <div class="t">${esc(l.title)}</div><div class="s">${esc(l.source || '')}</div><div class="b">${esc(l.blurb || '')}</div></button>`;
    }
    (index.upcoming || []).forEach((l, n) => {
      cards += `<div class="mission-card locked"><div class="n">MISSION ${String(index.levels.length + n + 1).padStart(2, '0')} · NOT BUILT YET</div>
        <div class="t">${esc(l.title)}</div><div class="s">${esc(l.source || '')}</div><div class="b">${esc(l.blurb || '')}</div></div>`;
    });
    this.open(
      `<div class="title-wrap">
        <h1 class="logo"><img src="assets/logo/logo.svg" alt="p(doom) Tactics"></h1>
        <div class="tagline">A handful of people. One superintelligence. Shut it down.</div>
        <div class="missions">${cards}</div>
      </div>
      <div class="foot">An affectionate parody: nobody depicted or cited is involved with it or endorses it. Missions take their settings from
        <i>AI 2027</i>, <i>Situational Awareness</i> and <i>AI 2040: Plan A</i>. · <a href="editor.html">Level editor</a> · <a href="#" data-go="resetnotes">Show the field notes again</a></div>`,
      'title',
    );
    if (this.assets.ui.title_bg) this.screen.style.backgroundImage = `linear-gradient(90deg, rgba(4,6,10,0.88) 0%, rgba(4,6,10,0.5) 45%, rgba(4,6,10,0.05) 100%), url(${this.assets.ui.title_bg})`;
  }

  briefing(json, stored = null, known = null) {
    const art = json.art && this.assets.ui[json.art];
    // What he carries on this one, with anything he has not used before marked.
    const pl = json.entities.find((e) => e.type === 'player') || {};
    const kit = WEAPON_ORDER.filter((w) => !pl.skills || pl.skills.includes(w))
      .map((w) => {
        const fresh = known && !known.weapons.has(w);
        return `<span class="${fresh ? 'new' : ''}">${$('skills').querySelector(`[data-skill="${w}"] svg`).outerHTML}${esc(WEAPON_NOTES[w].title)}${fresh ? '<i>NEW</i>' : ''}</span>`;
      })
      .join('');
    this.open(
      `<div class="sheet">
        ${art ? `<img class="art" src="${art}" alt="">` : ''}
        <h2>${esc(json.title)}</h2><div class="src">${esc(json.source || '')}</div>
        ${(json.briefing || []).map((t) => `<p>${esc(t)}</p>`).join('')}
        <p style="color:var(--cyan)">${json.objectives.filter((o) => !o.optional).map((o) => '◆ ' + esc(o.text)).join('<br>')}</p>
        <div class="kit"><b>CARRYING</b>${kit}</div>
        <div class="row">${stored ? `<button class="btn" data-go="continue">Continue from ${Math.floor(stored.t / 60)}:${String(Math.floor(stored.t % 60)).padStart(2, '0')}</button>` : ''}<button class="btn${stored ? ' alt' : ''}" data-go="start">${stored ? 'Start again' : 'Begin'}</button><button class="btn alt" data-go="menu">Back</button></div>
      </div>`,
    );
  }

  pause(hasSave) {
    this.open(
      `<div class="sheet" style="width:min(520px,92vw)">
        <h2>Paused</h2><div class="src">the clock is stopped</div>
        <p><b>A S D F</b> skills · <b>Space</b> crouch · <b>X</b> drop a body · <b>right-click</b> cancel / pin a view cone<br>
        <b>F5</b> quick save · <b>F8</b> quick load · <b>V</b> all view cones · <b>H</b> names · <b>C</b> centre · <b>N</b> field notes · <b>Tab</b> fast-forward · <b>M</b> sound</p>
        <div class="row"><button class="btn" data-go="resume">Resume</button>
        ${hasSave ? '<button class="btn alt" data-go="load">Quick load</button>' : ''}
        <button class="btn alt" data-go="restart">Restart</button><button class="btn alt" data-go="menu">Quit to menu</button></div>
      </div>`,
    );
  }

  result(won, json, stats, time, bonus, hasSave, hasNext) {
    const mm = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
    const doom = doomPercent(stats);
    const grid = `<div class="stats">
        <div><b>${mm}</b><span>time</span></div><div><b>${stats.alarms}</b><span>alarms</span></div>
        <div><b>${stats.kills}</b><span>machines off</span></div><div><b>${stats.bodiesFound}</b><span>bodies found</span></div></div>`;
    if (won) {
      const stars = bonus.filter((b) => b.ok).length;
      this.open(
        `<div class="sheet" style="width:min(620px,92vw)">
          <h2>Mission complete</h2><div class="src">${esc(json.title)} · ${esc(json.source || '')}</div>
          ${grid}
          <div class="badges">${bonus.map((b) => `<div class="badge ${b.ok ? 'ok' : ''}">${esc(b.text)}</div>`).join('')}</div>
          <p style="margin-top:14px">p(doom) for this mission: <b style="color:var(--amber)">${Math.max(5, doom - stars * 5)}%</b>. ${stars === bonus.length && bonus.length ? 'Dignity points awarded in full.' : 'Some dignity retained.'}</p>
          <div class="row">${hasNext ? '<button class="btn" data-go="next">Next mission</button>' : ''}<button class="btn alt" data-go="restart">Replay</button><button class="btn alt" data-go="menu">Menu</button></div>
        </div>`,
      );
    } else {
      this.open(
        `<div class="sheet lost" style="width:min(620px,92vw)">
          <h2>p(doom) = 1</h2><div class="src">Eliezer was shot · ${esc(json.title)}</div>
          <p>Nobody else was coming. The machines go back to their rounds.</p>
          ${grid}
          <div class="row">${hasSave ? '<button class="btn" data-go="load">Quick load</button>' : ''}<button class="btn${hasSave ? ' alt' : ''}" data-go="restart">Restart</button><button class="btn alt" data-go="menu">Menu</button></div>
        </div>`,
      );
    }
  }
}
