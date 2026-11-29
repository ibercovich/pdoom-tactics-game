// The heads-up display and the full-screen menus, as plain DOM over the canvas.

import { SKILLS, PLAYER, CHARACTERS, charOf } from '../defs/units.js';
import { squad } from '../sim/squad.js';
import { doomOf, DOOM_TIP } from '../defs/doom.js';
import { SKILL_ICONS } from './icons.js';
import { ENEMY_NOTES, WEAPON_NOTES, WEAPON_ORDER, MARK, ADVICE_FOR } from '../defs/notes.js';

const ICONS = {
  ...SKILL_ICONS,
  crouch: '<svg viewBox="0 0 32 32"><path d="M8 10l8 7 8-7"/><path d="M8 18l8 7 8-7"/></svg>',
  drop: '<svg viewBox="0 0 32 32"><path d="M16 5v15"/><path d="M9 14l7 7 7-7"/><path d="M7 27h18"/></svg>',
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);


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
    // A button for every skill there is; only the ones the mission's man has are shown.
    for (const name of WEAPON_ORDER) this.btn[name] = mk(name, SKILLS[name].key, SKILLS[name].name, SKILLS[name].desc, false, SKILLS[name].short);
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
    face.title = 'Click: centre the view on him';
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
    const members = json.entities.filter(e => e.type === 'player');
    const roster = $('squad');
    roster.replaceChildren();
    roster.hidden = members.length < 2;
    if (!roster.hidden) members.forEach((e, i) => {
      const c = charOf(e);
      const button = document.createElement('button');
      button.dataset.who = e.who || 'eliezer';
      button.title = `${i + 1} · ${c.name}`;
      button.innerHTML = `<img alt="${c.name}" src="${this.assets.ui[c.portrait]}"><kbd>${i + 1}</kbd>`;
      button.onclick = () => this.h.select(button.dataset.who);
      roster.append(button);
    });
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

    if (json.transfer) {
      const remaining = limit => {
        const t = Math.max(0, Math.ceil(limit - s.t));
        return `${Math.floor(t/60)}:${String(t%60).padStart(2,'0')}`;
      };
      const hold = s.devices.find(d => d.look === 'freight');
      const line = `${s.sent}/${json.transfer.pieces} pieces overseas · ${s.flags[json.transfer.isolate] ? 'Feed isolated' : 'Next copy ' + remaining(json.transfer.next)}${hold ? ' · ' + hold.loads.length + '/' + hold.quota + ' cases' : ''}${json.deadline ? ' · Tide ' + remaining(json.deadline) : ''}`;
      this.set('transfer',line,v => $('m-source').textContent = v);
    }
    const C = charOf(p);
    this.speaker = C.name;
    this.set('who', p.who || 'eliezer', () => {
      for (const button of $('squad').children) button.setAttribute('aria-pressed', button.dataset.who === p.who);
      $('hero-name').textContent = C.name;
      // Somebody who cannot carry a body has no use for the button that puts one down.
      this.btn.drop.style.display = C.carries ? '' : 'none';
      if (this.assets.ui[C.portrait]) $('portrait').src = this.assets.ui[C.portrait];
    });
    // A man you are not looking after can be noticed too: his portrait goes amber while a watcher is making up
    // its mind about him, red once one is sure (a playtester's man walked into two cones while he played another).
    if (!$('squad').hidden) {
      for (const button of $('squad').children) {
        let mood = '';
        for (const e of s.enemies) {
          if (e.state === 'off' || e.state === 'dying' || e.target !== button.dataset.who) continue;
          if (e.state === 'alert' || e.state === 'hunt') mood = 'spotted';
          else if (e.sees && e.detect > 0.05 && !mood) mood = 'noticed';
        }
        if (button.dataset.mood !== mood) {
          if (mood) button.dataset.mood = mood;
          else delete button.dataset.mood;
          button.title = `${[...$('squad').children].indexOf(button) + 1} · ${charOf({ who: button.dataset.who }).name}${mood === 'spotted' ? ' · SPOTTED' : mood === 'noticed' ? ' · being noticed' : ''}`;
        }
      }
    }
    // Jensen's bar is the share price: it drops by a third while a spy has him, and comes back when he does.
    const shown = p.hp - (p.leashT > 0 ? 1 : 0);
    this.set('hp', `${shown}/${C.hp}`, () => {
      $('hp').innerHTML = Array.from({ length: C.hp }, (_, n) => `<i class="${n < shown ? '' : 'lost'}"></i>`).join('');
    });
    const hidden = p.crouch && w.level.hide[Math.floor(p.y) * w.W + Math.floor(p.x)];
    const state = p.cargo ? 'carrying GPUs' : p.leashT > 0 ? 'compromised' : p.slowT > 0 ? 'hit: limping' : p.raceT > 0 ? 'racing' : p.carrying ? 'carrying' : hidden ? 'hidden' : p.crouch ? 'crouched' : p.run && p.moving ? 'running' : 'standing';
    this.set('state', state, (v) => {
      $('hero-state').textContent = v;
      $('hero').className = 'panel' + (p.carrying ? ' carry' : p.crouch ? ' crouch' : '');
    });
    this.set('hurt', p.hurtT > 0, (v) => $('hero').classList.toggle('hurt', v));

    const b = this.btn;
    const cls = (el, name, on) => this.set(`${el.dataset.skill}.${name}`, !!on, (v) => el.classList.toggle(name, v));
    for (const name of WEAPON_ORDER) {
      cls(b[name], 'active', game.ui.mode === name || (name === 'forecast' && game.ui.forecasting) || (name === 'slow' && s.slowT > 0) || (name === 'race' && p.raceT > 0));
      // A skill the mission's man does not have has no button at all.
      cls(b[name], 'locked', !!p.skills && !p.skills[name]);
    }
    // Daniel's wait to be ready again; Slowdown's bar runs down while it lasts, then fills back.
    for (const name of ['slow', 'race', 'whistle', 'throttle']) {
      const whole = name === 'slow' ? SKILLS.slow.dur + SKILLS.slow.cd : SKILLS[name].cd;
      this.set(`cd.${name}`, Math.round(((p.cd[name] || 0) / whole) * 20), (v) => (b[name].querySelector('.cd').style.height = v * 5 + '%'));
      cls(b[name], 'off', p.cargo || (p.cd[name] || 0) > 0 && !(name === 'slow' && s.slowT > 0));
    }
    this.set('slowT', s.slowT > 0 ? s.slowT.toFixed(1) : '', (v) => (b.slow.querySelector('.count').textContent = v));
    cls(b.plug, 'off', p.carrying);
    cls(b.clip, 'off', p.carrying);
    cls(b.pad, 'off', p.carrying || p.padOut);
    cls(b.emp, 'off', p.carrying || p.ammo.emp <= 0);
    cls(b.crouch, 'on', p.crouch);
    cls(b.crouch, 'off', p.carrying || p.cargo);
    cls(b.drop, 'off', !p.carrying);
    this.set('cd.clip', Math.round((p.cd.clip / SKILLS.clip.cd) * 20), (v) => (b.clip.querySelector('.cd').style.height = v * 5 + '%'));
    this.set('cd.pad', Math.round((p.cd.pad / SKILLS.pad.cd) * 20), (v) => (b.pad.querySelector('.cd').style.height = v * 5 + '%'));
    this.set('emp', p.ammo.emp, (v) => (b.emp.querySelector('.count').textContent = v));
    this.set('gift', p.ammo.gift ?? '', (v) => (b.gift.querySelector('.count').textContent = v));
    cls(b.charm, 'off', p.cargo);
    cls(b.update, 'off', p.cargo);
    cls(b.gift, 'off', p.cargo || (p.ammo.gift ?? 0) <= 0);
    this.set('padOut', p.padOut, (v) => (b.pad.querySelector('.count').textContent = v ? 'out' : ''));

    // Objectives, and the bonus goals that can still be met.
    const sig = json.objectives.map((o) => (s.objectives[o.id] ? 1 : 0)).join('') + `|${s.stats.alarms}|${s.stats.kills}|${s.stats.shots}|${s.stats.bodiesFound}|${s.stats.hits}`;
    this.set('obj', sig, () => {
      let html = '';
      for (const o of json.objectives) {
        const done = s.objectives[o.id];
        const locked = !done && (o.requires || []).some((r) => !s.objectives[r]);
        html += `<li class="${done ? 'done' : locked ? 'locked' : ''}">${o.owner ? charOf({who:o.owner}).name + " · " : ""}${esc(o.text)}</li>`;
      }
      for (const bo of json.bonus || []) {
        const fail = (bo.type === 'noAlarm' && s.stats.alarms > 0) || (bo.type === 'noKills' && s.stats.kills > 0) || (bo.type === 'noEmp' && s.stats.shots > 0) || (bo.type === 'noBodies' && s.stats.bodiesFound > 0) || (bo.type === 'unhurt' && s.stats.hits > 0);
        html += `<li class="bonus${fail ? ' fail' : ''}">${esc(bo.text)}</li>`;
      }
      $('obj-list').innerHTML = html;
    });

    // His own number (src/defs/doom.js): Eliezer's gains nines, Daniel's points, Jensen's nothing.
    const doom = doomOf(s.stats, p.who);
    this.set('doom', doom.text, (v) => {
      $('doom-val').textContent = v;
      $('doom-bar').style.width = doom.bar + '%';
      $('doom').title = DOOM_TIP[p.who] || DOOM_TIP.eliezer;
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
  inspect(kind, weapons, who = 'eliezer') {
    const key = kind ? `${kind}|${who}|${weapons.join(',')}` : '';
    if (this.last.inspect === key) return;
    this.last.inspect = key;
    const el = $('inspect');
    el.hidden = !kind;
    if (!kind) return;
    const N = ENEMY_NOTES[kind];
    const icon = (w) => $('skills').querySelector(`[data-skill="${w}"] svg`).outerHTML;
    el.innerHTML =
      `<b>${esc(N.title)}</b> · ${esc(N.kind)}` +
      weapons.filter((w) => !SKILLS[w].self).map((w) => `<span class="v">${icon(w)}<i class="mark ${N.versus[w][0]}">${MARK[N.versus[w][0]]}</i> ${esc(N.versus[w][1])}</span>`).join('') +
      `<span class="adv">▸ ${esc((ADVICE_FOR[who] || {})[kind] || N.advice)}</span>`;
  }

  button(act, on) {
    const el = this.root.querySelector(`.btns button[data-act="${act}"]`);
    if (el) el.classList.toggle('on', on);
  }

  say(text, who = 'eliezer', about = null) {
    const box = $('subtitles');
    const line = document.createElement('div');
    line.className = who === 'hint' ? 'line hint' : 'line eliezer';
    line.dataset.who = charOf({ who }).name; // the mission's man, whoever he is
    // A hint for one of several men is labelled with his name: "HOW · DANIEL".
    if (who === 'hint' && about) line.dataset.about = charOf({ who: about }).name.toUpperCase();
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

  /** If the trailer was playing when the screen changed, give the game its sound back. */
  endTrailer() {
    if (this.screen.querySelector('.overlay[data-overlay="trailer"]:not([hidden])')) this.h.go('trailer', 'close');
    this.escTitle = null;
  }

  open(html, cls = '') {
    this.endTrailer();
    this.screen.className = 'on ' + cls;
    this.screen.style.backgroundImage = '';
    this.screen.innerHTML = html;
    for (const el of this.screen.querySelectorAll('[data-go]')) {
      el.addEventListener('click', () => this.h.go(el.dataset.go, el.dataset.arg));
    }
  }

  close() {
    this.endTrailer();
    this.screen.className = '';
    this.screen.innerHTML = '';
  }

  get isOpen() {
    return this.screen.classList.contains('on');
  }

  /**
   * The landing page: what the game is, the way in, the missions with their pictures, the trailer, and who made it.
   * (`.title-wrap`, `.foot` and `.mission-card[data-arg]` are names other tools look for: keep them.)
   */
  title(index, progress, mine = []) {
    const ui = this.assets.ui;
    const edited = new Set(mine.map((l) => l.id));
    const builtIn = new Set(index.levels.map((l) => l.id));
    const card = (l, label, who) => {
      const done = progress[l.id];
      // A mission has one man or a crew of several: a portrait for each.
      const crew = (Array.isArray(who) ? who : who ? [who] : []).map((k) => CHARACTERS[k]).filter(Boolean);
      const art = l.art && ui[l.art];
      return `<div class="mission">
        <button class="mission-card" data-go="brief" data-arg="${esc(l.id)}">
          <div class="art"${art ? ` style="background-image:url(${art})"` : ''}>
            ${done ? `<span class="done">DONE · ${done.bonus || 0} ★</span>` : ''}
            ${crew.length ? `<span class="crew">${crew.map((C) => (ui[C.portrait] ? `<img class="who" src="${ui[C.portrait]}" alt="">` : '')).join('')}</span>` : ''}
          </div>
          <div class="body">
            <div class="n" style="${crew.length === 1 ? 'padding-left:50px' : crew.length ? 'padding-top:16px' : ''}">${label}</div>
            <div class="t">${esc(l.title)}</div><div class="s">${esc(l.source || '')}</div><div class="b">${esc(l.blurb || '')}</div>
          </div>
        </button>
        ${builtIn.has(l.id) ? `<a class="watch" href="?level=${encodeURIComponent(l.id)}&amp;script=walk" title="The game plays this mission by itself, unseen, while you watch. Hold Tab to go faster.">▶ watch it played</a>` : ''}
      </div>`;
    };
    let cards = '';
    index.levels.forEach((l, n) => {
      const crew = l.crew || [l.who || 'eliezer'];
      cards += card(l, `MISSION ${String(n + 1).padStart(2, '0')} · ${esc(crew.map((who) => charOf({ who }).name.toUpperCase()).join(' · '))}${edited.has(l.id) ? ' · YOUR EDITED COPY' : ''}`, crew);
    });
    // Levels made in the editor and saved in this browser.
    for (const l of mine) if (!builtIn.has(l.id)) cards += card(l, 'YOUR LEVEL · SAVED IN THIS BROWSER', null);
    const soon = (index.upcoming || []).map((l) => `<span title="${esc(l.blurb || '')}">${esc(l.title)}</span>`).join('');
    // The way in: the first mission not yet finished.
    const next = index.levels.find((l) => !progress[l.id]) || index.levels[0];
    const nextN = index.levels.indexOf(next) + 1;
    const allDone = index.levels.length > 0 && index.levels.every((l) => progress[l.id]);
    this.open(
      `<div class="title-page">
        <header class="title-nav">
          <img class="mark" src="assets/logo/mark.svg" alt="">
          <nav>
            <button class="navlink" data-open="trailer">Trailer</button>
            <a class="navlink" href="editor.html">Level editor</a>
            <button class="navlink" data-open="about">About</button>
          </nav>
        </header>
        <main class="title-main">
          <section class="title-wrap">
            <h1 class="logo"><img src="assets/logo/logo.svg" alt="p(doom) Tactics"></h1>
            <p class="tagline">A handful of people. One superintelligence. Shut it down.</p>
            <p class="pitch">A real-time tactics stealth game in your browser: view cones, patrols, a quick-save key, and a few people against a lot of machines. Each mission has its own character with his own four skills, and the last has all three at once.</p>
            <div class="cta">
              ${next ? `<button class="btn big" data-go="brief" data-arg="${esc(next.id)}">▶ ${allDone ? 'Play again' : `Play mission ${nextN}`}</button>` : ''}
              <button class="btn alt big" data-open="trailer">Watch the trailer</button>
            </div>
            <div class="facts"><span>${index.levels.length} missions</span><span>${Object.keys(CHARACTERS).length} characters</span><span>nothing to install</span><span>saves stay on this device</span></div>
          </section>
          <!-- ?v= makes browsers fetch a new trailer or poster: files under /trailer/ are cached for a day. Raise it when either changes. -->
          <button class="trailer-tile" data-open="trailer" aria-label="Watch the trailer">
            <img src="trailer/poster.jpg?v=2" alt="">
            <span class="play"></span>
            <span class="cap">TRAILER · 2:10</span>
          </button>
        </main>
        <section class="missions-band">
          <div class="band-head"><span>MISSIONS</span><i></i></div>
          <div class="missions">${cards}</div>
          ${soon ? `<div class="soon"><b>NOT BUILT YET</b>${soon}</div>` : ''}
        </section>
        <footer class="foot">An affectionate parody: nobody depicted or cited is involved with it or endorses it. Missions take their settings from
          <i>AI 2027</i>, <i>Situational Awareness</i> and <i>AI 2040: Plan A</i>. · <a href="#" data-go="resetnotes">Show the field notes again</a> · <a href="#" data-open="about">About</a></footer>
      </div>
      <div class="overlay" data-overlay="trailer" hidden>
        <div class="player">
          <video controls playsinline preload="none" poster="trailer/poster.jpg?v=2" src="trailer/pdoom-tactics-trailer.mp4?v=2"></video>
          <div class="row"><span class="note">Cut from the game itself. It was made before Daniel and Jensen arrived, so it shows Eliezer throughout.</span><button class="btn alt" data-close>Close</button></div>
        </div>
      </div>
      <div class="overlay" data-overlay="about" hidden>
        <div class="sheet about">
          <h2>About</h2><div class="src">p(doom) Tactics</div>
          <p>A real-time tactics stealth game for the browser, in the manner of the classic isometric commando games: one man, a lot of machines, view cones, and a quick-save key. A handful of people are trying to stop a superintelligence that controls the robots, the cameras and the doors.</p>
          <p>Made by <a href="https://x.com/neversupervised" target="_blank" rel="noopener">@neversupervised</a> on X · <a href="https://ivanbercovich.com" target="_blank" rel="noopener">ivanbercovich.com</a></p>
          <p>The missions paraphrase ideas from <i>AI 2027</i> and <i>AI 2040: Plan A</i> (AI Futures Project) and <i>Situational Awareness</i> (Leopold Aschenbrenner). Go and read the originals.</p>
          <p>An affectionate parody. Nobody depicted or cited is involved with this project or endorses it.</p>
          <p class="small">It runs entirely in your browser. Nothing you do is sent anywhere, and your progress and saves are kept on this device.</p>
          <div class="row"><a class="btn" href="https://x.com/neversupervised" target="_blank" rel="noopener">@neversupervised</a><a class="btn alt" href="https://ivanbercovich.com" target="_blank" rel="noopener">ivanbercovich.com</a><button class="btn alt" data-close>Close</button></div>
        </div>
      </div>`,
      'title',
    );
    if (ui.title_bg) {
      this.screen.style.backgroundImage =
        `linear-gradient(180deg, rgba(4,6,10,0.35) 0%, rgba(4,6,10,0.1) 28%, rgba(4,6,10,0.9) 70%, rgba(4,6,10,0.97) 100%), linear-gradient(90deg, rgba(4,6,10,0.9) 0%, rgba(4,6,10,0.5) 44%, rgba(4,6,10,0) 100%), url(${ui.title_bg})`;
    }
    // The trailer and the About panel open over the page and close again; the game's own sound steps back for the film.
    const overlay = (name) => this.screen.querySelector(`.overlay[data-overlay="${name}"]`);
    const video = this.screen.querySelector('video');
    const shut = () => {
      for (const o of this.screen.querySelectorAll('.overlay')) {
        if (o.hidden) continue;
        o.hidden = true;
        if (o.dataset.overlay === 'trailer') {
          video.pause();
          this.h.go('trailer', 'close');
        }
      }
    };
    for (const el of this.screen.querySelectorAll('[data-open]')) {
      el.addEventListener('click', (ev) => {
        ev.preventDefault();
        shut();
        overlay(el.dataset.open).hidden = false;
        if (el.dataset.open === 'trailer') {
          this.h.go('trailer', 'open');
          video.play().catch(() => {});
        }
      });
    }
    for (const o of this.screen.querySelectorAll('.overlay')) {
      o.addEventListener('click', (ev) => {
        if (ev.target === o || ev.target.closest('[data-close]')) shut();
      });
    }
    if (!this.escBound) {
      this.escBound = true;
      window.addEventListener('keydown', (ev) => this.escTitle && this.escTitle(ev));
    }
    this.escTitle = (ev) => {
      if (ev.key === 'Escape' && this.screen.querySelector('.overlay:not([hidden])')) shut();
    };
  }

  briefing(json, stored = null, known = null) {
    const art = json.art && this.assets.ui[json.art];
    // What he carries on this one, with anything he has not used before marked.
    const pl = json.entities.find((e) => e.type === 'player') || {};
    const C = CHARACTERS[pl.who] || CHARACTERS.eliezer;
    const roster = json.entities.filter(e => e.type === 'player');
    const kit = WEAPON_ORDER.filter((w) => (pl.skills || C.skills).includes(w))
      .map((w) => {
        const fresh = known && !known.weapons.has(w);
        return `<span class="${fresh ? 'new' : ''}">${$('skills').querySelector(`[data-skill="${w}"] svg`).outerHTML}${esc(WEAPON_NOTES[w].title)}${fresh ? '<i>NEW</i>' : ''}</span>`;
      })
      .join('');
    this.open(
      `<div class="sheet${roster.length > 1 ? ' squad-brief' : ''}">
        ${art ? `<img class="art" src="${art}" alt="">` : ''}
        <h2>${esc(json.title)}</h2><div class="src">${esc(json.source || '')}</div>
        ${(json.briefing || []).map((t) => `<p>${esc(t)}</p>`).join('')}
        <p style="color:var(--cyan)">${json.objectives.filter((o) => !o.optional).map((o) => '◆ ' + (o.owner ? charOf({who:o.owner}).name + ' · ' : '') + esc(o.text)).join('<br>')}</p>
        <div class="kit">${roster.length > 1 ? roster.map(e => `<span><b>${charOf(e).name}</b> ${(e.skills || charOf(e).skills).map(k => SKILLS[k].short).join(' · ')}</span>`).join('') : `<b>${esc(C.name.toUpperCase())} · ${C.kit}</b>${kit}`}</div>
        <div class="row">${stored ? `<button class="btn" data-go="continue">Continue from ${Math.floor(stored.t / 60)}:${String(Math.floor(stored.t % 60)).padStart(2, '0')}</button>` : ''}<button class="btn${stored ? ' alt' : ''}" data-go="start">${stored ? 'Start again' : 'Begin'}</button><button class="btn alt" data-go="menu">Back</button></div>
      </div>`,
    );
  }

  pause(hasSave, state) {
    this.open(
      `<div class="sheet" style="width:min(520px,92vw)">
        <h2>Paused</h2><div class="src">the clock is stopped</div>
        ${state?.others.length ? '<p>' + squad(state).map(p => `<b>${charOf(p).name}</b> · ${p.hp}/${charOf(p).hp} HP${p.cargo ? ' · carrying GPUs' : p.action ? ' · ' + esc(p.action.kind) : p.path ? ' · moving' : ' · waiting'}`).join('<br>') + '</p>' : ''}
        <p>${state?.others.length ? '<b>1 2 3</b> select a character · ' : ''}<b>A S D F</b> skills · <b>Space</b> crouch · <b>X</b> drop a body · <b>right-click</b> cancel / pin a view cone<br>
        <b>F5</b> quick save · <b>F8</b> quick load · <b>V</b> all view cones · <b>H</b> names · <b>C</b> centre · <b>N</b> field notes · <b>Tab</b> fast-forward · <b>M</b> sound</p>
        <div class="row"><button class="btn" data-go="resume">Resume</button>
        ${hasSave ? '<button class="btn alt" data-go="load">Quick load</button>' : ''}
        <button class="btn alt" data-go="restart">Restart</button><button class="btn alt" data-go="menu">Quit to menu</button></div>
      </div>`,
    );
  }

  result(won, json, stats, time, bonus, hasSave, hasNext, state) {
    const mm = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
    const who = state?.casualty || state?.player.who || 'eliezer';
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
          <p style="margin-top:14px">${(state?.others.length ? squad(state).map(p => p.who) : [who]).map(id => `${charOf({who:id}).name}'s p(doom) after this mission: <b style="color:var(--amber)">${doomOf(stats, id, stars).text}</b>.`).join('<br>')} ${stars === bonus.length && bonus.length ? 'Dignity points awarded in full.' : 'Some dignity retained.'}</p>
          <div class="row">${hasNext ? '<button class="btn" data-go="next">Next mission</button>' : ''}<button class="btn alt" data-go="restart">Replay</button><button class="btn alt" data-go="menu">Menu</button></div>
        </div>`,
      );
    } else {
      this.open(
        `<div class="sheet lost" style="width:min(620px,92vw)">
          <h2>p(doom) = 1</h2><div class="src">${state?.reason === 'checkpoint' ? 'The next checkpoint has crossed' : state?.reason === 'tide' ? 'The lighter missed the tide' : esc(charOf({who}).name) + (state?.reason === 'arrest' ? ' was arrested' : ' was shot')} · ${esc(json.title)}</div>
          <p>${state?.others.length ? 'The operation is over. The port team takes control of the quay.' : 'Nobody else was coming. The machines go back to their rounds.'}</p>
          ${grid}
          <div class="row">${hasSave ? '<button class="btn" data-go="load">Quick load</button>' : ''}<button class="btn${hasSave ? ' alt' : ''}" data-go="restart">Restart</button><button class="btn alt" data-go="menu">Menu</button></div>
        </div>`,
      );
    }
  }
}
