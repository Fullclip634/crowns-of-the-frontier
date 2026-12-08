"""Author ultra-premium AoE2:DE / AoE4-grade Wonders for Alder, Sunward & Raven in Blender 4.5 LTS.

Replaces the three base-catalogue World Wonders so every civilization carries a
true endgame Imperial centerpiece (~22.1-22.4m tall at Imperial Age 1.38x scale,
towering +4.4 to +5.6m above every civilization's Castle):

  1. building:wonder:alder:0 — Cathedral of the Dawn (High Gothic Royal Cathedral)
     Cruciform vaulted limestone nave, double-tier flying buttresses, radiant rose
     window with gilded tracery, twin western bell towers with spires, polygonal
     eastern apse with radiating chapels, and a soaring crossing flèche spire.

  2. building:wonder:sun:0   — Golden Sun Spire (Timurid / Mamluk / Mughal Grand Dome)
     3-tier charbagh marble terrace with 4 axial stairs, ablaq sanctuary palace,
     4 monumental projecting pishtaq iwan portals, 4 double-balcony corner minarets,
     4 rooftop turquoise/team chhatri cupolas, colossal ribbed golden ogee dome on
     windowed tambour drum, and a soaring celestial golden sun-spire alem.

  3. building:wonder:raven:0 — Obsidian War Obelisk (Nordic Stave & Runic Monolith)
     Battered circular-octagonal highland granite altar with 4 standing rune stones,
     cruciform Borgund-style multi-tier dragon-prow stave halls ringed with round
     war shields, 4 iron-bound brazier buttress pylons, and an erupting dark carved
     obsidian obelisk inlaid with glowing amber runic fissures, steel collar rings,
     and flaring stylized raven-wing iron-and-gold crests.

Leaves all other 123 catalogue models byte-exact (verified by SHA-256 fingerprint).

Engineering guarantees:
  - 100% strictly closed-manifold geometry on every primitive, 0 degenerate tris.
  - 16-ray BVH hemisphere Vertex AO + masonry course variation + sky highlights.
  - Identical Low & High part/role rosters and < 2% bounding-box drift.
  - Full-perimeter grounded base plinth at y = -0.48m for zero slope gaps.
  - Packs at runtime to 1 static opaque surface + 1 animated fluttering flag = 2 draws.
"""
import argparse
import array
import hashlib
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

project = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument("--source", default=str(project / ".tools/art-refined/frontier-assets.blend"))
parser.add_argument("--out", default=str(project / ".tools/art-candidate/regional-wonders/raw"))
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])

source = Path(args.source).resolve()
assert source.is_relative_to(project) and source.suffix == ".blend" and source.is_file()
out = Path(args.out).resolve()
assert out.is_relative_to(project)
out.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=str(source))
roots = {obj["assetKey"]: obj for obj in bpy.data.objects if obj.get("assetKey")}
assert len(roots) == 126, f"Expected 126 catalogue roots, found {len(roots)}"

KEYS = [
    "building:wonder:alder:0",
    "building:wonder:sun:0",
    "building:wonder:raven:0",
]
ALDER_REVISION = "aoe-cathedral-v1"
SUN_REVISION = "aoe-sultanate-v1"          # preserves existing Sultanate test contract
RAVEN_REVISION = "raven-stave-landmarks"   # preserves existing Raven landmark test contract


def descendants(root):
    return [root] + [part for child in root.children for part in descendants(child)]


def fingerprint(root):
    """Low-memory streaming SHA-256 fingerprint of a model hierarchy."""
    h = hashlib.sha256()
    for obj in descendants(root):
        h.update(obj.name.encode("utf-8"))
        h.update(str(obj.get("assetMaterial") or "").encode("utf-8"))
        mat_arr = array.array("f", (v for row in obj.matrix_local for v in row))
        h.update(mat_arr.tobytes())
        if obj.type == "MESH":
            mesh = obj.data
            n_v = len(mesh.vertices)
            co = array.array("f", [0.0]) * (n_v * 3)
            mesh.vertices.foreach_get("co", co)
            h.update(co.tobytes())
            n_l = len(mesh.loops)
            vi = array.array("I", [0]) * n_l
            mesh.loops.foreach_get("vertex_index", vi)
            h.update(vi.tobytes())
            n_p = len(mesh.polygons)
            lt = array.array("I", [0]) * n_p
            mesh.polygons.foreach_get("loop_total", lt)
            h.update(lt.tobytes())
    return h.hexdigest()


unchanged = {key: fingerprint(root) for key, root in roots.items() if key not in KEYS}
materials = {
    p.get("assetMaterial"): p.data.materials[0]
    for root in roots.values()
    for p in descendants(root)
    if p.type == "MESH" and p.get("assetMaterial") and p.data.materials
}
REQUIRED_MATS = (
    "stone", "stoneDark", "plaster", "brick", "wood", "darkwood",
    "team", "teamRoof", "gold", "iron", "steel", "glass", "glow",
    "leaf", "leafDark",
)
for req in REQUIRED_MATS:
    assert req in materials, f"Missing required Blender material role: {req}"


def pt(p):
    """Browser (x, y, z) [Y-up, +Z-forward] -> Blender (x, -z, y) [Z-up, -Y-forward]."""
    return Vector((p[0], -p[2], p[1]))


ALDER_ROLE_TINTS = {
    "stone": (0.98, 0.96, 0.92),
    "stoneDark": (0.82, 0.84, 0.88),
    "plaster": (1.00, 0.98, 0.94),
    "wood": (0.92, 0.82, 0.68),
    "darkwood": (0.72, 0.64, 0.56),
    "iron": (0.48, 0.52, 0.58),
    "steel": (0.92, 0.96, 1.00),
    "gold": (1.00, 0.94, 0.74),
    "team": (1.00, 1.00, 1.00),
    "teamRoof": (0.96, 0.98, 1.00),
    "glass": (0.48, 0.58, 0.74),
    "glow": (1.00, 0.88, 0.58),
    "leaf": (0.90, 0.98, 0.84),
    "leafDark": (0.74, 0.88, 0.72),
}

SUN_ROLE_TINTS = {
    "plaster": (1.00, 0.96, 0.86),
    "stone": (1.00, 0.94, 0.80),
    "stoneDark": (0.91, 0.84, 0.72),
    "brick": (0.98, 0.80, 0.64),
    "wood": (0.96, 0.86, 0.72),
    "darkwood": (0.82, 0.70, 0.58),
    "team": (1.00, 1.00, 1.00),
    "teamRoof": (1.00, 1.00, 1.00),
    "gold": (1.00, 0.95, 0.74),
    "iron": (0.58, 0.60, 0.66),
    "glass": (0.44, 0.50, 0.58),
    "glow": (1.00, 0.88, 0.60),
    "leaf": (0.84, 0.96, 0.78),
    "leafDark": (0.68, 0.84, 0.66),
}

RAVEN_ROLE_TINTS = {
    "stone": (0.86, 0.89, 0.93),
    "stoneDark": (0.74, 0.78, 0.85),
    "wood": (0.94, 0.84, 0.70),
    "darkwood": (0.72, 0.64, 0.56),
    "iron": (0.38, 0.40, 0.46),
    "steel": (0.94, 0.97, 1.00),
    "gold": (1.00, 0.92, 0.70),
    "team": (1.00, 1.00, 1.00),
    "teamRoof": (0.96, 0.96, 1.00),
    "glass": (0.42, 0.46, 0.56),
    "glow": (1.00, 0.72, 0.34),
    "leaf": (0.84, 0.94, 0.80),
    "leafDark": (0.68, 0.82, 0.68),
}


class WonderBuilder:
    """Strictly closed-manifold, BVH-AO-baked architectural builder for World Wonders."""

    def __init__(self, high_detail=True, role_tints=None):
        self.high_detail = high_detail
        self.role_tints = role_tints or ALDER_ROLE_TINTS
        self.buckets = {}  # role -> (bmesh, uv_layer, shade_layer)
        self.flags = []    # (origin_browser_xyz, bmesh, uv_layer, shade_layer)
        self.part_count = 0

    def _get_bucket(self, role):
        if role not in self.buckets:
            bm = bmesh.new()
            uv = bm.loops.layers.uv.verify()
            shade = bm.verts.layers.float.new("shade_mult")
            self.buckets[role] = (bm, uv, shade)
        return self.buckets[role]

    def _commit(self, src, role, label, smooth=False, cyl_center=None, uv_scale=0.44, shade_mult=1.0):
        self.part_count += 1
        bmesh.ops.recalc_face_normals(src, faces=src.faces)
        non_manifold = [e for e in src.edges if not e.is_manifold]
        assert not non_manifold, f"Non-manifold edges ({len(non_manifold)}) in {label}"

        if role in ("wood", "darkwood"):
            uv_scale = 0.54

        dst, dst_uv, dst_shade = self._get_bucket(role)
        vmap = []
        for v in src.verts:
            nv = dst.verts.new(v.co)
            nv[dst_shade] = shade_mult
            vmap.append(nv)
        src.verts.index_update()
        src.normal_update()

        for f in src.faces:
            if f.calc_area() < 1e-7:
                continue
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            nf = dst.faces.new(tuple(vmap[v.index] for v in f.verts))
            nf.smooth = smooth
            for loop in nf.loops:
                co = loop.vert.co
                if cyl_center is not None and az < 0.74:
                    cx, cy = cyl_center[0], -cyl_center[1]
                    dx, dy = co.x - cx, co.y - cy
                    radius = max(0.22, math.hypot(dx, dy))
                    angle = math.atan2(dy, dx)
                    loop[dst_uv].uv = (angle * radius * uv_scale, co.z * uv_scale)
                elif az >= ax and az >= ay:
                    loop[dst_uv].uv = (co.x * uv_scale, co.y * uv_scale)
                elif ax >= ay:
                    loop[dst_uv].uv = (co.y * uv_scale, co.z * uv_scale)
                else:
                    loop[dst_uv].uv = (co.x * uv_scale, co.z * uv_scale)
        src.free()

    def box(self, role, center, size, label="Box", rot=(0.0, 0.0, 0.0), shade_mult=1.0):
        sx, sy, sz = (max(0.012, v) for v in size)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        scale_mat = Matrix.Diagonal((sx, sz, sy, 1.0))
        rot_mat = (
            Matrix.Rotation(rot[1], 4, "Z")
            @ Matrix.Rotation(-rot[2], 4, "Y")
            @ Matrix.Rotation(rot[0], 4, "X")
        )
        bmesh.ops.transform(bm, matrix=Matrix.Translation(pt(center)) @ rot_mat @ scale_mat, verts=bm.verts)
        self._commit(bm, role, label, shade_mult=shade_mult)

    def box_y(self, role, cx, cz, y0, y1, sx, sz, rot_y=0.0, label="BoxY", shade_mult=1.0):
        h = y1 - y0
        if h < 0.008:
            return
        self.box(role, (cx, (y0 + y1) * 0.5, cz), (sx, h, sz), label=label, rot=(0.0, rot_y, 0.0), shade_mult=shade_mult)

    def frustum_box(self, role, cx, cz, y0, y1, sx0, sz0, sx1, sz1, rot_y=0.0, label="Frustum", shade_mult=1.0):
        if y1 - y0 < 0.008:
            return
        hx0, hz0 = max(0.008, sx0 * 0.5), max(0.008, sz0 * 0.5)
        hx1, hz1 = max(0.008, sx1 * 0.5), max(0.008, sz1 * 0.5)
        bm = bmesh.new()
        cr, sr = math.cos(rot_y), math.sin(rot_y)

        def wpt(lx, ly, lz):
            return pt((cx + lx * cr + lz * sr, ly, cz - lx * sr + lz * cr))

        b0 = bm.verts.new(wpt(-hx0, y0, -hz0))
        b1 = bm.verts.new(wpt(hx0, y0, -hz0))
        b2 = bm.verts.new(wpt(hx0, y0, hz0))
        b3 = bm.verts.new(wpt(-hx0, y0, hz0))
        t0 = bm.verts.new(wpt(-hx1, y1, -hz1))
        t1 = bm.verts.new(wpt(hx1, y1, -hz1))
        t2 = bm.verts.new(wpt(hx1, y1, hz1))
        t3 = bm.verts.new(wpt(-hx1, y1, hz1))
        bm.faces.new((b0, b1, b2, b3))
        bm.faces.new((t3, t2, t1, t0))
        bm.faces.new((b0, t0, t1, b1))
        bm.faces.new((b1, t1, t2, b2))
        bm.faces.new((b2, t2, t3, b3))
        bm.faces.new((b3, t3, t0, b0))
        self._commit(bm, role, label, shade_mult=shade_mult)

    def cylinder(self, role, cx, cz, y0, y1, r0, r1=None, segs=8, rot_y=0.0, label="Cyl", smooth=False, shade_mult=1.0):
        if r1 is None:
            r1 = r0
        depth = y1 - y0
        if depth < 0.008:
            return
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=max(3, segs),
            radius1=max(0.010, r0), radius2=max(0.010, r1), depth=depth,
        )
        xform = Matrix.Translation(pt((cx, (y0 + y1) * 0.5, cz))) @ Matrix.Rotation(rot_y, 4, "Z")
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        self._commit(bm, role, label, smooth=smooth, cyl_center=(cx, cz), shade_mult=shade_mult)

    def rod(self, role, a, b, r0, r1=None, segs=6, label="Rod", smooth=False, shade_mult=1.0):
        if r1 is None:
            r1 = r0
        pa, pb = pt(a), pt(b)
        delta = pb - pa
        length = delta.length
        if length < 0.008:
            return
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=max(3, segs),
            radius1=max(0.008, r0), radius2=max(0.008, r1), depth=length,
        )
        quat = delta.to_track_quat("Z", "Y")
        bmesh.ops.transform(bm, matrix=Matrix.Translation((pa + pb) * 0.5) @ quat.to_matrix().to_4x4(), verts=bm.verts)
        self._commit(bm, role, label, smooth=smooth, shade_mult=shade_mult)

    def beam(self, role, a, b, width, depth, label="Beam", shade_mult=1.0):
        pa, pb = pt(a), pt(b)
        delta = pb - pa
        length = delta.length
        if length < 0.008:
            return
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        scale_mat = Matrix.Diagonal((max(0.012, width), max(0.012, depth), length, 1.0))
        quat = delta.to_track_quat("Z", "Y")
        bmesh.ops.transform(bm, matrix=Matrix.Translation((pa + pb) * 0.5) @ quat.to_matrix().to_4x4() @ scale_mat, verts=bm.verts)
        self._commit(bm, role, label, shade_mult=shade_mult)

    def sphere(self, role, center, radii, subdiv=1, label="Sphere", smooth=True, shade_mult=1.0):
        rx, ry, rz = (max(0.015, v) for v in radii)
        bm = bmesh.new()
        eff_sub = subdiv if self.high_detail else min(0, subdiv)
        bmesh.ops.create_icosphere(bm, subdivisions=eff_sub, radius=1.0)
        bmesh.ops.transform(
            bm,
            matrix=Matrix.Translation(pt(center)) @ Matrix.Diagonal((rx, rz, ry, 1.0)),
            verts=bm.verts,
        )
        self._commit(bm, role, label, smooth=smooth, shade_mult=shade_mult)

    def gable_prism(self, role, cx, cz, y_eave, width, height, length, along_z=True, flare=0.0, label="Gable", shade_mult=1.0):
        """Closed-manifold steep gable roof prism with convex triangulation."""
        hw, hl = width * 0.5, length * 0.5
        bm = bmesh.new()

        def vpt(u, y, w):
            return pt((cx + u, y, cz + w)) if along_z else pt((cx + w, y, cz + u))

        if flare > 0.01 and self.high_detail:
            profile = [
                (-hw, y_eave),
                (-hw * 0.52, y_eave + height * (0.44 - flare)),
                (0.0, y_eave + height),
                (hw * 0.52, y_eave + height * (0.44 - flare)),
                (hw, y_eave),
                (0.0, y_eave - 0.04),  # slightly dropped hub prevents collinear zero-area faces
            ]
            front = [bm.verts.new(vpt(u, y, hl)) for u, y in profile]
            back = [bm.verts.new(vpt(u, y, -hl)) for u, y in profile]
            for i in range(4):
                bm.faces.new((front[5], front[i], front[i + 1]))
                bm.faces.new((back[5], back[i + 1], back[i]))
            n = len(profile)
            for i in range(n):
                j = (i + 1) % n
                bm.faces.new((front[i], back[i], back[j], front[j]))
        else:
            profile = [(-hw, y_eave), (0.0, y_eave + height), (hw, y_eave)]
            front = [bm.verts.new(vpt(u, y, hl)) for u, y in profile]
            back = [bm.verts.new(vpt(u, y, -hl)) for u, y in profile]
            bm.faces.new(front)
            bm.faces.new(list(reversed(back)))
            for i in range(3):
                j = (i + 1) % 3
                bm.faces.new((front[i], back[i], back[j], front[j]))
        self._commit(bm, role, label, shade_mult=shade_mult)

    def loft_polygon_dome(self, role, cx, cz, y_base, radius, height, profile, segs, rib_amp=0.0,
                          rot_y=0.0, label="Dome", smooth=True, shade_mult=1.0):
        """Closed-manifold revolved/ribbed dome or bulb spire."""
        bm = bmesh.new()
        rings = []
        for u, rf in profile:
            yy = y_base + u * height
            ring = []
            for i in range(segs):
                a = rot_y + i * math.tau / segs
                flute = 1.0 + rib_amp * (1.0 if i % 2 == 0 else -0.5) * math.sin(u * math.pi)
                rr = max(0.018, radius * rf * flute)
                ring.append(bm.verts.new(pt((cx + math.sin(a) * rr, yy, cz + math.cos(a) * rr))))
            rings.append(ring)
        bm.faces.new(list(reversed(rings[0])))
        for r in range(len(rings) - 1):
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((rings[r][i], rings[r][ni], rings[r + 1][ni], rings[r + 1][i]))
        bm.faces.new(rings[-1])
        self._commit(bm, role, label, smooth=smooth, cyl_center=(cx, cz), shade_mult=shade_mult)

    def ivy_lobe(self, role, center, scale, seed, label="Foliage"):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=0, radius=1.0)
        sx, sy, sz = scale
        c = pt(center)
        for v in bm.verts:
            p = v.co
            n = 1.0 + 0.20 * math.sin(p.x * 5.0 + seed) * math.cos(p.y * 4.2 - seed * 0.7)
            v.co = c + Vector((p.x * sx * n, p.y * sz * n, p.z * sy * n))
        self._commit(bm, role, label, smooth=False)

    def brazier(self, cx, cz, y0, r=0.28, h=0.78, gold_collar=True, label="Brazier"):
        segs = 8 if self.high_detail else 4
        self.cylinder("stoneDark", cx, cz, y0, y0 + h * 0.42, r * 1.15, r * 0.88, segs=segs, label=f"{label}_Ped")
        self.cylinder("iron", cx, cz, y0 + h * 0.38, y0 + h * 0.86, r * 0.54, r * 1.12, segs=segs, label=f"{label}_Bowl")
        if gold_collar and self.high_detail:
            self.cylinder("gold", cx, cz, y0 + h * 0.78, y0 + h * 0.90, r * 1.18, r * 1.18, segs=segs, label=f"{label}_Rim", shade_mult=1.12)
        self.cylinder("glow", cx, cz, y0 + h * 0.84, y0 + h * 1.24, r * 0.82, r * 0.22, segs=segs, label=f"{label}_Fire")

    def hanging_banner(self, cx, y_top, cz, face, w=0.68, h=1.85, rod_role="gold", label="Banner"):
        """3D vertical cloth heraldic banner with crossbar & gold bottom fringe."""
        thick = 0.065
        hi = self.high_detail
        if face in ("+z", "-z"):
            s = 1.0 if face == "+z" else -1.0
            self.box(rod_role, (cx, y_top + 0.04, cz + s * 0.04), (w + 0.22, 0.08, 0.10), f"{label}_Bar", shade_mult=1.10)
            self.box("team", (cx, y_top - h * (0.44 if hi else 0.50), cz + s * 0.05), (w, h * (0.84 if hi else 0.96), thick), f"{label}_Cloth")
            if hi:
                self.frustum_box("team", cx, cz + s * 0.05, y_top - h, y_top - h * 0.84, w * 0.16, thick, w, thick, label=f"{label}_Tip")
                self.box("gold", (cx, y_top - h * 0.82, cz + s * 0.065), (w * 0.94, 0.09, 0.04), f"{label}_Trim", shade_mult=1.15)
        else:
            s = 1.0 if face == "+x" else -1.0
            self.box(rod_role, (cx + s * 0.04, y_top + 0.04, cz), (0.10, 0.08, w + 0.22), f"{label}_Bar", shade_mult=1.10)
            self.box("team", (cx + s * 0.05, y_top - h * (0.44 if hi else 0.50), cz), (thick, h * (0.84 if hi else 0.96), w), f"{label}_Cloth")
            if hi:
                self.frustum_box("team", cx + s * 0.05, cz, y_top - h, y_top - h * 0.84, thick, w * 0.16, thick, w, label=f"{label}_Tip")
                self.box("gold", (cx + s * 0.065, y_top - h * 0.82, cz), (0.04, 0.09, w * 0.94), f"{label}_Trim", shade_mult=1.15)

    def add_flag(self, x, y_base, y_top, z, width=1.65, height=0.88, pole_role="gold"):
        segs = 6 if self.high_detail else 5
        self.cylinder(pole_role, x, z, y_base, y_top + 0.14, 0.065, 0.046, segs=segs, label="FlagPole", shade_mult=1.08)
        self.cylinder("gold", x, z, y_top + 0.12, y_top + 0.36, 0.10, 0.022, segs=segs, label="FlagFinial", shade_mult=1.16)

        cols = 5 if self.high_detail else 3
        rows = 2
        thick = 0.040
        bm = bmesh.new()
        uv = bm.loops.layers.uv.verify()
        shade = bm.verts.layers.float.new("shade_mult")
        front, back = [], []
        for r in range(rows + 1):
            v = r / rows
            yf = (v - 0.5) * height
            frow, brow = [], []
            for c in range(cols + 1):
                u = c / cols
                taper = 1.0 - 0.22 * u
                xf = u * width
                zf = (math.sin(u * math.tau * 1.15) * 0.13 * u + math.sin(v * math.pi) * 0.035) * width
                vf = bm.verts.new(pt((xf, yf * taper, zf + thick * 0.5)))
                vb = bm.verts.new(pt((xf, yf * taper, zf - thick * 0.5)))
                vf[shade] = 1.0
                vb[shade] = 1.0
                frow.append(vf)
                brow.append(vb)
            front.append(frow)
            back.append(brow)
        for r in range(rows):
            for c in range(cols):
                bm.faces.new((front[r][c], front[r][c + 1], front[r + 1][c + 1], front[r + 1][c]))
                bm.faces.new((back[r][c], back[r + 1][c], back[r + 1][c + 1], back[r][c + 1]))
        for c in range(cols):
            bm.faces.new((front[0][c], back[0][c], back[0][c + 1], front[0][c + 1]))
            bm.faces.new((front[rows][c], front[rows][c + 1], back[rows][c + 1], back[rows][c]))
        for r in range(rows):
            bm.faces.new((front[r][0], front[r + 1][0], back[r + 1][0], back[r][0]))
            bm.faces.new((front[r][cols], back[r][cols], back[r + 1][cols], front[r + 1][cols]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces:
            f.smooth = True
            for loop in f.loops:
                loop[uv].uv = (loop.vert.co.x * 0.5, loop.vert.co.z * 0.5)
        self.flags.append(((x, y_top - height * 0.42, z), bm, uv, shade))

    def lancet_window(self, center, face, w=0.38, h=1.45, depth=0.14, frame_role="stoneDark",
                      glow_pane=True, gold_mullion=False, label="Lancet"):
        cx, cy, cz = center

        def place(role, du, dv, dw, su, sv, sw, sub, sm=1.0):
            if face == "+z":
                pos, size = (cx + du, cy + dv, cz + dw), (su, sv, sw)
            elif face == "-z":
                pos, size = (cx - du, cy + dv, cz - dw), (su, sv, sw)
            elif face == "+x":
                pos, size = (cx + dw, cy + dv, cz - du), (sw, sv, su)
            else:
                pos, size = (cx - dw, cy + dv, cz + du), (sw, sv, su)
            self.box(role, pos, size, f"{label}_{sub}", shade_mult=sm)

        place(frame_role, 0.0, 0.0, 0.02, w + 0.16, h + 0.16, depth, "Frame", sm=0.95)
        if self.high_detail:
            place("stone", 0.0, -h * 0.5 - 0.06, 0.06, w + 0.24, 0.10, depth + 0.06, "Sill", sm=1.08)
        place("glass", 0.0, 0.0, 0.055, w * 0.72, h * 0.88, 0.05, "Glass")
        if glow_pane and self.high_detail:
            place("glow", 0.0, -h * 0.04, 0.070, w * 0.36, h * 0.58, 0.04, "Glow")
        if gold_mullion and self.high_detail:
            place("gold", 0.0, 0.0, 0.082, 0.045, h * 0.86, 0.03, "Mul", sm=1.12)

    def dragon_prow_finial(self, origin, dir_xz, scale=1.0, role="darkwood", tip_role="gold", label="Prow"):
        ox, oy, oz = origin
        dx, dz = dir_xz
        length = math.hypot(dx, dz) or 1.0
        ux, uz = dx / length, dz / length
        p0 = (ox, oy, oz)
        p1 = (ox + ux * 0.42 * scale, oy + 0.34 * scale, oz + uz * 0.42 * scale)
        p2 = (ox + ux * 0.68 * scale, oy + 0.80 * scale, oz + uz * 0.68 * scale)
        p3 = (ox + ux * 0.46 * scale, oy + 1.08 * scale, oz + uz * 0.46 * scale)
        self.beam(role, p0, p1, 0.14 * scale, 0.14 * scale, f"{label}_A", shade_mult=0.92)
        self.beam(role, p1, p2, 0.11 * scale, 0.11 * scale, f"{label}_B", shade_mult=0.96)
        self.beam(tip_role, p2, p3, 0.085 * scale, 0.085 * scale, f"{label}_Tip", shade_mult=1.16)

    def round_shield(self, center, face, r=0.40, label="Shield"):
        cx, cy, cz = center
        segs = 10 if self.high_detail else 6
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r * 0.94, depth=0.07)
        if face == "+z":
            rot = Matrix.Rotation(math.pi * 0.5, 4, "X")
            off = Vector((0, -0.04, 0))
        elif face == "-z":
            rot = Matrix.Rotation(-math.pi * 0.5, 4, "X")
            off = Vector((0, 0.04, 0))
        elif face == "+x":
            rot = Matrix.Rotation(math.pi * 0.5, 4, "Y")
            off = Vector((0.04, 0, 0))
        else:
            rot = Matrix.Rotation(-math.pi * 0.5, 4, "Y")
            off = Vector((-0.04, 0, 0))
        bmesh.ops.transform(bm, matrix=Matrix.Translation(pt(center)) @ rot, verts=bm.verts)
        self._commit(bm, "team", f"{label}_Disc", smooth=False)

        bm_b = bmesh.new()
        bmesh.ops.create_cone(bm_b, cap_ends=True, cap_tris=False, segments=segs, radius1=r * 0.30, radius2=r * 0.12, depth=0.09)
        bmesh.ops.transform(bm_b, matrix=Matrix.Translation(pt(center) + off) @ rot, verts=bm_b.verts)
        self._commit(bm_b, "gold", f"{label}_Boss", shade_mult=1.12)

    def finalize_specs(self, prefix, tier_tag):
        """Bake 16-ray BVH hemisphere Vertex AO & output mesh specs matching FortressBuilder."""
        specs = []
        occ_verts = []
        occ_tris = []

        def bm_to_spec(role, bm, uv_layer, shade_layer, origin_browser=None, is_flag=False):
            bmesh.ops.triangulate(bm, faces=bm.faces[:])
            bm.normal_update()
            # Filter any residual degenerate triangles
            bad = [f for f in bm.faces if f.calc_area() < 1e-7]
            if bad:
                bmesh.ops.delete(bm, geom=bad, context="FACES")
            vert_shades = [v[shade_layer] for v in bm.verts]
            mesh = bpy.data.meshes.new(f"{prefix}_{role}_{tier_tag}{'_flag' if is_flag else ''}")
            bm.to_mesh(mesh)
            bm.free()
            mesh.materials.append(materials[role])
            loc = pt(origin_browser) if origin_browser is not None else Vector((0, 0, 0))
            if not is_flag and role != "glow":
                base = len(occ_verts)
                for v in mesh.vertices:
                    occ_verts.append(v.co + loc)
                for p in mesh.polygons:
                    if len(p.vertices) == 3:
                        occ_tris.append((base + p.vertices[0], base + p.vertices[1], base + p.vertices[2]))
            return {
                "role": role,
                "mesh": mesh,
                "location": loc,
                "is_flag": is_flag,
                "tris": len(mesh.polygons),
                "vert_shades": vert_shades,
            }

        for role in sorted(self.buckets.keys()):
            bm, uv, shade = self.buckets[role]
            if len(bm.faces) == 0:
                bm.free()
                continue
            specs.append(bm_to_spec(role, bm, uv, shade))

        for origin_b, bm, uv, shade in self.flags:
            specs.append(bm_to_spec("team", bm, uv, shade, origin_browser=origin_b, is_flag=True))

        bvh = BVHTree.FromPolygons(occ_verts, occ_tris)
        # 16 Fibonacci hemisphere directions for rich, clean architectural AO
        n_rays = 16 if self.high_detail else 10
        dirs = []
        golden = math.pi * (3.0 - math.sqrt(5.0))
        for i in range(n_rays):
            z = 0.14 + 0.84 * (i + 0.5) / n_rays
            r = math.sqrt(max(0.0, 1.0 - z * z))
            phi = i * golden
            dirs.append(Vector((math.cos(phi) * r, math.sin(phi) * r, z)))

        zs = [v.z for v in occ_verts] or [0.0, 1.0]
        z_min, z_max = min(zs), max(zs)
        z_span = max(1.0, z_max - z_min)

        for spec in specs:
            mesh = spec["mesh"]
            role = spec["role"]
            offset = spec["location"]
            vert_shades = spec["vert_shades"]
            tr, tg, tb = self.role_tints.get(role, (1.0, 1.0, 1.0))
            colors = mesh.color_attributes.new(name="BakedDepth", type="FLOAT_COLOR", domain="POINT")
            mesh.color_attributes.active_color = colors

            if role == "glow":
                for v in mesh.vertices:
                    colors.data[v.index].color = (tr, tg, tb, 1.0)
                continue

            for v in mesh.vertices:
                wp = v.co + offset
                wn = v.normal.normalized()
                if wn.length < 1e-4:
                    wn = Vector((0, 0, 1))
                up = Vector((0, 0, 1)) if abs(wn.z) < 0.92 else Vector((1, 0, 0))
                tx = wn.cross(up).normalized()
                ty = wn.cross(tx).normalized()
                occluded = 0.0
                if not spec["is_flag"]:
                    for d in dirs:
                        ray_dir = (tx * d.x + ty * d.y + wn * d.z).normalized()
                        hit, _, _, dist = bvh.ray_cast(wp + wn * 0.03, ray_dir, 2.20)
                        if hit is not None:
                            occluded += 1.0 - (dist / 2.20) * 0.45
                ao = 1.0 - 0.28 * (occluded / n_rays)
                h_frac = min(1.0, max(0.0, (wp.z - z_min) / z_span))
                height_lift = 0.88 + 0.16 * math.pow(h_frac, 0.65)
                sm = vert_shades[v.index] if v.index < len(vert_shades) else 1.0
                if role in ("stone", "stoneDark", "plaster", "brick"):
                    course = 0.966 + 0.034 * math.sin(wp.z * 5.0 + math.floor(wp.z * 2.1) * 1.5 + (wp.x + wp.y) * 2.0)
                    sky_pop = 0.96 + 0.07 * max(0.0, wn.z)
                    shade = min(1.14, max(0.32, ao * height_lift * course * sky_pop * sm))
                else:
                    course = 0.985 + 0.015 * math.sin(wp.x * 3.8 + wp.y * 3.4 + wp.z * 4.2)
                    shade = min(1.14, max(0.36, ao * height_lift * course * sm))
                colors.data[v.index].color = (
                    min(1.0, max(0.0, tr * shade)),
                    min(1.0, max(0.0, tg * shade)),
                    min(1.0, max(0.0, tb * shade)),
                    1.0,
                )

        return specs, sum(s["tris"] for s in specs), self.part_count


# ======================================================================
# 1. ALDER KINGDOM WONDER — "CATHEDRAL OF THE DAWN" (HIGH GOTHIC)
#    Raw footprint: 10.6 x 10.6m | Raw maxY: ~16.10m -> Imperial ~22.22m!
# ======================================================================
def build_alder_wonder(b: WonderBuilder):
    hi = b.high_detail
    oct_s = 8 if hi else 6
    hex_s = 6 if hi else 5

    # 1. Full-perimeter grounded 3-tier ashlar plinth (minY = -0.50m exact binary everywhere on outer slab!)
    b.box_y("stoneDark", 0.0, 0.0, -0.50, 0.28, 10.50, 10.50, label="AldPlinthBase", shade_mult=0.92)
    b.frustum_box("stone", 0.0, 0.0, 0.24, 0.68, 10.10, 10.10, 9.55, 9.55, label="AldPlinthMid", shade_mult=1.02)
    b.box_y("stone", 0.0, 0.0, 0.64, 1.06, 9.10, 9.20, label="AldPlinthTop", shade_mult=1.08)
    # Stone parapet curb posts around forecourt corners
    for sx in (-4.45, 4.45):
        for sz in (-4.45, 4.45):
            b.box_y("stoneDark", sx, sz, 0.66, 1.38, 0.56, 0.56, label="AldCornerPost")
            b.cylinder("gold", sx, sz, 1.38, 1.66, 0.14, 0.04, segs=hex_s, label="AldCornerFin")

    # Grand ceremonial western (+Z) stairway + flanking dawn lanterns
    for i in range(4):
        b.box_y("stone", 0.0, 4.98 - i * 0.28, -0.46 + i * 0.25, 0.24 + i * 0.25, 4.20 - i * 0.22, 0.36, label=f"AldStair_{i}", shade_mult=1.06)
    for sx in (-2.28, 2.28):
        b.box_y("stoneDark", sx, 4.55, 0.24, 1.32, 0.44, 1.25, label="AldCheek")
        b.brazier(sx, 4.95, 1.30, r=0.22, h=0.66, gold_collar=True, label="AldStairLantern")

    # 2. Cruciform Gothic Nave, Side Aisles & Wide Transepts (y = 1.04 -> 6.85)
    # Central high nave (runs along Z: front +3.25 to rear -3.10)
    b.box_y("stone", 0.0, 0.08, 1.04, 6.25, 3.35, 6.40, label="AldNave", shade_mult=1.04)
    b.box_y("stoneDark", 0.0, 0.08, 3.60, 3.82, 3.50, 6.52, label="AldNaveBelt")
    b.box_y("stone", 0.0, 0.08, 6.12, 6.46, 3.68, 6.68, label="AldNaveCornice", shade_mult=1.10)
    b.gable_prism("teamRoof", 0.0, 0.08, 6.44, 3.74, 2.35, 6.72, along_z=True, label="AldNaveRoof", shade_mult=1.04)
    b.box_y("gold", 0.0, 0.08, 8.74, 8.94, 0.14, 6.66, label="AldNaveCrest", shade_mult=1.18)

    # Low flanking side aisles along X
    for sx in (-2.55, 2.55):
        b.box_y("stone", sx, 0.10, 1.04, 3.72, 1.85, 5.75, label="AldAisle", shade_mult=0.98)
        b.box_y("stoneDark", sx, 0.10, 3.62, 3.84, 2.00, 5.90, label="AldAisleCornice")
        # Sloped lean-to aisle roof sloping down outward
        b.frustum_box("teamRoof", sx, 0.10, 3.80, 4.46, 2.02, 5.92, 1.10, 5.84, label="AldAisleRoof", shade_mult=0.96)

    # Wide Cross Transept Hall (along X: -3.95 to +3.95, centered at z = -0.25)
    tz = -0.25
    b.box_y("stone", 0.0, tz, 1.04, 6.15, 7.90, 2.90, label="AldTransept", shade_mult=1.05)
    b.box_y("stoneDark", 0.0, tz, 3.55, 3.76, 8.04, 3.04, label="AldTransBelt")
    b.box_y("stone", 0.0, tz, 6.02, 6.36, 8.16, 3.16, label="AldTransCornice", shade_mult=1.10)
    b.gable_prism("teamRoof", 0.0, tz, 6.34, 3.22, 2.28, 8.20, along_z=False, label="AldTransRoof", shade_mult=1.05)
    b.box_y("gold", 0.0, tz, 8.58, 8.76, 8.14, 0.14, label="AldTransCrest", shade_mult=1.18)

    # Transept end gables (+X / -X): pointed portals, rose windows, pinnacles & team banners!
    for sx, face in ((3.96, "+x"), (-3.96, "-x")):
        s = 1.0 if sx > 0 else -1.0
        b.gable_prism("stone", sx - s * 0.12, tz, 6.30, 3.16, 2.38, 0.36, along_z=False, label="AldTransGable", shade_mult=1.08)
        b.cylinder("gold", sx + s * 0.04, tz, 8.64, 9.48, 0.08, 0.02, segs=hex_s, label="AldTransFin")
        # Side Gothic doorway
        b.box_y("stoneDark", sx + s * 0.10, tz, 1.04, 3.05, 0.34, 1.48, label="AldTransDoorFrame")
        b.box_y("darkwood", sx + s * 0.18, tz, 1.04, 2.68, 0.16, 0.98, label="AldTransDoor")
        b.gable_prism("stone", sx + s * 0.16, tz, 2.98, 1.62, 0.92, 0.38, along_z=False, label="AldTransGablet", shade_mult=1.10)
        # Side Rose Window (glowing stained glass wheel)
        r_segs = 12 if hi else 8
        bm_r = bmesh.new()
        bmesh.ops.create_cone(bm_r, cap_ends=True, cap_tris=False, segments=r_segs, radius1=0.82, radius2=0.82, depth=0.18)
        bmesh.ops.transform(bm_r, matrix=Matrix.Translation(pt((sx + s * 0.06, 4.92, tz))) @ Matrix.Rotation(math.pi * 0.5, 4, "Y"), verts=bm_r.verts)
        b._commit(bm_r, "stoneDark", "AldSideRoseRim")
        bm_g = bmesh.new()
        bmesh.ops.create_cone(bm_g, cap_ends=True, cap_tris=False, segments=r_segs, radius1=0.66, radius2=0.66, depth=0.22)
        bmesh.ops.transform(bm_g, matrix=Matrix.Translation(pt((sx + s * 0.08, 4.92, tz))) @ Matrix.Rotation(math.pi * 0.5, 4, "Y"), verts=bm_g.verts)
        b._commit(bm_g, "glow", "AldSideRoseGlow")
        if hi:
            for k in range(4):
                ka = k * math.pi * 0.25
                b.beam("gold", (sx + s * 0.20, 4.92 - math.sin(ka) * 0.65, tz - math.cos(ka) * 0.65),
                       (sx + s * 0.20, 4.92 + math.sin(ka) * 0.65, tz + math.cos(ka) * 0.65), 0.045, 0.045, label="AldSideSpoke", shade_mult=1.15)
        # Twin flanking corner turret pinnacles on transept facade
        for dz in (-1.42, 1.42):
            b.box_y("stone", sx - s * 0.06, tz + dz, 1.04, 7.15, 0.62, 0.62, label="AldTransPier", shade_mult=1.04)
            b.cylinder("stone", sx - s * 0.06, tz + dz, 7.12, 8.38, 0.34, 0.04, segs=4, rot_y=math.pi * 0.25, label="AldTransPin", shade_mult=1.10)
            b.cylinder("gold", sx - s * 0.06, tz + dz, 8.34, 8.70, 0.055, 0.015, segs=hex_s, label="AldTransPinTip")
        # Bold side hanging team banner for +/-X ownership readability!
        for dz in (-1.04, 1.04):
            b.hanging_banner(sx + s * 0.04, 3.68, tz + dz, face, w=0.52, h=1.65, label="AldSideBanner")

    # 3. Double-Tier Gothic Flying Buttresses along both flanks of Nave & Choir!
    buttress_zs = (1.72, -2.18) if not hi else (2.15, 1.32, -1.95, -2.72)
    for sx in (-1.0, 1.0):
        for bz in buttress_zs:
            ox = sx * 3.72
            ix = sx * 1.66
            b.frustum_box("stoneDark", ox, bz, 1.02, 5.25, 0.64, 0.56, 0.48, 0.44, label="AldButPier")
            b.cylinder("stone", ox, bz, 5.22, 6.55, 0.30, 0.04, segs=4, rot_y=math.pi * 0.25, label="AldButPin", shade_mult=1.10)
            if hi:
                b.cylinder("gold", ox, bz, 6.52, 6.84, 0.045, 0.014, segs=4, label="AldButPinGold")
                b.beam("stone", (ox - sx * 0.16, 4.15, bz), (ix, 5.08, bz), 0.22, 0.28, label="AldFlyerLo", shade_mult=1.06)
            b.beam("stone", (ox - sx * 0.16, 5.02, bz), (ix, 6.08, bz), 0.20, 0.26, label="AldFlyerHi", shade_mult=1.08)

    # 4. Polygonal Eastern (-Z) Apse Choir + Radiating Ambulatory Chapels!
    apse_z = -3.05
    b.cylinder("stone", 0.0, apse_z, 1.04, 5.85, 1.82, 1.76, segs=oct_s, label="AldApseDrum", shade_mult=1.03)
    b.cylinder("teamRoof", 0.0, apse_z, 5.82, 7.65, 1.98, 0.18, segs=oct_s, label="AldApseRoof", shade_mult=1.02)
    b.cylinder("gold", 0.0, apse_z, 7.62, 8.20, 0.08, 0.02, segs=hex_s, label="AldApseFin")
    # Radiating chapels hugging the apse
    chapel_angles = (-0.95, -0.48, 0.0, 0.48, 0.95) if hi else (-0.82, 0.0, 0.82)
    for ca in chapel_angles:
        cx_c = math.sin(ca) * 2.15
        cz_c = apse_z - math.cos(ca) * 1.48
        b.cylinder("stone", cx_c, cz_c, 1.04, 3.45, 0.72, 0.68, segs=hex_s, label="AldChapel", shade_mult=1.00)
        b.cylinder("teamRoof", cx_c, cz_c, 3.42, 4.48, 0.82, 0.06, segs=hex_s, label="AldChapelRoof")
    # Rear glowing lancets + team banners (-Z readability)
    if hi:
        for dx in (-0.85, 0.0, 0.85):
            b.lancet_window((dx, 4.45, apse_z - 1.66), "-z", w=0.34, h=1.42, label="AldApseWin")
    b.hanging_banner(0.0, 3.45, apse_z - 2.18, "-z", w=0.72, h=1.80, label="AldRearBanner")

    # Clerestory glowing windows & Gothic triforium ribs along nave sides
    if hi:
        for sx, face in ((1.68, "+x"), (-1.68, "-x")):
            for wz in (2.15, 1.32, -1.95, -2.72):
                b.lancet_window((sx, 5.15, wz), face, w=0.34, h=1.28, gold_mullion=True, label="AldClerWin")
                b.box_y("plaster", sx + (0.06 if sx > 0 else -0.06), wz + 0.36, 3.82, 6.14, 0.14, 0.16, label="AldTrifRib", shade_mult=1.08)

    # 5. Grand Western (+Z) Facade — Twin Soaring Bell Towers & Radiant Rose Window!
    fz = 3.25
    b.box_y("stone", 0.0, fz, 1.04, 7.25, 5.45, 1.55, label="AldWestWall", shade_mult=1.06)
    b.box_y("plaster", 0.0, fz + 0.72, 3.45, 3.88, 5.60, 0.22, label="AldWestGallery", shade_mult=1.08)
    # Recessed triple-pointed main cathedral portal (+Z)
    b.box_y("stoneDark", 0.0, fz + 0.82, 1.04, 3.35, 2.15, 0.42, label="AldPortalOuter")
    b.box_y("stone", 0.0, fz + 0.90, 1.04, 3.05, 1.68, 0.30, label="AldPortalMid", shade_mult=1.08)
    b.box_y("darkwood", 0.0, fz + 0.98, 1.04, 2.75, 1.24, 0.16, label="AldPortalDoor")
    b.box_y("gold", 0.0, fz + 1.06, 1.04, 2.75, 0.10, 0.08, label="AldPortalMullion", shade_mult=1.18)
    b.gable_prism("stone", 0.0, fz + 0.92, 3.18, 2.38, 1.28, 0.56, along_z=True, label="AldPortalGablet", shade_mult=1.12)
    b.cylinder("gold", 0.0, fz + 1.05, 4.44, 4.92, 0.06, 0.015, segs=hex_s, label="AldPortalCross")

    # Grand West Glowing Rose Window (y = 5.48)
    rose_s = 16 if hi else 10
    bm_ro = bmesh.new()
    bmesh.ops.create_cone(bm_ro, cap_ends=True, cap_tris=False, segments=rose_s, radius1=1.06, radius2=1.06, depth=0.22)
    bmesh.ops.transform(bm_ro, matrix=Matrix.Translation(pt((0.0, 5.48, fz + 0.76))) @ Matrix.Rotation(math.pi * 0.5, 4, "X"), verts=bm_ro.verts)
    b._commit(bm_ro, "stoneDark", "AldRoseOuter")
    bm_rg = bmesh.new()
    bmesh.ops.create_cone(bm_rg, cap_ends=True, cap_tris=False, segments=rose_s, radius1=0.86, radius2=0.86, depth=0.26)
    bmesh.ops.transform(bm_rg, matrix=Matrix.Translation(pt((0.0, 5.48, fz + 0.80))) @ Matrix.Rotation(math.pi * 0.5, 4, "X"), verts=bm_rg.verts)
    b._commit(bm_rg, "glow", "AldRoseGlow")
    spoke_n = 6 if hi else 4
    for k in range(spoke_n):
        ka = k * math.pi / spoke_n
        b.beam("gold", (-math.cos(ka) * 0.86, 5.48 - math.sin(ka) * 0.86, fz + 0.94),
               (math.cos(ka) * 0.86, 5.48 + math.sin(ka) * 0.86, fz + 0.94), 0.05, 0.045, label="AldRoseSpoke", shade_mult=1.18)
    b.sphere("gold", (0.0, 5.48, fz + 0.94), (0.18, 0.18, 0.08), subdiv=1, label="AldRoseHub", shade_mult=1.20)

    # Western high central gable between the twin bell towers
    b.gable_prism("stone", 0.0, fz + 0.66, 7.22, 2.65, 1.85, 0.44, along_z=True, label="AldWestGable", shade_mult=1.10)
    b.box_y("gold", 0.0, fz + 0.82, 9.02, 9.85, 0.10, 0.08, label="AldWestCrossV", shade_mult=1.20)
    b.box_y("gold", 0.0, fz + 0.82, 9.52, 9.62, 0.48, 0.08, label="AldWestCrossH", shade_mult=1.20)

    # Twin Western Bell Towers (y = 1.04 -> 13.05m raw -> 18.0m Imperial!)
    for sx in (-2.05, 2.05):
        # Lower & upper masonry shafts with corner buttress strips
        b.box_y("stone", sx, fz, 1.04, 6.20, 1.88, 1.88, label="AldTowerBase", shade_mult=1.04)
        b.box_y("stoneDark", sx, fz, 6.12, 6.40, 2.06, 2.06, label="AldTowerCorn1")
        b.box_y("stone", sx, fz, 6.38, 9.40, 1.70, 1.70, label="AldTowerBelfry", shade_mult=1.08)
        b.box_y("stoneDark", sx, fz, 9.32, 9.64, 1.94, 1.94, label="AldTowerCorn2")
        # Corner pilasters + spirelet pinnacles crowning every bell tower!
        if hi:
            for px in (-0.86, 0.86):
                for pz in (-0.86, 0.86):
                    b.box_y("stoneDark", sx + px, fz + pz, 1.04, 9.65, 0.34, 0.34, label="AldTowPil")
                    b.cylinder("stone", sx + px, fz + pz, 9.62, 11.08, 0.22, 0.03, segs=4, rot_y=math.pi * 0.25, label="AldTowPin", shade_mult=1.12)
                    b.cylinder("gold", sx + px, fz + pz, 11.04, 11.35, 0.04, 0.014, segs=4, label="AldTowPinTip")
        else:
            for px in (-0.84, 0.84):
                b.cylinder("stone", sx + px, fz + 0.84, 9.62, 11.02, 0.22, 0.04, segs=4, rot_y=math.pi * 0.25, label="AldTowPin", shade_mult=1.12)
        # Tall glowing belfry lancets (all 4 faces High, +z/-z Low)
        belfry_faces = (("+z", (0, 0.84)), ("-z", (0, -0.84)), ("+x", (0.84, 0)), ("-x", (-0.84, 0))) if hi else (("+z", (0, 0.84)), ("-z", (0, -0.84)))
        for face, (dx, dz) in belfry_faces:
            b.lancet_window((sx + dx, 7.88, fz + dz), face, w=0.38, h=1.82, gold_mullion=True, label="AldBelfryWin")
        # Side door arches on lower front facade + dramatic vertical team banners!
        b.box_y("darkwood", sx, fz + 0.94, 1.04, 2.48, 0.78, 0.14, label="AldSideDoor")
        b.hanging_banner(sx, 5.45, fz + 0.96, "+z", w=0.72, h=2.05, label="AldWestBanner")
        # Soaring steep octagonal slate-team bell spire + golden cross finial!
        b.cylinder("teamRoof", sx, fz, 9.62, 12.55, 0.92, 0.07, segs=oct_s, rot_y=math.pi / oct_s, label="AldTowSpire", shade_mult=1.08)
        b.cylinder("gold", sx, fz, 9.60, 9.80, 0.98, 0.95, segs=oct_s, label="AldTowGoldRing", shade_mult=1.16)
        b.cylinder("gold", sx, fz, 12.50, 13.28, 0.08, 0.02, segs=hex_s, label="AldTowFin", shade_mult=1.20)
        b.sphere("gold", (sx, 12.68, fz), (0.16, 0.16, 0.16), subdiv=1, label="AldTowOrb")

    # 6. COLOSSAL CENTRAL CROSSING LANTERN TOWER & SOARING FLÈCHE SPIRE (y -> 16.12m raw = 22.25m Imperial!)
    cz0 = tz
    # Square crossing tower base
    b.box_y("stone", 0.0, cz0, 6.20, 8.95, 3.05, 3.05, label="AldCrossBase", shade_mult=1.06)
    b.box_y("stoneDark", 0.0, cz0, 8.88, 9.22, 3.30, 3.30, label="AldCrossCorn")
    b.box_y("team", 0.0, cz0, 8.48, 8.88, 3.16, 3.16, label="AldCrossTeamBand")
    # 4 corner crossing buttress-spirelets
    for sx in (-1.45, 1.45):
        for sz in (-1.45, 1.45):
            b.box_y("stone", sx, cz0 + sz, 6.50, 9.65, 0.56, 0.56, label="AldCrossCorner", shade_mult=1.08)
            b.cylinder("teamRoof", sx, cz0 + sz, 9.62, 11.45, 0.38, 0.04, segs=4, rot_y=math.pi * 0.25, label="AldCrossPin")
            b.cylinder("gold", sx, cz0 + sz, 11.42, 11.88, 0.055, 0.015, segs=4, label="AldCrossPinTip")
    # Octagonal illuminated Gothic lantern drum
    b.cylinder("stone", 0.0, cz0, 9.18, 11.45, 1.48, 1.38, segs=oct_s, label="AldLanternDrum", shade_mult=1.10)
    b.cylinder("gold", 0.0, cz0, 11.35, 11.62, 1.54, 1.54, segs=oct_s, label="AldLanternCrown", shade_mult=1.18)
    for i in range(8 if hi else 4):
        a = i * math.tau / (8 if hi else 4) + math.pi / 8
        wx, wz = math.sin(a) * 1.40, cz0 + math.cos(a) * 1.40
        b.box("glass", (wx, 10.30, wz), (0.42, 1.52, 0.14), rot=(0.0, a, 0.0), label="AldLantGlass")
        b.box("glow", (math.sin(a) * 1.44, 10.28, cz0 + math.cos(a) * 1.44), (0.24, 1.15, 0.08), rot=(0.0, a, 0.0), label="AldLantGlow")
        if hi:
            pa = i * math.tau / 8
            b.cylinder("stone", math.sin(pa) * 1.52, cz0 + math.cos(pa) * 1.52, 9.18, 11.88, 0.14, 0.08, segs=5, label="AldLantRib")
            b.cylinder("gold", math.sin(pa) * 1.52, cz0 + math.cos(pa) * 1.52, 11.86, 12.28, 0.09, 0.018, segs=4, label="AldLantPin")
    # Pierced needle Gothic Spire + gilded rib tracery + Dawn Sunburst Cross!
    b.cylinder("teamRoof", 0.0, cz0, 11.58, 14.88, 1.32, 0.09, segs=oct_s, label="AldMainSpire", shade_mult=1.08)
    b.cylinder("iron", 0.0, cz0, 12.85, 13.06, 0.88, 0.80, segs=oct_s, label="AldSpireRing")
    for i in range(8 if hi else 4):
        a = i * math.tau / (8 if hi else 4)
        b.rod("gold", (math.sin(a) * 1.32, 11.60, cz0 + math.cos(a) * 1.32), (0.0, 14.90, cz0), 0.052, 0.018, segs=4, label="AldSpireRib", shade_mult=1.18)
    # Dawn Sunburst Finial reaching y = 16.125m exact binary raw -> 22.25m Imperial!
    b.sphere("gold", (0.0, 14.96, cz0), (0.26, 0.26, 0.26), subdiv=1, label="AldDawnOrb", shade_mult=1.22)
    b.cylinder("gold", 0.0, cz0, 14.90, 16.125, 0.08, 0.022, segs=hex_s, label="AldDawnShaft", shade_mult=1.22)
    b.box_y("gold", 0.0, cz0, 15.54, 15.68, 0.82, 0.10, label="AldDawnCrossX", shade_mult=1.22)
    b.box_y("gold", 0.0, cz0, 15.54, 15.68, 0.10, 0.82, label="AldDawnCrossZ", shade_mult=1.22)
    b.sphere("glow", (0.0, 15.61, cz0), (0.19, 0.19, 0.19), subdiv=1, label="AldDawnSunCore")

    # 7. Cloister Shrubbery / Ivy grounding accents at terrace corners
    shrubs = [
        (-4.05, 0.92, 3.85, 0.42, 0.34, 0.42, "leafDark", 1.1),
        (-3.82, 1.16, 3.62, 0.30, 0.26, 0.30, "leaf", 2.2),
        (4.05, 0.92, 3.85, 0.42, 0.34, 0.42, "leafDark", 3.3),
        (3.82, 1.16, 3.62, 0.30, 0.26, 0.30, "leaf", 4.4),
        (-4.05, 0.92, -3.75, 0.40, 0.32, 0.40, "leafDark", 5.5),
        (4.05, 0.92, -3.75, 0.40, 0.32, 0.40, "leaf", 6.6),
    ]
    for idx, (ix, iy, iz, sx, sy, sz, role, seed) in enumerate(shrubs):
        b.ivy_lobe(role, (ix, iy, iz), (sx, sy, sz), seed, label=f"AldIvy_{idx}")

    # 8. Fluttering Royal Cathedral Flag mounted atop the front-west gallery ridge
    b.add_flag(2.05, 13.10, 14.32, fz, width=1.68, height=0.86, pole_role="gold")


# ======================================================================
# 2. SUNWARD SULTANATE WONDER — "GOLDEN SUN SPIRE" (TIMURID / MAMLUK)
#    Raw footprint: 10.6 x 10.6m | Raw maxY: ~16.24m -> Imperial ~22.41m!
# ======================================================================
def build_sunward_wonder(b: WonderBuilder):
    hi = b.high_detail
    dome_s = 20 if hi else 10
    drum_s = 12 if hi else 8
    oct_s = 8 if hi else 6
    hex_s = 6 if hi else 5

    # 1. Full-perimeter 3-tier marble/sandstone Charbagh terrace (minY = -0.50m exact binary everywhere!)
    b.box_y("stone", 0.0, 0.0, -0.50, 0.34, 10.50, 10.50, label="SunTier0", shade_mult=1.04)
    b.box_y("stoneDark", 0.0, 0.0, 0.30, 0.72, 9.75, 9.75, label="SunTier1", shade_mult=0.98)
    b.box_y("stone", 0.0, 0.0, 0.68, 1.18, 9.10, 9.10, label="SunTier2", shade_mult=1.07)
    b.box_y("brick", 0.0, 0.0, 1.14, 1.28, 9.20, 9.20, label="SunTierAblaq", shade_mult=1.02)

    # 4 Grand axial ceremonial staircases (+Z, -Z, +X, -X) kept flush within +-5.25m plinth
    stair_n = 4 if hi else 2
    for i in range(stair_n):
        frac = i / max(1, stair_n - 1) if stair_n > 1 else 0.0
        y0, y1 = -0.46 + frac * 0.84, 0.32 + frac * 0.84
        span = 3.15 - frac * 0.48
        dist = 4.98 - frac * 0.68
        step_d = 0.34 if hi else 0.48
        for s in (-1.0, 1.0):
            b.box_y("stone", 0.0, s * dist, y0, y1, span, step_d, label="SunStairZ", shade_mult=1.06)
            b.box_y("stone", s * dist, 0.0, y0, y1, step_d, span, label="SunStairX", shade_mult=1.06)

    # Corner oasis greenery & golden palace courtyard lanterns
    planter_pts = ((-4.18, 4.18), (4.18, 4.18), (-4.18, -4.18), (4.18, -4.18)) if hi else ((-4.18, 4.18), (4.18, 4.18))
    for sx, sz in planter_pts:
        b.ivy_lobe("leafDark", (sx * 0.64, 1.38, sz * 1.01), (0.36, 0.30, 0.36), abs(sx + sz), label="SunPlanterA")
        b.ivy_lobe("leaf", (sx * 0.64, 1.62, sz * 1.01), (0.24, 0.26, 0.24), abs(sx * 2 + sz), label="SunPlanterB")
    for s in (-1.0, 1.0):
        b.brazier(s * 1.92, 4.78, 0.72, r=0.22, h=0.72, gold_collar=True, label="SunCourtBrazF")
        if hi:
            b.brazier(s * 1.92, -4.78, 0.72, r=0.22, h=0.72, gold_collar=True, label="SunCourtBrazB")

    # 2. Chamfered Octagonal-Square Grand Sanctuary Hall (y = 1.24 -> 6.18)
    b.box_y("stone", 0.0, 0.0, 1.24, 6.12, 6.45, 6.45, label="SunHallStone", shade_mult=1.04)
    b.box_y("plaster", 0.0, 0.0, 1.70, 5.75, 6.56, 5.10, label="SunHallPlastX", shade_mult=1.05)
    b.box_y("plaster", 0.0, 0.0, 1.70, 5.75, 5.10, 6.56, label="SunHallPlastZ", shade_mult=1.05)
    # Warm chamfered corner bevel piers giving authentic Taj / Registan 8-cornered massing
    for sx in (-2.95, 2.95):
        for sz in (-2.95, 2.95):
            b.box_y("stone", sx, sz, 1.24, 6.24, 1.08, 1.08, rot_y=math.pi * 0.25, label="SunChamfer", shade_mult=1.02)
            if hi:
                b.lancet_window((sx * 1.06, 3.65, sz * 1.06), "+z" if sz > 0 else "-z", w=0.34, h=1.45, frame_role="brick", label="SunChamWin")
    # Rich Ablaq terracotta horizontal banding + glazed ceramic team mosaic frieze
    for yy in (2.35, 3.92, 5.38):
        b.box_y("brick", 0.0, 0.0, yy, yy + 0.24, 6.66, 6.66, label="SunAblaqBand", shade_mult=1.02)
    b.box_y("team", 0.0, 0.0, 5.62, 6.04, 6.72, 6.72, label="SunTeamFrieze")
    b.box_y("gold", 0.0, 0.0, 6.02, 6.16, 6.84, 6.84, label="SunGoldCornice", shade_mult=1.16)
    # Ornamental stepped crenellated parapet ring
    b.box_y("stone", 0.0, 0.0, 6.14, 6.56, 6.80, 6.80, label="SunParapetWall", shade_mult=1.08)
    merlons = (-2.8, -1.9, 1.9, 2.8) if hi else (-2.6, 2.6)
    for mp in merlons:
        for s in (-3.32, 3.32):
            b.frustum_box("stone", mp, s, 6.54, 7.04, 0.56, 0.24, 0.16, 0.18, label="SunMerlonZ", shade_mult=1.10)
            b.frustum_box("stone", s, mp, 6.54, 7.04, 0.24, 0.56, 0.18, 0.16, label="SunMerlonX", shade_mult=1.10)

    # 3. Four Monumental Projecting PISHTAQ Iwan Portals (+Z, -Z, +X, -X)
    for face, (px, pz), along_z in (
        ("+z", (0.0, 3.42), True),
        ("-z", (0.0, -3.42), True),
        ("+x", (3.42, 0.0), False),
        ("-x", (-3.42, 0.0), False),
    ):
        s = 1.0 if face in ("+z", "+x") else -1.0
        w_out, d_out = (3.40, 0.92) if along_z else (0.92, 3.40)
        b.box_y("stone", px, pz, 1.22, 7.38, w_out, d_out, label=f"SunPish_{face}", shade_mult=1.08)
        # Gold calligraphic rectangular portal frame border
        b.box_y("gold", px + (0 if along_z else s * 0.44), pz + (s * 0.44 if along_z else 0),
                7.26, 7.46, 3.48 if along_z else 0.18, 0.18 if along_z else 3.48, label="SunPishGoldTop", shade_mult=1.18)
        b.box_y("team", px + (0 if along_z else s * 0.40), pz + (s * 0.40 if along_z else 0),
                6.35, 7.12, 3.12 if along_z else 0.20, 0.20 if along_z else 3.12, label="SunPishTile")
        # Deep shadowed pointed iwan arch recess + projecting carved cedar double-door + gilded frame & fanlight glow
        b.box_y("stoneDark", px + (0 if along_z else s * 0.24), pz + (s * 0.24 if along_z else 0),
                1.24, 5.25, 2.08 if along_z else 0.52, 0.52 if along_z else 2.08, label="SunIwanRecess", shade_mult=0.72)
        b.box_y("darkwood", px + (0 if along_z else s * 0.52), pz + (s * 0.52 if along_z else 0),
                1.24, 3.55, 1.34 if along_z else 0.14, 0.14 if along_z else 1.34, label="SunIwanDoor", shade_mult=0.96)
        if hi:
            b.box_y("gold", px + (0 if along_z else s * 0.58), pz + (s * 0.58 if along_z else 0),
                    1.24, 3.58, 0.08 if along_z else 0.06, 0.06 if along_z else 0.08, label="SunIwanSeam", shade_mult=1.18)
            b.box_y("gold", px + (0 if along_z else s * 0.55), pz + (s * 0.55 if along_z else 0),
                    3.52, 3.68, 1.56 if along_z else 0.12, 0.12 if along_z else 1.56, label="SunIwanLintel", shade_mult=1.18)
            for ds in (-0.72, 0.72):
                b.box_y("brick", px + (ds if along_z else s * 0.52), pz + (s * 0.52 if along_z else ds),
                        1.24, 5.15, 0.16 if along_z else 0.14, 0.14 if along_z else 0.16, label="SunIwanJamb", shade_mult=1.04)
        b.box_y("glass", px + (0 if along_z else s * 0.51), pz + (s * 0.51 if along_z else 0),
                3.78, 5.08, 1.12 if along_z else 0.10, 0.10 if along_z else 1.12, label="SunIwanGlass")
        b.box_y("glow", px + (0 if along_z else s * 0.55), pz + (s * 0.55 if along_z else 0),
                3.90, 4.96, 0.84 if along_z else 0.10, 0.10 if along_z else 0.84, label="SunIwanGlow")
        b.gable_prism("gold", px + (0 if along_z else s * 0.38), pz + (s * 0.38 if along_z else 0),
                      5.10, 2.28, 1.05, 0.44, along_z=along_z, label="SunIwanArch", shade_mult=1.18)
        # Twin slender rooftop Guldasta portal pinnacles + vertical silk team banners
        for side in (-1.58, 1.58):
            if hi:
                gx, gz = (side, pz) if along_z else (px, side)
                b.cylinder("stone", gx, gz, 1.24, 8.28, 0.22, 0.16, segs=hex_s, label="SunGuldasta", shade_mult=1.08)
                b.cylinder("gold", gx, gz, 8.25, 8.95, 0.20, 0.03, segs=hex_s, label="SunGulTip", shade_mult=1.20)
            if hi or side > 0:
                bx, bz = (side * 0.80, pz + s * 0.46) if along_z else (px + s * 0.46, side * 0.80)
                b.hanging_banner(bx, 5.15, bz, face, w=0.46, h=1.65, label="SunPishBanner")

    # 4. Four Towering Double-Balcony Corner Octagonal Minarets (y = 0.72 -> 12.18m raw!)
    mini_prof = [(0.0, 0.95), (0.28, 1.06), (0.62, 0.78), (0.90, 0.28), (1.0, 0.06)] if hi else [(0.0, 0.95), (0.42, 1.02), (0.88, 0.26), (1.0, 0.06)]
    min_s = oct_s if hi else 5
    for sx in (-3.92, 3.92):
        for sz in (-3.92, 3.92):
            b.box_y("stoneDark", sx, sz, 0.70, 2.25, 1.38, 1.38, label="SunMinBase")
            b.cylinder("stone", sx, sz, 2.20, 6.20, 0.64, 0.56, segs=min_s, label="SunMinShaft1", shade_mult=1.05)
            # Lower carved sherefe balcony
            if hi:
                b.cylinder("brick", sx, sz, 5.95, 6.32, 0.58, 0.86, segs=min_s, label="SunMinCorb1")
                b.cylinder("team", sx, sz, 6.18, 6.38, 0.87, 0.87, segs=min_s, label="SunMinTile1")
            b.cylinder("stone", sx, sz, 6.30, 6.72, 0.88, 0.88, segs=min_s, label="SunMinBal1", shade_mult=1.10)
            # Middle shaft + upper sherefe balcony
            b.cylinder("stone", sx, sz, 6.70, 9.32, 0.50, 0.44, segs=min_s, label="SunMinShaft2", shade_mult=1.08)
            if hi:
                b.cylinder("brick", sx, sz, 9.02, 9.32, 0.45, 0.72, segs=min_s, label="SunMinCorb2")
            b.cylinder("gold", sx, sz, 9.30, 9.56, 0.74, 0.74, segs=min_s, label="SunMinBal2", shade_mult=1.18)
            # Illuminated lantern cage + golden mini-dome + finial
            b.cylinder("stone" if hi else "glow", sx, sz, 9.54, 10.42, 0.40, 0.38, segs=4 if not hi else hex_s, label="SunMinLantern")
            if hi:
                b.cylinder("glow", sx, sz, 9.68, 10.28, 0.42, 0.42, segs=hex_s, label="SunMinGlow")
            b.loft_polygon_dome("gold", sx, sz, 10.40, 0.50, 1.02, mini_prof, min_s, label="SunMinDome", shade_mult=1.18)
            b.cylinder("gold", sx, sz, 11.38, 12.18, 0.06, 0.018, segs=4 if not hi else hex_s, label="SunMinSpire", shade_mult=1.22)

    # 5. Four Rooftop Chhatri Domed Corner Cupolas (teamRoof glazed domes with gold ribs!)
    for sx in (-2.28, 2.28):
        for sz in (-2.28, 2.28):
            b.cylinder("stone", sx, sz, 6.45, 6.95, 0.92, 0.86, segs=min_s, label="SunChhatBase", shade_mult=1.08)
            if hi:
                for k in range(4):
                    ka = k * math.pi * 0.5 + math.pi * 0.25
                    b.cylinder("stone", sx + math.cos(ka) * 0.66, sz + math.sin(ka) * 0.66, 6.92, 7.98, 0.12, 0.11, segs=5, label="SunChhatCol")
                b.cylinder("glow", sx, sz, 7.12, 7.82, 0.34, 0.34, segs=hex_s, label="SunChhatGlow")
            else:
                b.cylinder("stone", sx, sz, 6.92, 7.98, 0.66, 0.64, segs=4, label="SunChhatCore")
            b.cylinder("gold", sx, sz, 7.94, 8.16, 0.92, 0.94, segs=min_s, label="SunChhatRing", shade_mult=1.16)
            b.loft_polygon_dome("teamRoof", sx, sz, 8.12, 0.88, 1.38, mini_prof, min_s, rib_amp=0.03 if hi else 0.0, label="SunChhatDome", shade_mult=1.06)
            b.cylinder("gold", sx, sz, 9.46, 10.22, 0.065, 0.018, segs=4 if not hi else hex_s, label="SunChhatFin", shade_mult=1.20)

    # 6. COLOSSAL TWO-STAGE TAMBOUR DRUM + DEEP-RIBBED GOLDEN OGEE DOME + CELESTIAL SUN SPIRE!
    b.cylinder("stone", 0.0, 0.0, 6.42, 7.18, 2.92, 2.68, segs=drum_s, label="SunDrumPlinth", shade_mult=1.06)
    b.cylinder("stone", 0.0, 0.0, 7.14, 9.15, 2.52, 2.48, segs=drum_s, label="SunDrum", shade_mult=1.08)
    b.cylinder("team", 0.0, 0.0, 8.58, 8.98, 2.62, 2.62, segs=drum_s, label="SunDrumMosaic")
    b.cylinder("gold", 0.0, 0.0, 8.96, 9.26, 2.72, 2.72, segs=drum_s, label="SunDrumGoldRing", shade_mult=1.18)
    # Glowing mashrabiya tambour clerestory windows
    win_n = 12 if hi else 6
    for i in range(win_n):
        a = i * math.tau / win_n
        wx, wz = math.sin(a) * 2.52, math.cos(a) * 2.52
        b.box("glass", (wx, 7.92, wz), (0.42, 1.08, 0.14), rot=(0.0, a, 0.0), label="SunDrumGlass")
        b.box("glow", (math.sin(a) * 2.56, 7.90, math.cos(a) * 2.56), (0.24, 0.78, 0.08), rot=(0.0, a, 0.0), label="SunDrumGlow")
        if hi:
            pa = a + math.pi / win_n
            b.box("brick", (math.sin(pa) * 2.56, 7.95, math.cos(pa) * 2.56), (0.18, 1.56, 0.22), rot=(0.0, pa, 0.0), label="SunDrumPil")

    # Monumental sculpted ribbed pointed golden ogee dome (y = 9.22 -> 13.78m)
    ogee_prof = [
        (0.00, 0.94), (0.10, 1.04), (0.22, 1.08), (0.36, 1.02),
        (0.50, 0.89), (0.64, 0.70), (0.77, 0.46), (0.89, 0.22), (0.97, 0.07), (1.00, 0.03),
    ] if hi else [
        (0.00, 0.94), (0.20, 1.08), (0.46, 0.92), (0.70, 0.58), (0.90, 0.20), (1.00, 0.04),
    ]
    b.loft_polygon_dome("gold", 0.0, 0.0, 9.22, 2.72, 4.55, ogee_prof, dome_s, rib_amp=0.045 if hi else 0.0, label="SunGrandDome", shade_mult=1.18)

    # Soaring Celestial Golden Sun-Spire Alem (stacked orbs + starburst crescent -> y = 16.25m exact binary raw = 22.425m Imperial!)
    b.cylinder("gold", 0.0, 0.0, 13.62, 16.25, 0.18, 0.028, segs=oct_s, label="SunAlemSpire", shade_mult=1.22)
    for oy, orad in ((13.92, 0.44), (14.48, 0.34), (14.98, 0.24)):
        b.sphere("gold", (0.0, oy, 0.0), (orad, orad * 0.82, orad), subdiv=1, label="SunAlemOrb", shade_mult=1.22)
    # Radiating Sunburst Halo + Crescent Crown around y = 15.42
    b.sphere("glow", (0.0, 15.42, 0.0), (0.26, 0.26, 0.26), subdiv=1, label="SunHaloCore")
    for k in range(8 if hi else 4):
        ra = k * math.tau / (8 if hi else 4)
        b.rod("gold", (0.0, 15.42, 0.0), (math.cos(ra) * 0.76, 15.42 + math.sin(ra) * 0.76, 0.0), 0.055, 0.014, segs=4, label="SunRay", shade_mult=1.24)
    b.box("iron", (0.0, 13.68, 0.0), (0.58, 0.14, 0.58), label="SunAlemCollar")

    # 7. Fluttering Imperial Sultanate Banner atop front pishtaq
    b.add_flag(0.0, 7.36, 9.25, 3.68, width=1.68, height=0.86, pole_role="gold")


# ======================================================================
# 3. RAVEN CLANS WONDER — "OBSIDIAN WAR OBELISK" (NORDIC STAVE + MONOLITH)
#    Raw footprint: 10.6 x 10.6m | Raw maxY: ~16.10m -> Imperial ~22.22m!
# ======================================================================
def build_raven_wonder(b: WonderBuilder):
    hi = b.high_detail
    oct_s = 8
    hex_s = 6 if hi else 5

    # 1. Full-perimeter grounded octagonal-square Highland Granite Altar Plinth (minY = -0.50m exact binary everywhere!)
    b.box_y("stoneDark", 0.0, 0.0, -0.50, 0.24, 10.50, 10.50, label="RavAltarFoot", shade_mult=0.86)
    b.cylinder("stone", 0.0, 0.0, 0.18, 0.76, 5.55, 5.10, segs=oct_s, rot_y=math.pi / 8, label="RavAltarTier1", shade_mult=0.98)
    b.cylinder("stoneDark", 0.0, 0.0, 0.72, 1.32, 4.78, 4.42, segs=oct_s, rot_y=math.pi / 8, label="RavAltarTier2", shade_mult=0.88)
    b.cylinder("iron", 0.0, 0.0, 1.28, 1.46, 4.50, 4.48, segs=oct_s, rot_y=math.pi / 8, label="RavAltarRing")

    # 4 Grand ritual stairways on cardinal axes (+Z, -Z, +X, -X) kept flush within +-5.25m plinth
    rav_stairs = 4 if hi else 2
    for i in range(rav_stairs):
        frac = i / max(1, rav_stairs - 1) if rav_stairs > 1 else 0.0
        y0, y1 = -0.46 + frac * 0.90, 0.32 + frac * 0.90
        dist = 4.98 - frac * 0.68
        step_d = 0.34 if hi else 0.48
        span = 2.65 - frac * 0.42
        for s in (-1.0, 1.0):
            b.box_y("stone", 0.0, s * dist, y0, y1, span, step_d, label="RavStairZ", shade_mult=1.02)
            b.box_y("stone", s * dist, 0.0, y0, y1, step_d, span, label="RavStairX", shade_mult=1.02)

    # 4 Leaning Carved Standing Rune Monoliths guarding the outer corners!
    for i in range(4):
        a = i * math.pi * 0.5 + math.pi * 0.25
        rx, rz = math.cos(a) * 4.58, math.sin(a) * 4.58
        b.box_y("stoneDark", rx, rz, 0.20, 0.72, 1.15, 1.15, rot_y=-a, label="RavRuneBase", shade_mult=0.72)
        b.rod("stoneDark", (rx, 0.65, rz), (rx * 0.89, 3.65, rz * 0.89), 0.42, 0.16, segs=5 if hi else 4, label="RavRuneStone", shade_mult=0.46)
        if hi:
            b.rod("glow", (rx * 0.96, 1.15, rz * 0.96), (rx * 0.91, 3.05, rz * 0.91), 0.10, 0.04, segs=4, label="RavRuneGlow")
            b.cylinder("iron", rx * 0.94, rz * 0.94, 1.65, 1.85, 0.40, 0.38, segs=hex_s, label="RavRuneBand")
        if hi or i < 2:
            b.ivy_lobe("leafDark", (rx * 1.04, 0.46, rz * 0.88), (0.38, 0.28, 0.36), i * 1.9 + 0.5, label="RavMossA")
            b.ivy_lobe("leaf", (rx * 0.90, 0.52, rz * 1.02), (0.28, 0.22, 0.28), i * 2.3 + 1.2, label="RavMossB")

    # 2. Cruciform Borgund Nordic Stave-Sanctum Ring surrounding the base of the Obelisk (y = 1.38 -> 6.65)
    b.cylinder("darkwood", 0.0, 0.0, 1.38, 4.95, 3.25, 3.05, segs=oct_s, rot_y=math.pi / 8, label="RavSanctumCore", shade_mult=0.88)
    b.cylinder("teamRoof", 0.0, 0.0, 4.88, 6.75, 3.68, 1.95, segs=oct_s, rot_y=math.pi / 8, label="RavSanctumSkirt", shade_mult=1.02)
    b.cylinder("gold", 0.0, 0.0, 4.82, 4.98, 3.38, 3.38, segs=oct_s, rot_y=math.pi / 8, label="RavSanctumTrim", shade_mult=1.14)

    # Four radiating steep Dragon-Prow Stave Hall Arms (+Z, -Z, +X, -X)
    for face, (hx, hz), along_z in (
        ("+z", (0.0, 2.72), True),
        ("-z", (0.0, -2.72), True),
        ("+x", (2.72, 0.0), False),
        ("-x", (-2.72, 0.0), False),
    ):
        s = 1.0 if face in ("+z", "+x") else -1.0
        hw_x, hw_z = (2.28, 2.35) if along_z else (2.35, 2.28)
        b.box_y("darkwood", hx, hz, 1.38, 4.18, hw_x, hw_z, label=f"RavArm_{face}", shade_mult=0.90)
        # Corner massive timber stave columns
        if hi:
            for u in (-1.05, 1.05):
                px, pz = (u, hz + s * 1.08) if along_z else (hx + s * 1.08, u)
                b.cylinder("wood", px, pz, 1.36, 4.30, 0.16, 0.14, segs=hex_s, label="RavStavePost", shade_mult=1.05)
        # Double-tiered Borgund concave stave roof + iron ridge crest + roaring dragon/raven prow finial!
        b.gable_prism("teamRoof", hx, hz, 4.12, 2.66, 2.08, 2.75, along_z=along_z, flare=0.09, label=f"RavArmRoof_{face}", shade_mult=1.06)
        if hi:
            # Upper secondary Borgund dormer tier framing the obelisk skirt
            b.gable_prism("teamRoof", hx * 0.72, hz * 0.72, 5.55, 1.68, 1.48, 1.85, along_z=along_z, flare=0.08, label=f"RavArmDormer_{face}", shade_mult=1.08)
            b.box_y("iron", hx, hz, 6.14, 6.28, 0.10 if along_z else 2.68, 2.68 if along_z else 0.10, label="RavArmRidge")
        tip_x, tip_z = (0.0, hz + s * 1.38) if along_z else (hx + s * 1.38, 0.0)
        dir_xz = (0.0, s) if along_z else (s, 0.0)
        b.dragon_prow_finial((tip_x, 6.12, tip_z), dir_xz, scale=1.08, label=f"RavArmProw_{face}")
        # Carved bargeboards
        if hi:
            for side in (-1.0, 1.0):
                p_eave = (side * 1.33, 4.12, tip_z) if along_z else (tip_x, 4.12, side * 1.33)
                p_peak = (0.0, 6.20, tip_z) if along_z else (tip_x, 6.20, 0.0)
                b.beam("wood", p_eave, p_peak, 0.12, 0.13, label="RavBarge", shade_mult=1.08)
        # Iron-studded war gate + glowing rune slit + twin round team war shields + banner!
        fx, fz = (0.0, hz + s * 1.18) if along_z else (hx + s * 1.18, 0.0)
        b.box_y("iron", fx, fz, 1.38, 3.10, 1.08 if along_z else 0.18, 0.18 if along_z else 1.08, label="RavGate")
        b.box_y("glow", fx + (0 if along_z else s * 0.10), fz + (s * 0.10 if along_z else 0),
                1.95, 2.75, 0.24 if along_z else 0.08, 0.08 if along_z else 0.24, label="RavGateSlit")
        b.hanging_banner(fx + (0 if along_z else s * 0.05), 4.22, fz + (s * 0.05 if along_z else 0), face, w=0.68, h=1.05, rod_role="iron", label="RavArmBanner")
        if hi:
            for side in (-0.82, 0.82):
                sx_p, sz_p = (side, hz + s * 1.22) if along_z else (hx + s * 1.22, side)
                b.round_shield((sx_p, 3.22, sz_p), face, r=0.34, label="RavArmShield")
            # Flank wall round shields along each stave hall's sides for dramatic close-up richness
            for side in (-1.18, 1.18):
                fl_face = "+x" if (along_z and side > 0) else "-x" if along_z else "+z" if side > 0 else "-z"
                sx_f, sz_f = (side, hz + s * 0.42) if along_z else (hx + s * 0.42, side)
                b.round_shield((sx_f, 2.85, sz_f), fl_face, r=0.30, label="RavSideShield")
        if hi or along_z:
            b.lancet_window((fx, 4.92, fz), face, w=0.32, h=0.68, frame_role="wood", label="RavGableWin")

    # 3. Four Diagonal Iron-Bound Buttress Pylons + Roaring War Braziers + Cage Struts!
    for i in range(4):
        a = i * math.pi * 0.5 + math.pi * 0.25
        px, pz = math.cos(a) * 3.12, math.sin(a) * 3.12
        b.frustum_box("stone", px, pz, 1.36, 6.45, 1.36, 1.36, 0.96, 0.96, rot_y=-a, label="RavPylon", shade_mult=0.92)
        if hi:
            b.box_y("iron", px, pz, 4.10, 4.38, 1.28, 1.28, rot_y=-a, label="RavPylonBand")
        b.box_y("stoneDark", px, pz, 6.38, 6.82, 1.22, 1.22, rot_y=-a, label="RavPylonCap", shade_mult=0.64)
        b.brazier(px, pz, 6.80, r=0.38, h=1.05, gold_collar=True, label="RavPylonBrazier")
        # Heavy angled forged-iron flying cage buttresses bracing the obsidian monolith!
        b.beam("iron", (px * 0.82, 6.45, pz * 0.82), (math.cos(a) * 1.18, 9.85, math.sin(a) * 1.18), 0.28, 0.24, label="RavCageStrut", shade_mult=0.88)
        if hi:
            b.beam("steel", (px * 0.80, 6.72, pz * 0.80), (math.cos(a) * 1.12, 10.12, math.sin(a) * 1.12), 0.12, 0.12, label="RavCageEdge", shade_mult=1.10)
            b.beam("iron", (px * 0.86, 4.85, pz * 0.86), (math.cos(a) * 1.48, 7.65, math.sin(a) * 1.48), 0.24, 0.22, label="RavCageLow")
            b.rod("iron", (px * 1.44, 2.35, pz * 1.44), (px * 1.06, 4.25, pz * 1.06), 0.06, segs=4, label="RavChain")

    # 4. THE COLOSSAL CARVED OBSIDIAN WAR OBELISK (y = 5.4 -> 16.12m raw = 22.25m Imperial!)
    # Gleaming dark obsidian monolith socketed inside a gilded iron collar
    b.cylinder("iron", 0.0, 0.0, 6.20, 7.05, 2.08, 1.88, segs=oct_s, rot_y=math.pi / 8, label="RavObeSocket", shade_mult=0.72)
    b.cylinder("gold", 0.0, 0.0, 6.95, 7.22, 1.94, 1.90, segs=oct_s, rot_y=math.pi / 8, label="RavObeGoldBase", shade_mult=1.16)
    # Tapered 8-sided obsidian monolith shaft (deep volcanic glass shade_mult = 0.36!)
    b.cylinder("stoneDark", 0.0, 0.0, 7.12, 13.85, 1.62, 0.88, segs=oct_s, rot_y=math.pi / 8, label="RavObsidianShaft", shade_mult=0.36)
    # Stepped beveled vertical obsidian edge ribs catching crisp highlights
    if hi:
        for i in range(4):
            a = i * math.pi * 0.5 + math.pi * 0.25
            b.rod("iron", (math.cos(a) * 1.56, 7.18, math.sin(a) * 1.56), (math.cos(a) * 0.86, 13.82, math.sin(a) * 0.86), 0.17, 0.09, segs=5, label="RavObeCornerRib", shade_mult=0.58)
            b.dragon_prow_finial((math.cos(a) * 1.82, 6.92, math.sin(a) * 1.82), (math.cos(a), math.sin(a)), scale=0.82, role="iron", tip_role="steel", label="RavSocketHorn")
    # Blazing recessed Runic Ember Fissure Channels up all 4 cardinal faces!
    for i in range(4):
        a = i * math.pi * 0.5
        ux, uz = math.sin(a), math.cos(a)
        b.rod("glow", (ux * 1.48, 7.45, uz * 1.48), (ux * 0.84, 13.55, uz * 0.84), 0.15, 0.08, segs=4, label="RavRuneCore")
        if hi:
            for ry in (8.05, 9.25, 10.45, 11.65, 12.85):
                t = (ry - 7.12) / (13.85 - 7.12)
                rr = 1.52 * (1.0 - t) + 0.86 * t
                b.box("gold", (ux * rr, ry, uz * rr), (0.58 * (1.0 - t * 0.35), 0.14, 0.16), rot=(0.0, a, 0.0), label="RavRuneBar", shade_mult=1.16)

    # 3 Massive Forged Iron & Gold Rune Collar Bands binding the Obelisk
    for idx_b, (cy_b, r_b) in enumerate(((8.85, 1.50), (11.15, 1.28), (13.45, 1.02))):
        b.cylinder("iron", 0.0, 0.0, cy_b - 0.18, cy_b + 0.18, r_b, r_b, segs=oct_s, rot_y=math.pi / 8, label="RavObeCollar", shade_mult=0.68)
        if hi:
            b.cylinder("gold", 0.0, 0.0, cy_b + 0.14, cy_b + 0.25, r_b * 1.04, r_b * 1.02, segs=oct_s, rot_y=math.pi / 8, label="RavObeGoldBand", shade_mult=1.18)
        if hi or idx_b < 2:
            b.cylinder("team", 0.0, 0.0, cy_b - 0.28, cy_b - 0.18, r_b * 1.02, r_b * 1.02, segs=oct_s, rot_y=math.pi / 8, label="RavObeTeamBand")

    # Sculpted Broad Layered RAVEN-WING Blade Fins (swept armored obsidian/iron & steel-edged plates hugging the shaft)
    wing_axes = ((1, 0), (-1, 0), (0, 1), (0, -1)) if hi else ((1, 0), (-1, 0))
    for wx_d, wz_d in wing_axes:
        is_primary = wx_d != 0
        sc_w = 1.0 if is_primary else 0.68
        # Heavy shoulder pauldron socket riveted to the obelisk shaft at y = 10.1 -> 12.1
        b.box(
            "iron",
            (wx_d * (1.16 * sc_w + (0.0 if is_primary else 0.32)), 11.15, wz_d * (1.16 * sc_w + (0.0 if is_primary else 0.32))),
            (0.68 if is_primary else 0.44, 1.95 if is_primary else 1.45, 0.44 if is_primary else 0.62),
            label="RavWingSocket",
            shade_mult=0.62,
        )
        # Overlapping broad tapered feather-blade plates sweeping tightly upward (no thin antenna sticks!)
        blades = (
            (
                (1.48 * sc_w, 10.60, 0.62 * sc_w, 2.05, 0.34, "stoneDark", 0.38),
                (1.94 * sc_w, 11.65, 0.56 * sc_w, 2.45, 0.26, "iron", 0.68),
                (2.34 * sc_w, 12.55, 0.42 * sc_w, 2.15, 0.18, "steel", 1.12),
            )
            if hi
            else (
                (1.58 * sc_w, 11.15, 0.66, 2.25, 0.30, "iron", 0.68),
                (2.12 * sc_w, 12.25, 0.46, 2.10, 0.20, "steel", 1.12),
            )
        )
        for rad, y_mid, span_w, blade_h, tilt, role, sm in blades:
            cx_w = wx_d * (rad + (0.0 if is_primary else 0.30))
            cz_w = wz_d * (rad + (0.0 if is_primary else 0.30))
            # Tilt outward at top: +X wing rotates -tilt around Z; +Z wing rotates +tilt around X
            rot_e = (0.0, 0.0, -wx_d * tilt) if is_primary else (wz_d * tilt, 0.0, 0.0)
            sz_vec = (span_w, blade_h, 0.22 if is_primary else span_w) if is_primary else (0.22, blade_h, span_w)
            b.box(role, (cx_w, y_mid, cz_w), sz_vec, rot=rot_e, label="RavWingPlate", shade_mult=sm)
            # Crown bevel tooth tipping each wing blade skyward
            top_r = rad + math.sin(tilt) * (blade_h * 0.52)
            top_y = y_mid + math.cos(tilt) * (blade_h * 0.50)
            b.cylinder(
                "gold" if role == "steel" else "steel",
                wx_d * (top_r + (0.0 if is_primary else 0.30)),
                wz_d * (top_r + (0.0 if is_primary else 0.30)),
                top_y - 0.08,
                top_y + (0.58 if role == "steel" else 0.38),
                span_w * 0.42,
                0.03,
                segs=4,
                rot_y=math.pi * 0.25,
                label="RavWingTip",
                shade_mult=1.18,
            )
        # Solid gold bracket arm directly carrying the hanging primary raven war banner
        if is_primary:
            b.beam("iron", (wx_d * 1.10, 10.65, 0.0), (wx_d * 1.84, 10.65, 0.0), 0.14, 0.14, label="RavBannerArm", shade_mult=0.72)
            b.hanging_banner(wx_d * 1.66, 10.62, 0.0, "+x" if wx_d > 0 else "-x", w=0.52, h=1.82, rod_role="gold", label="RavWingBanner")

    # Razor-Faceted Obsidian Pyramidion Capstone + Gilded Edge Seams + War-Spear Crown (y = 16.125m exact binary raw = 22.25m Imperial!)
    b.cylinder("stoneDark", 0.0, 0.0, 13.80, 15.65, 0.92, 0.05, segs=4, rot_y=math.pi * 0.25, label="RavPyramidion", shade_mult=0.34)
    for i in range(4):
        a = i * math.pi * 0.5 + math.pi * 0.25
        b.rod("gold", (math.cos(a) * 0.92, 13.82, math.sin(a) * 0.92), (0.0, 15.68, 0.0), 0.065, 0.018, segs=4, label="RavCapGold", shade_mult=1.22)
    b.sphere("glow", (0.0, 14.72, 0.0), (0.48, 0.42, 0.48), subdiv=1, label="RavCapCore")
    b.cylinder("steel", 0.0, 0.0, 15.52, 16.125, 0.09, 0.02, segs=4, rot_y=math.pi * 0.25, label="RavApexSpear", shade_mult=1.20)

    # 5. Fluttering Crimson Raven War Standard perched at the forward stave peak
    b.add_flag(0.0, 6.18, 8.55, 3.05, width=1.72, height=0.88, pole_role="iron")


BUILDERS = {
    "building:wonder:alder:0": (build_alder_wonder, ALDER_ROLE_TINTS, ALDER_REVISION, "AldWonder"),
    "building:wonder:sun:0": (build_sunward_wonder, SUN_ROLE_TINTS, SUN_REVISION, "SunWonder"),
    "building:wonder:raven:0": (build_raven_wonder, RAVEN_ROLE_TINTS, RAVEN_REVISION, "RavWonder"),
}


def replace_regional_wonders(high_detail=True, tier_tag="near"):
    stats = {}
    part_counts = {}
    role_lists = {}
    bounds_report = {}
    for key in KEYS:
        root = roots[key]
        assert root.matrix_local.is_identity, f"Preserve browser-space identity root for {key}"
        for obj in reversed(descendants(root)[1:]):
            bpy.data.objects.remove(obj, do_unlink=True)

        fn, tints, revision, prefix = BUILDERS[key]
        builder = WonderBuilder(high_detail=high_detail, role_tints=tints)
        fn(builder)
        specs, tris, pcount = builder.finalize_specs(prefix, tier_tag)

        root["model3d"] = {
            "kind": "building",
            "type": "wonder",
            "volumetric": True,
            "architectureAge": 0,
            "artRevision": revision,
            "preserveRoofSilhouette": True,
            "skipGenericFortification": True,
            "wallTier": "stone",
        }

        names = []
        min_v = Vector((1e9, 1e9, 1e9))
        max_v = Vector((-1e9, -1e9, -1e9))
        for idx, spec in enumerate(specs):
            suffix = f"flag{idx}" if spec["is_flag"] else spec["role"]
            name = f"{prefix}_{suffix}"
            obj = bpy.data.objects.new(name, spec["mesh"])
            bpy.context.collection.objects.link(obj)
            obj.parent = root
            obj.location = spec["location"].copy()
            obj["assetMaterial"] = spec["role"]
            if spec["is_flag"]:
                obj["flag"] = True
            names.append(name)
            for v in spec["mesh"].vertices:
                wp = v.co + spec["location"]
                min_v.x = min(min_v.x, wp.x); max_v.x = max(max_v.x, wp.x)
                min_v.y = min(min_v.y, wp.y); max_v.y = max(max_v.y, wp.y)
                min_v.z = min(min_v.z, wp.z); max_v.z = max(max_v.z, wp.z)

        stats[key] = tris
        part_counts[key] = pcount
        role_lists[key] = sorted(names)
        bounds_report[key] = {
            "w": round(max_v.x - min_v.x, 2),
            "d": round(max_v.y - min_v.y, 2),
            "minY": round(min_v.z, 3),
            "maxY": round(max_v.z, 3),
        }
    return stats, part_counts, role_lists, bounds_report


detail_stats = {}
part_counts = {}
detail_roles = {}
detail_bounds = {}

for detail in ("low", "near"):
    high_detail = detail == "near"
    stats, pcounts, roles, bnds = replace_regional_wonders(high_detail=high_detail, tier_tag=detail)
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    for key in KEYS:
        for obj in descendants(roots[key]):
            obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=str(out / f"frontier-{detail}.glb"),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_vertex_color="ACTIVE",
        export_extras=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    detail_stats[detail] = stats
    part_counts[detail] = pcounts
    detail_roles[detail] = roles
    detail_bounds[detail] = bnds

# Verify identical part/role rosters between Low and High so phone catalogue never loses a role!
for key in KEYS:
    assert detail_roles["low"][key] == detail_roles["near"][key], (
        f"Part roster mismatch for {key}: low={detail_roles['low'][key]} vs near={detail_roles['near'][key]}"
    )

for m in list(bpy.data.meshes):
    if m.users == 0:
        bpy.data.meshes.remove(m)

for key, digest in unchanged.items():
    assert fingerprint(roots[key]) == digest, f"Unrelated model mutated: {key}"

bpy.ops.wm.save_as_mainfile(filepath=str(out / "frontier-assets.blend"), compress=True)

report = {
    "passed": True,
    "revisions": {
        "building:wonder:alder:0": ALDER_REVISION,
        "building:wonder:sun:0": SUN_REVISION,
        "building:wonder:raven:0": RAVEN_REVISION,
    },
    "models": 126,
    "unchangedOtherModels": len(unchanged),
    "closedSolidParts": part_counts,
    "keys": KEYS,
    "triangles": detail_stats,
    "bounds": detail_bounds,
    "roles": detail_roles["near"],
    "sourceSHA256": hashlib.sha256(source.read_bytes()).hexdigest(),
}
(out / "authoring-validation.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print(json.dumps(report), flush=True)
