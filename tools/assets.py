#!/usr/bin/env python3
"""Turn the raw generated art in assets/raw into the files the game loads.

    python3 tools/assets.py            # process everything
    python3 tools/assets.py grass car  # only names containing these words

Textures are resized, made to tile, and saved as JPEG in assets/tex.
Props have their magenta background keyed out, are trimmed and scaled, and are
saved as PNG in assets/props at twice the size they are drawn at zoom 1.
Illustrations go to assets/ui. assets/manifest.json lists what exists and how
each texture maps onto the world; the game falls back to drawn stand-ins for
anything missing.

Needs Pillow and numpy.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
RAW = os.path.join(ROOT, 'assets', 'raw')

# name: (size in px, tiles one repeat covers, blend) — blend: 'xy' cross-fades
# both ways to hide the seam (soft, for irregular materials), 'x' only
# sideways, '' leaves a regular pattern alone.
TEXTURES = {
    # ground, seen from above
    'asphalt': (512, 5, 'xy'), 'dirt': (512, 5, 'xy'), 'gravel': (512, 4, 'xy'), 'rock': (512, 5, 'xy'),
    'forest': (512, 4, 'xy'), 'grass': (512, 4, 'xy'), 'water': (512, 5, 'xy'),
    'concrete': (256, 2, ''), 'pavement': (256, 2, ''), 'metal': (256, 2, ''), 'lab': (256, 2, ''),
    # tops of blocks
    'roof_concrete': (256, 3, 'xy'), 'roof_gravel': (256, 3, 'xy'), 'roof_metal': (256, 2, ''),
    'crate_top': (128, 1, ''), 'container_top': (256, 2, ''), 'server_top': (128, 1, ''),
    # sides of blocks, seen straight on
    'wall_concrete': (256, 2, 'x'), 'wall_brick': (256, 2, 'x'), 'wall_metal': (256, 2, ''), 'wall_lab': (256, 2, ''),
    'facade': (256, 2, ''), 'facade_tower': (256, 2, ''), 'wall_hall': (256, 2, 'x'), 'container': (256, 2, ''),
    'crate': (128, 1, ''), 'server': (128, 1, ''), 'cliff': (256, 2, 'x'), 'wall_glass': (256, 2, ''),
    # building facades: one storey, two tiles wide, used a half at a time (src/render/buildings.js)
    'fa_brick_base': (256, 2, ''), 'fa_brick_upper': (256, 2, ''), 'fa_concrete_base': (256, 2, ''),
    'fa_concrete_upper': (256, 2, ''), 'fa_stucco_base': (256, 2, ''), 'fa_stucco_upper': (256, 2, ''),
    'fa_tower_base': (256, 2, ''), 'fa_tower_upper': (256, 2, ''), 'hall_base': (256, 2, ''), 'fa_party': (256, 2, ''),
    'rural_moonwake': (256, 4, ''),
    'rural_stubble': (512, 4, 'xy'), 'rural_wheat': (512, 4, 'xy'),
    'rural_pasture': (512, 4, 'xy'), 'rural_track': (256, 2, ''),
    'rural_river': (512, 6, 'xy'), 'rural_apron': (256, 4, 'xy'),
    'rural_potfloor': (256, 4, ''), 'rural_ballast': (256, 3, 'xy'), 'rural_wall': (256, 2, ''),
    'rural_riprap': (256, 3, 'xy'), 'rural_gorge_a': (512, 6, 'xy'),
    'rural_canal_blocks': (512, 3, ''),
    'gulf_sand': (512, 6, 'xy'), 'gulf_asphalt': (512, 5, 'xy'), 'gulf_hardstand': (512, 14, 'xy'),
    'gulf_apron': (256, 3, ''), 'gulf_plaza': (256, 3, ''),
    'gulf_water': (512, 6, 'xy'), 'gulf_sabkha': (512, 5, 'xy'), 'gulf_floor': (256, 2, ''),
    'gulf_lobby': (256, 2, ''), 'gulf_curtain': (256, 2, ''), 'gulf_screen': (256, 2, ''), 'gulf_bronze': (256, 2, ''),
    'gulf_cladding': (256, 2, ''), 'gulf_louvres': (256, 2, ''),
}
# Facades whose lit windows, signs and lamps are found and recorded, so the game
# can switch each one on or off by itself.
LIT = {'fa_brick_base', 'fa_brick_upper', 'fa_concrete_base', 'fa_concrete_upper', 'fa_stucco_base',
       'fa_stucco_upper', 'fa_tower_base', 'fa_tower_upper', 'hall_base',
       'gulf_lobby', 'gulf_curtain', 'gulf_screen', 'gulf_bronze', 'gulf_cladding', 'gulf_louvres'}

# name: size at zoom 1 as ('w', px) or ('h', px), and how far below the image's
# bottom edge the point it stands on is, as a fraction of its height (negative
# raises the sprite's foot into the image, for things drawn with their base
# showing).
PROPS = {
    'tree_pine_1': ('h', 176, -0.02), 'tree_pine_2': ('h', 150, -0.03),
    'tree_oak_1': ('h', 150, -0.03), 'tree_oak_2': ('h', 144, -0.03),
    'bush_1': ('w', 84, -0.2), 'bush_2': ('w', 92, -0.2),
    'boulder_1': ('w', 76, -0.22), 'boulder_2': ('w', 74, -0.22), 'rock_small_1': ('w', 56, -0.25),
    'car_1': ('w', 112, -0.3), 'car_2': ('w', 112, -0.3),
    'barrel': ('w', 30, -0.12), 'transformer': ('w', 70, -0.2), 'cooler': ('w', 68, -0.25),
    'antenna': ('h', 104, -0.04), 'dumpster': ('w', 82, -0.22), 'terminal': ('h', 62, -0.08), 'breaker': ('h', 60, -0.1),
    # things that stand on roofs
    'roof_tank': ('w', 46, -0.12), 'roof_hut': ('w', 54, -0.2), 'roof_vents': ('w', 46, -0.18),
    'roof_skylight': ('w', 62, -0.3), 'roof_chiller': ('w', 76, -0.3), 'roof_billboard': ('w', 88, -0.06),
    'roof_mast': ('h', 118, -0.03),
    'rural_potroom': ('w', 628, -0.48), 'rural_potroom_west': ('w', 628, -0.48),
    'rural_casthouse': ('w', 321, -0.33), 'rural_silos': ('w', 286, -0.19),
    'rural_stack': ('h', 222, -0.12), 'rural_crane': ('w', 215, -0.22),
    'rural_bus': ('w', 196, -0.23), 'rural_barn': ('w', 240, -0.21),
    'rural_pylon': ('h', 189, -0.055), 'rural_siding': ('w', 320, -0.3),
    'rural_railbridge': ('w', 560, 0), 'rural_gantry': ('w', 130, -0.15),
    'rural_intake': ('w', 228, -0.5), 'rural_telegraph': ('h', 87, -0.015),
    'rural_canal_pumps': ('w', 190, -0.5),
    'rural_lift_intake': ('w', 64, -0.5), 'rural_lift_elbow': ('w', 54, -0.5),
    'rural_groundsignal': ('w', 29, -0.12),
    'rural_hopper': ('w', 103, -0.25), 'rural_pickup': ('w', 110, -0.24),
    'rural_ingots': ('w', 50, -0.27), 'rural_anodes': ('w', 56, -0.22),
    'rural_ladle': ('w', 50, -0.18), 'rural_carbon': ('w', 60, -0.24),
    'rural_drums': ('w', 43, -0.17), 'rural_pump': ('w', 68, -0.22),
    'rural_poplar': ('h', 146, -0.025), 'rural_willow': ('h', 105, -0.035),
    'rural_rick': ('w', 75, -0.19), 'rural_bale': ('w', 57, -0.19),
    'rural_rick_1': ('w', 67, -0.16), 'rural_rick_2': ('w', 70, -0.19),
    'rural_poplar_2': ('h', 135, -0.028),
    'rural_hedge': ('w', 76, -0.19), 'rural_sheaf': ('w', 65, -0.16),
    'rural_reeds': ('h', 32, -0.05), 'rural_trough': ('w', 47, -0.23),
    'rural_lamp': ('h', 109, -0.02), 'rural_deadpole': ('h', 111, -0.02),
    'rural_gate': ('w', 59, -0.24),
    'gpu_tray': ('w', 43, -0.13), 'quay_lighter': ('w', 165, -0.4),
    'port_lighter': ('w', 706, 0), 'port_receiving_crate': ('w', 89, -0.18),
    'port_relay': ('w', 107, -0.13),
    'port_canopy': ('w', 107, -0.16), 'port_feed': ('h', 93, -0.12),
    'port_pumps': ('w', 112, -0.24), 'port_rollers': ('w', 134, -0.25),
    'port_counter': ('w', 105, -0.17),
    'port_freight': ('w', 416, 0), 'port_training': ('w', 768, 0),
    'port_tide': ('w', 416, 0), 'port_dispatch': ('w', 288, 0),
    'gpu_box': ('w', 30, -0.12),
    'gulf_panel': ('w', 91, -0.33), 'gulf_palm': ('h', 151, -0.025), 'gulf_saltbush': ('w', 77, -0.19),
    'gulf_monument': ('h', 345, -0.14), 'gulf_atrium': ('w', 243, -0.23),
    'gulf_chillers': ('w', 237, -0.20), 'gulf_dish': ('w', 172, -0.12),
    'gulf_windtower': ('h', 254, -0.10),
    'gulf_palm_2': ('h', 142, -0.025), 'gulf_saltbush_2': ('w', 74, -0.19),
    'gulf_stone': ('w', 47, -0.23), 'gulf_bollard': ('h', 28, -0.13),
}

# Character sheets: a row of walk frames on magenta. name: (frames, height at zoom 1)
CHARS = {
    'eliezer_walk_front': (6, 62), 'eliezer_walk_back': (6, 62),
    'eliezer_sneak_front': (6, 46), 'eliezer_sneak_back': (6, 46),
    'daniel_walk_front': (6, 60), 'daniel_walk_back': (6, 60),
    'daniel_sneak_front': (6, 44), 'daniel_sneak_back': (6, 44),
    'jensen_walk_front': (6, 62), 'jensen_walk_back': (6, 62),
    'jensen_sneak_front': (6, 46), 'jensen_sneak_back': (6, 46),
    # Human guards: two looks, which say nothing about which of them is a spy.
    **{f'{who}_walk_{direction}': (6, 60) for who in ['handler', 'official_a', 'official_b'] for direction in ['front', 'back']},
    'handler_sneak_front': (6, 46), 'handler_sneak_back': (6, 46),
    'guard_a_walk_front': (6, 60), 'guard_a_walk_back': (6, 60),
    'guard_b_walk_front': (6, 60), 'guard_b_walk_back': (6, 60),
    'scout_walk_front': (6, 64), 'scout_walk_back': (6, 64),
    'enforcer_walk_front': (6, 76), 'enforcer_walk_back': (6, 76),
    'overseer_front': (1, 88), 'overseer_back': (1, 88),
}
# Bodies lying on the ground: name: width at zoom 1
BODIES = {'scout_body': 78, 'enforcer_body': 88, 'overseer_body': 92}

UI = {
    'portrait': (384, 384), 'title_bg': (1536, 1024),
    'brief_stumbling': (1152, 768), 'brief_cluster': (1152, 768), 'brief_covert': (1152, 768),
    'brief_night_tide': (1152, 768),
    'brief_steal': (1152, 768),
    # The pictures on the weapons' field notes.
    'weapon_plug': (512, 512), 'weapon_clip': (512, 512), 'weapon_pad': (512, 512), 'weapon_emp': (512, 512),
    # Daniel: his portrait, and the pictures for his four skills.
    'portrait_daniel': (384, 384),
    'weapon_forecast': (512, 512), 'weapon_slow': (512, 512), 'weapon_race': (512, 512), 'weapon_whistle': (512, 512),
    # Jensen: his portrait, and the pictures for his four skills.
    'portrait_jensen': (384, 384),
    'weapon_charm': (512, 512), 'weapon_gift': (512, 512), 'weapon_throttle': (512, 512), 'weapon_update': (512, 512), 'note_freight': (512, 512),
}

# The interface's own pieces (assets/hud/): the metal plate its panels are made of (tiled), and the keyed
# frames for the portrait, a skill's socket and the console's top edge. name: (kind, width in pixels).
HUD = {
    'hud_plate': ('tile', 512),
    'hud_bezel': ('frame', 256), 'hud_slot': ('frame', 160), 'hud_bar': ('frame', 1400),
}

def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def make_tileable(a, mode, band=0.28):
    """Cross-fade the picture with a copy of itself shifted by half, so the
    edges of the result come from the unbroken middle of the original."""
    h, w = a.shape[:2]
    ys = np.minimum(np.arange(h), h - 1 - np.arange(h)) / (h * band)
    xs = np.minimum(np.arange(w), w - 1 - np.arange(w)) / (w * band)
    wx = smooth(xs)[None, :, None]
    wy = smooth(ys)[:, None, None]
    if mode == 'xy':
        weight = np.minimum(wx, wy)
        shifted = np.roll(a, (h // 2, w // 2), axis=(0, 1))
    else:
        weight = wx * np.ones((h, 1, 1))
        shifted = np.roll(a, w // 2, axis=1)
    return a * weight + shifted * (1 - weight)


# Roughly where each lit window, sign or lamp is in a facade (fractions of the
# picture); the exact outline is then found from the brightness. A facade not
# listed here has its lit patches found automatically, which tends to pick out
# single panes and lamps rather than whole windows.
WINDOWS = {
    'gulf_curtain': [[0.03, 0.07, 0.23, 0.25], [0.27, 0.07, 0.48, 0.25],
                     [0.52, 0.07, 0.73, 0.25], [0.77, 0.07, 0.98, 0.25]],
    'gulf_bronze': [[0.02, 0.27, 0.48, 0.34], [0.52, 0.27, 0.98, 0.34]],
    'gulf_lobby': [[0.12, 0.44, 0.14, 0.68], [0.52, 0.25, 0.94, 0.31]],
    'gulf_cladding': [[0.02, 0.14, 0.49, 0.26], [0.51, 0.14, 0.98, 0.26]],
    'gulf_louvres': [[0.07, 0.09, 0.45, 0.16], [0.55, 0.09, 0.92, 0.16]],
    'gulf_screen': [],  # a perforated veil over the glazing; solid portions always keep their stone finish
    'fa_brick_base': [[0.04, 0.13, 0.48, 0.27], [0.82, 0.31, 0.92, 0.40]],
    'fa_brick_upper': [[0.13, 0.22, 0.38, 0.72], [0.63, 0.22, 0.88, 0.72]],
    'fa_concrete_base': [[0.07, 0.28, 0.46, 0.82]],
    'fa_concrete_upper': [[0.03, 0.31, 0.44, 0.58], [0.53, 0.31, 0.95, 0.58]],
    'fa_stucco_base': [[0.62, 0.28, 0.78, 0.38]],
    'fa_stucco_upper': [[0.14, 0.27, 0.40, 0.58], [0.61, 0.27, 0.88, 0.58]],
    'fa_tower_base': [[0.10, 0.16, 0.46, 0.84], [0.54, 0.16, 0.90, 0.84]],
    'fa_tower_upper': [[0.01, 0.10, 0.245, 0.83], [0.255, 0.10, 0.49, 0.83], [0.515, 0.10, 0.75, 0.83], [0.76, 0.10, 0.99, 0.83]],
}


def fit_windows(a, rough):
    """Tighten each rough rectangle onto the lit pixels inside it, and take their colour."""
    n = 128
    small = np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((n, n), Image.LANCZOS), dtype=np.float32)
    lum = small.mean(axis=2)
    wall = float(np.median(lum))
    out = []
    for x0, y0, x1, y1 in rough:
        ax, ay, bx, by = int(x0 * n), int(y0 * n), int(np.ceil(x1 * n)), int(np.ceil(y1 * n))
        part = lum[ay:by, ax:bx]
        lit = part > wall + 14
        if lit.sum() < 6:
            continue
        ys, xs = np.where(lit)
        rx0, rx1, ry0, ry1 = ax + xs.min(), ax + xs.max() + 1, ay + ys.min(), ay + ys.max() + 1
        col = small[ay:by, ax:bx][part > np.percentile(part, 70)].mean(axis=0)
        col = col * (255.0 / max(col.max(), 1))
        out.append([round(rx0 / n, 3), round(ry0 / n, 3), round(rx1 / n, 3), round(ry1 / n, 3), '#%02x%02x%02x' % tuple(int(v) for v in col)])
    return out


def lit_regions(a):
    """Bright patches in a dark facade: [x0, y0, x1, y1, colour] as fractions of the picture."""
    small = np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((96, 96), Image.LANCZOS), dtype=np.float32)
    bright = small.max(axis=2)
    lum = small.mean(axis=2)
    # Lit means well above the wall's own brightness, and bright in its strongest channel.
    mask = (bright > max(120.0, float(np.percentile(bright, 80)) + 35)) & (lum > float(np.median(lum)) + 30)
    seen = np.zeros_like(mask)
    out = []
    n = mask.shape[0]
    for y in range(n):
        for x in range(n):
            if not mask[y, x] or seen[y, x]:
                continue
            stack = [(y, x)]
            seen[y, x] = True
            cells = []
            while stack:
                cy, cx = stack.pop()
                cells.append((cy, cx))
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < n and 0 <= nx < n and mask[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            stack.append((ny, nx))
            if len(cells) < 18:  # specks: rivets, highlights
                continue
            ys = [c[0] for c in cells]
            xs = [c[1] for c in cells]
            col = np.mean([small[c[0], c[1]] for c in cells], axis=0)
            col = col * (255.0 / max(col.max(), 1))  # the hue at full strength
            out.append([round(min(xs) / n, 3), round(min(ys) / n, 3), round((max(xs) + 1) / n, 3), round((max(ys) + 1) / n, 3),
                        '#%02x%02x%02x' % tuple(int(v) for v in col)])
    # A window crossing the middle line belongs to both halves: split it there.
    split = []
    for r in out:
        if r[0] < 0.48 and r[2] > 0.52:
            split.append([r[0], r[1], 0.5, r[3], r[4]])
            split.append([0.5, r[1], r[2], r[3], r[4]])
        else:
            split.append(r)
    return split


def do_texture(name, size, span, blend):
    src = os.path.join(RAW, name + '.png')
    if not os.path.exists(src):
        return None
    im = Image.open(src).convert('RGB')
    a = np.asarray(im, dtype=np.float32)
    # Base exposure in moonlight. The renderer adds the local sodium and LED
    # pools afterwards. Keep the lighter limestone below a lit machine's value.
    moon = {'rural_stubble': (0.89, 0.92, 1.05), 'rural_wheat': (0.78, 0.83, 0.98),
            'rural_pasture': (0.64, 0.73, 1.02), 'rural_track': (0.82, 0.84, 0.96),
            'rural_apron': (0.77, 0.81, 0.91), 'rural_potfloor': (0.77, 0.84, 0.94),
            'rural_gorge_a': (0.93, 1.00, 1.13),
            'rural_canal_blocks': (0.80, 0.84, 0.94),
            'gulf_apron': (0.60, 0.65, 0.74), 'gulf_plaza': (0.79, 0.83, 0.90),
            'gulf_hardstand': (0.50, 0.51, 0.54),
            'gulf_sand': (1.22, 1.14, 1.04), 'gulf_sabkha': (1.10, 1.01, 0.87)}
    if name in moon:
        a *= moon[name]
    if blend:
        a = make_tileable(a, blend)
    out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((size, size), Image.LANCZOS)
    rel = f'assets/tex/{name}.jpg'
    out.save(os.path.join(ROOT, rel), quality=90)
    avg = np.asarray(out, dtype=np.float32).reshape(-1, 3).mean(axis=0)
    info = {'src': rel, 'span': span, 'color': '#%02x%02x%02x' % tuple(int(v) for v in avg)}
    if name in LIT:
        info['lit'] = fit_windows(a, WINDOWS[name]) if name in WINDOWS else lit_regions(a)
    return info


def key_magenta(im):
    a = np.asarray(im.convert('RGB'), dtype=np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = np.minimum(r, b) - g  # how magenta the pixel is
    alpha = 1 - smooth((m - 40) / 110)
    spill = np.clip(m, 0, None) * 0.95
    r2 = np.where(m > 8, r - spill, r)
    b2 = np.where(m > 8, b - spill, b)
    out = np.stack([np.clip(r2, 0, 255), g, np.clip(b2, 0, 255), alpha * 255], axis=-1)
    return out


def bridge_projection(rgba, width):
    # Inverse map the deck onto the 16-tile tangent. The four rail tips are
    # at raw x = 112/45 and 1498/1444. Ordinates below are rail glints
    # measured relative to y = .346*x, including the painting's slight taper.
    height, west_x, west_y = 444, (width - 512) / 2, 12
    y, x = np.indices((2 * height, 2 * width), dtype=np.float32) / 2
    dx = x - west_x
    cross = y - west_y - 0.5 * dx
    half_gauge = 0.29 * 32
    t = np.clip((cross + half_gauge) / (2 * half_gauge), 0, 1)
    along = (dx + (2 * t - 1) * half_gauge) / 512
    sx = (1 - t) * (112 + along * 1386) + t * (45 + along * 1399)
    columns = [112, 300, 500, 800, 1300, 1498]
    far = np.interp(sx, columns, [102, 105, 106, 106, 106, 105.5])
    near = np.interp(sx, columns, [161.6, 161.2, 161, 160.2, 159.2, 158])
    # Outside the gauge preserve verticals, including the masonry beneath
    # the sleepers, at half an iso pixel per source pixel.
    sy = 0.346 * sx + (1 - t) * far + t * near + 2 * (cross - np.clip(cross, -half_gauge, half_gauge))
    # Sample premultiplied colours so the keyed edge stays clean.
    rgba[..., :3] *= rgba[..., 3:4] / 255
    h, w = rgba.shape[:2]
    sx, sy = sx.clip(0, w - 2), sy.clip(0, h - 2)
    i, j = sx.astype(int), sy.astype(int)
    u, v = (sx - i)[..., None], (sy - j)[..., None]
    pixels = (1-v) * ((1-u)*rgba[j,i] + u*rgba[j,i+1]) + v * ((1-u)*rgba[j+1,i] + u*rgba[j+1,i+1])
    pixels[..., :3] *= 255 / np.maximum(1, pixels[..., 3:4])
    return Image.fromarray(pixels.clip(0, 255).astype(np.uint8)), (west_y + 128) / height - 1


# Register the painted near corner and both end elevations on the foundation.
# Roof heights remain vertical while the two eaves follow the 2:1 map grid.
# Values are footprint, near corner in the flipped painting, base at left/right
# as fractions of image height, and vertical pixels per source pixel at zoom 1.
PORT_FOUNDATIONS = {
    'port_freight': (10, 3, .75, .62, .84, .62),
    'port_training': (18, 6, .78, .59, .85, .88),
    'port_tide': (7, 6, .69, .82, .83, .62),
    'port_dispatch': (4, 5, .56, .72, .74, .55),
}


def register_port_building(source, spec):
    w, d, corner, left, right, elevation = spec
    source = source.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    sw, sh = source.size
    width, split = (w + d) * 64, w * 64
    height = int(2 * sh * elevation + max(w, d) * 32 + 2)
    mesh = []
    for x0, x1, u0, u1, base0, base1, rise0, rise1 in [
        (0, split, 0, sw * corner, sh * left, sh, w * 32, 0),
        (split, width, sw * corner, sw, sh, sh * right, 0, d * 32),
    ]:
        v0 = base0 - (height - rise0) / (2 * elevation)
        v1 = base1 - (height - rise1) / (2 * elevation)
        bottom = height / (2 * elevation)
        mesh.append(((x0, 0, x1, height), (u0, v0, u0, v0 + bottom, u1, v1 + bottom, u1, v1)))
    out = source.transform((width, height), Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)
    top = out.getchannel('A').getbbox()[1]
    out = out.crop((0, top, width, height))
    return out, -(w + d) * 16 / out.height


def do_prop(name, dim, px, foot):
    src = os.path.join(RAW, name + '.png')
    if not os.path.exists(src):
        return None
    source = Image.open(src)
    if name.startswith('port_'):
        art = source.convert('RGBA')
        if name in PORT_FOUNDATIONS:
            art, foot = register_port_building(art, PORT_FOUNDATIONS[name])
        else:
            factor = px * 2 / (art.width if dim == 'w' else art.height)
            art = art.resize((round(art.width * factor), round(art.height * factor)), Image.Resampling.LANCZOS)
        rel = f'assets/props/{name}.png'
        art.save(os.path.join(ROOT, rel), optimize=True)
        return {'src': rel, 'w': art.width / 2, 'h': art.height / 2, 'foot': foot}
    if name == 'rural_siding':
        # Remove a few pixels of perspective from the bogies. Each pair is
        # the raw x and y-.478*x at a wheel's point of tangency.
        treads = [(0,237.4), (244,237.4), (336,237.4), (526,242.6), (613,242.0),
                  (866,238.1), (957,237.6), (1149,239.8), (1241,238.8), (source.width,238.8)]
        mesh = []
        for (a, ya), (b, yb) in zip(treads, treads[1:]):
            da, db, h = ya - 239, yb - 239, source.height
            mesh.append(((a, 0, b, h), (a, da, a, h+da, b, h+db, b, db)))
        source = source.transform(source.size, Image.Transform.MESH, mesh, Image.Resampling.BICUBIC,
                                  fillcolor=(255, 0, 255))
    rgba = key_magenta(source)
    if name.startswith(('gulf_palm', 'gulf_saltbush', 'gulf_stone', 'gulf_panel')):
        rgba[..., :3] *= (0.80, 0.85, 0.92)
    if name.startswith('rural_') and name != 'rural_lamp':
        rgba[..., :3] *= (0.81, 0.85, 0.93)
    if name == 'rural_railbridge':
        out, foot = bridge_projection(rgba, px)
        rel = 'assets/props/rural_railbridge.png'
        out.save(os.path.join(ROOT, rel), optimize=True)
        return {'src': rel, 'w': out.width / 2, 'h': out.height / 2, 'foot': foot}
    alpha = rgba[..., 3]
    ys, xs = np.where(alpha > 24)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgba = rgba[y0:y1, x0:x1]
    # Resize with premultiplied alpha so the cut edge does not pick up a halo.
    pm = rgba.copy()
    pm[..., :3] *= pm[..., 3:4] / 255
    h, w = pm.shape[:2]
    scale = (px * 2) / (w if dim == 'w' else h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    # Register the two 17-bay elevations on the 2:1 grid. Their long eaves
    # measure 0.3895 and 0.3555 in the source paintings; a tile edge is 0.5.
    eave = {'rural_potroom': 0.3895, 'rural_potroom_west': 0.3555}.get(name)
    if eave:
        nh = round(nh * 0.5 / eave)
        foot = -nw / (4 * nh)  # near corner to the centre of the base
    if name == 'rural_siding':
        # The wheel treads follow raw y = .478*x + 239. Register the visible
        # wheels on the near rail, 0.29 tiles from the siding centreline.
        nh = round(nh * 0.5 / 0.478)
        tread = (0.478 * (x0 + w / 2) + 239 - y0) * nh / h
        foot = (tread - 2 * 0.29 * 32) / nh - 1
    if name == 'rural_canal_pumps':
        nh = round(nh * 0.5 / 0.40)  # painted pipe centreline onto the tile x axis
    small = np.asarray(Image.fromarray(pm.astype(np.uint8), 'RGBA').resize((nw, nh), Image.LANCZOS), dtype=np.float32)
    al = small[..., 3:4]
    small[..., :3] = np.where(al > 0, small[..., :3] * 255 / np.maximum(al, 1), 0)
    out = Image.fromarray(np.clip(small, 0, 255).astype(np.uint8), 'RGBA')
    rel = f'assets/props/{name}.png'
    out.save(os.path.join(ROOT, rel), optimize=True)
    return {'src': rel, 'w': nw / 2, 'h': nh / 2, 'foot': foot}


def runs_of(mask, min_gap):
    """Stretches of True in a 1-D mask, merging ones closer than min_gap."""
    runs = []
    start = None
    for x, v in enumerate(mask):
        if v and start is None:
            start = x
        elif not v and start is not None:
            runs.append([start, x])
            start = None
    if start is not None:
        runs.append([start, len(mask)])
    merged = []
    for r in runs:
        if merged and r[0] - merged[-1][1] < min_gap:
            merged[-1][1] = r[1]
        else:
            merged.append(r)
    return merged


def resize_rgba(rgba, scale):
    pm = rgba.copy()
    pm[..., :3] *= pm[..., 3:4] / 255
    h, w = pm.shape[:2]
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    small = np.asarray(Image.fromarray(np.clip(pm, 0, 255).astype(np.uint8), 'RGBA').resize((nw, nh), Image.LANCZOS), dtype=np.float32)
    al = small[..., 3:4]
    small[..., :3] = np.where(al > 0, small[..., :3] * 255 / np.maximum(al, 1), 0)
    return np.clip(small, 0, 255)


def do_char(name, frames, height):
    """Cut a row of frames apart and repack them into equal cells, each frame
    standing on the cell's bottom edge with its trunk on the cell's centre line,
    so the figure does not jitter when the frames are played."""
    src = os.path.join(RAW, name + '.png')
    if not os.path.exists(src):
        return None
    rgba = key_magenta(Image.open(src))
    solid = rgba[..., 3] > 60
    w = solid.shape[1]
    cols = solid.sum(axis=0) > 2
    runs = runs_of(cols, w * 0.012)
    runs = [r for r in runs if r[1] - r[0] > w * 0.02]
    if len(runs) != frames:
        print(f'  {name}: found {len(runs)} frames, expected {frames}; cutting evenly')
        runs = [[round(i * w / frames), round((i + 1) * w / frames)] for i in range(frames)]
    cut = []
    for x0, x1 in runs:
        part = rgba[:, x0:x1]
        ys = np.where((part[..., 3] > 60).any(axis=1))[0]
        part = part[ys.min():ys.max() + 1]
        cut.append(part)
    scale = (height * 2) / max(p.shape[0] for p in cut)
    small = [resize_rgba(p, scale) for p in cut]
    info = []
    for p in small:
        a = p[..., 3]
        hh = a.shape[0]
        top = a[: max(2, int(hh * 0.55))]
        xs = np.arange(a.shape[1])
        cx = float((top.sum(axis=0) * xs).sum() / max(1, top.sum()))
        info.append(cx)
    half = max(max(cx, p.shape[1] - cx) for p, cx in zip(small, info))
    cw = int(np.ceil(half)) * 2 + 4
    ch = max(p.shape[0] for p in small) + 4
    sheet = np.zeros((ch, cw * frames, 4), dtype=np.float32)
    widths = []
    for n, (p, cx) in enumerate(zip(small, info)):
        x = n * cw + cw // 2 - int(round(cx))
        y = ch - 2 - p.shape[0]
        sheet[y:y + p.shape[0], x:x + p.shape[1]] = p
        widths.append(p.shape[1])
    rel = f'assets/chars/{name}.png'
    Image.fromarray(sheet.astype(np.uint8), 'RGBA').save(os.path.join(ROOT, rel), optimize=True)
    # Standing still uses the frame with the feet closest together.
    return {'src': rel, 'n': frames, 'cw': cw / 2, 'ch': ch / 2, 'idle': int(np.argmin(widths))}


def do_ui(name, w, h):
    src = os.path.join(RAW, name + '.png')
    if not os.path.exists(src):
        return None
    im = Image.open(src).convert('RGB')
    # Centre-crop to the wanted shape, then resize.
    sw, sh = im.size
    want = w / h
    if sw / sh > want:
        nw = round(sh * want)
        im = im.crop(((sw - nw) // 2, 0, (sw - nw) // 2 + nw, sh))
    else:
        nh = round(sw / want)
        im = im.crop((0, (sh - nh) // 2, sw, (sh - nh) // 2 + nh))
    im = im.resize((w, h), Image.LANCZOS)
    rel = f'assets/ui/{name}.jpg'
    im.save(os.path.join(ROOT, rel), quality=86)
    return {'src': rel}



def do_hud(name, kind, width):
    src = os.path.join(RAW, name + '.png')
    if not os.path.exists(src):
        return None
    os.makedirs(os.path.join(ROOT, 'assets', 'hud'), exist_ok=True)
    if kind == 'tile':
        a = make_tileable(np.asarray(Image.open(src).convert('RGB'), dtype=np.float32), 'xy')
        out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((width, width), Image.LANCZOS)
        rel = f'assets/hud/{name}.jpg'
        out.save(os.path.join(ROOT, rel), quality=88)
        return {'src': rel, 'w': width, 'h': width}
    rgba = key_magenta(Image.open(src))
    # The painted background is not quite pure key colour: anything still nearly transparent goes.
    rgba[..., 3] = np.where(rgba[..., 3] < 24, 0, rgba[..., 3])
    ys, xs = np.nonzero(rgba[..., 3] > 0)
    rgba = rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    im = Image.fromarray(rgba.astype(np.uint8), 'RGBA')
    h = round(im.size[1] * width / im.size[0])
    im = im.resize((width, h), Image.LANCZOS)
    rel = f'assets/hud/{name}.png'
    im.save(os.path.join(ROOT, rel), optimize=True)
    return {'src': rel, 'w': width, 'h': h}


# Straighten the axes of the painted ground footprints to the map's 2:1
# projection. The shear is vertical so the steel columns stay upright.
CAMPUS = {
    'compute-hall': (0.066, 1.272), 'solar-hall': (-0.008, 1.316),
    'steel-frame': (0.013, 1.255), 'cooling-plant': (0.008, 1.31),
    'foundations': (0.0, 1.20),
}


def do_campus(name, shear, stretch):
    src = os.path.join(RAW, 'campus_' + name + '.png')
    if not os.path.exists(src):
        return
    im = Image.open(src).convert('RGBA')
    w, h = im.size
    top = max(0, -shear * w)
    im = im.transform((w, int(h * stretch + abs(shear * w) + 3)), Image.Transform.AFFINE,
                      (1, 0, 0, -shear / stretch, 1 / stretch, -top / stretch), Image.Resampling.BICUBIC)
    im = im.crop(im.getchannel('A').point(lambda a: 255 if a > 11 else 0).getbbox())
    im.thumbnail((1600, 1200), Image.Resampling.LANCZOS)
    dest = os.path.join(ROOT, 'assets', 'scenery', 'port')
    os.makedirs(dest, exist_ok=True)
    im.save(os.path.join(dest, name + '.webp'), quality=92, method=6)


def main():
    only = sys.argv[1:]
    want = lambda n: not only or any(o in n for o in only)
    for name, (shear, stretch) in CAMPUS.items():
        if want('campus_' + name):
            do_campus(name, shear, stretch)
    for d in ('tex', 'props', 'ui', 'chars'):
        os.makedirs(os.path.join(ROOT, 'assets', d), exist_ok=True)
    path = os.path.join(ROOT, 'assets', 'manifest.json')
    manifest = json.load(open(path)) if os.path.exists(path) else {}
    for key in ('tex', 'props', 'ui', 'chars'):
        manifest.setdefault(key, {})
    for name, (size, span, blend) in TEXTURES.items():
        if want(name):
            r = do_texture(name, size, span, blend)
            if r:
                manifest['tex'][name] = r
                print('tex  ', name, ('lit: %d' % len(r['lit'])) if 'lit' in r else '')
    for name, (dim, px, foot) in PROPS.items():
        if want(name):
            r = do_prop(name, dim, px, foot)
            if r:
                manifest['props'][name] = r
                print('prop ', name, r['w'], r['h'])
    for name, (frames, height) in CHARS.items():
        if want(name):
            r = do_char(name, frames, height)
            if r:
                manifest['chars'][name] = r
                print('char ', name, r['cw'], r['ch'], 'idle', r['idle'])
    for name, px in BODIES.items():
        if want(name):
            r = do_prop(name, 'w', px, -0.5)
            if r:
                r['src'] = r['src']
                manifest['props'][name] = r
                print('body ', name, r['w'], r['h'])
    for name, (w, h) in UI.items():
        if want(name):
            r = do_ui(name, w, h)
            if r:
                manifest['ui'][name] = r
                print('ui   ', name)
    manifest.setdefault('hud', {})
    for name, (kind, width) in HUD.items():
        if want(name):
            r = do_hud(name, kind, width)
            if r:
                manifest['hud'][name] = r
                print('hud  ', name, r['w'], r['h'])
    json.dump(manifest, open(path, 'w'), indent=1)
    print('wrote assets/manifest.json')


if __name__ == '__main__':
    main()
