"""
Blender 4.5 LTS Authoring Script — Wildlife, Sacred Relic & Imperial Unit Line Pack
====================================================================================
Generates 7 studio-calibrated, closed-manifold, vertex-AO-baked 3D models into
`frontier-imperial-wildlife-raw.glb` (meshopt-packed via gltfpack into
`src/assets3d/frontier-imperial-wildlife.glb`):

  Wildlife & Relic Pack (#5A):
  1. wildlife:sheep   — Sculpted woolly Flock Sheep with articulated `deerHead`
                        grazing pivot plus 4 two-bone legs (`legHip`/`legKnee`
                        pivots with diagonal `legPair` gait tags), dark charcoal
                        face/hooves, floppy ears, curled wool crown, and
                        vertex-colored fleece shading.
  2. wildlife:boar    — Sculpted bristled Wild Boar with articulated `deerHead`
                        charging pivot plus 4 two-bone legs (`legHip`/`legKnee`
                        pivots with diagonal `legPair` gait tags), muscular
                        shoulders, dorsal ridge mane, flared snout disc, and
                        curved ivory tusks.
  3. relic:sacred     — Ornate Medieval Gilded Gothic Reliquary on stepped stone
                        plinth with corner spires, jewel cabochons, cross finial,
                        and floating `relicHalo` ring.

  Imperial Unit Tier Models (#5B, paired with #1 Unit Line Upgrades):
  4. unit:halberdier  — Imperial Halberdier (2-bone Foot IK): fluted steel sallet
                        helm with gilded crest & team plume, steel cuirass &
                        pauldrons, heraldic tabard/cape, and tall poleaxe halberd.
  5. unit:champion    — Imperial Champion (2-bone Foot IK): crowned visored steel
                        armet with sweeping plume, gilded plate armor, royal
                        battle cape, gilded heater shield, and steel greatsword.
  6. unit:arbalester  — Imperial Arbalester (2-bone Foot IK): visored steel
                        kettle-sallet helm, steel brigandine & pauldrons, flowing
                        cloak, steel-tipped bolt quiver, and forged steel arbalest.
  7. unit:paladin     — Imperial Paladin (3-bone Horse Hoof IK): full armored
                        gilded horse caparison barding & chamfron, winged steel
                        greathelm, flowing royal cape, heraldic kite shield, and
                        fluted Imperial jousting lance with war pennon.

Coordinate convention:
  Blender X  -> Three.js X
  Blender Z  -> Three.js Y (up)
  Blender -Y -> Three.js +Z (front face = -Y in Blender -> +Z in Three.js)
"""
import argparse
import json
import math
import sys
from pathlib import Path
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parents[1]
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from figure_rig_lib import (
    add_flowing_cape,
    add_unit_part,
    bake_figure_ao,
    load_studio_figure,
)

MAT_SPECS = {
    "stone": ((0.68, 0.66, 0.61, 1.0), 0.90, 0.0),
    "stoneDark": ((0.40, 0.42, 0.43, 1.0), 0.92, 0.0),
    "wood": ((0.52, 0.38, 0.25, 1.0), 0.88, 0.0),
    "darkwood": ((0.24, 0.17, 0.12, 1.0), 0.90, 0.0),
    "gold": ((0.90, 0.72, 0.28, 1.0), 0.34, 0.58),
    "iron": ((0.28, 0.31, 0.36, 1.0), 0.44, 0.58),
    "steel": ((0.78, 0.82, 0.86, 1.0), 0.28, 0.64),
    "glow": ((1.00, 0.82, 0.32, 1.0), 0.25, 0.25),
    "leather": ((0.38, 0.27, 0.19, 1.0), 0.84, 0.0),
    "pants": ((0.30, 0.34, 0.28, 1.0), 0.90, 0.0),
    "skin": ((0.82, 0.64, 0.50, 1.0), 0.82, 0.0),
    "hair": ((0.20, 0.16, 0.13, 1.0), 0.88, 0.0),
    "horse": ((0.46, 0.31, 0.20, 1.0), 0.78, 0.0),
    "mane": ((0.18, 0.14, 0.12, 1.0), 0.86, 0.0),
    "team": ((0.22, 0.56, 0.46, 1.0), 0.80, 0.04),
    "wildlife": ((1.0, 1.0, 1.0, 1.0), 0.84, 0.0),
    "relic": ((0.98, 0.84, 0.36, 1.0), 0.22, 0.72),
}


def clamp(v, lo=0.0, hi=1.0):
    return max(lo, min(hi, v))


def lerp3(a, b, t):
    t = clamp(t)
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def ensure_materials():
    mats = {}
    for name, (rgba, rough, metal) in MAT_SPECS.items():
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = rgba
            bsdf.inputs["Roughness"].default_value = rough
            bsdf.inputs["Metallic"].default_value = metal
        mats[name] = mat
    return mats


def make_root(asset_key):
    root = bpy.data.objects.new(asset_key.replace(":", "_"), None)
    root.empty_display_type = "PLAIN_AXES"
    root["assetKey"] = asset_key
    bpy.context.scene.collection.objects.link(root)
    return root


def add_box(bm, center, size, rot=(0.0, 0.0, 0.0)):
    mat = (
        Matrix.Translation(Vector(center))
        @ Euler(rot, "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    )
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def add_sphere(bm, center, radii, subdiv=2, rot=(0.0, 0.0, 0.0)):
    mat = (
        Matrix.Translation(Vector(center))
        @ Euler(rot, "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((radii[0], radii[1], radii[2], 1.0))
    )
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0, matrix=mat)


def add_cyl(bm, p0, p1, r0, r1=None, segs=10):
    v0, v1 = Vector(p0), Vector(p1)
    diff = v1 - v0
    length = diff.length
    if length < 1e-5:
        return
    r1 = r0 if r1 is None else r1
    mid = (v0 + v1) * 0.5
    quat = Vector((0, 0, 1)).rotation_difference(diff.normalized())
    mat = Matrix.Translation(mid) @ quat.to_matrix().to_4x4()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r0,
        radius2=r1,
        depth=length,
        matrix=mat,
    )


def add_tube(bm, points, radii, segs=10, cap=True):
    """Smooth lofted organic tube along a 3D polyline with variable radius."""
    if len(points) < 2:
        return
    rings = []
    n_pts = len(points)
    vecs = [Vector(p) for p in points]
    for i, p in enumerate(vecs):
        if i == 0:
            tangent = (vecs[1] - vecs[0]).normalized()
        elif i == n_pts - 1:
            tangent = (vecs[-1] - vecs[-2]).normalized()
        else:
            tangent = (vecs[i + 1] - vecs[i - 1]).normalized()
        if tangent.length < 1e-5:
            tangent = Vector((0, 0, 1))
        up = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
        side = tangent.cross(up).normalized()
        normal = side.cross(tangent).normalized()
        r = radii[i]
        ring = []
        for s in range(segs):
            ang = (s / segs) * math.tau
            pos = p + (side * math.cos(ang) + normal * math.sin(ang)) * r
            ring.append(bm.verts.new(pos))
        rings.append(ring)
    for i in range(n_pts - 1):
        r_a, r_b = rings[i], rings[i + 1]
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((r_a[s], r_a[ns], r_b[ns], r_b[s]))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])


def add_torus(bm, center, major_r, minor_r, maj_segs=24, min_segs=8, rot=(0.0, 0.0, 0.0)):
    rot_m = Euler(rot, "XYZ").to_matrix()
    ctr = Vector(center)
    rings = []
    for i in range(maj_segs):
        theta = (i / maj_segs) * math.tau
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(min_segs):
            phi = (j / min_segs) * math.tau
            cp, sp = math.cos(phi), math.sin(phi)
            local = Vector(((major_r + minor_r * cp) * ct, (major_r + minor_r * cp) * st, minor_r * sp))
            ring.append(bm.verts.new(ctr + rot_m @ local))
        rings.append(ring)
    for i in range(maj_segs):
        ra, rb = rings[i], rings[(i + 1) % maj_segs]
        for j in range(min_segs):
            nj = (j + 1) % min_segs
            bm.faces.new((ra[j], rb[j], rb[nj], ra[nj]))


def finalize_colored_mesh(bm, name, mat, color_fn, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * 0.65 + 0.5, co.y * 0.65 + 0.5)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * 0.65 + 0.5, co.z * 0.65 + 0.5)
            else:
                loop[uv_layer].uv = (co.x * 0.65 + 0.5, co.z * 0.65 + 0.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    mesh.materials.append(mat)
    col_attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    mesh.color_attributes.active_color = col_attr
    for poly in mesh.polygons:
        fn = poly.normal
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            r, g, b = color_fn(co, fn)
            col_attr.data[li].color = (clamp(r), clamp(g), clamp(b), 1.0)
    return mesh


def attach_mesh(parent, name, mesh, role, extra=None):
    obj = bpy.data.objects.new(name, mesh)
    obj["assetMaterial"] = role
    if extra:
        for k, v in extra.items():
            obj[k] = v
    obj.parent = parent
    bpy.context.scene.collection.objects.link(obj)
    return obj


def attach_animal_leg(root, mats, prefix, tag, pair, hip, knee, ankle, hoof, radii, body_color, knee_radius, segs=8):
    """Two-bone articulated wildlife leg: hip pivot -> thigh, knee pivot -> shank + hoof.

    Pivots are named empties carrying glTF extras (`legHip`/`legPair` on the hip,
    `legKnee` on the knee) so the runtime can drive a diagonal trot cycle without
    merging the legs into the body mesh. Mesh vertices are stored relative to their
    pivot so rotating the pivot swings the limb around the anatomical joint.
    """
    def local(point, origin):
        return (point[0] - origin[0], point[1] - origin[1], point[2] - origin[2])

    def colored(bm, name, origin):
        return finalize_colored_mesh(
            bm, name, mats["wildlife"],
            lambda co, fn: body_color(Vector((co[0] + origin[0], co[1] + origin[1], co[2] + origin[2])), fn),
            smooth=True,
        )

    hip_pivot = bpy.data.objects.new(f"{prefix}_leg_{tag}_hip", None)
    hip_pivot.empty_display_type = "PLAIN_AXES"
    hip_pivot.location = hip
    hip_pivot["legHip"] = True
    hip_pivot["legPair"] = int(pair)
    hip_pivot["legTag"] = tag
    hip_pivot.parent = root
    bpy.context.scene.collection.objects.link(hip_pivot)

    bm_upper = bmesh.new()
    add_tube(bm_upper, [local(hip, hip), local(knee, hip)], [radii[0], radii[1]], segs=segs)
    attach_mesh(
        hip_pivot, f"{prefix}_leg_{tag}_upper",
        colored(bm_upper, f"{prefix}_leg_{tag}_upper", hip), "wildlife",
    )

    knee_pivot = bpy.data.objects.new(f"{prefix}_leg_{tag}_knee", None)
    knee_pivot.empty_display_type = "PLAIN_AXES"
    knee_pivot.location = local(knee, hip)
    knee_pivot["legKnee"] = True
    knee_pivot.parent = hip_pivot
    bpy.context.scene.collection.objects.link(knee_pivot)

    bm_lower = bmesh.new()
    add_tube(bm_lower, [local(knee, knee), local(ankle, knee), local(hoof, knee)], [radii[1], radii[2], radii[3]], segs=segs)
    # Rounded knee cap hides the seam between thigh and shank while the leg flexes.
    add_sphere(bm_lower, (0.0, 0.0, 0.0), (knee_radius, knee_radius, knee_radius), subdiv=1)
    attach_mesh(
        knee_pivot, f"{prefix}_leg_{tag}_lower",
        colored(bm_lower, f"{prefix}_leg_{tag}_lower", knee), "wildlife",
    )


def add_animal_legs(root, mats, prefix, legs, radii, body_color, knee_radius, segs=8):
    """Build all 4 articulated legs from (tag, pair, hip, knee, ankle, hoof) specs."""
    for tag, pair, hip, knee, ankle, hoof in legs:
        attach_animal_leg(root, mats, prefix, tag, pair, hip, knee, ankle, hoof, radii, body_color, knee_radius, segs)


# ---------------------------------------------------------------------------
# 1. SCULPTED MEDIEVAL FLOCK SHEEP (wildlife:sheep) — ARTICULATED GRAZING HEAD
# ---------------------------------------------------------------------------
def build_wildlife_sheep(mats):
    root = make_root("wildlife:sheep")
    bm_body = bmesh.new()

    # Plump sculpted woolly fleece body built from smooth organic loft + tightly-nested curly fleece tufts
    torso_pts = [
        (0.0, 0.56, 0.67),
        (0.0, 0.36, 0.75),
        (0.0, 0.06, 0.78),
        (0.0, -0.24, 0.76),
        (0.0, -0.46, 0.72),
        (0.0, -0.56, 0.67),
    ]
    torso_r = [0.22, 0.36, 0.42, 0.40, 0.33, 0.20]
    add_tube(bm_body, torso_pts, torso_r, segs=16)

    # Tightly-integrated curly wool fleece puffs hugging flanks, spine & chest (zero detached spheres!)
    wool_lobes = [
        (-0.18, 0.30, 0.77, 0.21, 0.24, 0.22),
        (0.18, 0.30, 0.77, 0.21, 0.24, 0.22),
        (-0.20, 0.04, 0.77, 0.22, 0.25, 0.23),
        (0.20, 0.04, 0.77, 0.22, 0.25, 0.23),
        (-0.18, -0.22, 0.76, 0.21, 0.24, 0.21),
        (0.18, -0.22, 0.76, 0.21, 0.24, 0.21),
        (0.0, 0.14, 0.94, 0.26, 0.28, 0.18),
        (0.0, -0.14, 0.93, 0.26, 0.28, 0.18),
        (0.0, 0.42, 0.84, 0.23, 0.22, 0.20),
        (0.0, -0.38, 0.84, 0.22, 0.21, 0.20),
        # Fluffy bobbed wool tail
        (0.0, 0.64, 0.65, 0.12, 0.14, 0.13),
    ]
    for lx, ly, lz, rx, ry, rz in wool_lobes:
        add_sphere(bm_body, (lx, ly, lz), (rx, ry, rz), subdiv=2)

    def sheep_body_col(co, fn):
        if co.z < 0.44:
            if co.z < 0.10:
                return (0.11, 0.10, 0.10)  # dark hooves
            return (0.20, 0.18, 0.17)  # charcoal legs
        wool_sun = (0.96, 0.93, 0.85)
        wool_mid = (0.85, 0.81, 0.72)
        wool_shd = (0.65, 0.60, 0.52)
        curl = math.sin(co.x * 26.0 + co.y * 22.0) * math.cos(co.z * 24.0 - co.y * 15.0)
        top_t = clamp((co.z - 0.50) / 0.56) * 0.65 + clamp(fn.z * 0.5 + 0.5) * 0.35
        c = lerp3(wool_shd, wool_mid, clamp(top_t * 1.4))
        c = lerp3(c, wool_sun, clamp((top_t - 0.35) * 1.5 + curl * 0.12))
        return c

    attach_mesh(root, "SheepBody", finalize_colored_mesh(bm_body, "sheep_body", mats["wildlife"], sheep_body_col, smooth=True), "wildlife")

    # 4 articulated two-bone legs (hip + knee pivots) with slender dark shanks & cloven hooves grounded at z = 0
    add_animal_legs(
        root, mats, "sheep",
        [
            ("FR", 1, (-0.18, -0.32, 0.56), (-0.18, -0.335, 0.30), (-0.18, -0.35, 0.08), (-0.18, -0.35, -0.02)),
            ("FL", 0, (0.18, -0.32, 0.56), (0.18, -0.31, 0.30), (0.18, -0.30, 0.08), (0.18, -0.30, -0.02)),
            ("BR", 0, (-0.19, 0.34, 0.56), (-0.19, 0.36, 0.30), (-0.19, 0.38, 0.08), (-0.19, 0.38, -0.02)),
            ("BL", 1, (0.19, 0.34, 0.56), (0.19, 0.345, 0.30), (0.19, 0.35, 0.08), (0.19, 0.35, -0.02)),
        ],
        (0.095, 0.062, 0.052, 0.058),
        sheep_body_col,
        knee_radius=0.068,
        segs=8,
    )

    # Articulated neck + dark-faced medieval sheep head + wool poll tuft + floppy ears!
    pivot = Vector((0.0, -0.48, 0.74))
    head_pivot = bpy.data.objects.new("sheep_head_pivot", None)
    head_pivot.location = pivot
    head_pivot["deerHead"] = True
    head_pivot.parent = root
    bpy.context.scene.collection.objects.link(head_pivot)

    bm_head = bmesh.new()
    # Short woolly neck leading forward-up
    add_tube(bm_head, [(0.0, 0.0, 0.0), (0.0, -0.14, 0.10), (0.0, -0.24, 0.16)], [0.19, 0.15, 0.13], segs=10)
    # Sculpted dark oval face & tapering muzzle
    add_tube(bm_head, [
        (0.0, -0.18, 0.18),
        (0.0, -0.32, 0.17),
        (0.0, -0.46, 0.11),
        (0.0, -0.54, 0.07),
    ], [0.14, 0.145, 0.10, 0.068], segs=12)
    # Fluffy wool poll tuft crowning forehead
    add_sphere(bm_head, (0.0, -0.22, 0.28), (0.145, 0.15, 0.10), subdiv=2)
    # Floppy outward-drooping sheep ears
    for sx in (-1.0, 1.0):
        add_tube(bm_head, [
            (sx * 0.11, -0.22, 0.21),
            (sx * 0.24, -0.24, 0.17),
            (sx * 0.32, -0.26, 0.10),
        ], [0.055, 0.048, 0.018], segs=7)
        # Glossy dark eyes
        add_sphere(bm_head, (sx * 0.105, -0.34, 0.20), (0.026, 0.028, 0.026), subdiv=1)

    def sheep_head_col(co, fn):
        if co.z > 0.22 and co.y > -0.34:
            return lerp3((0.84, 0.80, 0.72), (0.95, 0.92, 0.85), clamp(fn.z * 0.5 + 0.5))  # wool crown
        if co.y > -0.16:
            return (0.86, 0.82, 0.74)  # woolly neck ruff
        if abs(co.x) > 0.09 and -0.38 < co.y < -0.30 and 0.17 < co.z < 0.23:
            return (0.05, 0.05, 0.06)  # glossy eye beads
        if co.y < -0.49:
            return (0.30, 0.24, 0.23)  # warm dark nose tip
        return lerp3((0.15, 0.14, 0.14), (0.26, 0.24, 0.23), clamp(fn.z * 0.5 + 0.5))

    attach_mesh(head_pivot, "SheepHead", finalize_colored_mesh(bm_head, "sheep_head", mats["wildlife"], sheep_head_col, smooth=True), "wildlife")
    return root


# ---------------------------------------------------------------------------
# 2. SCULPTED WILD BOAR (wildlife:boar) — MUSCULAR TUSKED CHARGER
# ---------------------------------------------------------------------------
def build_wildlife_boar(mats):
    root = make_root("wildlife:boar")
    bm_body = bmesh.new()

    # Heavy wedge-shaped European Wild Boar torso (broad muscular shoulders, tapering haunches!)
    torso_pts = [
        (0.0, 0.68, 0.66),   # rump
        (0.0, 0.44, 0.76),   # hips
        (0.0, 0.10, 0.82),   # ribcage
        (0.0, -0.26, 0.86),  # massive boar shoulders
        (0.0, -0.52, 0.80),  # thick chest brisket
        (0.0, -0.64, 0.74),  # neck join
    ]
    torso_r = [0.22, 0.34, 0.40, 0.45, 0.37, 0.25]
    add_tube(bm_body, torso_pts, torso_r, segs=14)

    # Sculpted bristled dorsal mane ridge running down spine
    add_tube(bm_body, [
        (0.0, 0.48, 1.06),
        (0.0, 0.12, 1.18),
        (0.0, -0.28, 1.26),
        (0.0, -0.54, 1.14),
    ], [0.06, 0.095, 0.115, 0.085], segs=8)

    # Muscular upper shoulder & haunch flares + tufted curling tail
    for sx in (-1.0, 1.0):
        add_sphere(bm_body, (sx * 0.24, -0.26, 0.78), (0.20, 0.28, 0.24), subdiv=2)
        add_sphere(bm_body, (sx * 0.20, 0.42, 0.72), (0.18, 0.24, 0.22), subdiv=2)
    add_tube(bm_body, [(0.0, 0.66, 0.70), (0.0, 0.80, 0.64), (0.0, 0.86, 0.50)], [0.048, 0.036, 0.045], segs=7)

    def boar_body_col(co, fn):
        if co.z < 0.11:
            return (0.10, 0.09, 0.08)  # black hooves
        if co.z > 1.06 and abs(co.x) < 0.14:
            return (0.16, 0.12, 0.09)  # coarse dark dorsal bristle crest
        bristle = math.sin(co.y * 28.0 + co.z * 18.0) * 0.5 + 0.5
        hide_dark = (0.22, 0.16, 0.12)
        hide_mid = (0.36, 0.26, 0.18)
        hide_warm = (0.48, 0.35, 0.24)
        c = lerp3(hide_dark, hide_mid, clamp((co.z - 0.35) / 0.70))
        c = lerp3(c, hide_warm, clamp(fn.z * 0.4 + bristle * 0.22))
        if co.z < 0.56 and fn.z < -0.15:
            c = lerp3(c, (0.28, 0.21, 0.16), 0.5)
        return c

    attach_mesh(root, "BoarBody", finalize_colored_mesh(bm_body, "boar_body", mats["wildlife"], boar_body_col, smooth=True), "wildlife")

    # 4 articulated two-bone legs (hip + knee pivots) with sturdy dark boar shanks & cloven trotters grounded at z = 0
    add_animal_legs(
        root, mats, "boar",
        [
            ("FR", 1, (-0.22, -0.34, 0.58), (-0.22, -0.36, 0.30), (-0.22, -0.38, 0.09), (-0.22, -0.38, -0.02)),
            ("FL", 0, (0.22, -0.34, 0.58), (0.22, -0.33, 0.30), (0.22, -0.32, 0.09), (0.22, -0.32, -0.02)),
            ("BR", 0, (-0.20, 0.42, 0.58), (-0.20, 0.44, 0.30), (-0.20, 0.46, 0.09), (-0.20, 0.46, -0.02)),
            ("BL", 1, (0.20, 0.42, 0.58), (0.20, 0.425, 0.30), (0.20, 0.43, 0.09), (0.20, 0.43, -0.02)),
        ],
        (0.125, 0.082, 0.068, 0.074),
        boar_body_col,
        knee_radius=0.09,
        segs=9,
    )

    # Articulated charging head + sloped skull + flared snout disc + curved ivory tusks!
    pivot = Vector((0.0, -0.54, 0.78))
    head_pivot = bpy.data.objects.new("boar_head_pivot", None)
    head_pivot.location = pivot
    head_pivot["deerHead"] = True
    head_pivot.parent = root
    bpy.context.scene.collection.objects.link(head_pivot)

    bm_head = bmesh.new()
    # Heavy conical wild boar skull tapering into long rooting snout
    add_tube(bm_head, [
        (0.0, 0.04, 0.04),
        (0.0, -0.18, 0.04),
        (0.0, -0.40, -0.04),
        (0.0, -0.60, -0.11),
    ], [0.29, 0.25, 0.165, 0.125], segs=12)
    # Flared flat boar snout disc
    add_cyl(bm_head, (0.0, -0.58, -0.11), (0.0, -0.66, -0.13), 0.125, 0.115, segs=12)
    # Pointed bristled wild ears angled up & outward
    for sx in (-1.0, 1.0):
        add_tube(bm_head, [
            (sx * 0.16, -0.06, 0.18),
            (sx * 0.24, -0.08, 0.30),
            (sx * 0.28, -0.08, 0.38),
        ], [0.065, 0.052, 0.014], segs=7)
        # Fierce dark eyes under brow ridge
        add_sphere(bm_head, (sx * 0.165, -0.22, 0.09), (0.032, 0.032, 0.030), subdiv=1)
        # Iconic bold curved ivory wild boar tusks sweeping outward & upward!
        add_tube(bm_head, [
            (sx * 0.11, -0.44, -0.14),
            (sx * 0.22, -0.52, -0.08),
            (sx * 0.28, -0.58, 0.05),
            (sx * 0.25, -0.57, 0.18),
        ], [0.046, 0.040, 0.028, 0.008], segs=8)

    def boar_head_col(co, fn):
        # Ivory tusks
        if abs(co.x) > 0.13 and co.y < -0.40 and co.z < 0.20:
            tip = clamp((co.z + 0.14) / 0.32)
            return lerp3((0.84, 0.78, 0.64), (0.98, 0.96, 0.90), tip)
        if abs(co.x) > 0.145 and -0.26 < co.y < -0.18 and 0.05 < co.z < 0.13:
            return (0.05, 0.04, 0.04)  # glossy eyes
        if co.y < -0.57:
            return (0.34, 0.24, 0.22)  # leathery snout disc
        return lerp3((0.20, 0.14, 0.10), (0.42, 0.30, 0.20), clamp(fn.z * 0.5 + 0.5))

    attach_mesh(head_pivot, "BoarHead", finalize_colored_mesh(bm_head, "boar_head", mats["wildlife"], boar_head_col, smooth=True), "wildlife")
    return root


def _add_gable_roof(bm, cx, cy, z_base, width_x, depth_y, ridge_h):
    """Crisp upright peaked Gothic cathedral gable roof prism (ridge along X)."""
    hx, hy = width_x * 0.5, depth_y * 0.5
    v_fl = bm.verts.new((cx - hx, cy - hy, z_base))
    v_fr = bm.verts.new((cx + hx, cy - hy, z_base))
    v_br = bm.verts.new((cx + hx, cy + hy, z_base))
    v_bl = bm.verts.new((cx - hx, cy + hy, z_base))
    v_rl = bm.verts.new((cx - hx, cy, z_base + ridge_h))
    v_rr = bm.verts.new((cx + hx, cy, z_base + ridge_h))
    bm.faces.new((v_fl, v_fr, v_br, v_bl))
    bm.faces.new((v_fl, v_fr, v_rr, v_rl))
    bm.faces.new((v_br, v_bl, v_rl, v_rr))
    bm.faces.new((v_bl, v_fl, v_rl))
    bm.faces.new((v_fr, v_br, v_rr))


# ---------------------------------------------------------------------------
# 3. SCULPTED GILDED SACRED RELIC (relic:sacred) — ORNATE MEDIEVAL RELIQUARY
# ---------------------------------------------------------------------------
def build_sacred_relic(mats):
    root = make_root("relic:sacred")

    # Carved octagonal stepped stone altar plinth grounded at z = 0
    bm_stone = bmesh.new()
    add_cyl(bm_stone, (0, 0, -0.08), (0, 0, 0.22), 1.08, 0.96, segs=8)
    add_cyl(bm_stone, (0, 0, 0.22), (0, 0, 0.48), 0.84, 0.74, segs=8)
    add_cyl(bm_stone, (0, 0, 0.48), (0, 0, 0.64), 0.78, 0.68, segs=8)
    attach_mesh(root, "RelicPlinth", finalize_colored_mesh(
        bm_stone, "relic_plinth", mats["stone"],
        lambda co, fn: lerp3((0.46, 0.45, 0.42), (0.76, 0.74, 0.68), clamp(co.z * 1.1 + fn.z * 0.3)),
        smooth=False,
    ), "stone")

    # Ornate gilded gothic cathedral reliquary chest + peaked roof + corner spires + crowned cross finial
    bm_gold = bmesh.new()
    # Fluted chalice pedestal
    add_cyl(bm_gold, (0, 0, 0.62), (0, 0, 1.02), 0.34, 0.20, segs=10)
    add_sphere(bm_gold, (0, 0, 0.84), (0.28, 0.28, 0.12), subdiv=2)
    add_cyl(bm_gold, (0, 0, 1.00), (0, 0, 1.14), 0.42, 0.46, segs=8)
    # Cathedral casket body + true peaked Gothic gable roof
    add_box(bm_gold, (0, 0, 1.38), (0.68, 0.46, 0.48))
    add_box(bm_gold, (0, 0, 1.65), (0.74, 0.52, 0.08))
    _add_gable_roof(bm_gold, 0.0, 0.0, 1.69, 0.70, 0.48, 0.34)
    # Ornate Gothic arcade pilasters along front/back casket faces
    for sx in (-0.20, 0.0, 0.20):
        for sy in (-0.235, 0.235):
            add_cyl(bm_gold, (sx, sy, 1.15), (sx, sy, 1.62), 0.028, 0.026, segs=6)
    # 4 gilded Gothic corner turret spires
    for sx in (-0.33, 0.33):
        for sy in (-0.22, 0.22):
            add_cyl(bm_gold, (sx, sy, 1.14), (sx, sy, 1.74), 0.055, 0.048, segs=6)
            add_cyl(bm_gold, (sx, sy, 1.74), (sx, sy, 2.06), 0.065, 0.006, segs=6)
    # Soaring crowned cross finial
    add_cyl(bm_gold, (0, 0, 2.01), (0, 0, 2.68), 0.052, 0.042, segs=8)
    add_cyl(bm_gold, (-0.26, 0, 2.42), (0.26, 0, 2.42), 0.046, 0.046, segs=8)
    add_sphere(bm_gold, (0, 0, 2.42), (0.095, 0.095, 0.095), subdiv=2)
    attach_mesh(root, "RelicCasket", finalize_colored_mesh(
        bm_gold, "relic_casket", mats["gold"],
        lambda co, fn: lerp3((0.76, 0.56, 0.18), (1.00, 0.88, 0.42), clamp((co.z - 0.6) / 2.0 + fn.z * 0.25)),
        smooth=False,
    ), "gold")

    # Floating golden rotating halo ring + cardinal light orbs!
    bm_halo = bmesh.new()
    add_torus(bm_halo, (0, 0, 1.62), 0.92, 0.055, maj_segs=24, min_segs=8, rot=(math.pi * 0.5, 0.0, 0.0))
    for i in range(4):
        ang = i * math.pi * 0.5
        add_sphere(bm_halo, (math.cos(ang) * 0.92, 0.0, 1.62 + math.sin(ang) * 0.92), (0.08, 0.08, 0.08), subdiv=1)
    attach_mesh(root, "RelicHalo", finalize_colored_mesh(
        bm_halo, "relic_halo", mats["relic"],
        lambda co, fn: (1.0, 0.90, 0.48),
        smooth=True,
    ), "relic", extra={"relicHalo": True})
    return root


# ---------------------------------------------------------------------------
# SHARED HELPERS FOR IMPERIAL UNITS (#5B)
# ---------------------------------------------------------------------------
def _add_kite_prism(bm, cx, cy, cz, w_top, w_bot, h, depth, y_dir=-1.0):
    hw_t, hw_b, hh, hd = w_top * 0.5, w_bot * 0.5, h * 0.5, depth * 0.5
    front_y = cy + y_dir * hd
    back_y = cy - y_dir * hd
    vf = [
        bm.verts.new((cx - hw_t, front_y, cz + hh)),
        bm.verts.new((cx + hw_t, front_y, cz + hh)),
        bm.verts.new((cx + hw_b, front_y, cz - hh * 0.35)),
        bm.verts.new((cx, front_y, cz - hh)),
        bm.verts.new((cx - hw_b, front_y, cz - hh * 0.35)),
    ]
    vb = [
        bm.verts.new((cx - hw_t, back_y, cz + hh)),
        bm.verts.new((cx + hw_t, back_y, cz + hh)),
        bm.verts.new((cx + hw_b, back_y, cz - hh * 0.35)),
        bm.verts.new((cx, back_y, cz - hh)),
        bm.verts.new((cx - hw_b, back_y, cz - hh * 0.35)),
    ]
    bm.faces.new(vf)
    bm.faces.new(list(reversed(vb)))
    for i in range(5):
        ni = (i + 1) % 5
        bm.faces.new((vf[i], vb[i], vb[ni], vf[ni]))


def _add_draped_panel(bm, top_quad, bot_quad):
    """Build a closed contoured drapery slab between a top 4-pt loop and bottom 4-pt loop."""
    vt = [bm.verts.new(p) for p in top_quad]
    vb = [bm.verts.new(p) for p in bot_quad]
    bm.faces.new(vt)
    bm.faces.new(list(reversed(vb)))
    for i in range(4):
        ni = (i + 1) % 4
        bm.faces.new((vt[i], vb[i], vb[ni], vt[ni]))


def _add_paladin_barding(root, col, prefix, mats, created, fwd):
    def make_b(suffix, role, fn, smooth=False):
        bm = bmesh.new()
        fn(bm)
        obj = add_unit_part(root, col, f"{prefix}_{suffix}", bm, role, mats, motion_dict=None, smooth=smooth)
        if obj is not None:
            created.append(obj)

    # Full Contoured Heraldic Caparison Cloth Skirts (tucked cleanly under saddle, zero gaps, clear of horse legs!)
    def build_caparison(bm):
        for side in (-1.0, 1.0):
            # Inner/outer X tucking cleanly into the horse barrel at z=1.54 and flaring out smoothly to z=1.02
            xi_t, xo_t = side * 0.30, side * 0.39
            xi_b, xo_b = side * 0.37, side * 0.45
            y_f, y_b = fwd * 0.62, -fwd * 0.66
            y_f_b, y_b_b = fwd * 0.68, -fwd * 0.72
            if side > 0:
                tq = [(xi_t, y_f, 1.54), (xo_t, y_f, 1.54), (xo_t, y_b, 1.54), (xi_t, y_b, 1.54)]
                bq = [(xi_b, y_f_b, 1.02), (xo_b, y_f_b, 1.02), (xo_b, y_b_b, 1.02), (xi_b, y_b_b, 1.02)]
            else:
                tq = [(xo_t, y_f, 1.54), (xi_t, y_f, 1.54), (xi_t, y_b, 1.54), (xo_t, y_b, 1.54)]
                bq = [(xo_b, y_f_b, 1.02), (xi_b, y_f_b, 1.02), (xi_b, y_b_b, 1.02), (xo_b, y_b_b, 1.02)]
            _add_draped_panel(bm, tq, bq)
        # Front chest drapery & rear crupper drapery wrapping tightly around torso
        add_box(bm, (0.0, fwd * 0.72, 1.24), (0.64, 0.10, 0.42), rot=(fwd * 0.24, 0.0, 0.0))
        add_box(bm, (0.0, -fwd * 0.74, 1.26), (0.66, 0.10, 0.42), rot=(-fwd * 0.20, 0.0, 0.0))
    make_b("PaladinCaparison", "team", build_caparison)

    # Gilded Caparison Hem Trim + Heraldic Chest Medallion + Armored Chamfron Crest
    def build_gilt(bm):
        for side in (-1.0, 1.0):
            add_box(bm, (side * 0.43, -fwd * 0.02, 1.01), (0.075, 1.42, 0.065), rot=(0.0, side * 0.10, 0.0))
            add_box(bm, (side * 0.41, -fwd * 0.02, 1.49), (0.055, 1.28, 0.05))
        add_box(bm, (0.0, fwd * 0.76, 1.02), (0.68, 0.08, 0.065))
        add_box(bm, (0.0, -fwd * 0.78, 1.04), (0.70, 0.08, 0.065))
        # Gilded chest medallion boss on peytral
        add_sphere(bm, (0.0, fwd * 0.80, 1.38), (0.14, 0.07, 0.14), subdiv=2)
        # Gilded chamfron forehead ridge & proud warhorse brow spike!
        add_box(bm, (0.0, fwd * 1.12, 2.22), (0.11, 0.34, 0.065), rot=(-fwd * 0.42, 0.0, 0.0))
        add_cyl(bm, (0.0, fwd * 1.08, 2.24), (0.0, fwd * 1.18, 2.48), 0.042, 0.010, segs=6)
    make_b("PaladinHorseGilt", "gold", build_gilt, smooth=True)

    # Sleek Contoured Steel Peytral Chestplate, Crupper Guard, Neck Crinet & Chamfron Faceplate (NO lumpy spheres!)
    def build_steel_barding(bm):
        # Contoured beveled steel peytral breastplate hugging horse chest
        add_box(bm, (0.0, fwd * 0.72, 1.42), (0.68, 0.16, 0.24), rot=(fwd * 0.28, 0.0, 0.0))
        for side in (-1.0, 1.0):
            add_box(bm, (side * 0.36, fwd * 0.62, 1.42), (0.14, 0.24, 0.24), rot=(0.0, 0.0, side * fwd * 0.55))
        # Sleek rear crupper steel band hugging hindquarters
        add_box(bm, (0.0, -fwd * 0.74, 1.44), (0.68, 0.14, 0.20), rot=(-fwd * 0.25, 0.0, 0.0))
        # Overlapping armored steel neck crinet plates along arched horse neck
        for i in range(4):
            t = i / 3.0
            ny = fwd * (0.52 + t * 0.36)
            nz = 1.62 + t * 0.48
            add_box(bm, (0.0, ny, nz), (0.28 - t * 0.04, 0.14, 0.12), rot=(-fwd * 0.38, 0.0, 0.0))
        # Fitted steel chamfron faceplate over horse forehead & bridge of nose
        add_box(bm, (0.0, fwd * 1.08, 2.16), (0.24, 0.36, 0.11), rot=(-fwd * 0.44, 0.0, 0.0))
    make_b("PaladinHorseSteel", "steel", build_steel_barding, smooth=False)


# ---------------------------------------------------------------------------
# 4. IMPERIAL HALBERDIER (unit:halberdier) — POLEAXE HALBERD + STEEL SALLET
# ---------------------------------------------------------------------------
def build_unit_halberdier(mats):
    col = bpy.context.scene.collection
    root, anc, j = load_studio_figure(
        PROJECT_ROOT,
        src_unit_type="swordsman",
        new_asset_key="unit:halberdier",
        mats=mats,
        col=col,
        strip_suffixes=("_Figure23", "_Figure24", "_Figure25", "_Figure26", "_Figure7", "_Figure8", "_Figure3", "_Figure4"),
        replace_horse_legs=False,
        armor_override="steel",
    )
    hr, hl, hc, fwd, prefix = anc["hr"], anc["hl"], anc["hc"], anc["fwd"], anc["prefix"]
    back = -fwd
    created = []

    def make_gear(suffix, role, motion_dict, fn, smooth=False):
        bm = bmesh.new()
        fn(bm)
        obj = add_unit_part(root, col, f"{prefix}_{suffix}", bm, role, mats, motion_dict, smooth=smooth)
        if obj is not None:
            created.append(obj)

    # A. Fluted Steel Gothic Sallet-Kettle Helm + Gilded Ridge + Team Plume
    hz = hc.z + 0.11
    def build_sallet_steel(bm):
        add_sphere(bm, (0.0, hc.y, hz + 0.06), (0.20, 0.22, 0.19), subdiv=2)
        add_cyl(bm, (0.0, hc.y, hz - 0.03), (0.0, hc.y, hz + 0.06), 0.30, 0.21, segs=14)
        # Swept rear sallet neck-tail guard
        add_box(bm, (0.0, hc.y + back * 0.22, hz - 0.05), (0.28, 0.20, 0.08), rot=(-fwd * 0.45, 0.0, 0.0))
    make_gear("SalletSteel", "steel", j["head"], build_sallet_steel, smooth=True)

    def build_sallet_gold(bm):
        add_cyl(bm, (0.0, hc.y, hz + 0.04), (0.0, hc.y, hz + 0.08), 0.22, 0.22, segs=14)
        add_box(bm, (0.0, hc.y, hz + 0.24), (0.055, 0.28, 0.09))
    make_gear("SalletCrest", "gold", j["head"], build_sallet_gold)

    def build_sallet_plume(bm):
        add_cyl(bm, (0.0, hc.y + back * 0.06, hz + 0.28), (0.0, hc.y + back * 0.34, hz + 0.44), 0.068, 0.022, segs=8)
    make_gear("SalletPlume", "team", j["head"], build_sallet_plume, smooth=True)

    # B. Gilded Waist Belt, Sculpted Heraldic Tabard & Sleek Fitted Pauldrons (uses native sculpted steel cuirass!)
    def build_belt_trim(bm):
        add_box(bm, (0.0, fwd * 0.20, 1.38), (0.44, 0.075, 0.09))
        # Gilded Gothic chest chevron edging hugging the native breastplate
        add_box(bm, (-0.11, fwd * 0.22, 1.76), (0.20, 0.04, 0.045), rot=(0.0, 0.42, 0.0))
        add_box(bm, (0.11, fwd * 0.22, 1.76), (0.20, 0.04, 0.045), rot=(0.0, -0.42, 0.0))
    make_gear("HalberdierBelt", "gold", j["torso"], build_belt_trim)

    def build_tabard(bm):
        _add_kite_prism(bm, 0.0, fwd * 0.20, 1.16, 0.34, 0.22, 0.40, 0.036, y_dir=fwd)
    make_gear("HalberdierTabard", "team", j["torso"], build_tabard)

    for side, m_arm, tag in ((-1, j["arm_l"], "L"), (1, j["arm_r"], "R")):
        def build_pauldron(bm, s=side):
            add_sphere(bm, (s * 0.35, 0.0, 1.93), (0.145, 0.155, 0.115), subdiv=2)
            add_box(bm, (s * 0.40, 0.0, 1.82), (0.12, 0.18, 0.09), rot=(0.0, s * 0.42, 0.0))
        make_gear(f"PauldronSteel{tag}", "steel", m_arm, build_pauldron, smooth=True)

    cape = add_flowing_cape(
        root, col, f"{prefix}_HalberdCape", "team", mats, j["cape"],
        z_top=1.96, length=0.92, width_top=0.52, width_flare=0.22, fwd_sign=fwd,
    )
    if cape is not None:
        created.append(cape)

    # C. Iconic Imperial Poleaxe Halberd seated cleanly THROUGH Right Hand (`fore_r`)
    h_dir = Vector((-0.03, fwd * 0.34, 0.940)).normalized()
    h_hand = Vector((hr.x - 0.01, hr.y + fwd * 0.02, hr.z))
    h_butt = h_hand - h_dir * 0.88
    h_collar = h_hand + h_dir * 1.18
    h_tip = h_hand + h_dir * 1.92

    def build_pole(bm):
        add_cyl(bm, h_butt, h_collar, 0.034, 0.036, segs=8)
    make_gear("HalberdShaft", "darkwood", j["fore_r"], build_pole)

    def build_collar_gold(bm):
        add_cyl(bm, h_collar - h_dir * 0.14, h_collar + h_dir * 0.06, 0.050, 0.050, segs=8)
        add_sphere(bm, h_butt, (0.048, 0.048, 0.048), subdiv=1)
    make_gear("HalberdCollar", "gold", j["fore_r"], build_collar_gold, smooth=True)

    def build_halberd_head(bm):
        # Tall armored thrusting spear spike
        add_cyl(bm, h_collar, h_tip, 0.062, 0.008, segs=4)
        # Sculpted curved crescent poleaxe blade sweeping forward along `fwd`
        ax_base = h_collar + h_dir * 0.16
        add_box(bm, ax_base + Vector((0.0, fwd * 0.16, 0.02)), (0.036, 0.28, 0.26), rot=(-fwd * 0.25, 0.0, 0.0))
        add_box(bm, ax_base + Vector((0.0, fwd * 0.29, 0.16)), (0.028, 0.16, 0.22), rot=(-fwd * 0.58, 0.0, 0.0))
        add_box(bm, ax_base + Vector((0.0, fwd * 0.27, -0.14)), (0.028, 0.16, 0.22), rot=(fwd * 0.42, 0.0, 0.0))
        # Rear armor-piercing fluke beak spike
        beak_base = h_collar + h_dir * 0.18
        beak_tip = beak_base + Vector((0.0, back * 0.34, -0.05))
        add_cyl(bm, beak_base, beak_tip, 0.054, 0.010, segs=4)
    make_gear("HalberdHead", "steel", j["fore_r"], build_halberd_head)

    # Crisp tilted Gothic Steel & Gold Buckler Targe on outer Left Forearm (`fore_l`, clear of fist!)
    bx, by, bz = hl.x - 0.075, hl.y + fwd * 0.08, hl.z + 0.04
    def build_buckler_steel(bm):
        add_cyl(bm, (bx - 0.025, by, bz), (bx + 0.025, by, bz), 0.21, 0.21, segs=12)
    make_gear("BucklerSteel", "steel", j["fore_l"], build_buckler_steel, smooth=True)

    def build_buckler_gold(bm):
        add_sphere(bm, (bx - 0.035, by, bz), (0.045, 0.085, 0.085), subdiv=2)
    make_gear("BucklerBoss", "gold", j["fore_l"], build_buckler_gold, smooth=True)

    bpy.context.view_layer.update()
    bake_figure_ao(root, created)
    return root


# ---------------------------------------------------------------------------
# 5. IMPERIAL CHAMPION (unit:champion) — CROWNED ARMET + GREATSWORD + ROYAL CAPE
# ---------------------------------------------------------------------------
def build_unit_champion(mats):
    col = bpy.context.scene.collection
    root, anc, j = load_studio_figure(
        PROJECT_ROOT,
        src_unit_type="swordsman",
        new_asset_key="unit:champion",
        mats=mats,
        col=col,
        strip_suffixes=("_Figure23", "_Figure24", "_Figure25", "_Figure26", "_Figure7", "_Figure8", "_Figure3", "_Figure4"),
        replace_horse_legs=False,
        armor_override="steel",
    )
    hr, hl, hc, fwd, prefix = anc["hr"], anc["hl"], anc["hc"], anc["fwd"], anc["prefix"]
    back = -fwd
    created = []

    def make_gear(suffix, role, motion_dict, fn, smooth=False):
        bm = bmesh.new()
        fn(bm)
        obj = add_unit_part(root, col, f"{prefix}_{suffix}", bm, role, mats, motion_dict, smooth=smooth)
        if obj is not None:
            created.append(obj)

    # A. Visored Steel Armet Helmet + Gilded Crown Diadem + Sweeping Team Plume
    hz = hc.z + 0.10
    def build_armet(bm):
        add_sphere(bm, (0.0, hc.y, hz + 0.06), (0.21, 0.23, 0.22), subdiv=2)
        # Pointed knightly bellows visor facing forward
        add_cyl(bm, (0.0, hc.y + fwd * 0.12, hz + 0.03), (0.0, hc.y + fwd * 0.30, hz + 0.01), 0.15, 0.055, segs=6)
    make_gear("ArmetSteel", "steel", j["head"], build_armet, smooth=True)

    def build_armet_gold(bm):
        add_cyl(bm, (0.0, hc.y, hz + 0.12), (0.0, hc.y, hz + 0.17), 0.225, 0.225, segs=12)
        add_box(bm, (0.0, hc.y, hz + 0.27), (0.055, 0.26, 0.09))
    make_gear("ArmetCrown", "gold", j["head"], build_armet_gold, smooth=True)

    def build_armet_plume(bm):
        add_tube(bm, [
            (0.0, hc.y + fwd * 0.04, hz + 0.32),
            (0.0, hc.y + back * 0.14, hz + 0.48),
            (0.0, hc.y + back * 0.42, hz + 0.36),
            (0.0, hc.y + back * 0.54, hz + 0.14),
        ], [0.062, 0.088, 0.065, 0.022], segs=8)
    make_gear("ArmetPlume", "team", j["head"], build_armet_plume, smooth=True)

    # B. Sleek Fitted Gilded Fluted Pauldrons + Royal Surcoat + Billowing Battle Cape
    for side, m_arm, tag in ((-1, j["arm_l"], "L"), (1, j["arm_r"], "R")):
        def build_p_steel(bm, s=side):
            add_sphere(bm, (s * 0.36, 0.0, 1.94), (0.155, 0.165, 0.125), subdiv=2)
            add_box(bm, (s * 0.41, 0.0, 1.83), (0.13, 0.19, 0.10), rot=(0.0, s * 0.42, 0.0))
        make_gear(f"PauldronSteel{tag}", "steel", m_arm, build_p_steel, smooth=True)

        def build_p_gold(bm, s=side):
            add_box(bm, (s * 0.36, 0.0, 2.02), (0.11, 0.19, 0.045), rot=(0.0, s * 0.28, 0.0))
        make_gear(f"PauldronGold{tag}", "gold", m_arm, build_p_gold)

    def build_surcoat(bm):
        _add_kite_prism(bm, 0.0, fwd * 0.20, 1.18, 0.35, 0.24, 0.40, 0.038, y_dir=fwd)
    make_gear("ChampionTabard", "team", j["torso"], build_surcoat)

    def build_belt_gold(bm):
        add_box(bm, (0.0, fwd * 0.21, 1.38), (0.46, 0.08, 0.10))
    make_gear("ChampionBelt", "gold", j["torso"], build_belt_gold)

    cape = add_flowing_cape(
        root, col, f"{prefix}_ChampionCape", "team", mats, j["cape"],
        z_top=1.98, length=1.14, width_top=0.58, width_flare=0.26, fwd_sign=fwd,
    )
    if cape is not None:
        created.append(cape)

    # C. Massive Imperial Greatsword in Right Hand (`fore_r`)
    s_dir = Vector((0.0, fwd * 0.72, 0.694)).normalized()
    s_hand = Vector((hr.x, hr.y, hr.z))
    s_pom = s_hand - s_dir * 0.34
    s_guard = s_hand + s_dir * 0.18
    s_tip = s_hand + s_dir * 1.62

    def build_sword_hilt(bm):
        add_cyl(bm, s_pom, s_guard, 0.036, 0.036, segs=7)
        add_sphere(bm, s_pom, (0.072, 0.072, 0.072), subdiv=1)
        # Wide gilded crossguard
        add_box(bm, s_guard, (0.44, 0.08, 0.08))
    make_gear("GreatswordHilt", "gold", j["fore_r"], build_sword_hilt, smooth=True)

    def build_sword_blade(bm):
        # Broad tapered double-edged steel greatsword blade
        add_cyl(bm, s_guard, s_tip - s_dir * 0.24, 0.085, 0.056, segs=4)
        add_cyl(bm, s_tip - s_dir * 0.24, s_tip, 0.056, 0.008, segs=4)
    make_gear("GreatswordBlade", "steel", j["fore_r"], build_sword_blade)

    # D. Gilded Heraldic Heater Shield on Left Forearm (`fore_l`)
    sx, sy, sz = hl.x - 0.06, hl.y + fwd * 0.16, hl.z + 0.04
    def build_shield_gold(bm):
        add_box(bm, (sx, sy, sz), (0.095, 0.52, 0.86))
    make_gear("HeaterRim", "gold", j["fore_l"], build_shield_gold)

    def build_shield_team(bm):
        add_box(bm, (sx - 0.035, sy + fwd * 0.02, sz), (0.055, 0.42, 0.72))
    make_gear("HeaterFace", "team", j["fore_l"], build_shield_team)

    bpy.context.view_layer.update()
    bake_figure_ao(root, created)
    return root


# ---------------------------------------------------------------------------
# 6. IMPERIAL ARBALESTER (unit:arbalester) — FORGED STEEL ARBALEST CROSSBOW
# ---------------------------------------------------------------------------
def build_unit_arbalester(mats):
    col = bpy.context.scene.collection
    root, anc, j = load_studio_figure(
        PROJECT_ROOT,
        src_unit_type="archer",
        new_asset_key="unit:arbalester",
        mats=mats,
        col=col,
        strip_suffixes=("_Figure19", "_Figure20", "_Figure21", "_Figure22", "_Figure6"),
        replace_horse_legs=False,
    )
    hr, hl, hc, fwd, prefix = anc["hr"], anc["hl"], anc["hc"], anc["fwd"], anc["prefix"]
    back = -fwd
    created = []

    def make_gear(suffix, role, motion_dict, fn, smooth=False):
        bm = bmesh.new()
        fn(bm)
        obj = add_unit_part(root, col, f"{prefix}_{suffix}", bm, role, mats, motion_dict, smooth=smooth)
        if obj is not None:
            created.append(obj)

    # A. Visored Steel Sallet-Kettle Helm + Gilded Band + Feather Plume
    hz = hc.z + 0.10
    def build_helm_steel(bm):
        add_sphere(bm, (0.0, hc.y, hz + 0.06), (0.20, 0.22, 0.18), subdiv=2)
        add_cyl(bm, (0.0, hc.y, hz - 0.03), (0.0, hc.y, hz + 0.06), 0.30, 0.21, segs=14)
    make_gear("ArbalestHelm", "steel", j["head"], build_helm_steel, smooth=True)

    def build_helm_gold(bm):
        add_cyl(bm, (0.0, hc.y, hz + 0.05), (0.0, hc.y, hz + 0.09), 0.22, 0.22, segs=14)
    make_gear("ArbalestBand", "gold", j["head"], build_helm_gold, smooth=True)

    def build_feather(bm):
        add_cyl(bm, (0.14, hc.y, hz + 0.12), (0.26, hc.y + back * 0.24, hz + 0.44), 0.048, 0.015, segs=6)
    make_gear("ArbalestPlume", "team", j["head"], build_feather, smooth=True)

    # B. Contoured Leather Cross-Baldric, Gilded Waist Belt, Quiver & Fitted Steel Pauldrons (NO flat chest box!)
    def build_baldric(bm):
        add_cyl(bm, (-0.21, fwd * 0.19, 1.90), (0.22, fwd * 0.20, 1.38), 0.042, 0.042, segs=6)
        add_cyl(bm, (-0.18, back * 0.19, 1.90), (0.20, back * 0.19, 1.38), 0.042, 0.042, segs=6)
    make_gear("ArbalestBaldric", "leather", j["torso"], build_baldric)

    def build_brigandine_trim(bm):
        # Gilded buckle belt & chest badge hugging sculpted archer tunic
        add_box(bm, (0.0, fwd * 0.20, 1.38), (0.44, 0.065, 0.085))
        add_sphere(bm, (0.0, fwd * 0.22, 1.72), (0.095, 0.045, 0.095), subdiv=2)
    make_gear("ArbalestBelt", "gold", j["torso"], build_brigandine_trim, smooth=True)

    def build_quiver(bm):
        add_cyl(bm, (-0.16, back * 0.23, 1.28), (0.12, back * 0.25, 1.84), 0.092, 0.105, segs=8)
    make_gear("BoltQuiver", "leather", j["torso"], build_quiver, smooth=True)

    def build_bolts(bm):
        for ox in (-0.04, 0.02, 0.08):
            add_cyl(bm, (0.08 + ox, back * 0.25, 1.78), (0.18 + ox, back * 0.27, 2.08), 0.022, 0.006, segs=5)
    make_gear("QuiverBolts", "gold", j["torso"], build_bolts)

    for side, m_arm, tag in ((-1, j["arm_l"], "L"), (1, j["arm_r"], "R")):
        def build_pauldron(bm, s=side):
            add_sphere(bm, (s * 0.35, 0.0, 1.93), (0.135, 0.145, 0.105), subdiv=2)
        make_gear(f"ArbalestPauldron{tag}", "steel", m_arm, build_pauldron, smooth=True)

    cape = add_flowing_cape(
        root, col, f"{prefix}_ArbalestCape", "team", mats, j["cape"],
        z_top=1.96, length=0.94, width_top=0.52, width_flare=0.20, fwd_sign=fwd,
    )
    if cape is not None:
        created.append(cape)

    # C. Authentic Proportioned Medieval Steel Arbalest Crossbow held forward IN Right Hand (`fore_r`)
    cx, cy, cz = hr.x - 0.02, hr.y + fwd * 0.22, hr.z + 0.06
    def build_stock(bm):
        # Tapered darkwood crossbow tiller stock passing cleanly through right hand
        add_box(bm, (cx, cy, cz), (0.092, 0.76, 0.096), rot=(-fwd * 0.08, 0.0, 0.0))
    make_gear("ArbalestStock", "darkwood", j["fore_r"], build_stock)

    def build_steel_prod(bm):
        # Gracefully arched forged steel bow prod (~0.70 span, swept back organically!)
        for s in (-1.0, 1.0):
            p0 = (cx, cy + fwd * 0.34, cz + 0.03)
            p1 = (cx + s * 0.20, cy + fwd * 0.30, cz + 0.03)
            p2 = (cx + s * 0.35, cy + fwd * 0.20, cz + 0.03)
            add_cyl(bm, p0, p1, 0.038, 0.032, segs=6)
            add_cyl(bm, p1, p2, 0.032, 0.020, segs=6)
            # Taut bowstring drawn back to the rolling nut!
            add_cyl(bm, p2, (cx, cy - fwd * 0.05, cz + 0.05), 0.011, 0.011, segs=5)
        # Front forged steel spanning stirrup loop
        add_box(bm, (cx, cy + fwd * 0.44, cz + 0.02), (0.16, 0.11, 0.036))
        # Loaded steel quarrel bolt along top groove
        add_cyl(bm, (cx, cy - fwd * 0.06, cz + 0.075), (cx, cy + fwd * 0.48, cz + 0.095), 0.020, 0.007, segs=6)
    make_gear("ArbalestProd", "steel", j["fore_r"], build_steel_prod)

    def build_windlass(bm):
        add_box(bm, (cx, cy - fwd * 0.22, cz + 0.02), (0.13, 0.11, 0.10))
        add_box(bm, (cx, cy + fwd * 0.34, cz + 0.03), (0.12, 0.075, 0.095))
    make_gear("ArbalestWindlass", "gold", j["fore_r"], build_windlass)

    bpy.context.view_layer.update()
    bake_figure_ao(root, created)
    return root


# ---------------------------------------------------------------------------
# 7. IMPERIAL PALADIN (unit:paladin) — BARDED WARHORSE + WINGED GREATHELM + LANCE
# ---------------------------------------------------------------------------
def build_unit_paladin(mats):
    col = bpy.context.scene.collection
    root, anc, j = load_studio_figure(
        PROJECT_ROOT,
        src_unit_type="knight",
        new_asset_key="unit:paladin",
        mats=mats,
        col=col,
        strip_suffixes=("_Figure23", "_Figure24", "_Figure7", "_Figure8"),
        replace_horse_legs=True,
        horse_coat_role="horse",
        armor_override="steel",
    )
    hr, hl, hc, fwd, prefix = anc["hr"], anc["hl"], anc["hc"], anc["fwd"], anc["prefix"]
    back = -fwd
    created = []

    def make_gear(suffix, role, motion_dict, fn, smooth=False):
        bm = bmesh.new()
        fn(bm)
        obj = add_unit_part(root, col, f"{prefix}_{suffix}", bm, role, mats, motion_dict, smooth=smooth)
        if obj is not None:
            created.append(obj)

    # Full Armored Gilded Warhorse Barding & Chamfron
    _add_paladin_barding(root, col, prefix, mats, created, fwd=fwd)

    # A. Crowned Winged Steel Greathelm + Sweeping Royal Plume (`head`)
    hz = hc.z + 0.10
    def build_greathelm(bm):
        add_cyl(bm, (0.0, hc.y, hz - 0.06), (0.0, hc.y, hz + 0.26), 0.21, 0.19, segs=12)
        add_sphere(bm, (0.0, hc.y, hz + 0.25), (0.19, 0.19, 0.09), subdiv=2)
    make_gear("PaladinHelm", "steel", j["head"], build_greathelm, smooth=True)

    def build_wings_gold(bm):
        # Gilded crown circlet + iconic flared Paladin helm wings!
        add_cyl(bm, (0.0, hc.y, hz + 0.17), (0.0, hc.y, hz + 0.22), 0.225, 0.225, segs=12)
        for s in (-1.0, 1.0):
            add_box(bm, (s * 0.26, hc.y + back * 0.05, hz + 0.26), (0.18, 0.26, 0.055), rot=(0.25, -s * 0.65, s * 0.25))
            add_box(bm, (s * 0.34, hc.y + back * 0.10, hz + 0.38), (0.14, 0.22, 0.048), rot=(0.35, -s * 0.80, s * 0.20))
    make_gear("PaladinWings", "gold", j["head"], build_wings_gold)

    def build_plume(bm):
        add_tube(bm, [
            (0.0, hc.y, hz + 0.32),
            (0.0, hc.y + back * 0.20, hz + 0.50),
            (0.0, hc.y + back * 0.48, hz + 0.34),
        ], [0.065, 0.088, 0.028], segs=8)
    make_gear("PaladinPlume", "team", j["head"], build_plume, smooth=True)

    # B. Sleek Fitted Steel & Gold Pauldrons + Billowing Paladin Cape
    for side, m_arm, tag in ((-1, j["arm_l"], "L"), (1, j["arm_r"], "R")):
        def build_p_steel(bm, s=side):
            add_sphere(bm, (s * 0.37, 0.0, 2.72), (0.16, 0.17, 0.13), subdiv=2)
        make_gear(f"PaladinPauldron{tag}", "steel", m_arm, build_p_steel, smooth=True)

        def build_p_gold(bm, s=side):
            add_box(bm, (s * 0.37, 0.0, 2.81), (0.12, 0.20, 0.048), rot=(0.0, s * 0.30, 0.0))
        make_gear(f"PaladinPauldronGold{tag}", "gold", m_arm, build_p_gold)

    cape = add_flowing_cape(
        root, col, f"{prefix}_PaladinCape", "team", mats, j["cape"],
        z_top=2.76, length=1.18, width_top=0.58, width_flare=0.28, fwd_sign=fwd,
    )
    if cape is not None:
        created.append(cape)

    # C. Fluted Imperial Jousting Lance + Vamplate Guard + Heraldic Pennon (`fore_r`)
    l_dir = Vector((0.0, fwd * 0.96, 0.28)).normalized()
    l_hand = Vector((hr.x + 0.02, hr.y, hr.z))
    l_butt = l_hand - l_dir * 0.85
    l_vamp = l_hand + l_dir * 0.22
    l_tip = l_hand + l_dir * 2.55

    def build_lance_shaft(bm):
        add_cyl(bm, l_butt, l_tip, 0.054, 0.012, segs=8)
    make_gear("PaladinLance", "steel", j["fore_r"], build_lance_shaft, smooth=True)

    def build_vamplate(bm):
        # Conical gilded tournament vamplate handguard
        add_cyl(bm, l_vamp - l_dir * 0.06, l_vamp + l_dir * 0.26, 0.16, 0.062, segs=10)
    make_gear("PaladinVamplate", "gold", j["fore_r"], build_vamplate, smooth=True)

    def build_pennon(bm):
        p = l_hand + l_dir * 1.68
        add_box(bm, (p.x, p.y, p.z - 0.16), (0.042, 0.56, 0.24))
    make_gear("PaladinPennon", "team", j["fore_r"], build_pennon)

    # D. Gilded Royal Kite Shield on Left Arm (`fore_l`)
    sx, sy, sz = hl.x - 0.08, hl.y + fwd * 0.16, hl.z + 0.02
    def build_kite_gold(bm):
        add_box(bm, (sx, sy, sz), (0.10, 0.54, 0.96))
    make_gear("PaladinShieldRim", "gold", j["fore_l"], build_kite_gold)

    def build_kite_team(bm):
        add_box(bm, (sx - 0.038, sy + fwd * 0.02, sz), (0.055, 0.42, 0.80))
    make_gear("PaladinShieldFace", "team", j["fore_l"], build_kite_team)

    bpy.context.view_layer.update()
    bake_figure_ao(root, created)
    return root


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True)
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(argv)

    out_dir = Path(args.output)
    out_dir.mkdir(parents=True, exist_ok=True)

    clear_scene()
    mats = ensure_materials()

    roots = [
        build_wildlife_sheep(mats),
        build_wildlife_boar(mats),
        build_sacred_relic(mats),
        build_unit_halberdier(mats),
        build_unit_champion(mats),
        build_unit_arbalester(mats),
        build_unit_paladin(mats),
    ]
    for r in roots:
        r.location = (0.0, 0.0, 0.0)

    raw_glb = out_dir / "frontier-imperial-wildlife-raw.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(raw_glb),
        export_format="GLB",
        export_extras=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_vertex_color="ACTIVE",
        export_materials="EXPORT",
    )

    total_tris = sum(len(obj.data.polygons) for obj in bpy.data.objects if obj.type == "MESH")
    report = {
        "models": len(roots),
        "keys": [r["assetKey"] for r in roots],
        "meshes": sum(1 for obj in bpy.data.objects if obj.type == "MESH"),
        "polygons": total_tris,
    }
    (out_dir / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report))


if __name__ == "__main__":
    main()
