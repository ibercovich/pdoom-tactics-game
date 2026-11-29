// p(doom): the number in the corner of the screen. It is each character's own
// number, the one he has given in public, moved by what happens on the mission.
// The user asked for this (2026-11-29): "eliezer is 99.99..., daniel, it's like
// 50% or 70%, and Jensen should be 0".
//
//   Eliezer  99%. The published lists have him at ">95%" and some at 99%; he
//            has given no exact figure himself. Trouble does not add points,
//            it adds nines: 99.9%, 99.99%...
//   Daniel   70%: what he told the New York Times in June 2024. Trouble adds
//            points, and so does each Race (the note says a dash has a price).
//   Jensen   0%. Nothing that happens moves it.

import { CHARACTERS } from './units.js';

/** How much has gone wrong: an alarm is 15, a body found 8, a hit 4, a dash of Daniel's 1. */
export const trouble = (stats) => stats.alarms * 15 + stats.bodiesFound * 8 + stats.hits * 4 + (stats.races || 0);

/**
 * His p(doom) now. `stars` are bonus objectives met, counted only on the
 * mission-complete screen: each takes a little off.
 * Returns { text: '99.9%', bar: 0..100 }.
 */
export function doomOf(stats, who = 'eliezer', stars = 0) {
  const base = (CHARACTERS[who] || CHARACTERS.eliezer).doom;
  const bad = trouble(stats);
  if (base <= 0) return { text: '0%', bar: 0 };
  if (base >= 99) {
    // Every alarm takes away nine tenths of whatever hope was left.
    const nines = Math.min(6, bad / 15);
    const places = Math.ceil(nines);
    const v = 100 - Math.pow(10, -nines) - stars;
    const k = Math.pow(10, places);
    return { text: (Math.floor(v * k + 1e-6) / k).toFixed(places) + '%', bar: Math.max(0, Math.min(100, v)) };
  }
  const v = Math.max(5, Math.min(99, base + bad) - stars * 5);
  return { text: v + '%', bar: v };
}

/** What moves it, for the panel's tooltip. */
export const DOOM_TIP = {
  eliezer: 'Every alarm adds a nine',
  daniel: 'Every alarm raises it, and so does every dash',
  jensen: 'Nothing moves it. He does not believe in it',
};
