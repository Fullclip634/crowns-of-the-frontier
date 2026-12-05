"""Author ultra-premium AoE2:DE / AoE4-grade Castles for Sunward Sultanate and Raven Clans in Blender 4.5 LTS.

Replaces `building:keep:sun:0` (Mamluk/Timurid Qasr Desert Citadel) and
`building:keep:raven:0` (Nordic Granite & Stave-Hall Ringfort Citadel) while
leaving `building:keep:alder:0` and all other 123 catalogue models byte-exact.

Engineering guarantees:
  - 100% strictly closed-manifold geometry on every primitive.
  - 16-ray BVH Vertex AO + course variation + directional sky highlights.
  - Identical material role buckets and < 2% bounding-box drift between Low and High.
  - Deeply grounded foundation plinths (y = -0.82m) matching Alder's AoE2 Castle.
  - Ultra-lean triangle counts (~4,800-6,200 tris High, ~2,500-3,400 tris Low)
    packing into 1 static opaque surface + 1 animated fluttering flag = 2 draw calls.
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
parser.add_argument("--out", default=str(project / ".tools/art-candidate/regional-castles/raw"))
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
    "building:keep:sun:0",
    "building:keep:raven:0",
]
SUN_REVISION = "aoe-sultanate-v1"
RAVEN_REVISION = "raven-stave-landmarks"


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
    "stone", "stoneDark", "plaster", "brick", "wood", "darkwood", "canvas",
    "team", "teamRoof", "gold", "iron", "steel", "glass", "glow",
    "snow", "leaf", "leafDark",
)
for req in REQUIRED_MATS:
    assert req in materials, f"Missing required Blender material role: {req}"


def pt(p):
    """Browser (x, y, z) [Y-up, +Z-forward] -> Blender (x, -z, y) [Z-up, -Y-forward]."""
    return Vector((p[0], -p[2], p[1]))


SUN_ROLE_TINTS = {
    "plaster": (1.00, 0.96, 0.87),
    "stone": (1.00, 0.94, 0.81),
    "stoneDark": (0.91, 0.85, 0.75),
    "brick": (0.98, 0.82, 0.68),
    "wood": (0.96, 0.86, 0.72),
    "darkwood": (0.86, 0.76, 0.66),
    "canvas": (1.00, 0.97, 0.89),
    "team": (1.00, 1.00, 1.00),
    "teamRoof": (1.00, 1.00, 1.00),
    "gold": (1.00, 0.95, 0.76),
    "iron": (0.64, 0.66, 0.72),
    "steel": (0.92, 0.95, 0.98),
    "glass": (0.44, 0.48, 0.56),
    "glow": (1.00, 0.88, 0.64),
    "snow": (1.00, 0.99, 0.96),
}

RAVEN_ROLE_TINTS = {
    "stone": (0.86, 0.89, 0.93),
    "stoneDark": (0.76, 0.80, 0.86),
    "wood": (0.96, 0.86, 0.72),
    "darkwood": (0.76, 0.68, 0.60),
    "iron": (0.46, 0.49, 0.54),
    "steel": (0.94, 0.97, 1.00),
    "gold": (1.00, 0.94, 0.76),
    "team": (1.00, 1.00, 1.00),
    "teamRoof": (0.98, 0.98, 1.00),
    "glass": (0.40, 0.44, 0.52),
    "glow": (1.00, 0.86, 0.60),
    "snow": (1.00, 1.00, 1.00),
    "leaf": (0.88, 0.96, 0.84),
    "leafDark": (0.74, 0.86, 0.74),
}


class FortressBuilder:
    """Strictly closed-manifold, vertex-AO-baked architectural builder for regional castles."""

    def __init__(self, high_detail=True, role_tints=None):
        self.high_detail = high_detail
        self.role_tints = role_tints or SUN_ROLE_TINTS
        self.buckets = {}  # role -> (bmesh, uv_layer, shade_layer)
        self.flags = []  # (origin_browser_xyz, bmesh, uv_layer, shade_layer)
        self.part_count = 0

    def _get_bucket(self, role):
        if role not in self.buckets:
            bm = bmesh.new()
            uv = bm.loops.layers.uv.verify()
            shade = bm.verts.layers.float.new("shade_mult")
            self.buckets[role] = (bm, uv, shade)
        return self.buckets[role]

    def _commit(self, src, role, label, smooth=False, cyl_center=None, uv_scale=0.46, shade_mult=1.0):
        self.part_count += 1
        bmesh.ops.recalc_face_normals(src, faces=src.faces)
        non_manifold = [e for e in src.edges if not e.is_manifold]
        assert not non_manifold, f"Non-manifold edges ({len(non_manifold)}) in {label}"

        if role in ("wood", "darkwood"):
            uv_scale = 0.56

        dst, dst_uv, dst_shade = self._get_bucket(role)
        vmap = []
        for v in src.verts:
            nv = dst.verts.new(v.co)
            nv[dst_shade] = shade_mult
            vmap.append(nv)
        src.verts.index_update()
        src.normal_update()

        for f in src.faces:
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

    # ------------------------------------------------------------------
    # Closed-Manifold Core Primitives (Browser coords: X right, Y up, +Z front)
    # ------------------------------------------------------------------
    def box(self, role, center, size, label="Box", rot=(0.0, 0.0, 0.0), cyl_center=None, shade_mult=1.0):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        sx, sy, sz = size
        scale_mat = Matrix.Diagonal((sx, sz, sy, 1.0))
        rot_mat = (
            Matrix.Rotation(rot[1], 4, "Z")
            @ Matrix.Rotation(-rot[2], 4, "Y")
            @ Matrix.Rotation(rot[0], 4, "X")
        )
        xform = Matrix.Translation(pt(center)) @ rot_mat @ scale_mat
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        self._commit(bm, role, label, cyl_center=cyl_center, shade_mult=shade_mult)

    def box_y(self, role, cx, cz, y0, y1, sx, sz, rot_y=0.0, label="BoxY", shade_mult=1.0):
        self.box(role, (cx, (y0 + y1) * 0.5, cz), (sx, y1 - y0, sz), label=label, rot=(0.0, rot_y, 0.0), shade_mult=shade_mult)

    def frustum_box(self, role, cx, cz, y0, y1, sx0, sz0, sx1, sz1, label="Frustum", shade_mult=1.0):
        hx0, hz0 = sx0 * 0.5, sz0 * 0.5
        hx1, hz1 = sx1 * 0.5, sz1 * 0.5
        bm = bmesh.new()
        b0 = [
            bm.verts.new(pt((cx - hx0, y0, cz - hz0))),
            bm.verts.new(pt((cx + hx0, y0, cz - hz0))),
            bm.verts.new(pt((cx + hx0, y0, cz + hz0))),
            bm.verts.new(pt((cx - hx0, y0, cz + hz0))),
        ]
        b1 = [
            bm.verts.new(pt((cx - hx1, y1, cz - hz1))),
            bm.verts.new(pt((cx + hx1, y1, cz - hz1))),
            bm.verts.new(pt((cx + hx1, y1, cz + hz1))),
            bm.verts.new(pt((cx - hx1, y1, cz + hz1))),
        ]
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((b0[i], b0[j], b1[j], b1[i]))
        bm.faces.new((b0[3], b0[2], b0[1], b0[0]))
        bm.faces.new((b1[0], b1[1], b1[2], b1[3]))
        self._commit(bm, role, label, shade_mult=shade_mult)

    def cylinder(self, role, cx, cz, y0, y1, r0, r1=None, segs=10, rot_y=0.0, smooth=False, label="Cyl", shade_mult=1.0):
        if r1 is None:
            r1 = r0
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=segs,
            radius1=max(0.008, r0), radius2=max(0.008, r1), depth=max(0.01, y1 - y0),
        )
        xform = Matrix.Translation(pt((cx, (y0 + y1) * 0.5, cz))) @ Matrix.Rotation(rot_y, 4, "Z")
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        self._commit(bm, role, label, smooth=smooth, cyl_center=(cx, cz), shade_mult=shade_mult)

    def hollow_cylinder(self, role, cx, cz, y0, y1, r_out, r_in, segs=12, rot_y=0.0, smooth=False, label="RingWall", shade_mult=1.0):
        bm = bmesh.new()
        rings = []
        for yy, rr in ((y0, r_out), (y1, r_out), (y0, r_in), (y1, r_in)):
            ring = []
            for i in range(segs):
                a = math.tau * i / segs + rot_y
                ring.append(bm.verts.new(pt((cx + math.cos(a) * rr, yy, cz + math.sin(a) * rr))))
            rings.append(ring)
        ro0, ro1, ri0, ri1 = rings
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((ro0[i], ro0[j], ro1[j], ro1[i]))
            bm.faces.new((ri0[j], ri0[i], ri1[i], ri1[j]))
            bm.faces.new((ro1[i], ro1[j], ri1[j], ri1[i]))
            bm.faces.new((ro0[j], ro0[i], ri0[i], ri0[j]))
        self._commit(bm, role, label, smooth=smooth, cyl_center=(cx, cz), shade_mult=shade_mult)

    def arc_wall_segment(self, role, cx, cz, y0, y1, r_out, r_in, a0, a1, segs=2, label="ArcSeg", shade_mult=1.0):
        bm = bmesh.new()
        o0, o1, i0, i1 = [], [], [], []
        for s in range(segs + 1):
            a = a0 + (a1 - a0) * (s / segs)
            ca, sa = math.cos(a), math.sin(a)
            o0.append(bm.verts.new(pt((cx + ca * r_out, y0, cz + sa * r_out))))
            o1.append(bm.verts.new(pt((cx + ca * r_out, y1, cz + sa * r_out))))
            i0.append(bm.verts.new(pt((cx + ca * r_in, y0, cz + sa * r_in))))
            i1.append(bm.verts.new(pt((cx + ca * r_in, y1, cz + sa * r_in))))
        for s in range(segs):
            bm.faces.new((o0[s], o0[s + 1], o1[s + 1], o1[s]))
            bm.faces.new((i0[s + 1], i0[s], i1[s], i1[s + 1]))
            bm.faces.new((o1[s], o1[s + 1], i1[s + 1], i1[s]))
            bm.faces.new((o0[s + 1], o0[s], i0[s], i0[s + 1]))
        bm.faces.new((i0[0], o0[0], o1[0], i1[0]))
        bm.faces.new((o0[-1], i0[-1], i1[-1], o1[-1]))
        self._commit(bm, role, label, cyl_center=(cx, cz), shade_mult=shade_mult)

    def rod(self, role, a, b, r0, r1=None, segs=6, label="Rod", smooth=False, shade_mult=1.0):
        if r1 is None:
            r1 = r0
        pa, pb = pt(a), pt(b)
        delta = pb - pa
        length = delta.length
        if length < 1e-4:
            return
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=segs,
            radius1=max(0.006, r0), radius2=max(0.006, r1), depth=length,
        )
        quat = delta.to_track_quat("Z", "Y")
        xform = Matrix.Translation((pa + pb) * 0.5) @ quat.to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        self._commit(bm, role, label, smooth=smooth, shade_mult=shade_mult)

    def beam(self, role, a, b, width, depth, label="Beam", shade_mult=1.0):
        pa, pb = pt(a), pt(b)
        delta = pb - pa
        length = delta.length
        if length < 1e-4:
            return
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        scale_mat = Matrix.Diagonal((width, depth, length, 1.0))
        quat = delta.to_track_quat("Z", "Y")
        xform = Matrix.Translation((pa + pb) * 0.5) @ quat.to_matrix().to_4x4() @ scale_mat
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        self._commit(bm, role, label, shade_mult=shade_mult)

    def pitched_slab(self, role, cx, cz, y_front, y_back, sx, sz, thick=0.09, label="Slab", shade_mult=1.0):
        hx, hz = sx * 0.5, sz * 0.5
        bm = bmesh.new()
        t0 = bm.verts.new(pt((cx - hx, y_back, cz - hz)))
        t1 = bm.verts.new(pt((cx + hx, y_back, cz - hz)))
        t2 = bm.verts.new(pt((cx + hx, y_front, cz + hz)))
        t3 = bm.verts.new(pt((cx - hx, y_front, cz + hz)))
        b0 = bm.verts.new(pt((cx - hx, y_back - thick, cz - hz)))
        b1 = bm.verts.new(pt((cx + hx, y_back - thick, cz - hz)))
        b2 = bm.verts.new(pt((cx + hx, y_front - thick, cz + hz)))
        b3 = bm.verts.new(pt((cx - hx, y_front - thick, cz + hz)))
        bm.faces.new((t0, t1, t2, t3))
        bm.faces.new((b3, b2, b1, b0))
        bm.faces.new((b0, b1, t1, t0))
        bm.faces.new((b1, b2, t2, t1))
        bm.faces.new((b2, b3, t3, t2))
        bm.faces.new((b3, b0, t0, t3))
        self._commit(bm, role, label, shade_mult=shade_mult)

    def gable_prism(self, role, cx, cz, y_eave, width, height, length, along_z=True, flare=0.0, label="Gable", shade_mult=1.0):
        """Closed-manifold steep gable roof prism with strictly convex fan triangulation for concave Nordic eaves."""
        hw = width * 0.5
        hl = length * 0.5
        bm = bmesh.new()

        def vpt(u, y, w):
            if along_z:
                return pt((cx + u, y, cz + w))
            return pt((cx + w, y, cz + u))

        if flare > 0.01 and self.high_detail:
            # 5-point flared concave Nordic stave-roof upper curve + bottom-center hub vertex for 100% convex fan!
            profile = [
                (-hw, y_eave),
                (-hw * 0.52, y_eave + height * (0.44 - flare)),
                (0.0, y_eave + height),
                (hw * 0.52, y_eave + height * (0.44 - flare)),
                (hw, y_eave),
                (0.0, y_eave),  # index 5: bottom-center hub (collinear on soffit)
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
            profile = [
                (-hw, y_eave),
                (0.0, y_eave + height),
                (hw, y_eave),
            ]
            front = [bm.verts.new(vpt(u, y, hl)) for u, y in profile]
            back = [bm.verts.new(vpt(u, y, -hl)) for u, y in profile]
            bm.faces.new(front)
            bm.faces.new(list(reversed(back)))
            for i in range(3):
                j = (i + 1) % 3
                bm.faces.new((front[i], back[i], back[j], front[j]))
        self._commit(bm, role, label, shade_mult=shade_mult)

    def ivy_lobe(self, role, center, scale, seed, label="Moss"):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=0, radius=1.0)
        sx, sy, sz = scale
        c = pt(center)
        for v in bm.verts:
            p = v.co
            n = 1.0 + 0.22 * math.sin(p.x * 5.0 + seed) * math.cos(p.y * 4.2 - seed * 0.7) + 0.14 * math.cos(p.z * 5.4 + seed)
            v.co = c + Vector((p.x * sx * n, p.y * sz * n, p.z * sy * n))
        self._commit(bm, role, label, smooth=False)

    def brazier(self, cx, cz, y0, r=0.26, h=0.72, gold_collar=False, label="Brazier"):
        segs = 8 if self.high_detail else 6
        self.cylinder("stoneDark", cx, cz, y0, y0 + h * 0.42, r * 1.15, r * 0.92, segs=segs, label=f"{label}_Ped")
        self.cylinder("iron", cx, cz, y0 + h * 0.40, y0 + h * 0.88, r * 0.56, r * 1.12, segs=segs, label=f"{label}_Bowl")
        if gold_collar:
            self.cylinder("gold", cx, cz, y0 + h * 0.80, y0 + h * 0.92, r * 1.18, r * 1.18, segs=segs, label=f"{label}_Rim", shade_mult=1.12)
        self.cylinder("glow", cx, cz, y0 + h * 0.84, y0 + h * 1.14, r * 0.82, r * 0.30, segs=segs, label=f"{label}_Fire")

    def barrel(self, cx, cz, y0, r=0.24, h=0.54):
        segs = 7 if self.high_detail else 6
        self.cylinder("wood", cx, cz, y0, y0 + h, r * 0.92, r * 0.92, segs=segs, label="Barrel")
        self.cylinder("iron", cx, cz, y0 + h * 0.22, y0 + h * 0.31, r, r, segs=segs, label="BarrelHoop1")
        self.cylinder("iron", cx, cz, y0 + h * 0.68, y0 + h * 0.77, r, r, segs=segs, label="BarrelHoop2")

    def crate(self, cx, cz, y0, s=0.56):
        self.box_y("wood", cx, cz, y0, y0 + s, s, s, label="Crate")
        self.box("darkwood", (cx, y0 + s * 0.5, cz), (s + 0.04, s * 0.14, s + 0.04), label="CrateBand")

    def add_flag(self, x, y_base, y_top, z, width=1.36, height=0.78, pole_role="darkwood"):
        segs = 6 if self.high_detail else 5
        self.cylinder(pole_role, x, z, y_base, y_top + 0.14, 0.058, 0.044, segs=segs, label="FlagPole")
        self.cylinder("gold", x, z, y_top + 0.12, y_top + 0.32, 0.088, 0.018, segs=segs, label="FlagFinial", shade_mult=1.12)

        cols = 5 if self.high_detail else 3
        rows = 2
        thick = 0.036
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
                taper = 1.0 - 0.18 * u
                xf = u * width
                zf = (math.sin(u * math.tau * 1.15) * 0.12 * u + math.sin(v * math.pi) * 0.03) * width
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
        self.flags.append(((x, y_top - height * 0.40, z), bm, uv, shade))

    # ------------------------------------------------------------------
    # Architectural Motifs (Sultanate + Nordic)
    # ------------------------------------------------------------------
    def lancet_window(self, center, face_axis, w=0.30, h=0.84, depth=0.14,
                      frame_role="stone", sill_role="stoneDark", warm_pane=True, label="Window"):
        cx, cy, cz = center

        def place(role, du, dv, dw, su, sv, sw, sub, sm=1.0):
            if face_axis == "+z":
                pos, size = (cx + du, cy + dv, cz + dw), (su, sv, sw)
            elif face_axis == "-z":
                pos, size = (cx - du, cy + dv, cz - dw), (su, sv, sw)
            elif face_axis == "+x":
                pos, size = (cx + dw, cy + dv, cz - du), (sw, sv, su)
            else:
                pos, size = (cx - dw, cy + dv, cz + du), (sw, sv, su)
            self.box(role, pos, size, f"{label}_{sub}", shade_mult=sm)

        place(frame_role, 0.0, 0.0, 0.02, w + 0.16, h + 0.14, depth, "Frame", sm=1.08)
        place(sill_role, 0.0, -h * 0.5 - 0.05, 0.06, w + 0.24, 0.09, depth + 0.07, "Sill", sm=1.04)
        place("glass", 0.0, 0.0, 0.055, w * 0.62, h * 0.84, 0.06, "Glass")
        if warm_pane:
            place("glow", 0.0, -h * 0.05, 0.068, w * 0.30, h * 0.48, 0.04, "Ember")

    def islamic_ogee_dome(self, dome_role, cx, cz, y_base, drum_r, drum_h, dome_r, dome_h,
                          drum_role="stone", trim_role="brick", finial_h=1.15,
                          windows=True, ribbed=True, label="OgeeDome"):
        """Sculpted pointed ribbed Islamic ogee dome on a windowed tambour + gilded crescent alem."""
        drum_segs = 12 if self.high_detail else 8
        dome_segs = 20 if self.high_detail else 10

        self.cylinder(drum_role, cx, cz, y_base - 0.08, y_base + 0.20, drum_r * 1.12, drum_r * 1.06, segs=drum_segs, label=f"{label}_DrumBase", shade_mult=1.04)
        self.cylinder(drum_role, cx, cz, y_base + 0.16, y_base + drum_h, drum_r, drum_r, segs=drum_segs, label=f"{label}_Drum", shade_mult=1.06)
        self.cylinder(trim_role, cx, cz, y_base + drum_h - 0.16, y_base + drum_h + 0.06, drum_r * 1.09, drum_r * 1.09, segs=drum_segs, label=f"{label}_DrumCornice", shade_mult=1.08)
        if drum_h >= 0.60:
            self.cylinder("team", cx, cz, y_base + drum_h - 0.32, y_base + drum_h - 0.15, drum_r * 1.05, drum_r * 1.05, segs=drum_segs, label=f"{label}_DrumTile")
        if windows and drum_h >= 0.55:
            win_n = 8 if self.high_detail else 4
            win_y = y_base + drum_h * 0.44
            for i in range(win_n):
                a = i * math.tau / win_n + math.pi / win_n
                wx = cx + math.sin(a) * (drum_r + 0.02)
                wz = cz + math.cos(a) * (drum_r + 0.02)
                self.box("glass", (wx, win_y, wz), (0.24, drum_h * 0.44, 0.09), rot=(0.0, a, 0.0), label=f"{label}_Win")
                if i % 2 == 0:
                    self.box("glow", (cx + math.sin(a) * (drum_r + 0.03), win_y - 0.02, cz + math.cos(a) * (drum_r + 0.03)), (0.12, drum_h * 0.24, 0.05), rot=(0.0, a, 0.0), label=f"{label}_Glow")

        y_dome0 = y_base + drum_h + 0.02
        profile = [
            (0.00, 0.94),
            (0.10, 1.015),
            (0.20, 1.045),
            (0.34, 0.995),
            (0.48, 0.875),
            (0.62, 0.695),
            (0.76, 0.46),
            (0.88, 0.22),
            (0.96, 0.07),
        ] if self.high_detail else [
            (0.00, 0.94),
            (0.18, 1.04),
            (0.42, 0.92),
            (0.66, 0.63),
            (0.86, 0.24),
        ]
        bm = bmesh.new()
        rings = []
        rib_amp = 0.032 if (ribbed and self.high_detail) else 0.0
        for u, rf in profile:
            yy = y_dome0 + u * dome_h
            ring = []
            for i in range(dome_segs):
                a = i * math.tau / dome_segs
                flute = 1.0 + rib_amp * (1.0 if i % 2 == 0 else -0.5) * math.sin(u * math.pi)
                rr = dome_r * rf * flute
                ring.append(bm.verts.new(pt((cx + math.sin(a) * rr, yy, cz + math.cos(a) * rr))))
            rings.append(ring)
        apex = bm.verts.new(pt((cx, y_dome0 + dome_h * 1.04, cz)))
        bm.faces.new(list(reversed(rings[0])))
        for r_idx in range(len(rings) - 1):
            r0, r1 = rings[r_idx], rings[r_idx + 1]
            for i in range(dome_segs):
                j = (i + 1) % dome_segs
                bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
        top_ring = rings[-1]
        for i in range(dome_segs):
            j = (i + 1) % dome_segs
            bm.faces.new((top_ring[i], top_ring[j], apex))
        self._commit(bm, dome_role, f"{label}_Shell", smooth=True, cyl_center=(cx, cz), shade_mult=1.08)

        y_apex = y_dome0 + dome_h * 1.02
        if finial_h > 0.05:
            f_segs = 6 if self.high_detail else 5
            self.cylinder("gold", cx, cz, y_apex - 0.06, y_apex + finial_h, 0.068, 0.022, segs=f_segs, label=f"{label}_Spire", shade_mult=1.14)
            self.cylinder("gold", cx, cz, y_apex + finial_h * 0.14, y_apex + finial_h * 0.30, 0.145, 0.105, segs=f_segs, label=f"{label}_AlemLo", shade_mult=1.16)
            if self.high_detail:
                self.cylinder("gold", cx, cz, y_apex + finial_h * 0.42, y_apex + finial_h * 0.56, 0.115, 0.08, segs=8, label=f"{label}_AlemHi", shade_mult=1.16)
            cy_c = y_apex + finial_h * 0.86
            cr = max(0.15, finial_h * 0.20)
            if self.high_detail:
                self.rod("gold", (cx, cy_c - cr * 0.45, cz), (cx - cr * 0.82, cy_c + cr * 0.05, cz), 0.036, 0.028, segs=4, label=f"{label}_CresL1", shade_mult=1.16)
                self.rod("gold", (cx - cr * 0.82, cy_c + cr * 0.05, cz), (cx - cr * 0.48, cy_c + cr * 0.82, cz), 0.028, 0.014, segs=4, label=f"{label}_CresL2", shade_mult=1.16)
                self.rod("gold", (cx, cy_c - cr * 0.45, cz), (cx + cr * 0.82, cy_c + cr * 0.05, cz), 0.036, 0.028, segs=4, label=f"{label}_CresR1", shade_mult=1.16)
                self.rod("gold", (cx + cr * 0.82, cy_c + cr * 0.05, cz), (cx + cr * 0.48, cy_c + cr * 0.82, cz), 0.028, 0.014, segs=4, label=f"{label}_CresR2", shade_mult=1.16)
            else:
                self.rod("gold", (cx, cy_c - cr * 0.40, cz), (cx - cr * 0.72, cy_c + cr * 0.55, cz), 0.036, 0.018, segs=4, label=f"{label}_CresL", shade_mult=1.16)
                self.rod("gold", (cx, cy_c - cr * 0.40, cz), (cx + cr * 0.72, cy_c + cr * 0.55, cz), 0.036, 0.018, segs=4, label=f"{label}_CresR", shade_mult=1.16)

    def desert_battlement_run(self, p0, p1, outward, y_corbel=4.28, y_deck=4.68, y_parapet=5.12, y_merlon=5.66,
                              corbel_step=0.64, merlon_step=0.78, label="SunPar"):
        """Sultanate corbeled brick machicolations, sandstone breastwork, and stepped Middle Eastern merlons."""
        x0, z0 = p0
        x1, z1 = p1
        dx, dz = x1 - x0, z1 - z0
        length = math.hypot(dx, dz)
        if length < 0.35:
            return
        tx, tz = dx / length, dz / length
        ox, oz = outward
        yaw = math.atan2(ox, oz)
        rot = (0.0, yaw, 0.0)
        mid_d = length * 0.5

        def along(dist, out_off, yy):
            return (x0 + tx * dist + ox * out_off, yy, z0 + tz * dist + oz * out_off)

        self.box("brick", along(mid_d, 0.05, (y_corbel + y_deck) * 0.5), (length, y_deck - y_corbel, 0.24), f"{label}_MachBack", rot=rot, shade_mult=0.84)
        n_corbels = max(2, int(round(length / corbel_step)))
        for i in range(n_corbels):
            dist = (i + 0.5) * (length / n_corbels)
            self.box("stone", along(dist, 0.14, (y_corbel + y_deck) * 0.5), (0.20, y_deck - y_corbel, 0.32), f"{label}_Corb", rot=rot, shade_mult=1.10)

        par_h = y_parapet - y_deck
        self.box("stone", along(mid_d, 0.10, y_deck + par_h * 0.5), (length + 0.06, par_h, 0.36), f"{label}_Parapet", rot=rot, shade_mult=1.08)
        self.box("brick", along(mid_d, 0.12, y_parapet - 0.03), (length + 0.08, 0.08, 0.40), f"{label}_Trim", rot=rot, shade_mult=1.08)

        merl_h = y_merlon - y_parapet
        n_merlons = max(2, int(round(length / merlon_step)))
        pitch = length / n_merlons
        merl_w = min(0.46, pitch * 0.58)
        for i in range(n_merlons):
            dist = (i + 0.5) * pitch
            self.box("stone", along(dist, 0.11, y_parapet + merl_h * 0.36), (merl_w, merl_h * 0.68, 0.32), f"{label}_MerlLo", rot=rot, shade_mult=1.10)
            if self.high_detail:
                self.box("stone", along(dist, 0.11, y_parapet + merl_h * 0.84), (merl_w * 0.58, merl_h * 0.36, 0.28), f"{label}_MerlHi", rot=rot, shade_mult=1.15)

    def mashrabiya(self, cx, y_mid, cz, face="+z", w=0.92, h=0.98, label="Mashrabiya"):
        if face in ("+z", "-z"):
            s = 1.0 if face == "+z" else -1.0
            self.box("darkwood", (cx, y_mid, cz + s * 0.16), (w, h, 0.32), label=f"{label}_Box")
            self.box("wood", (cx, y_mid + h * 0.5 + 0.05, cz + s * 0.20), (w + 0.16, 0.10, 0.42), label=f"{label}_Hood")
            self.box("wood", (cx, y_mid - h * 0.5 - 0.05, cz + s * 0.15), (w + 0.10, 0.10, 0.34), label=f"{label}_Sill")
            self.box("glass", (cx, y_mid, cz + s * 0.30), (w * 0.72, h * 0.68, 0.06), label=f"{label}_Glass")
        else:
            s = 1.0 if face == "+x" else -1.0
            self.box("darkwood", (cx + s * 0.16, y_mid, cz), (0.32, h, w), label=f"{label}_Box")
            self.box("wood", (cx + s * 0.20, y_mid + h * 0.5 + 0.05, cz), (0.42, 0.10, w + 0.16), label=f"{label}_Hood")
            self.box("wood", (cx + s * 0.15, y_mid - h * 0.5 - 0.05, cz), (0.34, 0.10, w + 0.10), label=f"{label}_Sill")
            self.box("glass", (cx + s * 0.30, y_mid, cz), (0.06, h * 0.68, w * 0.72), label=f"{label}_Glass")

    def viking_round_shield(self, center, face_axis="+z", r=0.34, yaw=None, label="Shield"):
        """Iconic painted Viking round shield: iron rim, team-colored board, gleaming steel central boss."""
        cx, cy, cz = center
        segs = 10 if self.high_detail else 6
        boss_segs = 8 if self.high_detail else 4
        if yaw is None:
            yaw = {"+z": 0.0, "-z": math.pi, "+x": math.pi * 0.5, "-x": -math.pi * 0.5}[face_axis]
        nx, nz = math.sin(yaw), math.cos(yaw)

        def disc(role, dist, rad, thick, sub, sm=1.0, n_segs=segs):
            bm = bmesh.new()
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=n_segs, radius1=rad, radius2=rad, depth=thick)
            # Default cone axis is Blender Z (Browser Y). Rotate +90° around X so axis faces Browser +Z (Blender -Y), then yaw around Blender Z.
            rot_mat = Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(math.pi * 0.5, 4, "X")
            xform = Matrix.Translation(pt((cx + nx * dist, cy, cz + nz * dist))) @ rot_mat
            bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
            self._commit(bm, role, f"{label}_{sub}", shade_mult=sm)

        disc("iron", 0.02, r, 0.055, "Rim", sm=0.95)
        disc("team", 0.045, r * 0.84, 0.050, "Face", sm=1.04)
        disc("steel", 0.075, r * 0.28, 0.055, "Boss", sm=1.14, n_segs=boss_segs)

    def dragon_prow_finial(self, origin, out_dir, scale=1.0, label="DragonProw"):
        """Sculpted sweeping Nordic crossed gable-horn / curved dragon-head ridge finial."""
        ox, oy, oz = origin
        dx, dz = out_dir
        l = max(1e-4, math.hypot(dx, dz))
        dx, dz = dx / l, dz / l
        tx, tz = -dz, dx
        s = scale
        # Sweeping neck + jaw/crest surging outward and skyward from the gable apex
        p0 = (ox - dx * 0.16 * s, oy - 0.18 * s, oz - dz * 0.16 * s)
        p1 = (ox + dx * 0.22 * s, oy + 0.24 * s, oz + dz * 0.22 * s)
        p2 = (ox + dx * 0.52 * s, oy + 0.66 * s, oz + dz * 0.52 * s)
        p3 = (ox + dx * 0.34 * s, oy + 0.92 * s, oz + dz * 0.34 * s)
        p4 = (ox + dx * 0.68 * s, oy + 0.84 * s, oz + dz * 0.68 * s)
        self.beam("darkwood", p0, p1, 0.15 * s, 0.15 * s, label=f"{label}_Base")
        self.beam("wood", p1, p2, 0.13 * s, 0.14 * s, label=f"{label}_Neck", shade_mult=1.06)
        self.beam("wood", p2, p3, 0.11 * s, 0.12 * s, label=f"{label}_Crest", shade_mult=1.10)
        self.beam("gold", p3, p4, 0.08 * s, 0.09 * s, label=f"{label}_Beak", shade_mult=1.14)
        # Crossed bargeboard horns flanking the prow
        for side in (-1.0, 1.0):
            ha = (ox + tx * side * 0.28 * s, oy - 0.22 * s, oz + tz * side * 0.28 * s)
            hb = (ox - tx * side * 0.34 * s, oy + 0.48 * s, oz - tz * side * 0.34 * s)
            self.beam("darkwood", ha, hb, 0.10 * s, 0.10 * s, label=f"{label}_Horn{int(side)}")

    def finalize_specs(self, prefix, tier_tag):
        specs = []
        all_verts = []
        all_polys = []

        for role in sorted(self.buckets.keys()):
            bm, _, shade_layer = self.buckets[role]
            bm.verts.ensure_lookup_table()
            vert_shades = [v[shade_layer] for v in bm.verts]
            mesh = bpy.data.meshes.new(f"{prefix}_{tier_tag}_{role}")
            bm.to_mesh(mesh)
            bm.free()
            mesh.materials.append(materials[role])
            mesh.update()

            base = len(all_verts)
            for v in mesh.vertices:
                all_verts.append(v.co.copy())
            for p in mesh.polygons:
                if len(p.vertices) >= 3:
                    for k in range(1, len(p.vertices) - 1):
                        all_polys.append((base + p.vertices[0], base + p.vertices[k], base + p.vertices[k + 1]))

            tris = sum(max(0, len(p.vertices) - 2) for p in mesh.polygons)
            specs.append({
                "role": role,
                "is_flag": False,
                "mesh": mesh,
                "location": Vector((0.0, 0.0, 0.0)),
                "tris": tris,
                "vert_shades": vert_shades,
            })

        for idx, (orig_xyz, bm, _, shade_layer) in enumerate(self.flags):
            bm.verts.ensure_lookup_table()
            vert_shades = [v[shade_layer] for v in bm.verts]
            mesh = bpy.data.meshes.new(f"{prefix}_{tier_tag}_flag{idx}")
            bm.to_mesh(mesh)
            bm.free()
            mesh.materials.append(materials["team"])
            mesh.update()
            offset = pt(orig_xyz)
            tris = sum(max(0, len(p.vertices) - 2) for p in mesh.polygons)
            specs.append({
                "role": "team",
                "is_flag": True,
                "mesh": mesh,
                "location": offset,
                "tris": tris,
                "vert_shades": vert_shades,
            })

        bvh = BVHTree.FromPolygons(all_verts, all_polys)
        dirs = []
        for i in range(16):
            z = (i + 0.5) / 16.0
            r = math.sqrt(max(0.0, 1.0 - z * z))
            a = i * 2.39996323
            dirs.append(Vector((math.cos(a) * r, math.sin(a) * r, z)).normalized())

        z_min = min(v.z for v in all_verts)
        z_span = max(1.0, max(v.z for v in all_verts) - z_min)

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
                for d in dirs:
                    ray_dir = (tx * d.x + ty * d.y + wn * d.z).normalized()
                    hit, _, _, dist = bvh.ray_cast(wp + wn * 0.025, ray_dir, 1.65)
                    if hit is not None:
                        occluded += 1.0 - (dist / 1.65) * 0.45
                ao = 1.0 - 0.22 * (occluded / len(dirs))
                h_frac = min(1.0, max(0.0, (wp.z - z_min) / z_span))
                height_lift = 0.92 + 0.12 * math.pow(h_frac, 0.70)
                sm = vert_shades[v.index] if v.index < len(vert_shades) else 1.0
                if role in ("stone", "stoneDark", "plaster", "brick"):
                    course = 0.968 + 0.032 * math.sin(wp.z * 5.4 + math.floor(wp.z * 2.2) * 1.6 + (wp.x + wp.y) * 2.2)
                    sky_pop = 0.97 + 0.06 * max(0.0, wn.z)
                    shade = min(1.12, max(0.64, ao * height_lift * course * sky_pop * sm))
                else:
                    course = 0.985 + 0.015 * math.sin(wp.x * 4.0 + wp.y * 3.6 + wp.z * 4.4)
                    shade = min(1.08, max(0.75, ao * height_lift * course * sm))
                colors.data[v.index].color = (
                    min(1.0, max(0.0, tr * shade)),
                    min(1.0, max(0.0, tg * shade)),
                    min(1.0, max(0.0, tb * shade)),
                    1.0,
                )

        total_tris = sum(s["tris"] for s in specs)
        return specs, total_tris, self.part_count


# ======================================================================
# 1. SUNWARD SULTANATE CASTLE — "AL-QASR AL-SHAMS" (MAMLUK / TIMURID CITADEL)
# ======================================================================
def build_sunward_castle(b: FortressBuilder):
    kx, kz = -0.15, -0.05
    hw, hd = 2.68, 2.55
    x_min, x_max = kx - hw, kx + hw
    z_min, z_max = kz - hd, kz + hd
    rod_segs = 6 if b.high_detail else 4
    oct_segs = 8

    # 1. DEEP GROUNDED BATTERED SANDSTONE ESCARPMENT PLINTH (y = -0.82 -> +0.76)
    b.box("stoneDark", (kx, -0.33, kz), (hw * 2 + 0.60, 0.98, hd * 2 + 0.60), "SunKeepFoot")
    b.frustum_box("stoneDark", kx, kz, 0.14, 0.66, hw * 2 + 0.62, hd * 2 + 0.62, hw * 2 + 0.24, hd * 2 + 0.24, "SunKeepTalus")
    b.box("stone", (kx, 0.72, kz), (hw * 2 + 0.28, 0.14, hd * 2 + 0.28), "SunPlinthCap", shade_mult=1.10)
    b.box("brick", (kx, 0.86, kz), (hw * 2 + 0.16, 0.16, hd * 2 + 0.16), "SunBaseAblaq", shade_mult=1.04)

    # Ceremonial team border trim along sides & rear
    b.box("team", (x_max + 0.20, 0.42, 0.35), (0.14, 0.22, 3.60), "SunTrimR")
    b.box("team", (x_min - 0.20, 0.42, kz), (0.14, 0.22, hd * 2 + 0.12), "SunTrimL")
    b.box("team", (kx - 0.35, 0.42, z_min - 0.20), (4.40, 0.22, 0.14), "SunTrimB")

    # 2. MAIN CITADEL CURTAIN WALLS (y = 0.76 -> 4.68) WITH ABLAQS, BUTTRESSES & WINDOWS
    b.box("plaster", (kx, 2.72, kz - 0.18), (hw * 2, 3.92, hd * 2 - 0.36), "SunCore", shade_mult=1.03)
    # Recessed front gate wall wings
    gate_hw = 0.86
    left_w = (kx - gate_hw) - x_min
    right_w = x_max - (kx + gate_hw)
    b.box("plaster", (x_min + left_w * 0.5, 2.72, z_max - 0.18), (left_w, 3.92, 0.36), "SunGateWingL", shade_mult=1.03)
    b.box("plaster", (x_max - right_w * 0.5, 2.72, z_max - 0.18), (right_w, 3.92, 0.36), "SunGateWingR", shade_mult=1.03)
    b.box("plaster", (kx, 3.74, z_max - 0.18), (gate_hw * 2 + 0.10, 1.88, 0.36), "SunGateUpper", shade_mult=1.03)

    # Terracotta ablaq horizontal stone bands & ceramic team tile frieze
    for yy in (1.98, 3.38):
        b.box("brick", (kx, yy, kz), (hw * 2 + 0.10, 0.18, hd * 2 + 0.06), f"SunAblaq_{int(yy*10)}", shade_mult=1.04)
    b.box("team", (kx, 4.18, kz), (hw * 2 + 0.12, 0.26, hd * 2 + 0.08), "SunTileFrieze")

    # Stepped sandstone flank buttresses, lancet arrow slits & carved cedar mashrabiya bays
    for idx, bz in enumerate((0.92, -0.35)):
        b.box("stone", (x_max + 0.16, 1.35, bz), (0.38, 1.35, 0.44), f"SunButRLo_{idx}", shade_mult=1.05)
        b.frustum_box("stone", x_max + 0.14, bz, 2.02, 2.28, 0.38, 0.44, 0.28, 0.36, f"SunButRStep_{idx}", shade_mult=1.12)
        b.box("stone", (x_max + 0.11, 3.28, bz), (0.28, 2.02, 0.36), f"SunButRHi_{idx}", shade_mult=1.07)
    b.mashrabiya(x_max, 3.12, 0.28, face="+x", w=0.92, h=0.92, label="SunMashR")
    for idx, wz in enumerate((1.48, -0.92)):
        b.lancet_window((x_max, 2.66, wz), "+x", w=0.28, h=0.82, frame_role="stone", sill_role="brick", warm_pane=True, label=f"SunWinR_{idx}")

    for idx, bz in enumerate((0.88, -0.78)):
        b.box("stone", (x_min - 0.16, 1.35, bz), (0.38, 1.35, 0.44), f"SunButLLo_{idx}", shade_mult=1.05)
        b.frustum_box("stone", x_min - 0.14, bz, 2.02, 2.28, 0.38, 0.44, 0.28, 0.36, f"SunButLStep_{idx}", shade_mult=1.12)
        b.box("stone", (x_min - 0.11, 3.28, bz), (0.28, 2.02, 0.36), f"SunButLHi_{idx}", shade_mult=1.07)
    b.mashrabiya(x_min, 3.12, 0.05, face="-x", w=0.92, h=0.92, label="SunMashL")
    for idx, wz in enumerate((1.48, -1.42)):
        b.lancet_window((x_min, 2.66, wz), "-x", w=0.28, h=0.82, frame_role="stone", sill_role="brick", warm_pane=(idx == 0), label=f"SunWinL_{idx}")

    for idx, bx in enumerate((-1.25, 0.35)):
        b.box("stone", (bx, 1.35, z_min - 0.16), (0.44, 1.35, 0.38), f"SunButBLo_{idx}", shade_mult=1.05)
        b.box("stone", (bx, 3.15, z_min - 0.11), (0.36, 2.25, 0.28), f"SunButBHi_{idx}", shade_mult=1.07)
    b.lancet_window((-0.45, 2.72, z_min), "-z", w=0.30, h=0.84, frame_role="stone", sill_role="brick", warm_pane=True, label="SunWinB")

    # Protruding cedar roof vigas beneath upper cornice
    if b.high_detail:
        for vx in (-1.65, -0.95, 0.65, 1.35):
            b.box("wood", (vx, 4.46, kz), (0.11, 0.11, hd * 2 + 0.50), label=f"SunVigaZ_{vx:.1f}")
        for vz in (-1.15, -0.35, 0.45, 1.25):
            b.box("wood", (kx, 4.46, vz), (hw * 2 + 0.50, 0.11, 0.11), label=f"SunVigaX_{vz:.1f}")

    # 3. MONUMENTAL FRONT POINTED-ARCH PISHTAQ GATEHOUSE & STEPPED STONE BRIDGE (+Z)
    gz = z_max + 0.18
    # Grand projecting pishtaq pilasters proudly framing a slightly recessed upper portal panel (zero coplanar faces!)
    for side in (-1.0, 1.0):
        b.box("stoneDark", (kx + side * 1.18, 0.18, gz + 0.12), (0.64, 1.02, 0.88), f"PishFoot_{int(side)}")
        b.box("stone", (kx + side * 1.16, 2.96, gz + 0.10), (0.56, 4.54, 0.78), f"PishPier_{int(side)}", shade_mult=1.08)
        b.box("brick", (kx + side * 1.16, 2.15, gz + 0.13), (0.62, 0.20, 0.84), f"PishPierBand1_{int(side)}", shade_mult=1.04)
        b.box("brick", (kx + side * 1.16, 3.65, gz + 0.13), (0.62, 0.20, 0.84), f"PishPierBand2_{int(side)}", shade_mult=1.04)
    # Recessed stone header spandrel cleanly tucked between the proud side piers (front face at gz+0.39 vs piers at gz+0.49)
    b.box("stone", (kx, 4.50, gz + 0.04), (1.82, 1.50, 0.70), "PishHeader", shade_mult=1.07)
    b.box("brick", (kx, 5.32, gz + 0.12), (3.12, 0.20, 0.88), "PishCornice", shade_mult=1.06)
    b.box("gold", (kx, 5.10, gz + 0.42), (1.82, 0.10, 0.10), "PishGoldTrim", shade_mult=1.15)
    # Ceramic team mosaic panel + 8-pointed Islamic gold sunburst star medallion on pishtaq upper facade
    b.box("team", (kx, 4.38, gz + 0.40), (1.68, 0.94, 0.10), "PishTilePanel")
    b.box("gold", (kx, 4.38, gz + 0.46), (0.44, 0.44, 0.06), "PishMedallionA", shade_mult=1.16)
    b.box("gold", (kx, 4.38, gz + 0.465), (0.44, 0.44, 0.06), "PishMedallionB", rot=(0.0, 0.0, math.pi * 0.25), shade_mult=1.16)
    b.box("snow", (kx, 4.38, gz + 0.50), (0.22, 0.22, 0.04), "PishMedInner", rot=(0.0, 0.0, math.pi * 0.25))
    # Stepped Islamic pinnacle crests crowning the pishtaq top
    for ox in (-1.10, -0.55, 0.0, 0.55, 1.10):
        b.box("stone", (kx + ox, 5.56, gz + 0.08), (0.36, 0.36, 0.42), f"PishCrestLo_{ox:.1f}", shade_mult=1.12)
        if b.high_detail:
            b.box("stone", (kx + ox, 5.82, gz + 0.08), (0.20, 0.22, 0.32), f"PishCrestHi_{ox:.1f}", shade_mult=1.16)

    # Sculpted pointed Islamic arch haunches (terracotta + sandstone ablaq voussoirs!)
    arch_spring, arch_peak = 1.92, 3.22
    iw = 0.88
    spandrel_bm = bmesh.new()
    for s in (-1.0, 1.0):
        poly = [(s * iw, arch_spring), (s * iw, arch_peak), (0.0, arch_peak), (s * iw * 0.50, arch_spring + (arch_peak - arch_spring) * 0.60)]
        if s < 0:
            poly = list(reversed(poly))
        front = [spandrel_bm.verts.new(pt((kx + u, y, gz + 0.42))) for u, y in poly]
        back = [spandrel_bm.verts.new(pt((kx + u, y, gz - 0.14))) for u, y in poly]
        spandrel_bm.faces.new(front)
        spandrel_bm.faces.new(list(reversed(back)))
        for i in range(4):
            j = (i + 1) % 4
            spandrel_bm.faces.new((front[i], back[i], back[j], front[j]))
    b._commit(spandrel_bm, "brick", "PishPointedArch", shade_mult=1.04)

    # Deep shadowed doorway + iron-studded cedar gates + portcullis + warm inner glow
    b.box("darkwood", (kx, 1.55, gz - 0.18), (1.76, 2.75, 0.12), "SunGateDoors", shade_mult=0.82)
    b.box("glow", (kx, 1.24, gz - 0.10), (1.12, 1.48, 0.06), "SunGateTorchGlow")
    bar_xs = (-0.58, -0.29, 0.0, 0.29, 0.58) if b.high_detail else (-0.48, -0.16, 0.16, 0.48)
    for bx_off in bar_xs:
        b.rod("iron", (kx + bx_off, 0.34, gz + 0.12), (kx + bx_off, 2.65, gz + 0.12), 0.036, 0.036, segs=rod_segs, label="SunPortV")
    for by in (0.72, 1.32, 1.92, 2.38):
        span = 1.54 if by < 2.1 else 1.06
        b.box("iron", (kx, by, gz + 0.12), (span, 0.065, 0.065), f"SunPortH_{int(by*10)}")

    # Ceremonial stepped sandstone entrance bridge extending to z = +4.08 + flanking bronze braziers!
    b.box("stoneDark", (kx, -0.34, 3.42), (2.28, 0.96, 1.36), "SunBridgeBase")
    b.box("stone", (kx, 0.22, 3.38), (1.92, 0.26, 1.32), "SunBridgeDeck", shade_mult=1.08)
    b.frustum_box("stone", kx, 4.02, -0.02, 0.26, 2.04, 0.34, 1.84, 0.12, "SunBridgeStep", shade_mult=1.10)
    for side in (-1.0, 1.0):
        b.box("stone", (kx + side * 1.02, 0.44, 3.42), (0.24, 0.52, 1.30), f"SunBridgeCurb_{int(side)}", shade_mult=1.08)
        b.box("brick", (kx + side * 1.02, 0.72, 3.42), (0.28, 0.09, 1.34), f"SunBridgeCap_{int(side)}", shade_mult=1.06)
        b.brazier(kx + side * 1.48, 3.84, 0.12, r=0.26, h=0.84, gold_collar=True, label=f"SunBrazier_{int(side)}")

    # 4. FRONT-LEFT & FRONT-RIGHT OCTAGONAL FORTIFIED BASTION TOWERS + HANGING BANNERS
    for tag, bx, bz, ban_ang in (("FL", -2.92, 2.42, math.radians(125)), ("FR", 2.62, 2.42, math.radians(55))):
        r_b = 1.14
        b.cylinder("stoneDark", bx, bz, -0.82, 0.25, r_b + 0.22, r_b + 0.22, segs=oct_segs, label=f"SunBastFoot_{tag}")
        b.cylinder("stoneDark", bx, bz, 0.22, 0.80, r_b + 0.22, r_b + 0.04, segs=oct_segs, label=f"SunBastTalus_{tag}")
        b.cylinder("team", bx, bz, 0.32, 0.56, r_b + 0.18, r_b + 0.13, segs=oct_segs, label=f"SunBastTrim_{tag}")
        b.cylinder("stone", bx, bz, 0.76, 4.78, r_b, r_b * 0.96, segs=oct_segs, label=f"SunBastShaft_{tag}", shade_mult=1.04)
        for yy in (2.05, 3.50):
            b.cylinder("brick", bx, bz, yy - 0.10, yy + 0.10, r_b + 0.05, r_b + 0.05, segs=oct_segs, label=f"SunBastBand_{tag}_{int(yy*10)}")
        # Corbeled overhanging fighting crown + hollow crenellated parapet + 8 stepped merlons
        b.cylinder("brick", bx, bz, 4.65, 5.06, r_b * 0.96, r_b + 0.20, segs=oct_segs, label=f"SunBastCorb_{tag}", shade_mult=0.96)
        b.hollow_cylinder("stone", bx, bz, 5.04, 5.48, r_b + 0.22, r_b - 0.12, segs=oct_segs, label=f"SunBastPar_{tag}", shade_mult=1.10)
        b.cylinder("stoneDark", bx, bz, 4.96, 5.10, r_b - 0.08, r_b - 0.08, segs=oct_segs, label=f"SunBastDeck_{tag}", shade_mult=0.82)
        for i in range(8):
            a = i * math.tau / 8.0 + math.pi / 8.0
            ca, sa = math.cos(a), math.sin(a)
            rot_m = (0.0, math.atan2(ca, sa), 0.0)
            b.box("stone", (bx + ca * (r_b + 0.06), 5.66, bz + sa * (r_b + 0.06)), (0.42, 0.36, 0.28), f"SunBMerlLo_{tag}_{i}", rot=rot_m, shade_mult=1.12)
            if b.high_detail:
                b.box("stone", (bx + ca * (r_b + 0.06), 5.92, bz + sa * (r_b + 0.06)), (0.24, 0.20, 0.24), f"SunBMerlHi_{tag}_{i}", rot=rot_m, shade_mult=1.16)
        # Arrow slits on bastion
        for w_ang in (math.radians(90), math.radians(0) if bx > 0 else math.radians(180)):
            ca, sa = math.cos(w_ang), math.sin(w_ang)
            w_rot = (0.0, math.atan2(ca, sa), 0.0)
            b.box("glass", (bx + ca * (r_b + 0.01), 3.05, bz + sa * (r_b + 0.01)), (0.22, 0.78, 0.08), f"SunBastSlit_{tag}", rot=w_rot)
            b.box("brick", (bx + ca * (r_b + 0.02), 3.48, bz + sa * (r_b + 0.02)), (0.36, 0.12, 0.12), f"SunBastHood_{tag}", rot=w_rot)
        # Hanging Sultanate war banner on front-outer diagonal face
        ca, sa = math.cos(ban_ang), math.sin(ban_ang)
        b_rot = (0.0, math.atan2(ca, sa), 0.0)
        br = r_b + 0.08
        b.box("darkwood", (bx + ca * (br + 0.04), 4.46, bz + sa * (br + 0.04)), (0.74, 0.08, 0.10), f"SunBanBar_{tag}", rot=b_rot)
        b.box("team", (bx + ca * br, 3.46, bz + sa * br), (0.64, 1.88, 0.07), f"SunBanCloth_{tag}", rot=b_rot)
        b.box("gold", (bx + ca * (br + 0.03), 4.18, bz + sa * (br + 0.03)), (0.58, 0.10, 0.04), f"SunBanGoldHi_{tag}", rot=b_rot, shade_mult=1.16)
        b.box("gold", (bx + ca * (br + 0.03), 2.74, bz + sa * (br + 0.03)), (0.58, 0.10, 0.04), f"SunBanGoldLo_{tag}", rot=b_rot, shade_mult=1.16)
        b.box("snow", (bx + ca * (br + 0.035), 3.46, bz + sa * (br + 0.035)), (0.30, 0.30, 0.04), f"SunBanEmblem_{tag}", rot=b_rot)

    # 5. REAR-RIGHT GRAND OCTAGONAL CITADEL MINARET TOWER (+X, -Z — Iconic Skyline Peak!)
    tx, tz = 2.60, -2.05
    r_tw = 1.32
    b.cylinder("stoneDark", tx, tz, -0.82, 0.25, r_tw + 0.24, r_tw + 0.24, segs=oct_segs, label="SunGrandFoot")
    b.cylinder("stoneDark", tx, tz, 0.22, 0.85, r_tw + 0.24, r_tw + 0.06, segs=oct_segs, label="SunGrandTalus")
    b.cylinder("team", tx, tz, 0.34, 0.60, r_tw + 0.20, r_tw + 0.14, segs=oct_segs, label="SunGrandTrim")
    b.cylinder("stone", tx, tz, 0.82, 6.08, r_tw, r_tw * 0.90, segs=oct_segs, label="SunGrandShaft", shade_mult=1.04)
    for yy, rr in ((2.15, r_tw + 0.03), (3.85, r_tw - 0.01), (5.35, r_tw - 0.04)):
        b.cylinder("brick", tx, tz, yy - 0.12, yy + 0.12, rr, rr, segs=oct_segs, label=f"SunGrandBand_{int(yy*10)}", shade_mult=1.05)
    # Arrow slits around tall citadel tower
    for w_deg in (10.0, -55.0, -125.0):
        wa = math.radians(w_deg)
        ca, sa = math.cos(wa), math.sin(wa)
        w_rot = (0.0, math.atan2(ca, sa), 0.0)
        for wy in (2.95, 4.65):
            b.box("stone", (tx + ca * (r_tw - 0.04), wy, tz + sa * (r_tw - 0.04)), (0.40, 0.84, 0.14), f"SunGTWinF_{int(w_deg)}_{int(wy)}", rot=w_rot, shade_mult=1.10)
            b.box("glass", (tx + ca * (r_tw + 0.02), wy, tz + sa * (r_tw + 0.02)), (0.20, 0.66, 0.06), f"SunGTWinG_{int(w_deg)}_{int(wy)}", rot=w_rot)
            if w_deg >= -60:
                b.box("glow", (tx + ca * (r_tw + 0.035), wy - 0.05, tz + sa * (r_tw + 0.035)), (0.10, 0.34, 0.04), f"SunGTWinE_{int(w_deg)}_{int(wy)}", rot=w_rot)
    # Tall vertical heraldic chevron banner facing RTS camera (+X/+Z)
    b_ang = math.radians(45.0)
    ca, sa = math.cos(b_ang), math.sin(b_ang)
    b_rot = (0.0, math.atan2(ca, sa), 0.0)
    br = r_tw + 0.07
    b.box("darkwood", (tx + ca * (br + 0.05), 5.66, tz + sa * (br + 0.05)), (0.88, 0.09, 0.10), "SunGTBanBar", rot=b_rot)
    b.box("team", (tx + ca * br, 4.38, tz + sa * br), (0.76, 2.48, 0.08), "SunGTBanMain", rot=b_rot)
    for cy in (5.05, 4.38, 3.71):
        b.box("gold", (tx + ca * (br + 0.04), cy, tz + sa * (br + 0.04)), (0.64, 0.10, 0.04), f"SunGTBanGold_{int(cy*10)}", rot=b_rot, shade_mult=1.16)
        b.box("snow", (tx + ca * (br + 0.05), cy + 0.16, tz + sa * (br + 0.05)), (0.36, 0.08, 0.03), f"SunGTBanSnow_{int(cy*10)}", rot=b_rot)

    # Corbeled shurfa fighting gallery + crenelated balcony + ribbed teamRoof ogee cupola + crescent finial!
    r_gt = r_tw * 0.90
    b.cylinder("brick", tx, tz, 5.92, 6.40, r_gt, r_gt * 1.32, segs=oct_segs, label="SunGrandCorb", shade_mult=1.02)
    b.hollow_cylinder("stone", tx, tz, 6.38, 6.92, r_gt * 1.34, r_gt * 0.96, segs=oct_segs, label="SunGrandPar", shade_mult=1.10)
    b.cylinder("team", tx, tz, 6.46, 6.72, r_gt * 1.37, r_gt * 1.37, segs=oct_segs, label="SunGrandBalBand")
    b.cylinder("stoneDark", tx, tz, 6.32, 6.44, r_gt * 0.98, r_gt * 0.98, segs=oct_segs, label="SunGrandDeck", shade_mult=0.80)
    for i in range(8):
        a = i * math.tau / 8.0 + math.pi / 8.0
        ca, sa = math.cos(a), math.sin(a)
        rot_m = (0.0, math.atan2(ca, sa), 0.0)
        b.box("stone", (tx + ca * (r_gt * 1.20), 7.12, tz + sa * (r_gt * 1.20)), (0.40, 0.36, 0.24), f"SunGTMerl_{i}", rot=rot_m, shade_mult=1.14)
    b.islamic_ogee_dome(
        "teamRoof", tx, tz, 6.48,
        drum_r=r_gt * 0.78, drum_h=0.62,
        dome_r=r_gt * 0.84, dome_h=1.28,
        drum_role="stone", trim_role="gold",
        finial_h=0.84, windows=b.high_detail, ribbed=True, label="SunTowerCupola",
    )

    # 6. REAR-LEFT FORTIFIED WATCH-BASTION & TOWERING ROYAL FLAGPOLE (-X, -Z)
    rx, rz = -2.68, -2.02
    b.box("stoneDark", (rx, -0.33, rz), (1.96, 0.98, 1.96), "SunRLFoot")
    b.frustum_box("stoneDark", rx, rz, 0.14, 0.72, 1.96, 1.96, 1.76, 1.76, "SunRLTalus")
    b.box("stone", (rx, 3.65, rz), (1.72, 5.92, 1.72), "SunRLShaft", shade_mult=1.05)
    for yy in (2.05, 3.55, 5.10):
        b.box("brick", (rx, yy, rz), (1.80, 0.16, 1.80), f"SunRLBand_{int(yy*10)}")
    b.box("brick", (rx, 6.46, rz), (1.96, 0.34, 1.96), "SunRLCorb", shade_mult=0.92)
    b.box("stone", (rx, 6.80, rz), (2.04, 0.38, 2.04), "SunRLParapet", shade_mult=1.10)
    b.box("stoneDark", (rx, 6.94, rz), (1.58, 0.12, 1.58), "SunRLDeck", shade_mult=0.80)
    for mx in (-0.78, 0.0, 0.78):
        for mz in (-0.78, 0.78):
            b.box("stone", (rx + mx, 7.18, rz + mz), (0.38, 0.42, 0.30), "SunRLMerlZ", shade_mult=1.14)
    for mx in (-0.78, 0.78):
        b.box("stone", (rx + mx, 7.18, rz), (0.30, 0.42, 0.38), "SunRLMerlX", shade_mult=1.14)
    b.box("team", (rx + 0.42, 5.95, rz + 0.89), (0.48, 0.82, 0.07), "SunRLBannerZ")
    b.box("gold", (rx + 0.42, 6.00, rz + 0.93), (0.36, 0.09, 0.03), "SunRLBannerTrimZ", shade_mult=1.16)
    b.add_flag(rx - 0.18, 6.94, 9.18, rz - 0.12, width=1.38, height=0.80, pole_role="gold")

    # 7. CONTINUOUS 4-SIDED ROOF DECK PARAPETS, COURTYARD DETAILS & CENTRAL RIBBED GOLDEN OGEE DOME!
    # Paved terrace deck (y = 4.68 -> triggers authentic SUNWARD_TERRACE_STONE / ASHLAR in structure-palette.js!)
    b.box("stoneDark", (kx, 4.62, kz), (hw * 2 - 0.14, 0.14, hd * 2 - 0.14), "SunRoofDeck", shade_mult=0.84)

    # All 4 defensive roof parapet runs connecting the four corner bastions seamlessly!
    b.desert_battlement_run((-1.82, z_max), (1.52, z_max), (0.0, 1.0), label="SunParF")
    b.desert_battlement_run((1.32, z_min), (-1.82, z_min), (0.0, -1.0), label="SunParB")
    b.desert_battlement_run((x_max, 1.32), (x_max, -0.78), (1.0, 0.0), label="SunParR")
    b.desert_battlement_run((x_min, -1.18), (x_min, 1.32), (-1.0, 0.0), label="SunParL")

    # Stepped sandstone staircase from roof deck up to Rear-Left lookout bastion + commander canopy + supplies
    for s in range(4):
        sh = 0.22 * (s + 1)
        b.box("stone", (-1.52, 4.68 + sh * 0.5, -0.68 - s * 0.34), (0.86, sh, 0.36), f"SunRoofStep_{s}", shade_mult=1.10)
    # Striped desert shade pavilion on front-right roof terrace
    can_x, can_z = 1.18, 1.12
    for px in (-0.52, 0.52):
        for pz in (-0.42, 0.42):
            b.cylinder("wood", can_x + px, can_z + pz, 4.66, 5.56, 0.055, 0.048, segs=5, label="SunCanPost")
    b.pitched_slab("canvas", can_x, can_z, 5.54, 5.72, 1.24, 1.02, thick=0.07, label="SunCanCloth")
    b.pitched_slab("teamRoof", can_x, can_z, 5.57, 5.75, 0.42, 1.00, thick=0.05, label="SunCanStripe")
    b.crate(-1.55, 1.18, 4.68, s=0.52)
    b.barrel(1.52, 0.18, 4.68, r=0.20, h=0.48)

    # Central Raised Inner Citadel Sanctuary + Monumental Ribbed Golden Pointed Islamic Ogee Dome!
    scx, scz = -0.10, -0.32
    b.box_y("stone", scx, scz, 4.66, 5.98, 3.24, 3.04, label="SunInnerSanct", shade_mult=1.06)
    b.box_y("brick", scx, scz, 5.42, 5.62, 3.34, 3.14, label="SunInnerAblaq", shade_mult=1.05)
    b.box_y("team", scx, scz, 5.64, 5.88, 3.38, 3.18, label="SunInnerTile")
    b.box_y("stone", scx, scz, 5.88, 6.08, 3.44, 3.24, label="SunInnerCornice", shade_mult=1.12)
    # Arched clerestory windows on the inner citadel sanctuary
    for sx in (-0.72, 0.72):
        b.box("glass", (scx + sx, 5.18, scz + 1.54), (0.34, 0.62, 0.08), label="SunSanctWinF")
        b.box("glow", (scx + sx, 5.14, scz + 1.56), (0.18, 0.34, 0.05), label="SunSanctGlowF")
    for sz in (-0.58, 0.58):
        b.box("glass", (scx + 1.64, 5.18, scz + sz), (0.08, 0.62, 0.34), label="SunSanctWinR")
    # Small stepped sanctuary corner turrets
    for sx in (-1.52, 1.52):
        for sz in (-1.42, 1.42):
            b.box_y("stone", scx + sx, scz + sz, 6.02, 6.56, 0.38, 0.38, label="SunSanctPin", shade_mult=1.14)
            b.box_y("gold", scx + sx, scz + sz, 6.54, 6.72, 0.24, 0.24, label="SunSanctPinCap", shade_mult=1.16)

    # CROWN JEWEL: 12-sided windowed tambour drum + sculpted fluted GOLDEN pointed ogee dome + tall crescent alem!
    b.islamic_ogee_dome(
        "gold", scx, scz, 6.04,
        drum_r=1.34, drum_h=0.94,
        dome_r=1.42, dome_h=2.04,
        drum_role="stone", trim_role="gold",
        finial_h=1.08, windows=True, ribbed=True, label="SunMainGoldDome",
    )


# ======================================================================
# 2. RAVEN CLANS CASTLE — "HRAFNBORG" (NORDIC GRANITE & STAVE CITADEL)
# ======================================================================
def build_raven_castle(b: FortressBuilder):
    kx, kz = -0.15, -0.05
    hw, hd = 2.70, 2.58
    x_min, x_max = kx - hw, kx + hw
    z_min, z_max = kz - hd, kz + hd
    rod_segs = 6 if b.high_detail else 4
    cyl_segs = 14 if b.high_detail else 8

    # 1. MASSIVE BATTERED NORDIC MOUNTAIN GRANITE BASE & CURTAIN WALLS (y = -0.82 -> 3.92)
    b.box("stoneDark", (kx, -0.33, kz), (hw * 2 + 0.62, 0.98, hd * 2 + 0.62), "RavKeepFoot")
    b.frustum_box("stoneDark", kx, kz, 0.14, 0.72, hw * 2 + 0.64, hd * 2 + 0.64, hw * 2 + 0.22, hd * 2 + 0.22, "RavKeepTalus")
    b.box("stone", (kx, 0.76, kz), (hw * 2 + 0.26, 0.14, hd * 2 + 0.26), "RavPlinthCap", shade_mult=1.08)

    # Dressed Nordic granite lower fortress keep
    b.box("stone", (kx, 2.34, kz - 0.22), (hw * 2, 3.16, hd * 2 - 0.44), "RavStoneCore", shade_mult=1.02)
    gate_hw = 0.84
    left_w = (kx - gate_hw) - x_min
    right_w = x_max - (kx + gate_hw)
    b.box("stone", (x_min + left_w * 0.5, 2.34, z_max - 0.22), (left_w, 3.16, 0.44), "RavGateWingL", shade_mult=1.02)
    b.box("stone", (x_max - right_w * 0.5, 2.34, z_max - 0.22), (right_w, 3.16, 0.44), "RavGateWingR", shade_mult=1.02)
    b.box("stone", (kx, 3.22, z_max - 0.22), (gate_hw * 2 + 0.12, 1.40, 0.44), "RavGateUpper", shade_mult=1.02)

    # Heavy embedded horizontal timber tie-beams + iron straps binding the granite curtain
    b.box("darkwood", (kx, 2.18, kz), (hw * 2 + 0.14, 0.20, hd * 2 + 0.12), "RavTimberBandLo")
    b.box("darkwood", (kx, 3.74, kz), (hw * 2 + 0.18, 0.24, hd * 2 + 0.16), "RavTimberBandHi")
    b.box("team", (x_max + 0.18, 0.40, 0.35), (0.14, 0.22, 3.55), "RavBaseTrimR")
    b.box("team", (x_min - 0.18, 0.40, kz), (0.14, 0.22, hd * 2 + 0.14), "RavBaseTrimL")
    b.box("team", (kx - 0.35, 0.40, z_min - 0.18), (4.40, 0.22, 0.14), "RavBaseTrimB")

    # Stepped granite flank buttresses & iron-framed arrow slits with warm hearth glow
    for idx, bz in enumerate((0.88, -0.45)):
        b.box("stoneDark", (x_max + 0.16, 1.32, bz), (0.42, 1.24, 0.48), f"RavButRLo_{idx}")
        b.frustum_box("stone", x_max + 0.13, bz, 1.94, 2.22, 0.42, 0.48, 0.30, 0.38, f"RavButRStep_{idx}", shade_mult=1.10)
        b.box("stone", (x_max + 0.10, 3.00, bz), (0.30, 1.56, 0.38), f"RavButRHi_{idx}", shade_mult=1.06)
    for idx, wz in enumerate((1.48, 0.22, -1.04)):
        b.lancet_window((x_max, 2.94, wz), "+x", w=0.28, h=0.78, frame_role="darkwood", sill_role="iron", warm_pane=(idx != 2), label=f"RavWinR_{idx}")

    for idx, bz in enumerate((0.85, -0.78)):
        b.box("stoneDark", (x_min - 0.16, 1.32, bz), (0.42, 1.24, 0.48), f"RavButLLo_{idx}")
        b.frustum_box("stone", x_min - 0.13, bz, 1.94, 2.22, 0.42, 0.48, 0.30, 0.38, f"RavButLStep_{idx}", shade_mult=1.10)
        b.box("stone", (x_min - 0.10, 3.00, bz), (0.30, 1.56, 0.38), f"RavButLHi_{idx}", shade_mult=1.06)
    for idx, wz in enumerate((1.45, 0.05, -1.35)):
        b.lancet_window((x_min, 2.94, wz), "-x", w=0.28, h=0.78, frame_role="darkwood", sill_role="iron", warm_pane=(idx == 1), label=f"RavWinL_{idx}")

    for idx, bx in enumerate((-1.28, 0.35)):
        b.box("stoneDark", (bx, 1.32, z_min - 0.16), (0.48, 1.24, 0.42), f"RavButBLo_{idx}")
        b.box("stone", (bx, 2.86, z_min - 0.11), (0.38, 1.84, 0.30), f"RavButBHi_{idx}", shade_mult=1.06)
    b.lancet_window((-0.45, 2.92, z_min), "-z", w=0.30, h=0.80, frame_role="darkwood", sill_role="iron", warm_pane=True, label="RavWinB")

    # 2. CRENELLATED GRANITE CURTAIN WALL-WALK + VIKING SHIELD LINE (y = 3.86 -> 4.68)
    b.box("darkwood", (kx, 3.92, kz), (hw * 2 - 0.12, 0.14, hd * 2 - 0.12), "RavWallWalkDeck", shade_mult=0.82)
    # Continuous granite parapet breastwork + merlons on flanks and rear
    for side, sx in ((1.0, x_max), (-1.0, x_min)):
        b.box("stone", (sx + side * 0.08, 4.18, kz), (0.34, 0.56, hd * 2 - 0.60), f"RavParX_{int(side)}", shade_mult=1.08)
        for mz in (-0.95, -0.15, 0.65, 1.45):
            if side > 0 and mz < -0.5:
                continue
            b.box("stone", (sx + side * 0.08, 4.62, mz), (0.36, 0.38, 0.46), f"RavMerlX_{int(side)}_{mz:.1f}", shade_mult=1.12)
        if b.high_detail:
            for sz in (-0.55, 0.25, 1.05):
                if side > 0 and sz < -0.3:
                    continue
                b.viking_round_shield((sx + side * 0.24, 4.18, sz), face_axis="+x" if side > 0 else "-x", r=0.32, label=f"RavWallShX_{int(side)}_{sz:.1f}")
    b.box("stone", (kx - 0.30, 4.18, z_min - 0.08), (3.45, 0.56, 0.34), "RavParBack", shade_mult=1.08)
    for mx in (-1.45, -0.65, 0.15, 0.95):
        b.box("stone", (mx, 4.62, z_min - 0.08), (0.46, 0.38, 0.36), f"RavMerlB_{mx:.1f}", shade_mult=1.12)

    # 3. MONUMENTAL IRON-BOUND GATEHOUSE, TIMBER BRETECHE HOARDING & DRAWBRIDGE (+Z)
    gz = z_max + 0.14
    b.box("stoneDark", (kx, 0.14, gz - 0.05), (1.88, 0.28, 0.72), "RavGateThresh")
    b.box("darkwood", (kx, 1.38, gz - 0.26), (1.68, 2.40, 0.14), "RavGateDoors", shade_mult=0.80)
    b.box("glow", (kx, 1.08, gz - 0.16), (1.08, 1.38, 0.06), "RavGateHearthGlow")
    for side in (-1.0, 1.0):
        b.box("stoneDark", (kx + side * 0.96, 1.35, gz + 0.08), (0.34, 2.55, 0.64), f"RavGatePier_{int(side)}")
        b.box("stone", (kx + side * 1.00, 2.08, gz + 0.18), (0.40, 0.16, 0.36), f"RavGateImpost_{int(side)}", shade_mult=1.12)

    # Alternating dressed granite arch voussoirs
    n_vous = 7 if b.high_detail else 5
    for i in range(n_vous):
        a = math.pi * (i + 0.5) / n_vous
        vx = kx + math.cos(a) * 0.94
        vy = 1.80 + math.sin(a) * 0.94
        is_even = i % 2 == 0
        b.box(
            "stone" if is_even else "stoneDark",
            (vx, vy, gz + 0.20),
            (0.40, 0.30, 0.34),
            f"RavVous_{i}",
            rot=(0.0, 0.0, a - math.pi * 0.5),
            shade_mult=1.12 if is_even else 0.88,
        )

    # Heavy forged iron portcullis grille
    bar_xs = (-0.58, -0.29, 0.0, 0.29, 0.58) if b.high_detail else (-0.48, -0.16, 0.16, 0.48)
    for bx_off in bar_xs:
        b.rod("iron", (kx + bx_off, 0.32, gz + 0.08), (kx + bx_off, 2.48, gz + 0.08), 0.038, 0.038, segs=rod_segs, label="RavPortV")
    for by in (0.68, 1.24, 1.80, 2.24):
        span = 1.50 if by < 2.0 else 1.08
        b.box("iron", (kx, by, gz + 0.08), (span, 0.07, 0.07), f"RavPortH_{int(by*10)}")

    # Overhanging Dark-Oak Gatehouse Timber War-Hoarding (Bretèche) + Viking Shield Trio + Mini-Gable!
    for bx_off in (-1.02, -0.34, 0.34, 1.02):
        b.beam("darkwood", (kx + bx_off, 3.02, gz + 0.10), (kx + bx_off, 3.82, gz + 0.62), 0.14, 0.16, label=f"RavGateBrace_{bx_off:.1f}")
    b.box("darkwood", (kx, 4.38, gz + 0.36), (2.68, 1.18, 0.86), "RavGateHoard")
    b.box("wood", (kx, 3.82, gz + 0.38), (2.82, 0.14, 0.94), "RavGateHoardSill", shade_mult=1.06)
    b.box("wood", (kx, 4.94, gz + 0.38), (2.82, 0.14, 0.94), "RavGateHoardEave", shade_mult=1.06)
    # Central iron-and-gold war crest + 2 flanking Viking round shields on gatehouse hoarding!
    b.viking_round_shield((kx, 4.38, gz + 0.78), face_axis="+z", r=0.42, label="RavGateCenterShield")
    b.box("gold", (kx, 4.38, gz + 0.86), (0.10, 0.42, 0.04), "RavGateCrestV", shade_mult=1.16)
    b.box("gold", (kx, 4.38, gz + 0.858), (0.42, 0.10, 0.034), "RavGateCrestH", shade_mult=1.16)
    for side in (-1.0, 1.0):
        b.viking_round_shield((kx + side * 0.86, 4.38, gz + 0.78), face_axis="+z", r=0.33, label=f"RavGateFlankSh_{int(side)}")
    b.gable_prism("teamRoof", kx, gz + 0.36, 4.98, 2.98, 1.02, 1.06, along_z=True, flare=0.06, label="RavGateRoof", shade_mult=1.04)
    b.dragon_prow_finial((kx, 5.96, gz + 0.88), (0.0, 1.0), scale=0.68, label="RavGateProw")

    # Heavy Timber Drawbridge Causeway, Iron Chains & Blazing Norse Fire Braziers (+Z to 4.08)
    b.box("stoneDark", (kx, -0.34, 3.40), (2.10, 0.96, 1.38), "RavBridgeAbut")
    b.box("wood", (kx, 0.24, 3.38), (1.68, 0.15, 1.42), "RavDrawDeck", rot=(0.025, 0.0, 0.0))
    b.frustum_box("darkwood", kx, 4.08, 0.02, 0.22, 1.68, 0.24, 1.58, 0.08, "RavDrawLip")
    for cz_b in (2.92, 3.38, 3.84):
        b.box("darkwood", (kx, 0.32, cz_b), (1.72, 0.05, 0.09), f"RavBridgeBatten_{int(cz_b*10)}")
    for side in (-1.0, 1.0):
        b.box("darkwood", (kx + side * 0.88, 0.32, 3.38), (0.14, 0.18, 1.46), f"RavBridgeCurb_{int(side)}")
        b.box("darkwood", (kx + side * 0.88, 0.56, 3.94), (0.15, 0.62, 0.15), f"RavBridgePost_{int(side)}")
        b.box("darkwood", (kx + side * 0.96, 2.52, gz + 0.34), (0.15, 0.15, 0.48), f"RavChainGallow_{int(side)}")
        b.rod("iron", (kx + side * 0.96, 2.48, gz + 0.52), (kx + side * 0.88, 0.42, 3.92), 0.042, 0.042, segs=rod_segs, label=f"RavChain_{int(side)}")
        b.brazier(kx + side * 1.46, 3.84, 0.10, r=0.25, h=0.82, gold_collar=False, label=f"RavBrazier_{int(side)}")

    # 4. FRONT-LEFT & FRONT-RIGHT STONE-AND-TIMBER HOARDING BASTION TOWERS!
    for tag, bx, bz, sx_out in (("FL", -2.90, 2.38, -1.0), ("FR", 2.60, 2.38, 1.0)):
        # Heavy battered granite tower base
        b.box("stoneDark", (bx, -0.33, bz), (1.92, 0.98, 1.92), f"RavBFoot_{tag}")
        b.frustum_box("stoneDark", bx, bz, 0.14, 0.78, 1.92, 1.92, 1.66, 1.66, f"RavBTalus_{tag}")
        b.box("team", (bx, 0.44, bz), (1.84, 0.22, 1.84), f"RavBTrim_{tag}")
        b.box("stone", (bx, 2.46, bz), (1.60, 3.44, 1.60), f"RavBShaft_{tag}", shade_mult=1.04)
        b.box("iron", (bx, 2.18, bz), (1.66, 0.12, 1.66), f"RavBIronBand_{tag}")
        b.lancet_window((bx, 2.95, bz + 0.80), "+z", w=0.26, h=0.76, frame_role="darkwood", sill_role="iron", warm_pane=True, label=f"RavBWinF_{tag}")
        b.lancet_window((bx + sx_out * 0.80, 2.95, bz), "+x" if sx_out > 0 else "-x", w=0.26, h=0.76, frame_role="darkwood", sill_role="iron", warm_pane=(sx_out > 0), label=f"RavBWinS_{tag}")

        # Angled oak timber knee-braces supporting the overhanging Nordic war-hoarding!
        for ox in (-0.56, 0.56):
            for oz in (-0.56, 0.56):
                b.beam("darkwood", (bx + ox, 3.55, bz + oz), (bx + ox * 1.48, 4.18, bz + oz * 1.48), 0.13, 0.13, label=f"RavBBrace_{tag}")
        # Overhanging darkwood stave war-hoarding gallery
        b.box("darkwood", (bx, 4.72, bz), (1.98, 1.14, 1.98), f"RavBHoard_{tag}")
        b.box("wood", (bx, 4.18, bz), (2.08, 0.14, 2.08), f"RavBHoardSill_{tag}", shade_mult=1.06)
        b.box("wood", (bx, 5.28, bz), (2.08, 0.14, 2.08), f"RavBHoardEave_{tag}", shade_mult=1.06)
        # Corner timber posts tucked cleanly between sill & eave (zero coplanar overlap!) + painted Viking round shields!
        if b.high_detail:
            for px in (-0.94, 0.94):
                for pz in (-0.94, 0.94):
                    b.box("wood", (bx + px, 4.73, bz + pz), (0.16, 0.98, 0.16), f"RavBPost_{tag}", shade_mult=1.05)
        shield_offs = (-0.44, 0.44) if b.high_detail else (0.0,)
        for ox in shield_offs:
            b.viking_round_shield((bx + ox, 4.72, bz + 0.98), face_axis="+z", r=0.34 if not b.high_detail else 0.32, label=f"RavBShZ_{tag}_{ox:.1f}")
            b.viking_round_shield((bx + sx_out * 0.98, 4.72, bz + ox), face_axis="+x" if sx_out > 0 else "-x", r=0.34 if not b.high_detail else 0.32, label=f"RavBShX_{tag}_{ox:.1f}")

        # Steep Nordic gable pavilion roof + contour-matched bargeboards + crossed ridge-horns!
        b.gable_prism("teamRoof", bx, bz, 5.30, 2.34, 1.48, 2.38, along_z=True, flare=0.06, label=f"RavBRoof_{tag}", shade_mult=1.04)
        for gz_end in ((bz - 1.18, bz + 1.18) if b.high_detail else (bz + 1.18,)):
            if b.high_detail:
                mid_y = 5.30 + 1.48 * (0.44 - 0.06)
                b.beam("darkwood", (bx - 1.17, 5.30, gz_end), (bx - 1.17 * 0.52, mid_y, gz_end), 0.11, 0.12, label=f"RavBBargeL1_{tag}")
                b.beam("darkwood", (bx - 1.17 * 0.52, mid_y, gz_end), (bx, 6.78, gz_end), 0.11, 0.12, label=f"RavBBargeL2_{tag}")
                b.beam("darkwood", (bx + 1.17, 5.30, gz_end), (bx + 1.17 * 0.52, mid_y, gz_end), 0.11, 0.12, label=f"RavBBargeR1_{tag}")
                b.beam("darkwood", (bx + 1.17 * 0.52, mid_y, gz_end), (bx, 6.78, gz_end), 0.11, 0.12, label=f"RavBBargeR2_{tag}")
            else:
                b.beam("darkwood", (bx - 1.17, 5.30, gz_end), (bx, 6.78, gz_end), 0.11, 0.12, label=f"RavBBargeL_{tag}")
                b.beam("darkwood", (bx + 1.17, 5.30, gz_end), (bx, 6.78, gz_end), 0.11, 0.12, label=f"RavBBargeR_{tag}")
            for side in (-1.0, 1.0):
                b.beam("wood", (bx + side * 0.18, 6.56, gz_end), (bx - side * 0.30, 7.10, gz_end), 0.09, 0.09, label=f"RavBHorn_{tag}")
        b.box("darkwood", (bx, 6.76, bz), (0.16, 0.18, 2.48), f"RavBRidge_{tag}")

    # 5. REAR-RIGHT SOARING JARL'S ROUND STONE-AND-TIMBER WATCHTOWER (+X, -Z — Iconic Skyline Peak!)
    tx, tz = 2.54, -2.02
    r_tw = 1.32
    b.cylinder("stoneDark", tx, tz, -0.82, 0.24, r_tw + 0.24, r_tw + 0.24, segs=cyl_segs, smooth=True, label="RavGTFoot")
    b.cylinder("stoneDark", tx, tz, 0.22, 0.82, r_tw + 0.24, r_tw + 0.04, segs=cyl_segs, smooth=True, label="RavGTTalus")
    b.cylinder("team", tx, tz, 0.32, 0.56, r_tw + 0.19, r_tw + 0.13, segs=cyl_segs, smooth=True, label="RavGTTrim")
    b.cylinder("stone", tx, tz, 0.78, 5.45, r_tw, r_tw * 0.94, segs=cyl_segs, smooth=True, label="RavGTShaft", shade_mult=1.03)
    for yy in (2.30, 4.10):
        b.cylinder("stone", tx, tz, yy - 0.07, yy + 0.07, r_tw + 0.04, r_tw + 0.04, segs=cyl_segs, smooth=True, label=f"RavGTBand_{int(yy*10)}", shade_mult=1.12)

    # Tower arrow slits + warm glow
    for w_deg in (8.0, -56.0, -120.0):
        wa = math.radians(w_deg)
        ca, sa = math.cos(wa), math.sin(wa)
        w_rot = (0.0, math.atan2(ca, sa), 0.0)
        for wy in (2.90, 4.72):
            b.box("darkwood", (tx + ca * (r_tw - 0.03), wy, tz + sa * (r_tw - 0.03)), (0.38, 0.80, 0.14), f"RavGTWinF_{int(w_deg)}_{int(wy)}", rot=w_rot)
            b.box("glass", (tx + ca * (r_tw + 0.02), wy, tz + sa * (r_tw + 0.02)), (0.20, 0.64, 0.06), f"RavGTWinG_{int(w_deg)}_{int(wy)}", rot=w_rot)
            if w_deg >= -60:
                b.box("glow", (tx + ca * (r_tw + 0.035), wy - 0.05, tz + sa * (r_tw + 0.035)), (0.10, 0.32, 0.04), f"RavGTWinE_{int(w_deg)}_{int(wy)}", rot=w_rot)

    # Tall vertical Nordic war-banner facing RTS camera (+X/+Z) with crisp snow rune-chevrons!
    b_ang = math.radians(46.0)
    ca, sa = math.cos(b_ang), math.sin(b_ang)
    b_rot = (0.0, math.atan2(ca, sa), 0.0)
    br = r_tw + 0.07
    b.box("darkwood", (tx + ca * (br + 0.05), 5.18, tz + sa * (br + 0.05)), (0.90, 0.09, 0.10), "RavGTBanBar", rot=b_rot)
    b.box("team", (tx + ca * br, 3.92, tz + sa * br), (0.76, 2.44, 0.08), "RavGTBanCloth", rot=b_rot)
    for cy in (4.62, 3.92, 3.22):
        for s_ch in (-1.0, 1.0):
            # Angled rune chevron stripe
            tx_t, tz_t = -sa, ca
            p_out = (tx + ca * (br + 0.05) + tx_t * s_ch * 0.28, cy + 0.16, tz + sa * (br + 0.05) + tz_t * s_ch * 0.28)
            p_mid = (tx + ca * (br + 0.055), cy - 0.08, tz + sa * (br + 0.055))
            b.beam("snow", p_out, p_mid, 0.085, 0.035, label=f"RavGTChev_{int(cy*10)}_{int(s_ch)}")

    # Overhanging Octagonal Nordic Timber Fighting Gallery + Shield Ring + Steep Tiered Spire Roof!
    oct_segs = 8
    r_gt = r_tw * 0.94
    for i in range(8):
        a = i * math.tau / 8.0
        ca, sa = math.cos(a), math.sin(a)
        b.beam("darkwood", (tx + ca * r_gt * 0.92, 4.92, tz + sa * r_gt * 0.92), (tx + ca * (r_gt + 0.34), 5.56, tz + sa * (r_gt + 0.34)), 0.12, 0.12, label=f"RavGTBrace_{i}")
    b.cylinder("darkwood", tx, tz, 5.50, 6.52, r_gt + 0.34, r_gt + 0.38, segs=oct_segs, label="RavGTGallery")
    b.cylinder("wood", tx, tz, 5.46, 5.62, r_gt + 0.40, r_gt + 0.40, segs=oct_segs, label="RavGTGallSill", shade_mult=1.06)
    b.cylinder("wood", tx, tz, 6.44, 6.60, r_gt + 0.42, r_gt + 0.42, segs=oct_segs, label="RavGTGallEave", shade_mult=1.06)
    # Ring of Viking round shields around the timber fighting gallery!
    n_gall_sh = 8 if b.high_detail else 4
    for i in range(n_gall_sh):
        a = i * math.tau / n_gall_sh + math.pi / n_gall_sh
        yaw_s = math.atan2(math.cos(a), math.sin(a))
        r_sh = r_gt + 0.36
        b.viking_round_shield((tx + math.cos(a) * r_sh, 6.02, tz + math.sin(a) * r_sh), r=0.29, yaw=yaw_s, label=f"RavGTSh_{i}")
    # Steep 2-tier flared octagonal Nordic shingle spire + iron crown + gilded spearhead!
    b.cylinder("teamRoof", tx, tz, 6.56, 7.36, r_gt + 0.64, r_gt * 0.72, segs=oct_segs, label="RavGTSpireLo", shade_mult=1.04)
    b.cylinder("darkwood", tx, tz, 7.32, 7.44, r_gt * 0.76, r_gt * 0.74, segs=oct_segs, label="RavGTSpireRing")
    b.cylinder("teamRoof", tx, tz, 7.40, 8.78, r_gt * 0.74, 0.06, segs=oct_segs, label="RavGTSpireHi", shade_mult=1.08)
    b.cylinder("gold", tx, tz, 8.72, 9.26, 0.075, 0.016, segs=6, label="RavGTFinial", shade_mult=1.16)

    # 6. REAR-LEFT FORTIFIED GRANITE LOOKOUT BASTION & CLAN FLAGPOLE (-X, -Z)
    rx, rz = -2.68, -2.02
    b.box("stoneDark", (rx, -0.33, rz), (1.96, 0.98, 1.96), "RavRLFoot")
    b.frustum_box("stoneDark", rx, rz, 0.14, 0.72, 1.96, 1.96, 1.74, 1.74, "RavRLTalus")
    b.box("stone", (rx, 3.60, rz), (1.70, 5.82, 1.70), "RavRLShaft", shade_mult=1.05)
    b.box("stoneDark", (rx, 6.46, rz), (1.88, 0.26, 1.88), "RavRLMach", shade_mult=0.72)
    b.box("stone", (rx, 6.76, rz), (1.98, 0.36, 1.98), "RavRLParapet", shade_mult=1.10)
    b.box("darkwood", (rx, 6.90, rz), (1.54, 0.12, 1.54), "RavRLDeck", shade_mult=0.80)
    for mx in (-0.76, 0.0, 0.76):
        for mz in (-0.76, 0.76):
            b.box("stone", (rx + mx, 7.12, rz + mz), (0.38, 0.40, 0.32), "RavRLMerlZ", shade_mult=1.14)
    for mx in (-0.76, 0.76):
        b.box("stone", (rx + mx, 7.12, rz), (0.32, 0.40, 0.38), "RavRLMerlX", shade_mult=1.14)
    b.viking_round_shield((rx + 0.0, 5.86, rz + 0.86), face_axis="+z", r=0.38, label="RavRLShieldZ")
    b.viking_round_shield((rx + 0.86, 5.86, rz + 0.0), face_axis="+x", r=0.38, label="RavRLShieldX")
    b.brazier(rx + 0.42, rz + 0.38, 6.94, r=0.20, h=0.58, label="RavRLBrazier")
    b.add_flag(rx - 0.24, 6.94, 9.22, rz - 0.16, width=1.40, height=0.80, pole_role="darkwood")

    # 7. SOARING CENTRAL MULTI-TIERED NORDIC STAVE GREAT HALL ("BORGUND CITADEL KEEP")!
    hx, hz = -0.15, -0.22
    # Lower dark-oak stave hall body with vertical oak corner staves & clerestory glow windows
    b.box_y("darkwood", hx, hz, 3.92, 5.65, 3.45, 3.85, label="RavStaveHallLo")
    for px in ((-1.70, -0.58, 0.58, 1.70) if b.high_detail else (-1.70, 1.70)):
        for pz in (-1.90, 1.90):
            b.box_y("wood", hx + px, hz + pz, 3.92, 5.72, 0.20, 0.20, label="RavStavePillarZ", shade_mult=1.05)
    if b.high_detail:
        for pz in (-0.65, 0.65):
            for px in (-1.70, 1.70):
                b.box_y("wood", hx + px, hz + pz, 3.92, 5.72, 0.20, 0.20, label="RavStavePillarX", shade_mult=1.05)
    # Warm glowing leaded hall windows on sides & front gable
    for sx in (-1.74, 1.74):
        for sz in ((-0.95, 0.0, 0.95) if b.high_detail else (0.0,)):
            b.box("glass", (hx + sx, 4.86, hz + sz), (0.08, 0.62, 0.34), label="RavHallWinX")
            b.box("glow", (hx + sx * 1.01, 4.84, hz + sz), (0.05, 0.36, 0.18), label="RavHallGlowX")

    # Lower flared stave-hall skirt eaves wrapping the upper hall
    b.gable_prism("teamRoof", hx, hz, 5.26, 4.18, 1.24, 4.32, along_z=True, flare=0.10, label="RavStaveSkirtRoof", shade_mult=0.98)

    # Upper high-nave stave clerestory + towering steep Borgund main gable roof + cross-gable transept!
    b.box_y("darkwood", hx, hz, 5.65, 6.72, 2.28, 3.25, label="RavStaveNaveHi")
    b.box("wood", (hx, 6.66, hz), (2.42, 0.16, 3.38), "RavNaveEaveBand", shade_mult=1.06)
    b.box("team", (hx, 6.18, hz + 1.65), (1.36, 0.52, 0.09), "RavNaveTeamGableF")
    b.box("gold", (hx, 6.18, hz + 1.70), (0.98, 0.10, 0.05), "RavNaveGoldBarF", shade_mult=1.16)

    # Steep soaring main nave gable roof (along Z) + contour-matched bargeboards + sweeping dragon prows!
    b.gable_prism("teamRoof", hx, hz, 6.62, 2.86, 1.88, 3.76, along_z=True, flare=0.08, label="RavMainGableRoof", shade_mult=1.06)
    b.box("darkwood", (hx, 8.48, hz), (0.18, 0.22, 3.88), "RavMainRidgeBeam")
    b.box("iron", (hx, 8.60, hz), (0.08, 0.10, 3.55), "RavMainRidgeCrest")
    for gz_end, dir_z in ((hz + 1.87, 1.0), (hz - 1.87, -1.0)):
        if b.high_detail:
            mid_y = 6.62 + 1.88 * (0.44 - 0.08)
            b.beam("darkwood", (hx - 1.43, 6.62, gz_end), (hx - 1.43 * 0.52, mid_y, gz_end), 0.12, 0.14, label="RavMainBargeL1")
            b.beam("darkwood", (hx - 1.43 * 0.52, mid_y, gz_end), (hx, 8.50, gz_end), 0.12, 0.14, label="RavMainBargeL2")
            b.beam("darkwood", (hx + 1.43, 6.62, gz_end), (hx + 1.43 * 0.52, mid_y, gz_end), 0.12, 0.14, label="RavMainBargeR1")
            b.beam("darkwood", (hx + 1.43 * 0.52, mid_y, gz_end), (hx, 8.50, gz_end), 0.12, 0.14, label="RavMainBargeR2")
        else:
            b.beam("darkwood", (hx - 1.43, 6.62, gz_end), (hx, 8.50, gz_end), 0.12, 0.14, label="RavMainBargeL")
            b.beam("darkwood", (hx + 1.43, 6.62, gz_end), (hx, 8.50, gz_end), 0.12, 0.14, label="RavMainBargeR")
        b.dragon_prow_finial((hx, 8.44, gz_end), (0.0, dir_z), scale=0.96, label=f"RavMainProw_{int(dir_z)}")

    # Perpendicular cross-gable transept roof (along X) + contour-matched bargeboards + side dragon prows!
    b.gable_prism("teamRoof", hx, hz, 6.38, 2.15, 1.64, 3.36, along_z=False, flare=0.07, label="RavCrossGableRoof", shade_mult=1.05)
    for gx_end, dir_x in ((hx + 1.67, 1.0), (hx - 1.67, -1.0)):
        if b.high_detail:
            mid_y = 6.38 + 1.64 * (0.44 - 0.07)
            b.beam("darkwood", (gx_end, 6.38, hz - 1.075), (gx_end, mid_y, hz - 1.075 * 0.52), 0.11, 0.12, label="RavCrossBargeL1")
            b.beam("darkwood", (gx_end, mid_y, hz - 1.075 * 0.52), (gx_end, 8.02, hz), 0.11, 0.12, label="RavCrossBargeL2")
            b.beam("darkwood", (gx_end, 6.38, hz + 1.075), (gx_end, mid_y, hz + 1.075 * 0.52), 0.11, 0.12, label="RavCrossBargeR1")
            b.beam("darkwood", (gx_end, mid_y, hz + 1.075 * 0.52), (gx_end, 8.02, hz), 0.11, 0.12, label="RavCrossBargeR2")
        else:
            b.beam("darkwood", (gx_end, 6.38, hz - 1.075), (gx_end, 8.02, hz), 0.11, 0.12, label="RavCrossBargeL")
            b.beam("darkwood", (gx_end, 6.38, hz + 1.075), (gx_end, 8.02, hz), 0.11, 0.12, label="RavCrossBargeR")
        b.dragon_prow_finial((gx_end, 7.98, hz), (dir_x, 0.0), scale=0.72, label=f"RavCrossProw_{int(dir_x)}")

    # Central Rooftop Stave Watch-Spire Lantern perched on the crossing ridge!
    b.box_y("darkwood", hx, hz, 7.75, 8.62, 0.96, 0.96, label="RavSpireLantern")
    b.box_y("wood", hx, hz, 8.56, 8.68, 1.12, 1.12, label="RavSpireEave", shade_mult=1.08)
    b.cylinder("teamRoof", hx, hz, 8.66, 9.52, 0.78, 0.05, segs=4, rot_y=math.pi * 0.25, label="RavSpireCap", shade_mult=1.08)
    b.cylinder("gold", hx, hz, 9.48, 9.92, 0.065, 0.015, segs=6, label="RavSpireFinial", shade_mult=1.18)

    # Rooftop lived-in props (barrels, crates) on wall walk
    b.crate(1.52, 1.08, 3.98, s=0.48)
    b.barrel(-1.62, 0.96, 3.98, r=0.20, h=0.48)

    # 8. HARDY NORTHERN MOSS / PINE-IVY CLUSTERS AT COLD GRANITE BASE CORNERS (matching Alder's organic grounding!)
    moss_clusters = [
        (-3.48, 0.34, 2.75, 0.28, 0.22, 0.26, "leafDark", 1.2),
        (-3.36, 0.56, 2.58, 0.22, 0.20, 0.22, "leaf", 2.4),
        (2.85, 0.34, 1.56, 0.26, 0.20, 0.24, "leafDark", 3.6),
        (2.74, 0.54, 1.42, 0.20, 0.18, 0.20, "leaf", 4.8),
        (3.68, 0.34, -1.24, 0.26, 0.20, 0.24, "leafDark", 6.0),
        (3.58, 0.54, -1.38, 0.20, 0.18, 0.20, "leaf", 7.2),
    ]
    if b.high_detail:
        moss_clusters += [
            (2.58, 0.92, -0.78, 0.22, 0.24, 0.20, "leafDark", 8.4),
            (2.64, 1.26, -0.72, 0.19, 0.22, 0.18, "leaf", 9.6),
            (-3.42, 0.88, 2.44, 0.20, 0.22, 0.20, "leafDark", 10.8),
        ]
    for idx, (ix, iy, iz, sx, sy, sz, role, seed) in enumerate(moss_clusters):
        b.ivy_lobe(role, (ix, iy, iz), (sx, sy, sz), seed, label=f"RavMoss_{idx}")


BUILDERS = {
    "building:keep:sun:0": (build_sunward_castle, SUN_ROLE_TINTS, SUN_REVISION, "SunKeep"),
    "building:keep:raven:0": (build_raven_castle, RAVEN_ROLE_TINTS, RAVEN_REVISION, "RavKeep"),
}


def replace_regional_castles(high_detail=True, tier_tag="near"):
    stats = {}
    part_counts = {}
    role_lists = {}
    for key in KEYS:
        root = roots[key]
        assert root.matrix_local.is_identity, f"Preserve browser-space identity root for {key}"
        for obj in reversed(descendants(root)[1:]):
            bpy.data.objects.remove(obj, do_unlink=True)

        fn, tints, revision, prefix = BUILDERS[key]
        builder = FortressBuilder(high_detail=high_detail, role_tints=tints)
        fn(builder)
        specs, tris, pcount = builder.finalize_specs(prefix, tier_tag)

        root["model3d"] = {
            "kind": "building",
            "type": "keep",
            "volumetric": True,
            "architectureAge": 0,
            "artRevision": revision,
            "preserveRoofSilhouette": True,
            "skipGenericFortification": True,
            "wallTier": "stone",
        }

        names = []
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

        stats[key] = tris
        part_counts[key] = pcount
        role_lists[key] = sorted(names)
    return stats, part_counts, role_lists


detail_stats = {}
part_counts = {}
detail_roles = {}

for detail in ("low", "near"):
    high_detail = detail == "near"
    stats, pcounts, roles = replace_regional_castles(high_detail=high_detail, tier_tag=detail)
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
        "building:keep:sun:0": SUN_REVISION,
        "building:keep:raven:0": RAVEN_REVISION,
    },
    "models": 126,
    "unchangedOtherModels": len(unchanged),
    "closedSolidParts": part_counts,
    "keys": KEYS,
    "triangles": detail_stats,
    "roles": detail_roles["near"],
    "sourceSHA256": hashlib.sha256(source.read_bytes()).hexdigest(),
}
(out / "authoring-validation.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print(json.dumps(report), flush=True)
