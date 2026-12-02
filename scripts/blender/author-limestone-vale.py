"""Blender 4.5 LTS authoring script for Chapter XX (Limestone Vale) terrain art.

Generates a single self-contained GLB (`src/assets3d/limestone-vale.glb`) containing:
  - All 10 Chapter XX terrain/cliff/rock/ramp/ford meshes:
      straight-cliff, stepped-cliff, inner-corner, outer-corner, base-plateau,
      outcrop, mossy-rock, scree, ramp, gravel
  - One crisp 2048x2048 painterly AoE2:DE-inspired shared texture atlas (JPEG)
    covering stratified limestone faces, lush overhanging emerald moss caps,
    weathered talus scree, and golden-ochre cobble-bordered dirt/pebble ford.
  - One shared PBR material (`Limestone Vale terrain`) + baked vertex colors
    (crevice AO, sunlit ridge highlights, dark base grounding) so every asset
    renders crisply on both WebGPU and WebGL2 with minimal draw calls.
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix, noise
import numpy as np


def parse_output_path():
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1:]
        if args:
            return os.path.abspath(args[0])
    return os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "assets3d", "limestone-vale.glb"))


# ---------------------------------------------------------------------------
# Fast deterministic vectorized 2D tileable/procedural noise via NumPy for
# crafting a crisp, painterly 2048x2048 AoE2:DE limestone + moss + earth atlas
# ---------------------------------------------------------------------------

def _hash2(ix, iy, seed):
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = n ^ (n >> 16)
    return (n & 0xFFFFFF).astype(np.float32) / float(0x1000000)


def value_noise_2d(u, v, freq_x, freq_y, seed):
    x = u * freq_x
    y = v * freq_y
    ix = np.floor(x).astype(np.int64)
    iy = np.floor(y).astype(np.int64)
    fx = (x - ix).astype(np.float32)
    fy = (y - iy).astype(np.float32)
    sx = fx * fx * (3.0 - 2.0 * fx)
    sy = fy * fy * (3.0 - 2.0 * fy)
    x0 = ix % freq_x
    x1 = (ix + 1) % freq_x
    y0 = iy % freq_y
    y1 = (iy + 1) % freq_y
    a = _hash2(x0, y0, seed)
    b = _hash2(x1, y0, seed)
    c = _hash2(x0, y1, seed)
    d = _hash2(x1, y1, seed)
    return (a * (1.0 - sx) + b * sx) * (1.0 - sy) + (c * (1.0 - sx) + d * sx) * sy


def fbm_2d(u, v, base_x, base_y, octaves, seed):
    total = np.zeros_like(u, dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for o in range(octaves):
        fx = base_x * (1 << o)
        fy = base_y * (1 << o)
        total += value_noise_2d(u, v, fx, fy, seed + o * 97) * amp
        norm += amp
        amp *= 0.52
    return total / max(norm, 1e-6)


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def build_painterly_atlas(size=2048):
    """Build a rich 4-quadrant AoE2:DE painterly limestone, moss, scree & ford atlas.

    UV layout (standard OpenGL/glTF v=0 bottom, v=1 top):
      - Q1 Top-Left     (u in [0.0, 0.5], v in [0.5, 1.0]): Stratified chiseled limestone cliff face
      - Q2 Top-Right    (u in [0.5, 1.0], v in [0.5, 1.0]): Lush sunlit emerald-lime moss & grass cap
      - Q3 Bottom-Left  (u in [0.0, 0.5], v in [0.0, 0.5]): Broken limestone talus scree & mossy boulders
      - Q4 Bottom-Right (u in [0.5, 1.0], v in [0.0, 0.5]): Warm golden-ochre wagon ramp & river cobbles
    """
    half = size // 2
    lin = (np.arange(half, dtype=np.float32) + 0.5) / float(half)
    uu, vv = np.meshgrid(lin, lin)  # shape (half, half), vv=0 bottom of quadrant, vv=1 top

    # --- Q1: Stratified Chiseled Limestone Cliff Face ---
    warp = (fbm_2d(uu, vv, 4, 4, 4, 101) - 0.5) * 0.14
    bed_v = vv + warp * 0.55
    strata_macro = np.sin(bed_v * math.pi * 16.0) * 0.5 + 0.5
    strata_fine = np.sin(bed_v * math.pi * 44.0 + fbm_2d(uu, vv, 8, 8, 3, 131) * 4.0) * 0.5 + 0.5
    ledge_lip = smoothstep(0.68, 0.94, strata_macro)
    bed_crack = 1.0 - smoothstep(0.03, 0.16, np.abs(np.sin(bed_v * math.pi * 10.0 + warp * 5.0)))
    vert_fissure = 1.0 - smoothstep(0.02, 0.13, np.abs(np.sin((uu + warp * 0.8) * math.pi * 12.0 + strata_macro * 0.6)))
    rock_grain = fbm_2d(uu, vv, 16, 16, 4, 173)
    rock_micro = value_noise_2d(uu, vv, 128, 128, 211)
    mineral_ochre = smoothstep(0.56, 0.86, fbm_2d(uu, vv, 6, 8, 3, 251))
    # Moss creeping down from the top cliff lip (vv near 1.0) & resting on horizontal ledges
    top_moss = smoothstep(0.72, 0.96, vv + (fbm_2d(uu, vv, 10, 6, 3, 293) - 0.5) * 0.24)
    ledge_moss = smoothstep(0.76, 0.95, strata_macro) * smoothstep(0.52, 0.78, fbm_2d(uu, vv, 12, 12, 3, 317)) * 0.48
    moss_mask = np.clip(top_moss * 0.92 + ledge_moss, 0.0, 1.0)

    # Bright sun-bleached pale limestone slabs -> cool shadow stone -> sharp dark slate crevices (Screenshots 2-4!)
    pale_stone = np.array([0.85, 0.82, 0.73], dtype=np.float32)
    cool_stone = np.array([0.59, 0.60, 0.56], dtype=np.float32)
    ochre_stone = np.array([0.80, 0.69, 0.50], dtype=np.float32)
    crevice_col = np.array([0.23, 0.24, 0.22], dtype=np.float32)
    moss_bright = np.array([0.36, 0.55, 0.19], dtype=np.float32)
    moss_dark = np.array([0.20, 0.34, 0.13], dtype=np.float32)

    t_tone = np.clip(rock_grain * 0.52 + strata_fine * 0.26 + ledge_lip * 0.40, 0.0, 1.0)[..., None]
    q1 = cool_stone * (1.0 - t_tone) + pale_stone * t_tone
    q1 = q1 * (1.0 - mineral_ochre[..., None] * 0.34) + ochre_stone * (mineral_ochre[..., None] * 0.34)
    # Sunlit horizontal slab rim + micro chisel grit
    q1 += ledge_lip[..., None] * np.array([0.12, 0.11, 0.09], dtype=np.float32)
    q1 *= (0.91 + 0.16 * rock_micro[..., None])
    # Darken deep bedding joints & vertical fracture fissures
    cracks = np.clip(bed_crack * 0.68 + vert_fissure * 0.64, 0.0, 0.86)[..., None]
    q1 = q1 * (1.0 - cracks) + crevice_col * cracks
    # Subtle natural mossy lip creeping over the very top edge
    moss_shade = (0.35 + 0.65 * fbm_2d(uu, vv, 16, 16, 3, 353))[..., None]
    moss_col = moss_dark * (1.0 - moss_shade) + moss_bright * moss_shade
    q1 = q1 * (1.0 - moss_mask[..., None] * 0.85) + moss_col * (moss_mask[..., None] * 0.85)

    # --- Q2: Natural Valley-Matched Moss & Grass Cliff Crown (fuses seamlessly with plateau turf!) ---
    turf_macro = fbm_2d(uu, vv, 6, 6, 4, 401)
    turf_med = fbm_2d(uu, vv, 20, 20, 4, 439)
    turf_blades = value_noise_2d(uu, vv, 96, 96, 479) * 0.6 + value_noise_2d(uu, vv, 192, 192, 509) * 0.4
    clover_sun = smoothstep(0.54, 0.86, turf_macro * 0.65 + turf_med * 0.35)
    ochre_fleck = smoothstep(0.60, 0.88, fbm_2d(uu, vv, 10, 10, 3, 541))
    pebble_rim = smoothstep(0.66, 0.88, fbm_2d(uu, vv, 24, 24, 3, 577)) * smoothstep(0.55, 0.92, np.abs(vv - 0.5) * 2.0)

    grass_deep = np.array([0.21, 0.36, 0.14], dtype=np.float32)
    grass_mid = np.array([0.35, 0.54, 0.19], dtype=np.float32)
    grass_sun = np.array([0.48, 0.64, 0.25], dtype=np.float32)
    earth_warm = np.array([0.66, 0.52, 0.31], dtype=np.float32)

    q2 = grass_deep * (1.0 - turf_med[..., None]) + grass_mid * turf_med[..., None]
    q2 = q2 * (1.0 - clover_sun[..., None] * 0.62) + grass_sun * (clover_sun[..., None] * 0.62)
    q2 = q2 * (1.0 - ochre_fleck[..., None] * 0.34) + earth_warm * (ochre_fleck[..., None] * 0.34)
    q2 = q2 * (1.0 - pebble_rim[..., None] * 0.52) + pale_stone * (pebble_rim[..., None] * 0.52)
    q2 *= (0.87 + 0.24 * turf_blades[..., None])

    # --- Q3: Weathered Limestone Scree, Chiseled Boulders & Moss Pockets ---
    scree_a = fbm_2d(uu, vv, 10, 10, 4, 613)
    scree_b = fbm_2d(uu, vv, 28, 28, 3, 647)
    scree_stones = smoothstep(0.36, 0.66, scree_b + (scree_a - 0.5) * 0.35)
    scree_crack = 1.0 - smoothstep(0.06, 0.24, np.abs(scree_b - 0.48))
    scree_moss = smoothstep(0.56, 0.80, fbm_2d(uu, vv, 8, 8, 3, 683)) * (1.0 - scree_stones * 0.65)
    scree_micro = value_noise_2d(uu, vv, 128, 128, 709)

    humus = np.array([0.27, 0.25, 0.19], dtype=np.float32)
    boulder_hi = np.array([0.70, 0.68, 0.59], dtype=np.float32)
    boulder_lo = np.array([0.44, 0.45, 0.41], dtype=np.float32)
    stone_mix = boulder_lo * (1.0 - scree_a[..., None]) + boulder_hi * scree_a[..., None]
    q3 = humus * (1.0 - scree_stones[..., None]) + stone_mix * scree_stones[..., None]
    q3 *= (1.0 - scree_crack[..., None] * 0.42)
    q3 = q3 * (1.0 - scree_moss[..., None] * 0.72) + moss_col * (scree_moss[..., None] * 0.72)
    q3 *= (0.89 + 0.20 * scree_micro[..., None])

    # --- Q4: Sunlit Golden-Ochre Wagon Earth, River Cobbles & Limestone Ford ---
    earth_macro = fbm_2d(uu, vv, 6, 6, 4, 751)
    earth_fine = fbm_2d(uu, vv, 24, 24, 4, 787)
    pebble_field = value_noise_2d(uu, vv, 44, 44, 823) * 0.55 + value_noise_2d(uu, vv, 88, 88, 859) * 0.45
    pebble_bump = smoothstep(0.54, 0.78, pebble_field)
    # Subtle warm rut / sand variation across u (road width)
    edge_band = smoothstep(0.58, 0.94, np.abs(uu - 0.5) * 2.0)
    rut_band = np.exp(-((np.abs(uu - 0.5) - 0.18) / 0.085) ** 2)

    ochre_light = np.array([0.84, 0.71, 0.46], dtype=np.float32)
    ochre_mid = np.array([0.72, 0.56, 0.34], dtype=np.float32)
    ochre_rut = np.array([0.52, 0.39, 0.24], dtype=np.float32)
    river_pebble = np.array([0.82, 0.78, 0.66], dtype=np.float32)

    q4 = ochre_mid * (1.0 - earth_macro[..., None]) + ochre_light * earth_macro[..., None]
    q4 = q4 * (1.0 - rut_band[..., None] * 0.28) + ochre_rut * (rut_band[..., None] * 0.28)
    # Pale limestone cobbles & pebbles along edges and scattered through ford bed
    cobble_mask = np.clip(pebble_bump * (0.34 + 0.58 * edge_band), 0.0, 0.92)[..., None]
    q4 = q4 * (1.0 - cobble_mask) + river_pebble * cobble_mask
    # Soft emerald grass tufts kissing outer road borders
    border_grass = smoothstep(0.78, 0.98, np.abs(uu - 0.5) * 2.0 + (earth_fine - 0.5) * 0.22) * 0.55
    q4 = q4 * (1.0 - border_grass[..., None]) + grass_mid * border_grass[..., None]
    q4 *= (0.91 + 0.17 * earth_fine[..., None])

    # Assemble 4 quadrants into full (size, size, 4) RGBA image (v=0 bottom -> row 0)
    atlas = np.ones((size, size, 4), dtype=np.float32)
    atlas[half:, :half, :3] = np.clip(q1, 0.0, 1.0)
    atlas[half:, half:, :3] = np.clip(q2, 0.0, 1.0)
    atlas[:half, :half, :3] = np.clip(q3, 0.0, 1.0)
    atlas[:half, half:, :3] = np.clip(q4, 0.0, 1.0)

    # Convert linear values to sRGB bytes via Blender image buffer
    img = bpy.data.images.new("Limestone Vale terrain", width=size, height=size, alpha=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(atlas.ravel())
    img.pack()
    return img


# ---------------------------------------------------------------------------
# Procedural multi-octave 3D noise helpers for Blender limestone sculpting
# ---------------------------------------------------------------------------

def n3(x, y, z, scale=1.0, seed=0.0):
    return noise.noise(Vector((x * scale + seed * 13.7, y * scale - seed * 7.3, z * scale + seed * 5.1)))


def fbm3(x, y, z, scale=1.0, octaves=3, seed=0.0):
    val = 0.0
    amp = 0.55
    freq = scale
    norm = 0.0
    for i in range(octaves):
        val += n3(x, y, z, freq, seed + i * 19.3) * amp
        norm += amp
        freq *= 2.05
        amp *= 0.48
    return val / max(norm, 1e-6)


def ridged3(x, y, z, scale=1.0, seed=0.0):
    return 1.0 - abs(n3(x, y, z, scale, seed))


def clamp01(v):
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


def sstep(a, b, x):
    t = clamp01((x - a) / max(b - a, 1e-6))
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------------------
# UV quadrant mapping + baked vertex AO / moss / sun tinting
# ---------------------------------------------------------------------------

def finish_mesh_object(name, bm, material, mode="cliff", min_y_ground=True):
    """Triangulate, normalize bounds (center XZ, min Y = 0), assign atlas UVs & crisp COLOR_0."""
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.normal_update()

    # Center X/Z and ground min Z (Blender Z-up -> glTF Y-up!)
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5
    zmin = min(zs)
    zmax = max(zs)
    height = max(zmax - zmin, 1e-4)
    span_x = max(max(xs) - min(xs), 1e-4)
    span_y = max(max(ys) - min(ys), 1e-4)

    for v in bm.verts:
        v.co.x -= cx
        v.co.y -= cy
        if min_y_ground:
            v.co.z -= zmin

    bm.normal_update()

    uv_layer = bm.loops.layers.uv.verify()
    col_layer = bm.loops.layers.color.new("Col")

    # Padding inside each quadrant so bilinear mipmaps never bleed across borders
    pad = 0.015
    span = 0.5 - 2.0 * pad

    for face in bm.faces:
        fn = face.normal
        # Determine face center height fraction [0..1] in Blender Z-up
        fz = sum(v.co.z for v in face.verts) / len(face.verts)
        h_frac = clamp01(fz / height)

        # Pick atlas quadrant based on asset mode and face orientation
        if mode == "road":
            quad = (1, 0)  # Q4 golden-ochre earth & cobbles
        elif mode == "gravel":
            quad = (1, 0)  # Q4 river cobbles & warm ford gravel
        elif mode == "scree":
            quad = (1, 1) if (fn.z > 0.72 and h_frac > 0.58) else (0, 0)  # mossy cap or scree
        elif mode == "boulder":
            quad = (1, 1) if (fn.z > 0.60 and h_frac > 0.44) else (0, 0)
        else:
            # Cliff / Plateau / Outcrop: lush emerald moss top cap vs stratified limestone wall
            is_top_moss = (fn.z > 0.56 and h_frac > 0.44) or (fn.z > 0.78 and h_frac > 0.24)
            is_talus = (h_frac < 0.14 and fn.z > 0.35)
            if is_top_moss:
                quad = (1, 1)  # Q2 lush emerald moss & turf cap
            elif is_talus:
                quad = (0, 0)  # Q3 rocky talus foot
            else:
                quad = (0, 1)  # Q1 stratified chiseled limestone cliff face

        qx, qy = quad
        u0 = qx * 0.5 + pad
        v0 = qy * 0.5 + pad

        for loop in face.loops:
            v = loop.vert
            vx, vy, vz = v.co.x, v.co.y, v.co.z
            vn = v.normal
            vh = clamp01(vz / height)

            if mode in ("road", "gravel"):
                lu = clamp01((vx / span_x) + 0.5)
                lv = clamp01((vy / span_y) + 0.5)
                if mode == "gravel":
                    # Rotate so river cobbles wrap neatly along the crossing
                    lu, lv = lv, lu
            elif quad == (1, 1):
                # Planar top moss projection
                lu = (vx * 1.45 + 0.5) % 1.0
                lv = (vy * 1.45 + 0.5) % 1.0
            elif quad == (0, 1):
                # Triplanar wall projection keeping limestone strata strictly horizontal!
                if abs(fn.x) > abs(fn.y):
                    lu = (vy * 1.85 + 0.5) % 1.0
                else:
                    lu = (vx * 1.85 + 0.5) % 1.0
                lv = clamp01(vh * 0.94 + 0.03)
            else:
                lu = (vx * 1.9 + vy * 0.7 + 0.5) % 1.0
                lv = (vz * 2.2 + vy * 1.1 + 0.5) % 1.0

            loop[uv_layer].uv = (u0 + lu * span, v0 + lv * span)

            # Baked painterly vertex AO + sunlit ridge highlights + deep rock crevice contrast
            base_ao = 0.58 + 0.42 * sstep(0.0, 0.26, vh)
            sun_dot = clamp01(vn.x * -0.46 + vn.y * 0.34 + vn.z * 0.82)
            sun_boost = 0.80 + 0.28 * sun_dot
            crevice = fbm3(vx, vy, vz, scale=6.8, octaves=2, seed=31.0)
            micro_ao = 0.86 + 0.20 * crevice

            if mode == "road":
                edge_dist = max(abs(vx) / (span_x * 0.5), abs(vy) / (span_y * 0.5))
                edge_fade = 1.0 - 0.14 * sstep(0.65, 1.0, edge_dist)
                r, g, b = 1.04 * edge_fade, 0.99 * edge_fade, 0.90 * edge_fade
            elif mode == "gravel":
                r, g, b = 1.05, 1.01, 0.94
            elif quad == (1, 1):
                # Valley-matched mossy turf lip (never neon-bright!)
                moss_var = 0.86 + 0.18 * fbm3(vx, vy, vz, scale=5.0, octaves=2, seed=71.0)
                r = 0.88 * sun_boost * moss_var
                g = 0.92 * sun_boost * moss_var
                b = 0.80 * sun_boost * moss_var
            else:
                # Sun-bleached stratified limestone cliff wall with sharp sunlit terrace rims!
                strata_rim = max(0.0, math.sin(vh * math.pi * 8.0)) * 0.13
                lip_rim = sstep(0.76, 0.95, vh) * (1.0 - sstep(0.95, 1.0, vh)) * 0.14
                shade = (0.72 + 0.28 * base_ao) * (0.86 + 0.26 * sun_dot) * micro_ao + strata_rim + lip_rim
                r = shade * 1.05
                g = shade * 1.03
                b = shade * 0.98

            loop[col_layer] = (clamp01(r), clamp01(g), clamp01(b), 1.0)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    mesh.materials.append(material)
    # Use crisp flat shading on sheer rock facets vs smooth shading on top moss & ground ribbons!
    for poly in mesh.polygons:
        if mode in ("road", "gravel"):
            poly.use_smooth = True
        else:
            poly.use_smooth = poly.normal.z > 0.56

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


# ---------------------------------------------------------------------------
# Sculpted Limestone Cliff & Terrain Generators (Blender Z-up; Y becomes -Z in glTF)
# ---------------------------------------------------------------------------

def build_cliff_block(name, material, nx=32, ny=14, nz=14, half_x=0.50, half_y=0.22, height=0.35,
                      seed=1.0, stepped=False, curve_mode=None):
    """Sculpts a terraced stratified limestone cliff wall, stepped tier, or curved corner.

    Creates a closed, solid chiseled limestone ridge block with:
      - Flared rocky talus skirt at the foot (z=0) so it seats deeply in terrain
      - 3 dramatic stepped horizontal strata ledges with chiseled angular rock faces
      - Deep vertical rock buttress ribs & fracture fissures
      - Slightly overhanging mossy turf crown along the top plateau edge
    """
    bm = bmesh.new()
    # Build a high-detail subdivided grid wrapped around a sculpted ridge cross-section:
    # We use a regular (u, v) cylindrical-like closed dome/slab mesh over (s in [0..nx], t in [0..nt])
    # mapped smoothly to our cliff footprint so topology is clean, watertight, and bounded in tris!
    # Profile rings from bottom base outward -> chiseled cliff wall -> overhanging lip -> mossy crown
    rings = nz  # vertical/profile rings
    segs = nx   # perimeter segments

    def outline_point(angle, r_scale=1.0):
        """Return (x, y) on the horizontal cliff footprint for a given cliff shape."""
        ca = math.cos(angle)
        sa = math.sin(angle)
        if curve_mode == "inner":
            # Concave L-bend cliff corner hugging an inner valley turn
            # Superellipse warped by a concave bend
            sx = math.copysign(abs(ca) ** 0.72, ca) * half_x * r_scale
            sy = math.copysign(abs(sa) ** 0.72, sa) * half_y * r_scale
            bend = 0.26 * (1.0 - (sx / max(half_x, 1e-4)) ** 2) * half_y
            return sx, sy + bend * (0.45 + 0.55 * r_scale)
        if curve_mode == "outer":
            # Bold convex bastion corner prow projecting outward
            sx = math.copysign(abs(ca) ** 0.68, ca) * half_x * r_scale
            sy = math.copysign(abs(sa) ** 0.68, sa) * half_y * r_scale
            prow = 0.16 * math.exp(-((angle - math.pi * 0.25) ** 2) * 2.5) * r_scale
            return sx * (1.0 + prow), sy * (1.0 + prow)
        if curve_mode == "plateau":
            # Broad organic rounded limestone mesa plateau
            sx = math.copysign(abs(ca) ** 0.78, ca) * half_x * r_scale
            sy = math.copysign(abs(sa) ** 0.78, sa) * half_y * r_scale
            lobe = 1.0 + 0.08 * math.sin(angle * 3.0 + seed) + 0.05 * math.cos(angle * 5.0 - seed)
            return sx * lobe, sy * lobe
        # Straight or stepped rectangular cliff ridge with rounded faceted ends
        sx = math.copysign(abs(ca) ** 0.52, ca) * half_x * r_scale
        sy = math.copysign(abs(sa) ** 0.64, sa) * half_y * r_scale
        return sx, sy

    ring_verts = []
    # Vertical profile t in [0..1] from base skirt -> stepped cliff faces -> top rim -> inner crown
    for ir in range(rings + 1):
        t = ir / float(rings)
        verts = []
        for iseg in range(segs):
            ang = (iseg / float(segs)) * math.tau
            bx, by = outline_point(ang, 1.0)

            # Vertical height & radial profile for iconic AoE2:DE stratified cliffs!
            if t <= 0.78:
                wall_t = t / 0.78
                z = wall_t * height
                # Flared talus base -> sharp chiseled strata steps -> slight mossy lip overhang
                if stepped:
                    # Two bold AoE2 terraced rock steps!
                    shelf1 = sstep(0.32, 0.44, wall_t)
                    shelf2 = sstep(0.68, 0.78, wall_t)
                    rad = 1.06 - 0.14 * wall_t - 0.14 * shelf1 - 0.10 * shelf2
                    # Flatten vertical rise slightly at the mid terrace step
                    z = height * (wall_t * 0.88 + 0.07 * math.sin(wall_t * math.pi * 2.0) + 0.12 * sstep(0.42, 0.56, wall_t))
                else:
                    # Sheer faceted limestone wall with 3 subtle horizontal strata ledges + mossy lip
                    strata_step = 0.038 * math.tanh(math.sin(wall_t * math.pi * 6.0) * 2.6)
                    talus_flare = 0.15 * ((1.0 - sstep(0.0, 0.24, wall_t)) ** 1.4)
                    lip_overhang = 0.045 * sstep(0.84, 0.98, wall_t)
                    rad = 0.93 - 0.13 * wall_t + talus_flare + strata_step + lip_overhang
            else:
                # Top mossy crown curving inward to flat plateau center
                top_t = (t - 0.78) / 0.22
                edge_rad = 0.72 if stepped else 0.84
                rad = edge_rad * (1.0 - 0.72 * top_t)
                z = height * (1.0 + 0.045 * math.sin(top_t * math.pi * 0.75))

            px, py = outline_point(ang, rad)

            # Add bold angular chiseled limestone buttresses, vertical stone ribs & stepped fracture shelves!
            wall_weight = sstep(0.03, 0.14, t) * (1.0 - sstep(0.76, 0.90, t))
            buttress = ridged3(px * 3.4, py * 3.4, z * 1.1, scale=1.5, seed=seed) - 0.45
            pillars = math.cos(ang * 11.0 + seed * 2.1) * 0.042 + math.sin(ang * 17.0 - seed * 1.3) * 0.028
            crag = fbm3(px, py, z * 1.8, scale=4.6, octaves=3, seed=seed + 11.0)
            strata_cut = math.tanh(math.sin(z * 28.0 + crag * 2.8) * 2.4) * 0.022

            dir_len = max(math.hypot(px, py), 1e-4)
            ux, uy = px / dir_len, py / dir_len
            disp = (buttress * 0.095 + pillars + crag * 0.055 + strata_cut) * wall_weight
            px += ux * disp
            py += uy * disp
            # Natural uneven mossy hilltop relief
            if t > 0.72:
                z += fbm3(px, py, 0.0, scale=3.6, octaves=2, seed=seed + 41.0) * height * 0.075
            elif t > 0.02:
                z += crag * height * 0.028

            # Keep base ring crisp on z=0
            if ir == 0:
                z = 0.0

            verts.append(bm.verts.new((px, py, z)))
        ring_verts.append(verts)

    # Connect rings
    for ir in range(rings):
        r0 = ring_verts[ir]
        r1 = ring_verts[ir + 1]
        for iseg in range(segs):
            nxt = (iseg + 1) % segs
            bm.faces.new((r0[iseg], r0[nxt], r1[nxt], r1[iseg]))

    # Cap top mossy center cleanly
    top_ring = ring_verts[-1]
    top_center = bm.verts.new((0.0, 0.0, height * (1.03 + 0.02 * math.sin(seed))))
    for iseg in range(segs):
        nxt = (iseg + 1) % segs
        bm.faces.new((top_ring[iseg], top_ring[nxt], top_center))

    # Cap bottom base cleanly
    bot_ring = ring_verts[0]
    bot_center = bm.verts.new((0.0, 0.0, 0.0))
    for iseg in range(segs):
        nxt = (iseg + 1) % segs
        bm.faces.new((bot_ring[nxt], bot_ring[iseg], bot_center))

    return finish_mesh_object(name, bm, material, mode="cliff")


def build_outcrop_crag(name, material, seed=7.0):
    """Iconic AoE2:DE multi-peaked limestone crag & rocky shoulder outcrop (Screenshot 3!)."""
    bm = bmesh.new()
    # Combine 3 overlapping sculpted limestone crag peaks into one dramatic jagged outcrop
    peaks = [
        (0.00, 0.00, 0.34, 0.28, 0.48, 22, 12, seed),
        (-0.24, 0.11, 0.24, 0.22, 0.34, 18, 10, seed + 5.2),
        (0.25, -0.10, 0.23, 0.20, 0.30, 18, 10, seed + 9.7),
    ]
    for ox, oy, rx, ry, h, segs, rings, pseed in peaks:
        ring_verts = []
        for ir in range(rings + 1):
            t = ir / float(rings)
            # Steep faceted rock cone with horizontal strata shelves
            strata = 0.05 * math.tanh(math.sin(t * math.pi * 5.0) * 2.2)
            rad = (1.0 - t ** 1.25) * 0.96 + 0.06 + strata * (1.0 - t)
            z = h * (t ** 0.92)
            verts = []
            for iseg in range(segs):
                ang = (iseg / float(segs)) * math.tau
                ca, sa = math.cos(ang), math.sin(ang)
                # Angular chiseled rock lobes
                facet = 1.0 + 0.14 * math.cos(ang * 3.0 + pseed) + 0.09 * math.sin(ang * 5.0 - pseed * 1.4)
                px = ox + ca * rx * rad * facet
                py = oy + sa * ry * rad * facet
                n = fbm3(px, py, z * 1.4, scale=5.0, octaves=3, seed=pseed)
                r_n = ridged3(px * 3.0, py * 3.0, z * 2.0, scale=1.5, seed=pseed + 3.0) - 0.5
                px += ca * (n * 0.045 + r_n * 0.05) * (1.0 - 0.7 * t)
                py += sa * (n * 0.045 + r_n * 0.05) * (1.0 - 0.7 * t)
                pz = 0.0 if ir == 0 else z + n * h * 0.045
                verts.append(bm.verts.new((px, py, pz)))
            ring_verts.append(verts)
        for ir in range(rings):
            r0, r1 = ring_verts[ir], ring_verts[ir + 1]
            for iseg in range(segs):
                nxt = (iseg + 1) % segs
                bm.faces.new((r0[iseg], r0[nxt], r1[nxt], r1[iseg]))
        top_c = bm.verts.new((ox, oy, h * 1.02))
        for iseg in range(segs):
            nxt = (iseg + 1) % segs
            bm.faces.new((ring_verts[-1][iseg], ring_verts[-1][nxt], top_c))
        bot_c = bm.verts.new((ox, oy, 0.0))
        for iseg in range(segs):
            nxt = (iseg + 1) % segs
            bm.faces.new((ring_verts[0][nxt], ring_verts[0][iseg], bot_c))

    return finish_mesh_object(name, bm, material, mode="cliff")


def build_boulder_cluster(name, material, mode="boulder", seed=13.0):
    """Sculpts a cluster of chiseled mossy limestone boulders (`mossy-rock`) or talus fan (`scree`)."""
    bm = bmesh.new()
    if mode == "scree":
        rocks = [
            (-0.28, -0.06, 0.22, 0.16, 0.28, 3, seed + 1.0),
            (0.02, 0.08, 0.26, 0.19, 0.36, 3, seed + 3.4),
            (0.29, -0.05, 0.21, 0.15, 0.24, 3, seed + 6.1),
            (-0.14, 0.14, 0.16, 0.12, 0.18, 2, seed + 8.7),
            (0.18, 0.13, 0.15, 0.12, 0.16, 2, seed + 11.2),
            (-0.02, -0.15, 0.19, 0.13, 0.19, 2, seed + 14.5),
        ]
    else:
        rocks = [
            (-0.08, -0.04, 0.36, 0.34, 0.34, 3, seed + 2.0),
            (0.24, 0.14, 0.24, 0.22, 0.23, 3, seed + 5.7),
            (-0.26, 0.22, 0.20, 0.18, 0.18, 2, seed + 9.3),
        ]

    for ox, oy, rx, ry, h, subdivs, rseed in rocks:
        ret = bmesh.ops.create_icosphere(bm, subdivisions=subdivs, radius=1.0)
        verts = ret["verts"]
        for v in verts:
            x, y, z = v.co.x, v.co.y, v.co.z
            # Chisel planar rock facets for crisp medieval limestone silhouette
            for nx_p, ny_p, nz_p, lim in (
                (0.72, 0.44, 0.52, 0.58),
                (-0.68, 0.50, 0.52, 0.60),
                (0.22, -0.82, 0.52, 0.60),
                (-0.34, -0.58, 0.74, 0.62),
                (0.08, 0.12, 0.98, 0.68),
            ):
                d = x * nx_p + y * ny_p + z * nz_p
                if d > lim:
                    push = (d - lim) * 0.78
                    x -= nx_p * push
                    y -= ny_p * push
                    z -= nz_p * push
            crag = fbm3(x, y, z, scale=2.6, octaves=2, seed=rseed)
            # Flatten bottom slightly and flare skirt
            z_norm = clamp01((z + 0.85) / 1.75)
            flare = 1.12 - 0.24 * z_norm
            px = ox + x * rx * flare * (0.94 + 0.14 * crag)
            py = oy + y * ry * flare * (0.94 + 0.14 * crag)
            pz = max(0.0, z_norm * h * (0.94 + 0.12 * crag))
            v.co = Vector((px, py, pz))

    return finish_mesh_object(name, bm, material, mode=mode)


def build_ground_ribbon(name, material, half_x=0.22, half_y=0.50, thickness=0.11,
                        nx=18, ny=44, mode="road", seed=23.0):
    """Sculpts a walkable warm golden-ochre cobble-edged dirt ramp or organic oval river-pebble ford."""
    bm = bmesh.new()
    grid = []
    for iy in range(ny + 1):
        v = iy / float(ny)
        ny_signed = (v - 0.5) * 2.0
        row = []
        for ix in range(nx + 1):
            u = ix / float(nx)
            nx_signed = (u - 0.5) * 2.0
            if mode == "gravel":
                # Organic wavy river-shoal oval (zero rectangular corners!) tapering cleanly below terrain edges
                wobble = 1.0 + 0.10 * math.sin(nx_signed * 4.5 + seed) + 0.08 * math.cos(ny_signed * 3.8 - seed)
                px = nx_signed * half_x * (1.0 - 0.16 * (ny_signed ** 2))
                py = ny_signed * half_y * (1.0 - 0.22 * (nx_signed ** 2)) * wobble
                ellip = math.hypot(nx_signed * 1.04, ny_signed * 1.06)
                crown = 1.0 - sstep(0.45, 0.96, ellip)
                cobble = fbm3(px * 6.0, py * 6.0, 0.0, scale=3.2, octaves=3, seed=seed)
                pz = max(0.0, thickness * crown * (0.78 + 0.32 * cobble))
            else:
                px = nx_signed * half_x * (1.0 - 0.08 * (ny_signed ** 2))
                py = ny_signed * half_y
                edge_x = abs(nx_signed)
                edge_y = abs(ny_signed)
                crown = (1.0 - sstep(0.58, 0.98, edge_x)) * (1.0 - sstep(0.80, 1.0, edge_y))
                rut = math.exp(-((abs(u - 0.5) - 0.18) / 0.08) ** 2) * 0.24
                curb = math.exp(-((edge_x - 0.76) / 0.10) ** 2) * 0.26 * (1.0 - sstep(0.80, 1.0, edge_y))
                bump = fbm3(px * 4.0, py * 4.0, 0.0, scale=2.2, octaves=2, seed=seed) * 0.14
                pz = max(0.0, thickness * (crown * (0.86 - rut) + curb + bump * crown))
            row.append(bm.verts.new((px, py, pz)))
        grid.append(row)

    for iy in range(ny):
        for ix in range(nx):
            bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))

    return finish_mesh_object(name, bm, material, mode=mode)


def main():
    output_path = parse_output_path()
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    # Clear default startup scene cleanly
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Build 2048x2048 painterly AoE2:DE shared limestone/moss/scree/earth atlas
    atlas_img = build_painterly_atlas(size=2048)

    # 2. Create 1 shared PBR material (`Limestone Vale terrain`) multiplying Atlas x Vertex Color (`Col`)
    mat = bpy.data.materials.new(name="Limestone Vale terrain")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out_node = nodes.new(type="ShaderNodeOutputMaterial")
    bsdf = nodes.new(type="ShaderNodeBsdfPrincipled")
    tex_node = nodes.new(type="ShaderNodeTexImage")
    tex_node.image = atlas_img
    vcol_node = nodes.new(type="ShaderNodeVertexColor")
    vcol_node.layer_name = "Col"
    mix_node = nodes.new(type="ShaderNodeMix")
    mix_node.data_type = "RGBA"
    mix_node.blend_type = "MULTIPLY"
    mix_node.inputs["Factor"].default_value = 1.0

    bsdf.inputs["Roughness"].default_value = 0.89
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.28

    links.new(tex_node.outputs["Color"], mix_node.inputs["A"])
    links.new(vcol_node.outputs["Color"], mix_node.inputs["B"])
    links.new(mix_node.outputs["Result"], bsdf.inputs["Base Color"])
    links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

    # 3. Sculpt all 10 high-detail AoE2:DE Chapter XX meshes (each <= 3,600 tris, total instanced < 105,000!)
    objs = [
        build_cliff_block("straight-cliff", mat, nx=58, ny=16, nz=22, half_x=0.50, half_y=0.22, height=0.36, seed=1.3, stepped=False, curve_mode=None),
        build_cliff_block("stepped-cliff", mat, nx=58, ny=16, nz=24, half_x=0.50, half_y=0.36, height=0.33, seed=2.7, stepped=True, curve_mode=None),
        build_cliff_block("inner-corner", mat, nx=60, ny=16, nz=22, half_x=0.50, half_y=0.42, height=0.40, seed=4.1, stepped=False, curve_mode="inner"),
        build_cliff_block("outer-corner", mat, nx=62, ny=16, nz=22, half_x=0.50, half_y=0.48, height=0.45, seed=5.9, stepped=False, curve_mode="outer"),
        build_cliff_block("base-plateau", mat, nx=62, ny=16, nz=22, half_x=0.50, half_y=0.42, height=0.32, seed=8.4, stepped=True, curve_mode="plateau"),
        build_outcrop_crag("outcrop", mat, seed=11.2),
        build_boulder_cluster("mossy-rock", mat, mode="boulder", seed=15.6),
        build_boulder_cluster("scree", mat, mode="scree", seed=19.8),
        build_ground_ribbon("ramp", mat, half_x=0.22, half_y=0.50, thickness=0.12, nx=20, ny=52, mode="road", seed=24.1),
        build_ground_ribbon("gravel", mat, half_x=0.50, half_y=0.23, thickness=0.11, nx=44, ny=20, mode="gravel", seed=29.3),
    ]

    for obj in objs:
        tri_count = sum(len(p.vertices) - 2 for p in obj.data.polygons)
        print(f"[limestone-vale] {obj.name:16s} tris={tri_count}")

    # 4. Export clean single-material JPEG-packed GLB (no meshopt; directly readable by GLTFLoader!)
    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_attributes=False,
        export_vertex_color="MATERIAL",
        export_all_vertex_colors=False,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=84,
        export_lights=False,
        export_cameras=False,
        export_animations=False,
        export_extras=False,
    )
    print(f"[limestone-vale] Exported {output_path} ({os.path.getsize(output_path):,} bytes)")


if __name__ == "__main__":
    main()
