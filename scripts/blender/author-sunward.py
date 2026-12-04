"""Author authentic Age of Empires II:DE / IV-inspired Sunward Sultanate architecture in Blender 4.5 LTS.

Replaces the 16 legacy sphere-domed Sunward Sultanate buildings in the 126-model
catalogue while keeping all 110 other models (including `building:keep:sun:0`,
`farm:sun:0`, `wall:sun:0`, `gate:sun:0`, and every Alder/Raven/unit/tree/resource)
byte-exact unchanged.

Architectural language:
  - Everyday & military structures (house, barracks, range, stable, workshop,
    blacksmith, market, mill, dock, tower): flat recessed desert sandstone
    terraces with stepped merlon parapets, terracotta ablaq trim bands,
    projecting cedar roof vigas, carved-wood mashrabiya bay windows, desert
    windcatchers (badgirs), pointed horseshoe/ogee archways, and striped woven
    team+canvas shade canopies (ZERO spheres/balls on roofs!).
  - Monumental & sacred structures (towncenter 0..3, monastery, wonder):
    authentic pointed Islamic ribbed ogee domes seated on windowed octagonal/
    12-sided stone drums with slender gilded bronze alem crescent finials,
    flanked by slender octagonal sandstone minarets with corbeled balconies and
    pointed pishtaq porticos.

Preserves every runtime gameplay contract:
  - `building:mill:sun:0` preserves its existing `windmill` rotor and 3
    `windmillMount` meshes with generous blade clearance (`z <= 1.82`).
  - `building:dock:sun:0` preserves its existing `dockPier` rotating jetty.
  - All animated `flag` pennants remain separate `flag=True` cloth meshes.
  - All authored parts are strictly closed-manifold with 16-ray BVH Vertex AO.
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
parser.add_argument("--out", default=str(project / ".tools/art-candidate/sunward/raw"))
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
    "building:house:sun:0",
    "building:barracks:sun:0",
    "building:range:sun:0",
    "building:stable:sun:0",
    "building:workshop:sun:0",
    "building:blacksmith:sun:0",
    "building:market:sun:0",
    "building:monastery:sun:0",
    "building:mill:sun:0",
    "building:dock:sun:0",
    "building:tower:sun:0",
    "building:wonder:sun:0",
    "building:towncenter:sun:0",
    "building:towncenter:sun:1",
    "building:towncenter:sun:2",
    "building:towncenter:sun:3",
]
SUNWARD_REVISION = "aoe-sultanate-v1"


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
    "grain", "fruit", "straw", "horse", "mane", "leather", "hair",
)
for req in REQUIRED_MATS:
    assert req in materials, f"Missing required Blender material role: {req}"


def pt(p):
    """Browser (x, y, z) [Y-up, +Z-forward] -> Blender (x, -z, y) [Z-up, -Y-forward]."""
    return Vector((p[0], -p[2], p[1]))


# Warm sunlit desert Sultanate vertex tints (keeps sandstone cream, terracotta rich, gold luminous).
ROLE_TINTS = {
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
    "iron": (0.82, 0.84, 0.88),
    "steel": (0.95, 0.97, 1.00),
    "glass": (0.92, 0.96, 1.00),
    "glow": (1.00, 0.96, 0.86),
    "grain": (1.00, 0.96, 0.80),
    "fruit": (1.00, 0.92, 0.88),
    "straw": (1.00, 0.95, 0.78),
    "horse": (0.96, 0.88, 0.78),
    "mane": (0.85, 0.80, 0.74),
    "leather": (0.92, 0.84, 0.74),
    "hair": (0.85, 0.80, 0.74),
}


class SultanateBuilder:
    """Closed-manifold, low-poly-efficient architectural builder for Sunward Sultanate buildings."""

    def __init__(self, high_detail=True):
        self.high_detail = high_detail
        self.buckets = {}  # role -> (bmesh, uv_layer, shade_layer)
        self.flags = []  # list of (origin_browser_xyz, bmesh, uv_layer, shade_layer)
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
                if cyl_center is not None and az < 0.75:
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
    # Basic Manifold Primitives (Browser coords: X right, Y up, +Z front)
    # ------------------------------------------------------------------
    def box(self, role, center, size, label="Box", rot_y=0.0, rot_x=0.0, rot_z=0.0, shade_mult=1.0):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        sx, sy, sz = size
        scale_mat = Matrix.Diagonal((sx, sz, sy, 1.0))
        rot_mat = (
            Matrix.Rotation(rot_y, 4, "Z")
            @ Matrix.Rotation(-rot_z, 4, "Y")
            @ Matrix.Rotation(rot_x, 4, "X")
        )
        xform = Matrix.Translation(pt(center)) @ rot_mat @ scale_mat
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        self._commit(bm, role, label, shade_mult=shade_mult)

    def box_y(self, role, cx, cz, y0, y1, sx, sz, rot_y=0.0, label="BoxY", shade_mult=1.0):
        self.box(role, (cx, (y0 + y1) * 0.5, cz), (sx, y1 - y0, sz), label=label, rot_y=rot_y, shade_mult=shade_mult)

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

    def rod(self, role, a, b, r0, r1=None, segs=6, label="Rod", shade_mult=1.0):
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
        self._commit(bm, role, label, shade_mult=shade_mult)

    def pitched_slab(self, role, cx, cz, y_front, y_back, sx, sz, thick=0.09, label="Slab", shade_mult=1.0):
        """Gently sloped closed awning slab (front = +z, back = -z)."""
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

    # ------------------------------------------------------------------
    # Signature AoE2 / AoE4 Middle Eastern / Sultanate Architectural Parts
    # ------------------------------------------------------------------
    def pointed_arch_portal(self, cx, cz, y0, width, height, depth=0.34, face="+z",
                            frame_role="stone", trim_role="brick", inner_role="darkwood",
                            pishtaq=False, label="Portal"):
        """Authentic Middle Eastern pointed Islamic arch portal (optionally tall pishtaq frame)."""
        hw = width * 0.5
        pier_w = max(0.18, width * 0.22)
        inner_w = max(0.24, width - pier_w * 2.0)
        arch_spring = y0 + height * 0.58
        arch_peak = y0 + height * 0.90
        frame_top = y0 + height * (1.16 if pishtaq else 1.04)

        def to_world(u, y, w):
            if face == "+z":
                return (cx + u, y, cz + w)
            if face == "-z":
                return (cx - u, y, cz - w)
            if face == "+x":
                return (cx + w, y, cz - u)
            return (cx - w, y, cz + u)

        def aligned_box(role, u, y_lo, y_hi, su, sw, sub, sm=1.0):
            p = to_world(u, (y_lo + y_hi) * 0.5, sw * 0.0)
            # Offset outward along face normal by depth*0.35 for relief
            out_off = depth * 0.28
            p = to_world(u, (y_lo + y_hi) * 0.5, out_off)
            sz_pair = (su, y_hi - y_lo, sw) if face in ("+z", "-z") else (sw, y_hi - y_lo, su)
            self.box(role, p, sz_pair, label=f"{label}_{sub}", shade_mult=sm)

        # Left & right arch jamb piers
        for s in (-1.0, 1.0):
            aligned_box(frame_role, s * (hw - pier_w * 0.5), y0, frame_top, pier_w, depth, "Pier", sm=1.06)
        # Upper rectangular pishtaq spandrel header
        aligned_box(frame_role, 0.0, arch_peak - 0.05, frame_top, width + 0.06, depth, "Header", sm=1.08)
        # Terracotta ablaq cornice molding & side framing strips
        aligned_box(trim_role, 0.0, frame_top - 0.02, frame_top + 0.14, width + 0.18, depth + 0.08, "Cornice", sm=1.05)
        if pishtaq:
            # Stepped decorative pishtaq battlements on top
            for off in (-0.36, 0.0, 0.36):
                aligned_box(frame_role, off * width, frame_top + 0.12, frame_top + 0.38, width * 0.20, depth * 0.82, "Crest", sm=1.10)
            aligned_box("team", 0.0, arch_peak + 0.04, frame_top - 0.10, inner_w * 0.92, depth + 0.04, "TilePanel", sm=1.02)

        # Sculpted pointed-arch voussoir haunches (two angled corbel spandrels forming a crisp pointed Islamic arch!)
        spandrel_bm = bmesh.new()
        d0, d1 = -depth * 0.22, depth * 0.78
        iw = inner_w * 0.5
        mid_u = iw * 0.52
        mid_y = arch_spring + (arch_peak - arch_spring) * 0.58
        for s in (-1.0, 1.0):
            poly = [
                (s * iw, arch_spring),
                (s * iw, arch_peak),
                (0.0, arch_peak),
                (s * mid_u, mid_y),
            ]
            if s < 0:
                poly = list(reversed(poly))
            front = [spandrel_bm.verts.new(pt(to_world(u, y, d1))) for u, y in poly]
            back = [spandrel_bm.verts.new(pt(to_world(u, y, d0))) for u, y in poly]
            spandrel_bm.faces.new(front)
            spandrel_bm.faces.new(list(reversed(back)))
            for i in range(4):
                j = (i + 1) % 4
                spandrel_bm.faces.new((front[i], back[i], back[j], front[j]))
        self._commit(spandrel_bm, trim_role, f"{label}_ArchSpandrel", shade_mult=1.02)

        # Recessed dark wooden double-door / shadowed iwan alcove inside the arch
        door_pos = to_world(0.0, (y0 + arch_peak) * 0.5, 0.04)
        door_sz = (inner_w + 0.04, arch_peak - y0, 0.14) if face in ("+z", "-z") else (0.14, arch_peak - y0, inner_w + 0.04)
        self.box(inner_role, door_pos, door_sz, label=f"{label}_Door", shade_mult=0.84)

    def crenelated_parapet(self, cx, cz, y_eave, sx, sz, wall_h=0.38, merlon_h=0.34,
                           vigas=True, role="stone", trim_role="brick", team_band=True, label="Parapet"):
        """Iconic AoE2 Middle Eastern flat terraced desert roof with stepped merlons, corner piers & cedar vigas."""
        hx, hz = sx * 0.5, sz * 0.5
        # Recessed flat sandstone terrace roof slab + cornice overhang
        self.box_y(trim_role, cx, cz, y_eave - 0.16, y_eave + 0.02, sx + 0.22, sz + 0.22, label=f"{label}_Cornice", shade_mult=1.04)
        self.box_y("stoneDark", cx, cz, y_eave - 0.02, y_eave + 0.10, sx - 0.16, sz - 0.16, label=f"{label}_Deck", shade_mult=0.88)
        if team_band:
            self.box_y("team", cx, cz, y_eave - 0.36, y_eave - 0.18, sx + 0.12, sz + 0.12, label=f"{label}_TeamFrieze")

        # Continuous low perimeter parapet walls
        pt_t = 0.24
        y_p1 = y_eave + wall_h
        for s in (-1.0, 1.0):
            self.box_y(role, cx, cz + s * (hz - pt_t * 0.5), y_eave, y_p1, sx, pt_t, label=f"{label}_WallZ", shade_mult=1.06)
            self.box_y(role, cx + s * (hx - pt_t * 0.5), cz, y_eave, y_p1, pt_t, max(0.2, sz - pt_t * 2.0), label=f"{label}_WallX", shade_mult=1.06)

        # Corner desert parapet piers (slightly taller stepped finials)
        pier_s = 0.42
        for sx_s in (-1.0, 1.0):
            for sz_s in (-1.0, 1.0):
                px = cx + sx_s * (hx - pier_s * 0.38)
                pz = cz + sz_s * (hz - pier_s * 0.38)
                self.box_y(role, px, pz, y_eave, y_p1 + merlon_h * 1.18, pier_s, pier_s, label=f"{label}_CornerPier", shade_mult=1.09)
                if self.high_detail:
                    self.box_y(trim_role, px, pz, y_p1 + merlon_h * 1.16, y_p1 + merlon_h * 1.38, pier_s * 0.68, pier_s * 0.68, label=f"{label}_CornerCap", shade_mult=1.08)

        # Authentic stepped Middle Eastern merlons (crenellations) along all 4 sides
        m_step = 0.92 if self.high_detail else 1.48
        n_x = max(2, int(round((sx - 0.8) / m_step)))
        n_z = max(2, int(round((sz - 0.8) / m_step)))
        for s in (-1.0, 1.0):
            for i in range(n_x):
                t = (i + 0.5) / n_x - 0.5
                mx = cx + t * (sx - 0.95)
                mz = cz + s * (hz - pt_t * 0.5)
                self.box_y(role, mx, mz, y_p1 - 0.02, y_p1 + merlon_h * (0.65 if self.high_detail else 0.85), 0.42, pt_t + 0.02, label=f"{label}_MerlonX", shade_mult=1.08)
                if self.high_detail:
                    self.box_y(role, mx, mz, y_p1 + merlon_h * 0.63, y_p1 + merlon_h, 0.24, pt_t, label=f"{label}_MerlonTipX", shade_mult=1.12)
            for i in range(n_z):
                t = (i + 0.5) / n_z - 0.5
                mx = cx + s * (hx - pt_t * 0.5)
                mz = cz + t * (sz - 0.95)
                self.box_y(role, mx, mz, y_p1 - 0.02, y_p1 + merlon_h * (0.65 if self.high_detail else 0.85), pt_t + 0.02, 0.42, label=f"{label}_MerlonZ", shade_mult=1.08)
                if self.high_detail:
                    self.box_y(role, mx, mz, y_p1 + merlon_h * 0.63, y_p1 + merlon_h, pt_t, 0.24, label=f"{label}_MerlonTipZ", shade_mult=1.12)

        # Protruding warm cedar roof vigas (signature desert mudbrick/sandstone detail)
        if vigas and self.high_detail:
            n_v = max(3, min(6, int(round(sx / 0.95))))
            for i in range(n_v):
                u = (i / max(1, n_v - 1)) - 0.5
                vx = cx + u * (sx - 0.72)
                self.box("wood", (vx, y_eave - 0.14, cz), (0.12, 0.12, sz + 0.46), label=f"{label}_Viga")

    def striped_canopy(self, cx, cz, y_base, sx, sz, h=1.08, slope=0.22, label="Canopy"):
        """AoE2 Saracen striped woven team+canvas shade canopy on 4 slender cedar posts."""
        hx, hz = sx * 0.44, sz * 0.44
        post_segs = 5 if self.high_detail else 4
        for px in (-hx, hx):
            for pz in (-hz, hz):
                y_top = y_base + h + (-slope * 0.5 if pz > 0 else slope * 0.5)
                self.cylinder("wood", cx + px, cz + pz, y_base - 0.06, y_top, 0.075, 0.062, segs=post_segs, label=f"{label}_Post")
        y_f = y_base + h - slope * 0.5
        y_b = y_base + h + slope * 0.5
        # Woven cream canvas awning base + crisp team stripes + hanging front valance
        self.pitched_slab("canvas", cx, cz, y_f, y_b, sx + 0.24, sz + 0.24, thick=0.085, label=f"{label}_Cloth", shade_mult=1.02)
        for stripe_u in (-0.28, 0.28):
            self.pitched_slab("teamRoof", cx + stripe_u * sx, cz, y_f + 0.025, y_b + 0.025, sx * 0.21, sz + 0.22, thick=0.055, label=f"{label}_Stripe")
        self.box("team", (cx, y_f - 0.12, cz + sz * 0.5 + 0.10), (sx + 0.26, 0.22, 0.07), label=f"{label}_Valance")

    def mashrabiya(self, cx, y_mid, cz, face="+z", w=0.86, h=0.92, label="Mashrabiya"):
        """Iconic Middle Eastern projecting carved-wood lattice bay window."""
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

    def badgir(self, cx, cz, y_roof, w=1.05, d=0.85, h=1.35, label="Windcatcher"):
        """Authentic Persian/Arabian desert windcatcher (badgir) rooftop ventilation turret."""
        self.box_y("plaster", cx, cz, y_roof - 0.08, y_roof + h, w, d, label=f"{label}_Shaft", shade_mult=1.04)
        self.box_y("brick", cx, cz, y_roof + h - 0.14, y_roof + h + 0.06, w + 0.16, d + 0.16, label=f"{label}_Cap", shade_mult=1.05)
        self.box_y("stone", cx, cz, y_roof + h + 0.05, y_roof + h + 0.20, w + 0.22, d + 0.22, label=f"{label}_Lid", shade_mult=1.08)
        # Vertical recessed vent louvers on front face
        for off in (-0.28, 0.0, 0.28):
            self.box("darkwood", (cx + off * w, y_roof + h * 0.56, cz + d * 0.50), (0.12, h * 0.52, 0.08), label=f"{label}_Vent")

    def islamic_ogee_dome(self, dome_role, cx, cz, y_base, drum_r, drum_h, dome_r, dome_h,
                          drum_role="stone", trim_role="brick", finial_h=1.05,
                          windows=True, ribbed=True, label="OgeeDome"):
        """Authentic sculpted AoE2/AoE4 pointed Islamic ogee dome on a windowed octagonal/12-sided stone tambour + gilded crescent alem finial.

        Unlike a bald sphere/ball, this features:
          1. Stepped stone tambour (drum) with recessed arched clerestory windows and decorative cornice
          2. Graceful pointed Islamic ogee/onion spline silhouette (never a smooth hemisphere!)
          3. Subtle vertical architectural fluting/ribs so sunlight defines the cupola form
          4. Slender gilded bronze alem spire with tiny crescent finial at the apex
        """
        drum_segs = 12 if self.high_detail else 8
        dome_segs = 20 if self.high_detail else 10

        # 1. Stepped octagonal/12-sided stone tambour drum
        self.cylinder(drum_role, cx, cz, y_base - 0.08, y_base + 0.18, drum_r * 1.12, drum_r * 1.06, segs=drum_segs, label=f"{label}_DrumBase", shade_mult=1.04)
        self.cylinder(drum_role, cx, cz, y_base + 0.14, y_base + drum_h, drum_r, drum_r, segs=drum_segs, label=f"{label}_Drum", shade_mult=1.06)
        self.cylinder(trim_role, cx, cz, y_base + drum_h - 0.16, y_base + drum_h + 0.06, drum_r * 1.08, drum_r * 1.08, segs=drum_segs, label=f"{label}_DrumCornice", shade_mult=1.08)
        # Subtle decorative team tile frieze around drum collar
        if drum_h >= 0.65:
            self.cylinder("team", cx, cz, y_base + drum_h - 0.30, y_base + drum_h - 0.15, drum_r * 1.04, drum_r * 1.04, segs=drum_segs, label=f"{label}_DrumBand")
        # Clerestory arched windows around the drum
        if windows and drum_h >= 0.55:
            win_n = 8 if self.high_detail else 4
            win_y = y_base + drum_h * 0.44
            for i in range(win_n):
                a = i * math.tau / win_n + math.pi / win_n
                wx = cx + math.sin(a) * (drum_r + 0.02)
                wz = cz + math.cos(a) * (drum_r + 0.02)
                self.box("glass", (wx, win_y, wz), (0.24, drum_h * 0.42, 0.09), rot_y=a, label=f"{label}_Win")

        # 2. Pointed Islamic Ogee Dome Shell (closed manifold revolved spline with smooth silky shading & architectural ribbing)
        y_dome0 = y_base + drum_h + 0.02
        profile = [
            (0.00, 0.94),
            (0.10, 1.01),
            (0.20, 1.035),  # graceful Timurid/Mamluk swell just above drum collar
            (0.34, 0.99),
            (0.48, 0.87),
            (0.62, 0.69),   # distinct pointed ogee inward inflection
            (0.76, 0.46),
            (0.88, 0.22),
            (0.96, 0.07),
        ] if self.high_detail else [
            (0.00, 0.94),
            (0.18, 1.03),
            (0.42, 0.92),
            (0.66, 0.63),
            (0.86, 0.24),
        ]
        bm = bmesh.new()
        rings = []
        rib_amp = 0.028 if (ribbed and self.high_detail) else 0.0
        for u, rf in profile:
            yy = y_dome0 + u * dome_h
            ring = []
            for i in range(dome_segs):
                a = i * math.tau / dome_segs
                # Subtle radial melon/rib fluting with smooth normals (silky AAA specular sheen!)
                flute = 1.0 + rib_amp * (1.0 if i % 2 == 0 else -0.5) * math.sin(u * math.pi)
                rr = dome_r * rf * flute
                ring.append(bm.verts.new(pt((cx + math.sin(a) * rr, yy, cz + math.cos(a) * rr))))
            rings.append(ring)
        apex = bm.verts.new(pt((cx, y_dome0 + dome_h * 1.04, cz)))
        # Close bottom cap cleanly for strict manifold solid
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
        self._commit(bm, dome_role, f"{label}_Shell", smooth=True, cyl_center=(cx, cz), shade_mult=1.06)

        # 3. Slender gilded bronze alem spire & delicate crescent finial
        y_apex = y_dome0 + dome_h * 1.02
        if finial_h > 0.05:
            f_segs = 6 if self.high_detail else 5
            self.cylinder("gold", cx, cz, y_apex - 0.06, y_apex + finial_h, 0.065, 0.022, segs=f_segs, label=f"{label}_Spire", shade_mult=1.12)
            self.cylinder("gold", cx, cz, y_apex + finial_h * 0.14, y_apex + finial_h * 0.30, 0.14, 0.10, segs=f_segs, label=f"{label}_AlemLo", shade_mult=1.14)
            if self.high_detail:
                self.cylinder("gold", cx, cz, y_apex + finial_h * 0.42, y_apex + finial_h * 0.56, 0.11, 0.08, segs=8, label=f"{label}_AlemHi", shade_mult=1.14)
            # Stylized sculpted gilded crescent at the spire top
            cy_c = y_apex + finial_h * 0.86
            cr = max(0.14, finial_h * 0.19)
            if self.high_detail:
                self.rod("gold", (cx, cy_c - cr * 0.45, cz), (cx - cr * 0.82, cy_c + cr * 0.05, cz), 0.036, 0.028, segs=4, label=f"{label}_CresL1", shade_mult=1.15)
                self.rod("gold", (cx - cr * 0.82, cy_c + cr * 0.05, cz), (cx - cr * 0.48, cy_c + cr * 0.82, cz), 0.028, 0.014, segs=4, label=f"{label}_CresL2", shade_mult=1.15)
                self.rod("gold", (cx, cy_c - cr * 0.45, cz), (cx + cr * 0.82, cy_c + cr * 0.05, cz), 0.036, 0.028, segs=4, label=f"{label}_CresR1", shade_mult=1.15)
                self.rod("gold", (cx + cr * 0.82, cy_c + cr * 0.05, cz), (cx + cr * 0.48, cy_c + cr * 0.82, cz), 0.028, 0.014, segs=4, label=f"{label}_CresR2", shade_mult=1.15)
            else:
                self.rod("gold", (cx, cy_c - cr * 0.40, cz), (cx - cr * 0.72, cy_c + cr * 0.55, cz), 0.036, 0.018, segs=4, label=f"{label}_CresL", shade_mult=1.15)
                self.rod("gold", (cx, cy_c - cr * 0.40, cz), (cx + cr * 0.72, cy_c + cr * 0.55, cz), 0.036, 0.018, segs=4, label=f"{label}_CresR", shade_mult=1.15)

    def minaret(self, cx, cz, y0, shaft_h, r_base=0.68, cap_role="teamRoof", label="Minaret"):
        """Authentic slender octagonal Sultanate minaret with terracotta bands, corbeled shurfa balcony & pointed ogee cupola."""
        segs = 8
        # Heavy square plinth base transitioning to slender octagonal sandstone shaft
        self.box_y("stoneDark", cx, cz, y0, y0 + 0.95, r_base * 2.25, r_base * 2.25, label=f"{label}_Plinth")
        self.cylinder("stone", cx, cz, y0 + 0.85, y0 + shaft_h, r_base, r_base * 0.82, segs=segs, label=f"{label}_Shaft", shade_mult=1.05)
        # Terracotta ablaq stone rings along the minaret shaft
        for frac in (0.34, 0.66):
            yy = y0 + shaft_h * frac
            rr = r_base * (1.0 - 0.18 * frac) + 0.04
            self.cylinder("brick", cx, cz, yy - 0.12, yy + 0.12, rr, rr, segs=segs, label=f"{label}_Band", shade_mult=1.04)
        # Corbeled projecting octagonal shurfa balcony + parapet + team trim
        y_bal = y0 + shaft_h
        r_top = r_base * 0.82
        self.cylinder("brick", cx, cz, y_bal - 0.36, y_bal + 0.04, r_top * 0.98, r_top * 1.46, segs=segs, label=f"{label}_Corbel", shade_mult=1.06)
        self.cylinder("stone", cx, cz, y_bal, y_bal + 0.42, r_top * 1.48, r_top * 1.48, segs=segs, label=f"{label}_Balcony", shade_mult=1.08)
        self.cylinder("team", cx, cz, y_bal + 0.08, y_bal + 0.28, r_top * 1.52, r_top * 1.52, segs=segs, label=f"{label}_BalBand")
        # Upper lantern pavilion + graceful small pointed ogee cupola (proportionate, slender!)
        lan_h = max(0.75, r_base * 1.25)
        self.islamic_ogee_dome(
            cap_role, cx, cz, y_bal + 0.36,
            drum_r=r_top * 0.88, drum_h=lan_h * 0.65,
            dome_r=r_top * 0.92, dome_h=r_top * 1.45,
            finial_h=max(0.55, r_base * 0.95), windows=self.high_detail, ribbed=False, label=f"{label}_Cupola",
        )

    def add_flag(self, x, y_base, y_top, z, width=1.05, height=0.60, pole_role="darkwood"):
        """Pole + separate animated fluttering cloth mesh (`flag=True`)."""
        self.cylinder(pole_role, x, z, y_base, y_top + 0.12, 0.055, 0.042, segs=6, label="FlagPole")
        self.cylinder("gold", x, z, y_top + 0.10, y_top + 0.24, 0.085, 0.04, segs=6, label="FlagFinial")

        cols = 5 if self.high_detail else 3
        rows = 2
        thick = 0.032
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
                taper = 1.0 - 0.20 * u
                xf = u * width
                zf = (math.sin(u * math.tau * 1.1) * 0.11 * u + math.sin(v * math.pi) * 0.025) * width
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

    def barrel(self, cx, cz, y0, r=0.26, h=0.58):
        self.cylinder("wood", cx, cz, y0, y0 + h, r * 0.92, r * 0.92, segs=7, label="Barrel")
        self.cylinder("iron", cx, cz, y0 + h * 0.22, y0 + h * 0.31, r, r, segs=7, label="BarrelHoop1")
        self.cylinder("iron", cx, cz, y0 + h * 0.68, y0 + h * 0.77, r, r, segs=7, label="BarrelHoop2")

    def crate(self, cx, cz, y0, s=0.62):
        self.box_y("wood", cx, cz, y0, y0 + s, s, s, label="Crate")
        self.box("darkwood", (cx, y0 + s * 0.5, cz), (s + 0.04, s * 0.14, s + 0.04), label="CrateBand")

    def amphora(self, cx, cz, y0, r=0.17, h=0.46, role="brick"):
        self.cylinder(role, cx, cz, y0, y0 + h * 0.58, r * 0.65, r, segs=7, label="JarBody")
        self.cylinder(role, cx, cz, y0 + h * 0.56, y0 + h * 0.85, r, r * 0.52, segs=7, label="JarNeck")
        self.cylinder("team", cx, cz, y0 + h * 0.82, y0 + h, r * 0.68, r * 0.72, segs=7, label="JarRim")

    def archery_target(self, cx, cz, y0=0.0):
        self.rod("darkwood", (cx - 0.30, y0, cz - 0.12), (cx, y0 + 1.65, cz - 0.10), 0.055, segs=5, label="TargLegL")
        self.rod("darkwood", (cx + 0.30, y0, cz - 0.12), (cx, y0 + 1.65, cz - 0.10), 0.055, segs=5, label="TargLegR")
        self.rod("darkwood", (cx, y0, cz - 0.52), (cx, y0 + 1.42, cz - 0.10), 0.055, segs=5, label="TargLegB")
        self.box("straw", (cx, y0 + 1.15, cz), (0.90, 0.90, 0.16), label="TargStraw")
        self.box("team", (cx, y0 + 1.15, cz + 0.06), (0.58, 0.58, 0.09), label="TargRing")
        self.box("grain", (cx, y0 + 1.15, cz + 0.09), (0.30, 0.30, 0.07), label="TargCenter")

    def desert_horse(self, cx, cz, y0=0.0, coat="horse", mane="mane"):
        self.box(coat, (cx, y0 + 0.92, cz), (0.48, 0.46, 1.12), label="HorseBody")
        self.frustum_box(coat, cx, cz + 0.44, y0 + 1.00, y0 + 1.54, 0.34, 0.38, 0.24, 0.28, label="HorseNeck")
        self.box(coat, (cx, y0 + 1.46, cz + 0.64), (0.24, 0.24, 0.44), label="HorseHead")
        self.box(mane, (cx, y0 + 1.32, cz + 0.40), (0.10, 0.44, 0.34), label="HorseMane")
        self.box("team", (cx, y0 + 1.12, cz - 0.02), (0.54, 0.14, 0.52), label="HorseSaddle")
        for lx in (-0.15, 0.15):
            for lz in (-0.42, 0.36):
                self.box_y(coat, cx + lx, cz + lz, y0, y0 + 0.78, 0.12, 0.12, label="HorseLeg")
        self.box_y(mane, cx, cz - 0.62, y0 + 0.38, y0 + 1.00, 0.10, 0.12, label="HorseTail")

    def desert_shell(self, cx, cz, y0, w, d, h, vigas=True, team_band=True, label="Hall"):
        """Classic warm cream-sandstone Sunward Sultanate block with battered footing, terracotta trim & crenelated parapet."""
        self.frustum_box("stoneDark", cx, cz, -0.47, y0 + 0.36, w + 0.46, d + 0.46, w + 0.22, d + 0.22, label=f"{label}_Footing")
        self.frustum_box("plaster", cx, cz, y0 + 0.32, y0 + h, w + 0.08, d + 0.08, w - 0.08, d - 0.08, label=f"{label}_Wall", shade_mult=1.02)
        # Subtle terracotta ablaq mid-course band around exterior
        if h >= 2.2:
            self.box_y("brick", cx, cz, y0 + h * 0.46, y0 + h * 0.53, w + 0.08, d + 0.08, label=f"{label}_Ablaq", shade_mult=1.03)
        # Corner sandstone pilasters
        hx, hz = (w - 0.06) * 0.5, (d - 0.06) * 0.5
        for sx in (-1.0, 1.0):
            for sz in (-1.0, 1.0):
                self.box_y("stone", cx + sx * hx, cz + sz * hz, y0 + 0.28, y0 + h + 0.04, 0.36, 0.36, label=f"{label}_Pilaster", shade_mult=1.05)
        self.crenelated_parapet(cx, cz, y0 + h, w + 0.06, d + 0.06, wall_h=0.38, merlon_h=0.34, vigas=vigas, team_band=team_band, label=f"{label}_Parapet")

    def finalize_specs(self, key, tier_tag):
        specs = []
        all_verts = []
        all_polys = []

        # Collect static material buckets
        for role, (bm, _, shade_layer) in self.buckets.items():
            mesh = bpy.data.meshes.new(f"Sun_{key.replace(':', '_')}_{role}_{tier_tag}")
            bm.verts.index_update()
            vert_shades = [v[shade_layer] for v in bm.verts]
            bm.to_mesh(mesh)
            bm.free()
            mesh.materials.append(materials[role])
            mesh.update()
            base_idx = len(all_verts)
            for v in mesh.vertices:
                all_verts.append(v.co.copy())
            for poly in mesh.polygons:
                all_polys.append(tuple(base_idx + vi for vi in poly.vertices))
            tris = sum(len(p.vertices) - 2 for p in mesh.polygons)
            specs.append({
                "role": role, "is_flag": False, "mesh": mesh,
                "location": Vector((0.0, 0.0, 0.0)), "tris": tris, "vert_shades": vert_shades,
            })

        # Collect separate animated flags
        for idx, (orig, bm, _, shade_layer) in enumerate(self.flags):
            mesh = bpy.data.meshes.new(f"Sun_{key.replace(':', '_')}_flag{idx}_{tier_tag}")
            bm.verts.index_update()
            vert_shades = [v[shade_layer] for v in bm.verts]
            bm.to_mesh(mesh)
            bm.free()
            mesh.materials.append(materials["team"])
            mesh.update()
            offset = pt(orig)
            tris = sum(len(p.vertices) - 2 for p in mesh.polygons)
            specs.append({
                "role": "team", "is_flag": True, "mesh": mesh,
                "location": offset, "tris": tris, "vert_shades": vert_shades,
            })

        # 16-ray BVH hemisphere Vertex AO bake (matches author-castle.py studio calibration!)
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
            tr, tg, tb = ROLE_TINTS.get(role, (1.0, 1.0, 1.0))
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
                        hit, _, _, dist = bvh.ray_cast(wp + wn * 0.024, ray_dir, 1.55)
                        if hit is not None:
                            occluded += 1.0 - (dist / 1.55) * 0.45
                ao = 1.0 - 0.21 * (occluded / len(dirs))
                h_frac = min(1.0, max(0.0, (wp.z - z_min) / z_span))
                height_lift = 0.92 + 0.11 * math.pow(h_frac, 0.72)
                sm = vert_shades[v.index] if v.index < len(vert_shades) else 1.0
                if role in ("stone", "stoneDark", "plaster", "brick"):
                    course = 0.97 + 0.03 * math.sin(wp.z * 5.2 + (wp.x + wp.y) * 2.1)
                    sky_pop = 0.97 + 0.055 * max(0.0, wn.z)
                    shade = min(1.10, max(0.64, ao * height_lift * course * sky_pop * sm))
                else:
                    course = 0.985 + 0.015 * math.sin(wp.x * 4.0 + wp.y * 3.6 + wp.z * 4.2)
                    shade = min(1.06, max(0.75, ao * height_lift * course * sm))
                colors.data[v.index].color = (
                    min(1.0, max(0.0, tr * shade)),
                    min(1.0, max(0.0, tg * shade)),
                    min(1.0, max(0.0, tb * shade)),
                    1.0,
                )

        return specs, sum(s["tris"] for s in specs), self.part_count


# ==============================================================================
# Individual Sunward Sultanate Building Designs (AoE II:DE / AoE IV Inspired)
# ==============================================================================
def build_house(b: SultanateBuilder):
    """2-tier asymmetric terraced Saracen courtyard residence (ZERO sphere ball!)."""
    # Main 2-story sandstone block (left/back) + stepped lower terrace wing (right/front)
    b.desert_shell(-0.35, -0.25, 0.0, 3.25, 3.05, 3.15, vigas=True, team_band=True, label="Main")
    b.desert_shell(1.18, 0.45, 0.0, 1.85, 2.05, 2.05, vigas=True, team_band=False, label="Wing")
    # Shaded woven striped terrace canopy on upper roof + desert windcatcher (badgir)
    b.striped_canopy(-0.55, -0.35, 3.22, 2.25, 2.05, h=0.92, slope=0.18, label="RoofAwning")
    b.badgir(0.68, -1.10, 3.22, w=0.82, d=0.72, h=1.08, label="Badgir")
    # Front pointed horseshoe arch doorway + carved wooden mashrabiya bay window
    b.pointed_arch_portal(-0.35, 1.24, 0.24, 1.26, 1.92, depth=0.30, face="+z", label="Entry")
    b.mashrabiya(-0.35, 2.38, 1.26, face="+z", w=0.96, h=0.76, label="FrontBay")
    b.mashrabiya(-1.95, 2.05, -0.25, face="-x", w=0.88, h=0.74, label="SideBay")
    # Lived-in courtyard props
    b.box_y("stone", -0.35, 1.62, 0.0, 0.24, 1.48, 0.65, label="Steps")
    b.amphora(1.65, 1.68, 0.0, r=0.16, h=0.44)
    b.amphora(1.26, 1.75, 0.0, r=0.14, h=0.38)
    b.crate(-1.52, 1.56, 0.0, s=0.56)


def build_barracks(b: SultanateBuilder):
    """Fortified Sultanate garrison hall with pishtaq gatehouse, rooftop command awning & weapon racks (ZERO ball!)."""
    b.box_y("stoneDark", 0.0, 0.20, -0.47, 0.16, 6.80, 6.20, label="CompoundPad")
    b.desert_shell(0.0, -0.82, 0.0, 5.95, 3.65, 3.45, vigas=True, team_band=True, label="Hall")
    # Raised corner watch turrets with stepped crenellations
    for sx in (-2.68, 2.68):
        b.box_y("stone", sx, -2.35, 0.25, 4.45, 1.15, 1.15, label="RearPier", shade_mult=1.06)
        b.box_y("brick", sx, -2.35, 4.40, 4.65, 1.26, 1.26, label="RearPierCap")
        b.box_y("stone", sx, -2.35, 4.64, 4.98, 0.85, 0.85, label="RearPierCrest", shade_mult=1.10)
    # Grand projecting pointed pishtaq entrance gatehouse + rooftop striped shade loggia
    b.pointed_arch_portal(0.0, 1.02, 0.16, 2.10, 2.65, depth=0.58, face="+z", pishtaq=True, label="Gate")
    b.striped_canopy(0.0, -0.88, 3.52, 3.55, 2.15, h=1.05, slope=0.18, label="CmdCanopy")
    for sx in (-1.95, 1.95):
        b.mashrabiya(sx, 2.25, 1.00, face="+z", w=0.88, h=0.80, label="BarWin")
        # Front spear & round shield racks
        b.rod("wood", (sx - 0.65, 0.12, 2.38), (sx - 0.65, 1.95, 2.38), 0.075, segs=5)
        b.rod("wood", (sx + 0.65, 0.12, 2.38), (sx + 0.65, 1.95, 2.38), 0.075, segs=5)
        b.rod("wood", (sx - 0.72, 1.65, 2.38), (sx + 0.72, 1.65, 2.38), 0.055, segs=5)
        for sp in (-0.42, 0.0, 0.42):
            b.rod("wood", (sx + sp, 0.22, 2.44), (sx + sp, 2.48, 2.44), 0.028, segs=4)
            b.cylinder("steel", sx + sp, 2.44, 2.45, 2.75, 0.06, 0.01, segs=5)
        b.cylinder("team", sx, 2.15, 0.78, 1.38, 0.34, 0.34, segs=8, label="Shield")
    b.barrel(-2.85, 1.65, 0.14)
    b.crate(2.85, 1.65, 0.14, s=0.64)
    b.add_flag(2.68, 4.95, 6.45, -2.35, width=1.10, height=0.62)


def build_range(b: SultanateBuilder):
    """Desert archery hall with flat crenelated terrace, striped range awning & 3 archery targets (ZERO ball!)."""
    b.box_y("stoneDark", 0.0, 0.20, -0.47, 0.14, 6.20, 6.00, label="RangePad")
    b.desert_shell(0.0, -1.25, 0.0, 5.25, 2.75, 2.85, vigas=True, team_band=True, label="RangeHall")
    b.striped_canopy(0.0, -1.25, 2.92, 3.75, 1.85, h=0.96, slope=0.18, label="RangeAwning")
    b.pointed_arch_portal(0.0, 0.14, 0.14, 1.65, 2.15, depth=0.36, face="+z", label="RangeDoor")
    for sx in (-1.70, 1.70):
        b.mashrabiya(sx, 1.82, 0.14, face="+z", w=0.82, h=0.72, label="RangeWin")
    # Shaded timber shooting gallery overhang + 3 circular bullseye targets in front
    b.striped_canopy(0.0, 0.78, 0.14, 4.45, 1.25, h=2.05, slope=0.22, label="GalleryShade")
    for tx in (-1.90, 0.0, 1.90):
        b.archery_target(tx, 2.38, y0=0.14)
    b.crate(2.55, 1.15, 0.14, s=0.68)
    b.barrel(-2.55, 1.15, 0.14)


def build_stable(b: SultanateBuilder):
    """Saracen caravanserai horse stable with crenelated hall, shaded paddock stalls & desert steeds (ZERO ball!)."""
    b.box_y("stoneDark", 0.0, 0.15, -0.47, 0.14, 6.40, 6.10, label="StablePad")
    b.desert_shell(0.0, -1.28, 0.0, 5.60, 2.95, 3.05, vigas=True, team_band=True, label="StableHall")
    b.badgir(-1.75, -1.95, 3.12, w=0.95, d=0.80, h=1.18, label="StableBadgir")
    b.pointed_arch_portal(0.0, 0.20, 0.14, 1.85, 2.30, depth=0.36, face="+z", label="StableArch")
    # Open shaded caravanserai paddock awning + timber stall fences
    b.striped_canopy(0.0, 1.15, 0.14, 5.20, 1.95, h=2.25, slope=0.26, label="PaddockCanopy")
    for px in (-2.35, 0.0, 2.35):
        b.rod("wood", (px, 0.14, 2.20), (px, 1.38, 2.20), 0.08, segs=5)
        b.rod("wood", (px, 0.56, 0.25), (px, 0.56, 2.25), 0.055, segs=5)
        b.rod("wood", (px, 1.05, 0.25), (px, 1.05, 2.25), 0.055, segs=5)
    b.box_y("wood", 0.0, 2.58, 0.14, 0.68, 3.65, 0.68, label="FeedTrough")
    b.box_y("grain", 0.0, 2.58, 0.56, 0.78, 3.35, 0.48, label="TroughHay")
    b.desert_horse(-1.18, 1.15, y0=0.14, coat="horse", mane="mane")
    b.desert_horse(1.18, 1.15, y0=0.14, coat="canvas", mane="hair")


def build_workshop(b: SultanateBuilder):
    """Sultanate siege foundry with giant pointed arch, flat crenelated terrace, gantry derrick & wheels (ZERO ball!)."""
    b.box_y("stoneDark", 0.0, 0.10, -0.47, 0.16, 7.10, 6.80, label="WorkPad")
    b.desert_shell(0.0, -0.78, 0.0, 6.35, 4.15, 3.55, vigas=True, team_band=True, label="WorkHall")
    # Giant recessed pointed siege archway
    b.pointed_arch_portal(0.0, 1.34, 0.16, 3.15, 2.95, depth=0.52, face="+z", pishtaq=True, label="SiegeArch")
    # Rooftop desert windcatcher + timber work canopy
    b.striped_canopy(-1.25, -0.82, 3.62, 3.15, 2.45, h=1.05, slope=0.18, label="WorkAwning")
    b.badgir(1.95, -1.65, 3.62, w=1.10, d=0.95, h=1.35, label="WorkBadgir")
    # Front timber siege carriage frame, spoked wheels & overhead wooden crane derrick
    b.box_y("wood", 0.0, 2.55, 0.68, 0.96, 3.35, 1.35, label="SiegeFrame")
    for wx in (-1.92, 1.92):
        b.cylinder("darkwood", wx, 2.55, 0.14, 0.98, 0.52, 0.52, segs=10, label="WheelRim")
        b.cylinder("iron", wx, 2.55, 0.42, 0.70, 0.18, 0.18, segs=8, label="WheelHub")
    b.rod("wood", (0.0, 0.90, 2.55), (0.0, 3.45, 2.55), 0.10, segs=6, label="CraneMast")
    b.rod("wood", (0.0, 3.40, 2.55), (0.0, 3.85, 3.82), 0.075, segs=5, label="CraneBoom")
    b.rod("iron", (0.0, 3.80, 3.72), (0.0, 2.25, 3.72), 0.028, segs=4, label="CraneChain")
    b.crate(-2.65, 2.15, 0.16, s=0.76)
    b.barrel(2.65, 2.05, 0.16)


def build_blacksmith(b: SultanateBuilder):
    """Desert armorer's smithy with terraced roof, arched brick furnace, glowing hearth & anvil (ZERO ball!)."""
    b.box_y("stoneDark", 0.0, 0.15, -0.47, 0.14, 5.20, 5.00, label="SmithPad")
    b.desert_shell(-0.62, -0.58, 0.0, 3.65, 3.25, 2.85, vigas=True, team_band=True, label="SmithHall")
    b.striped_canopy(-0.62, -0.58, 2.92, 2.55, 2.15, h=0.88, slope=0.18, label="SmithAwning")
    b.pointed_arch_portal(-0.62, 1.06, 0.14, 1.25, 1.92, depth=0.30, face="+z", label="SmithDoor")
    # Arched terracotta-brick forge furnace + blazing hearth glow + tall tapered desert chimney
    b.box_y("brick", 1.38, 1.12, 0.14, 1.92, 1.75, 1.38, label="FurnaceBase", shade_mult=0.98)
    b.box("darkwood", (1.38, 0.92, 1.82), (1.05, 1.08, 0.16), label="HearthRecess", shade_mult=0.45)
    b.box("glow", (1.38, 0.72, 1.86), (0.86, 0.62, 0.12), label="ForgeGlow")
    b.frustum_box("brick", 1.38, 1.05, 1.88, 4.58, 1.12, 1.04, 0.76, 0.72, label="Chimney", shade_mult=1.02)
    b.box_y("stone", 1.38, 1.05, 4.54, 4.78, 0.92, 0.88, label="ChimneyCap", shade_mult=1.08)
    # Heavy steel anvil, quenching barrel & hammer in front
    b.box_y("steel", -1.05, 2.02, 0.14, 0.66, 0.42, 0.42, label="AnvilBase")
    b.box_y("steel", -1.05, 2.02, 0.64, 0.92, 0.98, 0.56, label="AnvilTop")
    b.rod("wood", (-1.05, 0.94, 2.02), (-0.42, 1.34, 2.02), 0.04, segs=5)
    b.box("steel", (-0.38, 1.34, 2.02), (0.32, 0.20, 0.18), label="HammerHead")
    b.barrel(-1.95, 1.92, 0.14)


def build_market(b: SultanateBuilder):
    """Iconic AoE2 Saracen Grand Bazaar: terraced caravanserai behind 3 vivid striped canopy stalls (ZERO ball!)."""
    b.box_y("stoneDark", 0.0, 0.10, -0.47, 0.14, 6.20, 6.00, label="MarketPad")
    b.desert_shell(0.0, -1.25, 0.0, 4.65, 2.95, 2.95, vigas=True, team_band=True, label="Caravanserai")
    b.badgir(1.38, -1.92, 3.02, w=0.88, d=0.78, h=1.18, label="MktBadgir")
    b.pointed_arch_portal(0.0, 0.24, 0.14, 1.62, 2.15, depth=0.34, face="+z", pishtaq=True, label="MktPortal")
    b.mashrabiya(-1.55, 1.88, 0.24, face="+z", w=0.82, h=0.72, label="MktBayL")
    b.mashrabiya(1.55, 1.88, 0.24, face="+z", w=0.82, h=0.72, label="MktBayR")
    # Three colorful striped bazaar tent stalls with spices, grain, fruit & rugs!
    for idx, sx in enumerate((-2.02, 0.0, 2.02)):
        b.box_y("wood", sx, 1.98, 0.14, 1.18, 1.62, 0.88, label=f"StallCounter{idx}")
        b.striped_canopy(sx, 1.98, 0.14, 1.66, 1.35, h=2.15, slope=0.28, label=f"Stall{idx}")
        goods_role = ("fruit", "grain", "team")[idx]
        for k in (-0.46, 0.0, 0.46):
            b.cylinder(goods_role, sx + k, 1.98, 1.18, 1.48, 0.20, 0.15, segs=7, label=f"Goods{idx}_{k}")
    b.amphora(-2.65, 0.65, 0.14, r=0.18, h=0.48)
    b.crate(-2.55, 0.05, 0.14, s=0.66)
    b.barrel(2.58, 0.55, 0.14)


def build_mill(b: SultanateBuilder):
    """Authentic stepped desert sandstone windmill tower (ZERO sphere ball; z <= 1.82 preserves huge blade clearance!)."""
    # Ground footing & tapered desert sandstone tower strictly behind y_front = +1.82 (blades sit at z = +2.65)
    b.frustum_box("stoneDark", 0.0, -0.40, -0.47, 0.58, 4.15, 4.15, 3.72, 3.72, label="MillBase")
    b.frustum_box("plaster", 0.0, -0.40, 0.52, 5.75, 3.55, 3.55, 3.15, 3.15, label="MillTower", shade_mult=1.02)
    # Terracotta ablaq masonry bands + corner pilasters
    for yb in (2.15, 3.85, 5.25):
        w = 3.55 - (yb / 5.75) * 0.36
        b.box_y("brick", 0.0, -0.40, yb - 0.14, yb + 0.12, w + 0.10, w + 0.10, label=f"MillBand{yb:.1f}")
    b.box_y("team", 0.0, -0.40, 5.42, 5.66, 3.24, 3.24, label="MillTeamBand")
    # Crenelated sandstone parapet collar at y = 5.75 (strictly behind z <= 1.38!)
    b.crenelated_parapet(0.0, -0.40, 5.75, 3.30, 3.30, wall_h=0.36, merlon_h=0.30, vigas=False, team_band=False, label="MillParapet")
    # Crisp low octagonal faceted desert timber-and-tile cap (recessed cleanly at z = -0.40, max z = +0.98!)
    b.cylinder("stone", 0.0, -0.40, 5.82, 6.26, 1.32, 1.24, segs=8, label="MillLantern")
    b.cylinder("brick", 0.0, -0.40, 6.22, 6.96, 1.44, 0.16, segs=8, label="MillCap", shade_mult=1.05)
    b.cylinder("gold", 0.0, -0.40, 6.92, 7.36, 0.07, 0.025, segs=6, label="MillFinial")
    # Front arched door (tucked flush inside z <= 1.56) + side mashrabiya windows + grain sacks
    b.pointed_arch_portal(0.0, 1.32, 0.25, 1.28, 1.95, depth=0.22, face="+z", label="MillDoor")
    b.mashrabiya(-1.68, 3.20, -0.40, face="-x", w=0.82, h=0.74, label="MillWinL")
    b.mashrabiya(1.68, 3.20, -0.40, face="+x", w=0.82, h=0.74, label="MillWinR")
    # Anchor pier on front wall backing MillBearing at (0, 5.7, 1.98) without protruding past z = 1.82
    b.box("stone", (0.0, 5.70, 1.48), (0.92, 0.92, 0.64), label="BearingButtress", shade_mult=1.06)
    b.barrel(2.05, 0.65, 0.0, r=0.25, h=0.56)
    b.cylinder("canvas", -2.05, 0.55, 0.0, 0.68, 0.28, 0.20, segs=7, label="GrainSack1")
    b.cylinder("grain", -2.05, 0.55, 0.62, 0.78, 0.20, 0.14, segs=7, label="GrainTop1")


def build_dock(b: SultanateBuilder):
    """Sultanate harbor customs house & timber wharf with crenelated roof & striped awning (ZERO ball; preserves dockPier!)."""
    # Timber & stone harbor wharf deck (dockPier extends along +X!)
    b.box_y("wood", 0.0, 0.0, -0.05, 0.42, 5.85, 5.55, label="WharfDeck")
    for px in (-2.55, -0.85, 0.85, 2.55):
        for pz in (-2.45, 2.45):
            b.cylinder("darkwood", px, pz, -2.00, 0.56, 0.16, 0.15, segs=6, label="WharfPile")
    b.box_y("team", 0.0, 2.76, 0.14, 0.38, 5.88, 0.12, label="WharfTrimF")
    b.box_y("team", 0.0, -2.76, 0.14, 0.38, 5.88, 0.12, label="WharfTrimB")
    # Crenelated sandstone customs warehouse on rear half of wharf
    b.desert_shell(-0.35, -1.05, 0.40, 3.55, 2.75, 2.45, vigas=True, team_band=True, label="CustomsHouse")
    b.pointed_arch_portal(-0.35, 0.34, 0.42, 1.38, 1.85, depth=0.28, face="+z", label="HarborArch")
    # Striped waterfront cargo canopy + barrels, crates & amphorae
    b.striped_canopy(-0.55, 1.48, 0.42, 2.85, 1.65, h=1.88, slope=0.24, label="CargoCanopy")
    b.barrel(-1.75, 1.35, 0.42)
    b.crate(1.55, 1.45, 0.42, s=0.68)
    b.amphora(0.72, 1.65, 0.42, r=0.17, h=0.46)
    b.add_flag(2.15, 0.42, 5.05, -1.95, width=0.92, height=0.52)


def build_tower(b: SultanateBuilder):
    """Authentic AoE2/AoE4 Sultanate desert stone watchtower with corbeled fighting gallery & watch pavilion (ZERO wizard cone!)."""
    segs = 8
    # Heavy battered sandstone base plinth + tall tapered octagonal shaft
    b.frustum_box("stoneDark", 0.0, 0.0, -0.47, 1.25, 3.05, 3.05, 2.52, 2.52, label="TowerBase")
    b.cylinder("stone", 0.0, 0.0, 1.15, 6.25, 1.36, 1.16, segs=segs, label="TowerShaft", shade_mult=1.05)
    # Terracotta ablaq masonry rings & narrow arched arrow slits
    for yy, rr in ((2.65, 1.32), (4.55, 1.24)):
        b.cylinder("brick", 0.0, 0.0, yy - 0.14, yy + 0.14, rr, rr, segs=segs, label=f"TowerBand{yy:.1f}")
    for i in range(4):
        a = i * math.pi * 0.5
        b.box("glass", (math.sin(a) * 1.22, 4.85, math.cos(a) * 1.22), (0.22, 1.05, 0.10), rot_y=a, label=f"TowerSlit{i}")
        b.box("brick", (math.sin(a) * 1.20, 5.42, math.cos(a) * 1.20), (0.38, 0.14, 0.14), rot_y=a, label=f"TowerLintel{i}")
    # Projecting corbeled overhanging desert fighting gallery + team tile band + stepped merlons
    b.cylinder("brick", 0.0, 0.0, 6.00, 6.52, 1.16, 1.64, segs=segs, label="TowerCorbel", shade_mult=1.05)
    b.box_y("stone", 0.0, 0.0, 6.48, 7.28, 2.98, 2.98, label="TowerGallery", shade_mult=1.08)
    b.box_y("team", 0.0, 0.0, 6.66, 6.96, 3.06, 3.06, label="TowerTeamBand")
    b.crenelated_parapet(0.0, 0.0, 7.26, 3.04, 3.04, wall_h=0.34, merlon_h=0.38, vigas=False, team_band=False, label="TowerParapet")
    # Open 4-pillar sandstone & cedar watch lantern cap with small gilded finial (authentic Saracen keep tower!)
    for sx in (-0.82, 0.82):
        for sz in (-0.82, 0.82):
            b.box_y("stone", sx, sz, 7.28, 8.48, 0.26, 0.26, label="WatchPost", shade_mult=1.08)
    b.box_y("brick", 0.0, 0.0, 8.42, 8.64, 2.08, 2.08, label="WatchEave")
    b.frustum_box("stone", 0.0, 0.0, 8.62, 9.28, 1.98, 1.98, 0.55, 0.55, label="WatchCap", shade_mult=1.08)
    b.add_flag(0.0, 9.25, 10.65, 0.0, width=0.92, height=0.52)


def build_monastery(b: SultanateBuilder):
    """Authentic AoE2 Saracen Grand Mosque / Madrasa: pishtaq portal, ribbed pointed ogee dome on windowed drum & twin minarets!"""
    # Raised stepped sandstone courtyard plinth
    b.box_y("stoneDark", 0.0, 0.10, -0.47, 0.34, 6.45, 6.55, label="MosquePlinth")
    b.box_y("stone", 0.0, 2.95, 0.0, 0.24, 3.15, 0.85, label="MosqueSteps")
    # Main sanctuary hall with ablaq trim & stepped desert merlons
    b.desert_shell(0.0, -0.25, 0.32, 4.55, 4.95, 3.65, vigas=False, team_band=True, label="Sanctuary")
    # Tall iconic projecting front pishtaq (pointed horseshoe entrance portal framed in tile & sandstone)
    b.pointed_arch_portal(0.0, 2.26, 0.34, 2.65, 3.85, depth=0.66, face="+z", pishtaq=True, label="Pishtaq")
    # Side arched sanctuary windows
    for sx in (-2.26, 2.26):
        for sz in (-1.25, 0.45):
            b.box("glass", (sx, 2.35, sz), (0.10, 1.25, 0.56), label="SanctWin")
            b.box("brick", (sx, 3.04, sz), (0.16, 0.18, 0.72), label="SanctWinHood")
    # Sculpted ribbed pointed Islamic ogee dome on a windowed octagonal stone tambour + gilded crescent alem!
    b.islamic_ogee_dome(
        "teamRoof", 0.0, -0.35, 4.02,
        drum_r=1.52, drum_h=1.18,
        dome_r=1.58, dome_h=2.48,
        finial_h=1.12, windows=True, ribbed=True, label="MosqueDome",
    )
    # Twin slender octagonal Sultanate minarets flanking the rear sanctuary corners
    for sx in (-2.42, 2.42):
        b.minaret(sx, -2.05, 0.0, shaft_h=6.15, r_base=0.62, cap_role="teamRoof", label=f"Minaret{'L' if sx < 0 else 'R'}")


def build_towncenter(b: SultanateBuilder, age: int):
    """Authentic AoE2/AoE4 Sunward Sultanate Grand Palace / Civic Citadel across Ages 0..3.

    Replaces the 3 ugly smooth balls + European wizard cones with:
      - Central grand sandstone palace hall crowned by ONE sculpted ribbed pointed ogee dome on a windowed drum
      - Two flat terraced crenelated side courtyard wings with striped woven awnings (ZERO balls on wings!)
      - Triple-bay pointed-arch front civic iwan arcade with crenelated balcony terrace
      - Slender octagonal desert minarets (1 rear watch minaret in Ages 0-1, 2 grand flanking minarets in Castle Age 2,
        tall gilded Imperial twin minarets + triple royal banners in Imperial Age 3!)
    """
    # Monumental ground terrace plinth
    b.box_y("stoneDark", 0.0, 0.0, -0.47, 0.28, 9.60, 8.90, label="TCPad")
    # Central palace keep hall + two flat terraced side courtyard wings (NO balls on the side wings!)
    b.desert_shell(0.0, -0.82, 0.24, 4.65, 4.05, 4.15, vigas=False, team_band=True, label="TCCenter")
    for s in (-1.0, 1.0):
        b.desert_shell(s * 3.18, -1.15, 0.24, 2.45, 3.25, 2.78, vigas=True, team_band=False, label=f"TCWing{'L' if s < 0 else 'R'}")
        b.striped_canopy(s * 3.18, -1.15, 3.10, 1.85, 2.25, h=0.88, slope=0.18, label=f"TCWingAwning{'L' if s < 0 else 'R'}")
        b.mashrabiya(s * 3.18, 1.95, 0.50, face="+z", w=0.88, h=0.78, label=f"TCWingBay{'L' if s < 0 else 'R'}")

    # ONE proportionate, sculpted ribbed pointed Islamic ogee dome on windowed octagonal drum over the central hall
    dome_role = "gold" if age >= 3 else "teamRoof"
    b.islamic_ogee_dome(
        dome_role, 0.0, -0.88, 4.46,
        drum_r=1.55, drum_h=1.10 + (0.20 if age >= 3 else 0.0),
        dome_r=1.62, dome_h=2.35 + (0.28 if age >= 3 else 0.0),
        finial_h=1.08 + (0.24 if age >= 3 else 0.0), windows=True, ribbed=True, label="TCDome",
    )

    # Grand triple-bay pointed-arch civic iwan arcade across the front courtyard (+Z)
    b.box_y("stone", 0.0, 2.75, 0.24, 0.56, 6.85, 2.65, label="ArcadeDeck")
    for step in range(3):
        b.box_y("stoneDark", 0.0, 4.55 - step * 0.28, 0.02 + step * 0.14, 0.18 + step * 0.14, 6.60 - step * 0.25, 0.52, label=f"TCStep{step}")
    for ax in (-2.05, 0.0, 2.05):
        b.pointed_arch_portal(ax, 3.72, 0.52, 1.88, 2.48, depth=0.38, face="+z",
                              frame_role="stone", trim_role="gold" if age >= 3 else "brick",
                              inner_role="stoneDark", label=f"ArcadeBay{ax:.1f}")
    # Flat crenelated sandstone balcony terrace over the front civic arcade
    b.box_y("stone", 0.0, 2.62, 3.00, 3.36, 7.25, 2.95, label="ArcadeRoof", shade_mult=1.06)
    b.crenelated_parapet(0.0, 2.62, 3.34, 7.20, 2.90, wall_h=0.34, merlon_h=0.30, vigas=False, team_band=True, label="ArcadeParapet")
    # Courtyard trade goods under the arcade
    b.crate(-2.35, 2.35, 0.54, s=0.64)
    b.barrel(2.25, 2.35, 0.54)
    b.amphora(-1.55, 2.55, 0.54)

    # Rear watch minaret (all ages) + flanking Castle/Imperial Sultanate minarets!
    b.minaret(0.0, -3.28, 0.0, shaft_h=6.35 if age < 3 else 6.85, r_base=0.68, cap_role="gold" if age >= 3 else "teamRoof", label="TCRearMinaret")
    if age >= 2:
        flank_h = 5.65 if age >= 3 else 5.05
        flank_cap = "gold" if age >= 3 else "teamRoof"
        for sx in (-4.88, 4.88):
            b.minaret(sx, -2.55, 0.0, shaft_h=flank_h, r_base=0.62, cap_role=flank_cap, label=f"TCFlankMin{'L' if sx < 0 else 'R'}")
        # Connecting crenelated rear curtain wall
        b.box_y("stone", 0.0, -3.85, 0.0, 2.35, 9.60, 0.72, label="TCRearCurtain")
        b.crenelated_parapet(0.0, -3.85, 2.34, 9.60, 0.72, wall_h=0.28, merlon_h=0.26, vigas=False, team_band=False, label="TCCurtainTop")

    # Animated royal pennant(s)
    b.add_flag(0.0, 3.65, 6.25, 3.72, width=1.18, height=0.64)
    if age >= 3:
        for sx in (-2.55, 2.55):
            b.add_flag(sx, 3.65, 5.55, 3.72, width=0.82, height=0.48, pole_role="gold")


def build_wonder(b: SultanateBuilder):
    """Grand Dome of the Golden Dawn: Timurid/Mamluk stepped sanctuary, 4 pishtaq porticos, 4 corner minarets & ribbed golden pointed ogee dome!"""
    # 3-tier monumental stepped limestone platform + grand ceremonial stairs
    for i in range(3):
        sz = 9.95 - i * 1.15
        b.box_y("stone" if i % 2 == 0 else "stoneDark", 0.0, 0.0, -0.47 + i * 0.36, 0.36 + i * 0.36, sz, sz, label=f"WonderTier{i}", shade_mult=1.04)
    for step in range(4):
        b.box_y("stone", 0.0, 4.95 - step * 0.32, -0.10 + step * 0.25, 0.16 + step * 0.25, 3.45 - step * 0.15, 0.45, label=f"WonderStep{step}")

    # Grand octagonal-chamfered sandstone sanctuary hall + 4 projecting pointed pishtaq porticos
    b.box_y("plaster", 0.0, 0.0, 1.05, 5.45, 6.35, 6.35, label="WonderCore", shade_mult=1.03)
    b.box_y("brick", 0.0, 0.0, 3.20, 3.55, 6.48, 6.48, label="WonderAblaq")
    b.box_y("team", 0.0, 0.0, 4.95, 5.32, 6.52, 6.52, label="WonderTileFrieze")
    b.crenelated_parapet(0.0, 0.0, 5.45, 6.65, 6.65, wall_h=0.44, merlon_h=0.42, vigas=False, team_band=False, label="WonderParapet")

    for face, (px, pz) in (("+z", (0.0, 3.22)), ("-z", (0.0, -3.22)), ("+x", (3.22, 0.0)), ("-x", (-3.22, 0.0))):
        b.pointed_arch_portal(px, pz, 1.06, 2.95, 4.15, depth=0.68, face=face,
                              frame_role="stone", trim_role="gold", inner_role="stoneDark",
                              pishtaq=True, label=f"WonderPishtaq_{face}")

    # Four slender corner octagonal minarets framing the grand dome
    for sx in (-3.65, 3.65):
        for sz in (-3.65, 3.65):
            b.minaret(sx, sz, 0.65, shaft_h=6.35, r_base=0.58, cap_role="gold", label=f"WMin_{sx:.0f}_{sz:.0f}")

    # Monumental 12-sided windowed tambour drum + sculpted golden ribbed pointed Islamic ogee dome + tall crescent alem!
    b.islamic_ogee_dome(
        "gold", 0.0, 0.0, 5.55,
        drum_r=2.35, drum_h=1.55,
        dome_r=2.48, dome_h=3.65,
        drum_role="stone", trim_role="gold",
        finial_h=1.65, windows=True, ribbed=True, label="WonderGoldenDome",
    )
    b.add_flag(0.0, 5.85, 7.62, 3.48, width=1.10, height=0.58, pole_role="gold")


BUILDERS = {
    "building:house:sun:0": lambda b: build_house(b),
    "building:barracks:sun:0": lambda b: build_barracks(b),
    "building:range:sun:0": lambda b: build_range(b),
    "building:stable:sun:0": lambda b: build_stable(b),
    "building:workshop:sun:0": lambda b: build_workshop(b),
    "building:blacksmith:sun:0": lambda b: build_blacksmith(b),
    "building:market:sun:0": lambda b: build_market(b),
    "building:monastery:sun:0": lambda b: build_monastery(b),
    "building:mill:sun:0": lambda b: build_mill(b),
    "building:dock:sun:0": lambda b: build_dock(b),
    "building:tower:sun:0": lambda b: build_tower(b),
    "building:wonder:sun:0": lambda b: build_wonder(b),
    "building:towncenter:sun:0": lambda b: build_towncenter(b, 0),
    "building:towncenter:sun:1": lambda b: build_towncenter(b, 1),
    "building:towncenter:sun:2": lambda b: build_towncenter(b, 2),
    "building:towncenter:sun:3": lambda b: build_towncenter(b, 3),
}


def is_preserved_child(key, obj):
    """Preserve runtime-animated rotor/mounts on mill and rotating jetty on dock."""
    if key == "building:mill:sun:0":
        cur = obj
        while cur is not None:
            if cur.get("windmill") or cur.get("windmillMount"):
                return True
            cur = cur.parent
    if key == "building:dock:sun:0":
        cur = obj
        while cur is not None:
            if cur.get("dockPier"):
                return True
            cur = cur.parent
    return False


def replace_sunward_models(high_detail=True, tier_tag="near"):
    stats = {}
    part_counts = {}
    created = []
    for key in KEYS:
        root = roots[key]
        assert root.matrix_local.is_identity, f"Preserve browser-space identity root for {key}"

        # Remove previous non-preserved static meshes & flags
        for obj in reversed(descendants(root)[1:]):
            if not is_preserved_child(key, obj):
                bpy.data.objects.remove(obj, do_unlink=True)

        b = SultanateBuilder(high_detail=high_detail)
        BUILDERS[key](b)
        specs, tris, pcount = b.finalize_specs(key, tier_tag)

        btype = key.split(":")[1]
        age = int(key.split(":")[3])
        meta = {
            "kind": "building",
            "type": btype,
            "volumetric": True,
            "architectureAge": age,
            "artRevision": SUNWARD_REVISION,
            "preserveRoofSilhouette": True,
            "skipGenericFortification": True,
            "wallTier": "stone",
        }
        if btype == "mill":
            meta["windmillRevision"] = "axle-clearance-v1"
        root["model3d"] = meta

        for idx, spec in enumerate(specs):
            suffix = f"flag{idx}" if spec["is_flag"] else spec["role"]
            obj = bpy.data.objects.new(f"Sun_{btype}{age}_{suffix}", spec["mesh"])
            bpy.context.collection.objects.link(obj)
            obj.parent = root
            obj.location = spec["location"].copy()
            obj["assetMaterial"] = spec["role"]
            if spec["is_flag"]:
                obj["flag"] = True
            created.append(obj)

        # Include preserved children's triangles in stats
        preserved_tris = sum(
            sum(len(p.vertices) - 2 for p in o.data.polygons)
            for o in descendants(root)[1:]
            if o.type == "MESH" and is_preserved_child(key, o)
        )
        stats[key] = tris + preserved_tris
        part_counts[key] = pcount
    return stats, part_counts


detail_stats = {}
part_counts = {}

for detail in ("low", "near"):
    high_detail = detail == "near"
    stats, pcounts = replace_sunward_models(high_detail=high_detail, tier_tag=detail)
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

for m in list(bpy.data.meshes):
    if m.users == 0:
        bpy.data.meshes.remove(m)

for key, digest in unchanged.items():
    assert fingerprint(roots[key]) == digest, f"Unrelated model mutated: {key}"

bpy.ops.wm.save_as_mainfile(filepath=str(out / "frontier-assets.blend"), compress=True)

report = {
    "passed": True,
    "revision": SUNWARD_REVISION,
    "models": 126,
    "unchangedOtherModels": len(unchanged),
    "closedSolidParts": part_counts,
    "keys": KEYS,
    "triangles": detail_stats,
    "totalTriangles": {d: sum(detail_stats[d].values()) for d in ("low", "near")},
    "sourceSHA256": hashlib.sha256(source.read_bytes()).hexdigest(),
}
(out / "authoring-validation.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print(json.dumps(report), flush=True)
