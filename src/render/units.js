// The figures, drawn with a few shapes each frame. They are small on screen,
// so what matters is a silhouette that reads at a glance: the man in the hat
// and long coat; the thin Stumbler; the broad Enforcer; the tall Overseer.
//
// Every function draws at the origin with y up being negative, in iso pixels.
// `f` is the facing as a screen direction: fx to the right, fy toward the camera.

const TAU = Math.PI * 2;

export const STATE_COLOR = {
  friendly: '#bcc1c6', // updated by Jensen: his for good
  calm: '#3dffb4',
  wary: '#ffd23d',
  alert: '#ff4545',
  loop: '#b77bff',
  off: '#20262e',
};

export function stateTone(e) {
  if (e.friendly) return 'friendly';
  if (e.state === 'looped') return 'loop';
  if (e.state === 'alert' || e.state === 'hunt') return 'alert';
  if (e.state === 'investigate' || e.state === 'distracted' || e.state === 'search' || e.detect > 0.05) return 'wary';
  return 'calm';
}

export function screenDir(facing) {
  const c = Math.cos(facing);
  const s = Math.sin(facing);
  // Screen x is (x - y), screen y is (x + y) / 2; normalise so it is a unit vector.
  const dx = c - s;
  const dy = (c + s) * 0.5;
  const n = Math.hypot(dx, dy) || 1;
  return { fx: dx / n, fy: dy / n };
}

function ell(g, x, y, rx, ry, fill) {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fill();
}

function limb(g, x0, y0, x1, y1, w, col) {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}

function limb2(g, x0, y0, x1, y1, x2, y2, w, col) {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}

export function shadow(g, r = 11) {
  ell(g, 0, 0, r, r * 0.5, 'rgba(0,0,0,0.38)');
}

/**
 * Eliezer. o: { fx, fy, walk (phase in radians, advancing as he moves),
 * moving, k (0 standing .. 1 crouched), carry, act ('plug'|'use'|'throw'|'aim'|null),
 * hurt (0..1) }
 */
export function drawEliezer(g, o) {
  const { fx, fy } = o;
  const k = o.k || 0;
  const sw = o.moving ? Math.sin(o.walk) : 0;
  const stride = (o.moving ? 5 : 0) * (1 - k * 0.4);
  const hipY = -17 + 8 * k;
  const shY = -34 + 14 * k;
  const headY = -39.5 + 14.5 * k;
  const lean = k * 3;
  const coat = o.hurt > 0 ? '#5a2630' : '#232a36';
  const coatLit = o.hurt > 0 ? '#7a323c' : '#343d4d';
  const px = -fy; // screen-space perpendicular to the facing
  const py = fx * 0.5;

  // Legs.
  const kneeOut = k * 4;
  for (const side of [-1, 1]) {
    const hx = px * 2.6 * side;
    const s2 = sw * side * stride;
    const footX = px * 3 * side + fx * s2;
    const footY = py * 3 * side + fy * s2 * 0.5 - Math.max(0, -sw * side) * (o.moving ? 2 : 0);
    limb2(g, hx + lean * fx * 0.3, hipY, hx + fx * (kneeOut + s2 * 0.4), (hipY + footY) / 2 - k * 1, footX, footY, 4.2, '#161a21');
    ell(g, footX + fx * 1.2, footY, 2.6, 1.6, '#0d1014');
  }

  const tx = fx * lean;
  // Coat: a long shape from the shoulders to below the hips.
  const hem = hipY + 6 - k * 3;
  const flare = 7.6 + (o.moving ? Math.abs(sw) * 0.8 : 0);
  g.fillStyle = coat;
  g.beginPath();
  g.moveTo(tx - 6.4, shY);
  g.lineTo(tx + 6.4, shY);
  g.lineTo(tx * 0.5 + flare, hem);
  g.lineTo(tx * 0.5 - flare, hem);
  g.closePath();
  g.fill();
  // The lit half.
  g.fillStyle = coatLit;
  g.beginPath();
  g.moveTo(tx + 1, shY);
  g.lineTo(tx + 6.4, shY);
  g.lineTo(tx * 0.5 + flare, hem);
  g.lineTo(tx * 0.5 + 1.5, hem);
  g.closePath();
  g.fill();
  if (fy > 0.05) {
    // Scarf and the line of the coat's opening.
    g.fillStyle = '#7a2434';
    g.beginPath();
    g.moveTo(tx + fx * 2 - 2.6, shY + 0.5);
    g.lineTo(tx + fx * 2 + 2.6, shY + 0.5);
    g.lineTo(tx + fx * 2.5, shY + 6);
    g.closePath();
    g.fill();
    limb(g, tx + fx * 2.5, shY + 6, tx * 0.5 + fx * 2, hem - 1, 0.8, '#10141a');
  }

  // Arms.
  const armLen = 13 - k * 3;
  for (const side of [-1, 1]) {
    const sx = tx + px * 6.2 * side;
    const sy = shY + 2 + py * 2 * side;
    let hx = sx + px * 1.2 * side - fx * sw * side * 3.2;
    let hy = sy + armLen - Math.abs(sw) * 1;
    if (o.act === 'plug' || o.act === 'use' || o.act === 'aim') {
      hx = sx + fx * 9;
      hy = sy + 2 + fy * 4.5;
    } else if (o.act === 'throw' && side === 1) {
      hx = sx + fx * 6;
      hy = sy - 8;
    } else if (o.carry) {
      hx = sx - px * 2 * side;
      hy = shY - 3;
    }
    limb2(g, sx, sy, (sx + hx) / 2 + px * 1.6 * side, (sy + hy) / 2 + 1.5, hx, hy, 3.3, side === 1 ? coatLit : coat);
    ell(g, hx, hy, 1.7, 1.7, '#d8a88a');
    if (o.act === 'aim' && side === 1) {
      limb(g, hx, hy, hx + fx * 6, hy + fy * 3, 2.2, '#11151b');
      ell(g, hx + fx * 6, hy + fy * 3, 1.3, 1.3, '#28e0ff');
    }
  }

  // A machine over the shoulders.
  if (o.carry) {
    g.save();
    g.translate(tx, shY - 4);
    g.rotate(0.12 + fx * 0.1);
    g.fillStyle = '#56636f';
    g.fillRect(-11, -4, 22, 7);
    g.fillStyle = '#3c4752';
    g.fillRect(-11, -4, 9, 7);
    g.fillStyle = '#727f8c';
    g.fillRect(9, -5, 6, 8);
    limb(g, -10, 2, -13, 9, 2, '#3a4450');
    limb(g, -6, 2, -8, 10, 2, '#3a4450');
    g.restore();
  }

  // Head, beard, glasses, hat.
  const hx = tx + fx * 1.4;
  ell(g, hx, headY, 4.5, 4.8, fy < -0.25 ? '#3a2b22' : '#d8a88a');
  if (fy >= -0.25) {
    // Hair at the back and sides, then the beard over the lower face.
    ell(g, hx - fx * 2.2, headY - 0.4, 3.6, 4.4, '#3a2b22');
    ell(g, hx + fx * 0.4, headY - 0.2, 3.9, 4.2, '#d8a88a');
    ell(g, hx + fx * 1.3, headY + 2.4, 3.9, 3.3, '#35261c');
    if (fy > 0) {
      g.fillStyle = '#0c1016';
      g.fillRect(hx + fx * 1.6 - 3.4, headY - 1.6, 6.8, 1.5);
      g.fillStyle = 'rgba(120,230,255,0.9)';
      g.fillRect(hx + fx * 1.6 - 2.6, headY - 1.4, 1.6, 0.9);
      g.fillRect(hx + fx * 1.6 + 1.0, headY - 1.4, 1.6, 0.9);
    }
  }
  const hatY = headY - 3.6;
  ell(g, hx, hatY, 8.6, 3.4, '#0f1217');
  ell(g, hx, hatY - 0.5, 8.2, 3.0, '#1a1e26');
  g.fillStyle = '#161a21';
  g.beginPath();
  g.moveTo(hx - 5, hatY - 0.5);
  g.quadraticCurveTo(hx - 5, hatY - 7.5, hx - 1.5, hatY - 6.6);
  g.quadraticCurveTo(hx, hatY - 5.6, hx + 1.5, hatY - 6.6);
  g.quadraticCurveTo(hx + 5, hatY - 7.5, hx + 5, hatY - 0.5);
  g.closePath();
  g.fill();
  g.fillStyle = '#6a1f2c';
  g.fillRect(hx - 5, hatY - 2.2, 10, 1.5);
}

/**
 * A machine. o: { kind, fx, fy, lx, ly (look direction on screen), walk,
 * moving, tone, aim (bool), loop (bool), t (time) }
 */
export function drawRobot(g, o) {
  const { fx, fy } = o;
  const eye = STATE_COLOR[o.tone] || STATE_COLOR.calm;
  const sw = o.moving ? Math.sin(o.walk) : 0;
  const px = -fy;
  const py = fx * 0.5;
  const big = o.kind === 'enforcer';
  const tall = o.kind === 'overseer';
  const metal = big ? '#4b5562' : tall ? '#2a2f40' : '#74828f';
  const metalDark = big ? '#333b46' : tall ? '#1a1e2b' : '#515d69';
  const joint = '#262d36';
  const bob = o.loop ? Math.sin(o.t * 9) * 0.6 : o.moving ? Math.abs(sw) * 0.8 : 0;

  const hipY = (tall ? -24 : big ? -17 : -16) - bob;
  const stride = o.moving ? (big ? 4 : 5) : 0;
  if (tall) {
    // The Overseer glides: a long skirt of plating instead of legs.
    g.fillStyle = metalDark;
    g.beginPath();
    g.moveTo(-5, hipY - 8);
    g.lineTo(5, hipY - 8);
    g.lineTo(8, -3);
    g.lineTo(-8, -3);
    g.closePath();
    g.fill();
    g.fillStyle = metal;
    g.beginPath();
    g.moveTo(0.5, hipY - 8);
    g.lineTo(5, hipY - 8);
    g.lineTo(8, -3);
    g.lineTo(1.5, -3);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255,60,210,0.8)';
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(-7.4, -4.5);
    g.lineTo(7.4, -4.5);
    g.stroke();
    ell(g, 0, -1.5, 6, 2.2, 'rgba(255,60,210,0.18)');
  } else {
    for (const side of [-1, 1]) {
      const hx = px * (big ? 4.4 : 3) * side;
      const s2 = sw * side * stride;
      const footX = px * (big ? 5 : 3.4) * side + fx * s2;
      const footY = py * 3 * side + fy * s2 * 0.5 - Math.max(0, -sw * side) * (o.moving ? 2.2 : 0);
      // A backward knee makes it read as a machine.
      limb2(g, hx, hipY, hx - fx * 3.2 + fx * s2 * 0.3, hipY * 0.48 + footY * 0.5, footX, footY, big ? 4 : 2.6, joint);
      g.fillStyle = metalDark;
      g.fillRect(footX - 3 + fx * 1.5, footY - 1.6, 6, 2.6);
    }
  }

  // Torso.
  const tw = big ? 9.5 : tall ? 5.6 : 6.4;
  const tTop = hipY - (big ? 19 : tall ? 21 : 15);
  g.fillStyle = metalDark;
  g.fillRect(-tw, tTop, tw * 2, hipY - tTop);
  g.fillStyle = metal;
  g.fillRect(-tw + tw * 0.9, tTop, tw * 1.1, hipY - tTop);
  if (big) {
    // Shoulder plates and a hazard chevron.
    g.fillStyle = '#5c6877';
    g.fillRect(-tw - 3, tTop - 1, 6, 6);
    g.fillRect(tw - 3, tTop - 1, 6, 6);
    if (fy > -0.2) {
      g.strokeStyle = '#ffb020';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(fx * 3 - 4, tTop + 7);
      g.lineTo(fx * 3, tTop + 11);
      g.lineTo(fx * 3 + 4, tTop + 7);
      g.stroke();
    }
  } else if (tall) {
    g.strokeStyle = 'rgba(255,60,210,0.75)';
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(fx * 2, tTop + 2);
    g.lineTo(fx * 2, hipY - 2);
    g.stroke();
  } else if (fy > -0.2) {
    g.fillStyle = eye;
    g.globalAlpha *= 0.8;
    g.fillRect(fx * 3 - 1.2, tTop + 4, 2.4, 2.4);
    g.globalAlpha /= 0.8;
  }

  // Arms.
  for (const side of [-1, 1]) {
    const sx = px * (tw + 1.4) * side;
    const sy = tTop + 3 + py * 2 * side;
    let hx = sx - fx * sw * side * 3;
    let hy = sy + (big ? 13 : 12);
    if (o.aim && side === 1) {
      hx = sx + o.lx * 9;
      hy = sy + 3 + o.ly * 5;
    }
    limb2(g, sx, sy, (sx + hx) / 2 - fx * 1.5, (sy + hy) / 2, hx, hy, big ? 3.4 : 2.2, joint);
    if (o.aim && side === 1) {
      limb(g, hx, hy, hx + o.lx * 7, hy + o.ly * 3.5, 2.4, '#0e1217');
      ell(g, hx + o.lx * 7.5, hy + o.ly * 3.8, 1.4, 1.4, '#ff4545');
    }
  }

  // Head, turned toward where it is looking.
  const lx = o.lx;
  const ly = o.ly;
  const hw = big ? 5.2 : tall ? 3.8 : 6;
  const hh = big ? 6 : tall ? 9 : 6.6;
  const hY = tTop - hh - 1.5;
  const hX = lx * 1.5;
  g.fillStyle = joint;
  g.fillRect(-1.5, tTop - 2.5, 3, 3);
  g.fillStyle = metalDark;
  g.fillRect(hX - hw, hY, hw * 2, hh);
  g.fillStyle = big ? '#5c6877' : tall ? '#353b50' : '#8b98a5';
  g.fillRect(hX - hw + hw * 0.9, hY, hw * 1.1, hh);
  if (ly > -0.35) {
    // The eye: the one part that tells you its mood.
    g.save();
    g.shadowColor = eye;
    g.shadowBlur = 7;
    g.fillStyle = eye;
    if (big) {
      g.beginPath();
      g.arc(hX + lx * 3, hY + hh * 0.5, 2.1, 0, TAU);
      g.fill();
    } else if (tall) {
      for (let n = 0; n < 3; n++) {
        g.beginPath();
        g.arc(hX + lx * 2, hY + 2.2 + n * 2.4, 0.95, 0, TAU);
        g.fill();
      }
    } else g.fillRect(hX + lx * 3.2 - 3.6, hY + 2.2, 7.2, 2.3);
    g.restore();
  } else {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(hX - hw + 1.5, hY + 2, hw * 2 - 3, 1);
    g.fillRect(hX - hw + 1.5, hY + 4, hw * 2 - 3, 1);
  }
  if (!tall) {
    limb(g, hX - hw + 1.5, hY, hX - hw + 0.5, hY - 6, 0.9, joint);
    ell(g, hX - hw + 0.5, hY - 6.5, 1, 1, o.tone === 'alert' ? '#ff4545' : '#ff9c3a');
  } else {
    g.strokeStyle = 'rgba(255,60,210,0.9)';
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(hX, hY - 3, 5.5, 1.8, 0, 0, TAU);
    g.stroke();
  }
  return hY;
}

/** A machine that has been switched off, lying on the ground. */
export function drawBody(g, o) {
  const big = o.kind === 'enforcer';
  const tall = o.kind === 'overseer';
  const col = big ? '#434d59' : tall ? '#252a39' : '#5d6a76';
  const dark = big ? '#2d343e' : tall ? '#171b27' : '#414c57';
  ell(g, 0, 1, 15, 7, 'rgba(0,0,0,0.35)');
  g.save();
  // Lie along the facing, in the ground plane: o.facing is the world angle.
  const c = Math.cos(o.facing);
  const sn = Math.sin(o.facing);
  g.transform((c - sn) * 0.707, (c + sn) * 0.354, (-sn - c) * 0.707, (c - sn) * 0.354, 0, 0);
  g.fillStyle = dark;
  g.fillRect(-12, -4.5, 15, 9);
  g.fillStyle = col;
  g.fillRect(-12, -4.5, 15, 4.5);
  g.fillStyle = col;
  g.fillRect(4, -3.5, 7, 7);
  g.fillStyle = '#0b0e12';
  g.fillRect(8.5, -2.5, 2, 5);
  g.strokeStyle = '#262d36';
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-12, -3);
  g.lineTo(-19, -5.5);
  g.moveTo(-12, 3);
  g.lineTo(-18, 6);
  g.moveTo(-3, -4.5);
  g.lineTo(-1, -9);
  g.moveTo(-3, 4.5);
  g.lineTo(0, 9);
  g.stroke();
  g.restore();
}

/** A camera on its bracket. z is drawn by the caller translating up. */
export function drawCamera(g, o) {
  const eye = o.off ? STATE_COLOR.off : STATE_COLOR[o.tone] || STATE_COLOR.calm;
  // Bracket down to whatever it is fixed to.
  g.strokeStyle = '#141a21';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, 16);
  g.lineTo(0, 2);
  g.stroke();
  g.fillStyle = '#232b35';
  g.fillRect(-4, 13, 8, 5);
  g.save();
  g.rotate(Math.atan2(o.ly + 0.4, o.lx));
  g.fillStyle = '#1f2730';
  g.fillRect(-10, -6, 20, 12);
  g.fillStyle = '#566270';
  g.fillRect(-10, -6, 20, 4.5);
  g.fillStyle = '#39434f';
  g.fillRect(-12, -7.5, 17, 2.5);
  g.fillStyle = '#0a0d11';
  g.fillRect(10, -4.5, 4, 9);
  g.restore();
  if (!o.off) {
    g.save();
    g.shadowColor = eye;
    g.shadowBlur = 10;
    ell(g, o.lx * 12, (o.ly + 0.4) * 8.5, 2.6, 2.6, eye);
    g.restore();
    ell(g, 0, -9, 1.3, 1.3, '#ff4545');
  }
}

/**
 * A figure from a sprite sheet. `sheets` is assets.chars; `base` names a pair
 * of sheets, base_front (walking toward the lower right) and base_back (toward
 * the upper right); the other two directions are mirror images. `st` keeps
 * which way it last faced so it does not flicker when moving almost straight
 * along an axis. Returns the height drawn, or 0 when there is no such sheet.
 */
export function drawSheet(g, sheets, base, st, fx, fy, phase, moving, idleBeat = 0) {
  if (st.back === undefined) st.back = fy < 0;
  else if (st.back && fy > 0.15) st.back = false;
  else if (!st.back && fy < -0.15) st.back = true;
  if (st.left === undefined) st.left = fx < 0;
  else if (st.left && fx > 0.15) st.left = false;
  else if (!st.left && fx < -0.15) st.left = true;
  const sh = sheets[`${base}_${st.back ? 'back' : 'front'}`] || sheets[`${base}_front`];
  if (!sh) return 0;
  const gesture = !moving && sh.gesture;
  const strip = gesture || sh;
  let frame = sh.idle;
  if (moving) frame = ((Math.floor(phase) % sh.n) + sh.n) % sh.n;
  else if (gesture) frame = gesture.frames[idleBeat] ?? 0;
  const sx = (strip.x || 0) + frame * strip.cw * 2;
  if (st.left) {
    g.save();
    g.scale(-1, 1);
  }
  g.drawImage(strip.img, sx, strip.y || 0, strip.cw * 2, sh.ch * 2, -strip.cw / 2, -sh.ch + 3, strip.cw, sh.ch);
  if (st.left) g.restore();
  return sh.ch;
}
