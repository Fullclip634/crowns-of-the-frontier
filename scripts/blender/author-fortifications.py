"""
Blender 4.5 LTS Authoring Script — World-Class 5-Civilization Fortifications Pack
=================================================================================
Generates 40 closed-manifold, unstretched, zero-gap low-poly 3D masonry assets
into `frontier-fortifications-raw.glb` (packed via gltfpack into
`src/assets3d/frontier-fortifications.glb`):

  5 civilizations (alder, sun, raven, iron, jade)
    × 2 tiers (stone, fortified)
    × 4 archetypes:
        - building:wall:{civ}:{tier}        (straight curtain wall, symmetrical crenellations)
        - building:wallcorner:{civ}:{tier}  (90° 4-way corner bastion + animated flag=True banner)
        - building:wallhub:{civ}:{tier}     (8-sided angled bastion hub + animated flag=True banner)
        - building:gate:{civ}:{tier}        (unstretched gatehouse, 0.00m portcullis jamb gap,
                                             zero passage ray hits, side footings, animated banners)

Coordinate convention (Blender -> Three.js via glTF Y-up export):
  Blender X -> Three.js X
  Blender Z -> Three.js Y (up)
  Blender -Y -> Three.js Z (front face = -Y in Blender -> +Z in Three.js)
"""
import argparse
import json
import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector


# All roles are guaranteed to exist in WorldView.materials / teamMaterials / roofMaterials.
MAT_SPECS = {
    "wood": ((0.54, 0.41, 0.27, 1.0), 0.88, 0.0),
    "darkwood": ((0.23, 0.17, 0.12, 1.0), 0.90, 0.0),
    "plaster": ((0.92, 0.87, 0.77, 1.0), 0.92, 0.0),
    "stone": ((0.70, 0.65, 0.57, 1.0), 0.88, 0.0),
    "stoneDark": ((0.44, 0.45, 0.42, 1.0), 0.90, 0.0),
    "brick": ((0.60, 0.36, 0.24, 1.0), 0.88, 0.0),
    "iron": ((0.30, 0.33, 0.36, 1.0), 0.50, 0.56),
    "steel": ((0.76, 0.80, 0.83, 1.0), 0.32, 0.62),
    "gold": ((0.84, 0.68, 0.26, 1.0), 0.38, 0.55),
    "glow": ((0.98, 0.44, 0.12, 1.0), 0.35, 0.0),
    "glass": ((0.86, 0.72, 0.44, 1.0), 0.26, 0.08),
    "snow": ((0.95, 0.95, 0.93, 1.0), 0.86, 0.0),
    "team": ((0.24, 0.52, 0.58, 1.0), 0.84, 0.0),
    "teamRoof": ((0.36, 0.54, 0.58, 1.0), 0.84, 0.0),
}


# Per-civilization architectural palette & styling tokens
CIV_STYLES = {
    "alder": {
        "wall_role": "stone",
        "fort_role": "stoneDark",
        "trim_role": "stoneDark",
        "accent_role": "stone",
        "roof_role": "teamRoof",
        "body_tint": (0.98, 0.96, 0.92),
        "fort_tint": (0.94, 0.97, 1.00),
        "trim_tint": (0.86, 0.85, 0.82),
        "plinth_tint": (0.88, 0.86, 0.82),
        "finial_role": "gold",
        "pole_role": "darkwood",
        "hoard_role": "darkwood",
    },
    "sun": {
        "wall_role": "stone",
        "fort_role": "stone",
        "trim_role": "brick",
        "accent_role": "plaster",
        "roof_role": "teamRoof",
        "body_tint": (1.00, 0.88, 0.68),
        "fort_tint": (0.96, 0.86, 0.70),
        "trim_tint": (0.96, 0.76, 0.52),
        "plinth_tint": (0.86, 0.74, 0.56),
        "finial_role": "gold",
        "pole_role": "wood",
        "hoard_role": "wood",
    },
    "raven": {
        "wall_role": "stoneDark",
        "fort_role": "stoneDark",
        "trim_role": "wood",
        "accent_role": "darkwood",
        "roof_role": "teamRoof",
        "body_tint": (0.82, 0.85, 0.89),
        "fort_tint": (0.76, 0.81, 0.88),
        "trim_tint": (0.88, 0.78, 0.64),
        "plinth_tint": (0.72, 0.75, 0.79),
        "finial_role": "iron",
        "pole_role": "darkwood",
        "hoard_role": "wood",
    },
    "iron": {
        "wall_role": "stoneDark",
        "fort_role": "stoneDark",
        "trim_role": "iron",
        "accent_role": "steel",
        "roof_role": "iron",
        "body_tint": (0.88, 0.90, 0.94),
        "fort_tint": (0.94, 0.96, 1.00),
        "trim_tint": (0.92, 0.92, 0.94),
        "plinth_tint": (0.76, 0.79, 0.84),
        "finial_role": "gold",
        "pole_role": "iron",
        "hoard_role": "iron",
    },
    "jade": {
        "wall_role": "stone",
        "fort_role": "stone",
        "trim_role": "brick",
        "accent_role": "plaster",
        "roof_role": "teamRoof",
        "body_tint": (0.95, 0.96, 0.94),
        "fort_tint": (0.92, 0.96, 0.98),
        "trim_tint": (0.98, 0.44, 0.34),
        "plinth_tint": (0.84, 0.86, 0.84),
        "finial_role": "gold",
        "pole_role": "brick",
        "hoard_role": "brick",
    },
}


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def init_materials():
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


class FortBuilder:
    def __init__(self, key, mats, parent=None, uv_scale=0.38):
        self.key = key
        self.mats = mats
        self.uv_scale = uv_scale
        self.buckets = {}
        if parent is None:
            self.root = bpy.data.objects.new(key, None)
            self.root["assetKey"] = key
        else:
            self.root = parent

    def _bm(self, role):
        bm = self.buckets.get(role)
        if bm is None:
            bm = bmesh.new()
            bm.loops.layers.uv.verify()
            bm.loops.layers.color.verify()
            self.buckets[role] = bm
        return bm

    def _paint(self, bm, faces, tint=(1.0, 1.0, 1.0), z_grad=0.0):
        uv_layer = bm.loops.layers.uv.verify()
        vc_layer = bm.loops.layers.color.verify()
        bmesh.ops.recalc_face_normals(bm, faces=faces)
        zs = [v.co.z for f in faces for v in f.verts]
        z_min = min(zs) if zs else 0.0
        z_span = max(0.01, max(zs) - z_min) if zs else 1.0
        for f in faces:
            f.normal_update()
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in f.loops:
                co = loop.vert.co
                if az >= ax and az >= ay:
                    u, v = co.x * self.uv_scale, co.y * self.uv_scale
                elif ax >= ay:
                    u, v = co.y * self.uv_scale, co.z * self.uv_scale
                else:
                    u, v = co.x * self.uv_scale, co.z * self.uv_scale
                loop[uv_layer].uv = (u, v)
                g = 1.0 - z_grad * (1.0 - (co.z - z_min) / z_span) if z_grad > 0.0 else 1.0
                loop[vc_layer] = (
                    max(0.0, min(1.0, tint[0] * g)),
                    max(0.0, min(1.0, tint[1] * g)),
                    max(0.0, min(1.0, tint[2] * g)),
                    1.0,
                )

    def box(self, role, cx, cy, cz, sx, sy, sz, rot_z=0.0, tint=(1.0, 1.0, 1.0), z_grad=0.0):
        bm = self._bm(role)
        mat = (
            Matrix.Translation((cx, cy, cz))
            @ Matrix.Rotation(rot_z, 4, "Z")
            @ Matrix.Diagonal((sx, sy, sz, 1.0))
        )
        res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
        verts = set(res["verts"])
        faces = [f for f in bm.faces if all(v in verts for v in f.verts)]
        self._paint(bm, faces, tint, z_grad)

    def box_z(self, role, cx, cy, z0, z1, sx, sy, rot_z=0.0, tint=(1.0, 1.0, 1.0), z_grad=0.0):
        self.box(role, cx, cy, (z0 + z1) * 0.5, sx, sy, z1 - z0, rot_z=rot_z, tint=tint, z_grad=z_grad)

    def tapered_box(self, role, cx, cy, z0, z1, sx0, sy0, sx1, sy1, tint=(1.0, 1.0, 1.0), z_grad=0.0):
        bm = self._bm(role)
        hx0, hy0 = sx0 * 0.5, sy0 * 0.5
        hx1, hy1 = sx1 * 0.5, sy1 * 0.5
        vs = [
            bm.verts.new((cx - hx0, cy - hy0, z0)),
            bm.verts.new((cx + hx0, cy - hy0, z0)),
            bm.verts.new((cx + hx0, cy + hy0, z0)),
            bm.verts.new((cx - hx0, cy + hy0, z0)),
            bm.verts.new((cx - hx1, cy - hy1, z1)),
            bm.verts.new((cx + hx1, cy - hy1, z1)),
            bm.verts.new((cx + hx1, cy + hy1, z1)),
            bm.verts.new((cx - hx1, cy + hy1, z1)),
        ]
        faces = [
            bm.faces.new((vs[3], vs[2], vs[1], vs[0])),
            bm.faces.new((vs[4], vs[5], vs[6], vs[7])),
            bm.faces.new((vs[0], vs[1], vs[5], vs[4])),
            bm.faces.new((vs[1], vs[2], vs[6], vs[5])),
            bm.faces.new((vs[2], vs[3], vs[7], vs[6])),
            bm.faces.new((vs[3], vs[0], vs[4], vs[7])),
        ]
        self._paint(bm, faces, tint, z_grad)

    def prism(self, role, cx, cy, z0, z1, r0, r1=None, segs=8, rot_z=0.0, tint=(1.0, 1.0, 1.0), z_grad=0.0):
        if r1 is None:
            r1 = r0
        bm = self._bm(role)
        mat = Matrix.Translation((cx, cy, (z0 + z1) * 0.5)) @ Matrix.Rotation(rot_z, 4, "Z")
        res = bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=segs,
            radius1=r0, radius2=r1, depth=z1 - z0, matrix=mat,
        )
        verts = set(res["verts"])
        faces = [f for f in bm.faces if all(v in verts for v in f.verts)]
        self._paint(bm, faces, tint, z_grad)

    def shield(self, role, cx, cy, cz, radius=0.28, normal_y=-1.0):
        """Mounted Nordic round shield with forged iron boss."""
        bm = self._bm(role)
        rot = Matrix.Rotation(math.pi * 0.5, 4, "X")
        mat = Matrix.Translation((cx, cy, cz)) @ rot
        res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=radius, radius2=radius, depth=0.07, matrix=mat)
        verts = set(res["verts"])
        self._paint(bm, [f for f in bm.faces if all(v in verts for v in f.verts)], (1.0, 1.0, 1.0))
        bm_i = self._bm("iron")
        mat_i = Matrix.Translation((cx, cy + normal_y * 0.045, cz)) @ rot
        res_i = bmesh.ops.create_cone(bm_i, cap_ends=True, cap_tris=False, segments=6, radius1=radius * 0.30, radius2=radius * 0.16, depth=0.06, matrix=mat_i)
        verts_i = set(res_i["verts"])
        self._paint(bm_i, [f for f in bm_i.faces if all(v in verts_i for v in f.verts)], (0.95, 0.95, 0.98))

    def banner(self, x, y, z0, z1, flag_w=0.92, flag_h=0.54, dir_x=1.0, pole_role="darkwood", finial_role="gold", col=None):
        """Unstretched waving split-tail pennant in its own flag=True empty pivot."""
        self.prism(pole_role, x, y, z0, z1 + 0.10, 0.055, 0.042, segs=6)
        self.prism(finial_role, x, y, z1 + 0.08, z1 + 0.24, 0.08, 0.02, segs=6)
        if col is None:
            return 0
        fg = bpy.data.objects.new(f"{self.key}:flag_{len(self.root.children)}", None)
        fg["flag"] = True
        fg.location = (x, y, z1)
        fg.parent = self.root
        col.objects.link(fg)
        fb = FortBuilder(fg.name, self.mats, parent=fg)
        # Split-tail double-wave banner (team upper band + crisp snow trim stripe)
        fb.box("team", dir_x * flag_w * 0.28, 0.025, -flag_h * 0.34, flag_w * 0.56, 0.045, flag_h * 0.68)
        fb.box("snow", dir_x * flag_w * 0.28, 0.025, -flag_h * 0.78, flag_w * 0.54, 0.045, flag_h * 0.24)
        fb.box("team", dir_x * flag_w * 0.76, -0.025, -flag_h * 0.30, flag_w * 0.44, 0.045, flag_h * 0.58)
        fb.box("snow", dir_x * flag_w * 0.76, -0.025, -flag_h * 0.68, flag_w * 0.42, 0.045, flag_h * 0.20)
        _, ftris = fb.finalize(col, link_root=False)
        return ftris

    def finalize(self, collection, link_root=True, extra_props=None):
        if link_root:
            collection.objects.link(self.root)
        if extra_props:
            for k, v in extra_props.items():
                self.root[k] = v
        tris = 0
        for role, bm in self.buckets.items():
            mesh = bpy.data.meshes.new(f"{self.key}:{role}")
            bm.to_mesh(mesh)
            bm.free()
            mesh.materials.append(self.mats[role])
            mesh.update()
            obj = bpy.data.objects.new(f"{self.key}:{role}", mesh)
            obj["assetMaterial"] = role
            obj.parent = self.root
            collection.objects.link(obj)
            tris += sum(len(p.vertices) - 2 for p in mesh.polygons)
        return self.root, tris


def _tier_metrics(tier):
    if tier == "fortified":
        return {
            "wall_w": 3.08,
            "wall_d": 1.72,
            "wall_deck": 4.55,
            "wall_top": 4.88,
            "merlon_h": 0.80,
            "corner_w": 3.04,
            "corner_plinth": 3.44,
            "corner_deck": 5.68,
            "hub_r": 1.54,
            "hub_plinth_r": 1.76,
            "hub_deck": 5.60,
            "gate_arch_h": 3.60,
            "gate_housing_h": 5.55,
            "gate_bridge_top": 6.45,
            "gate_tower_cx": 2.10,
            "gate_tower_w": 1.68,
            "gate_tower_d": 1.98,
            "gate_tower_top": 8.55,
            "gate_roof_top": 9.35,
            "banner_w": 0.96,
            "banner_h": 0.56,
        }
    return {
        "wall_w": 3.00,
        "wall_d": 1.50,
        "wall_deck": 3.55,
        "wall_top": 3.85,
        "merlon_h": 0.63,
        "corner_w": 2.70,
        "corner_plinth": 3.08,
        "corner_deck": 4.72,
        "hub_r": 1.38,
        "hub_plinth_r": 1.58,
        "hub_deck": 4.65,
        "gate_arch_h": 3.20,
        "gate_housing_h": 4.65,
        "gate_bridge_top": 5.40,
        "gate_tower_cx": 2.05,
        "gate_tower_w": 1.58,
        "gate_tower_d": 1.80,
        "gate_tower_top": 7.22,
        "gate_roof_top": 7.82,
        "banner_w": 0.84,
        "banner_h": 0.50,
    }


def build_straight_wall(civ, tier, mats, col):
    key = f"building:wall:{civ}:{tier}"
    s = CIV_STYLES[civ]
    m = _tier_metrics(tier)
    fort = tier == "fortified"
    body_role = s["fort_role"] if fort else s["wall_role"]
    body_tint = s["fort_tint"] if fort else s["body_tint"]
    b = FortBuilder(key, mats)

    # Grounded battered masonry plinth reaching z = -0.46m
    b.tapered_box(
        "stoneDark", 0.0, 0.0, -0.46, 0.72,
        m["wall_w"] + 0.04, m["wall_d"] + 0.48,
        m["wall_w"], m["wall_d"] + 0.14,
        tint=s["plinth_tint"], z_grad=0.14,
    )
    # Main ashlar curtain body
    b.box_z(body_role, 0.0, 0.0, 0.68, m["wall_deck"], m["wall_w"], m["wall_d"], tint=body_tint, z_grad=0.18)

    # Horizontal belt course / trim molding
    b.box_z(s["trim_role"], 0.0, 0.0, m["wall_deck"] * 0.56, m["wall_deck"] * 0.56 + 0.20, m["wall_w"] + 0.02, m["wall_d"] + 0.12, tint=s["trim_tint"])

    # Recessed central buttresses (both front & back)
    for bx in (-1.06, 1.06):
        b.tapered_box(
            s["trim_role"], bx, 0.0, -0.46, m["wall_deck"] - 0.16,
            0.38, m["wall_d"] + 0.44, 0.30, m["wall_d"] + 0.18,
            tint=s["trim_tint"],
        )

    # Fighting walkway deck + projecting parapet coping ledge
    b.box_z("stoneDark", 0.0, 0.0, m["wall_deck"] - 0.06, m["wall_deck"] + 0.12, m["wall_w"] - 0.04, m["wall_d"] - 0.30, tint=(0.82, 0.82, 0.80))
    if fort or civ in ("alder", "iron"):
        # Projecting machicolation corbels along both sides
        for cx in (-1.12, -0.37, 0.37, 1.12):
            for side in (-1.0, 1.0):
                b.box("stoneDark", cx, side * (m["wall_d"] * 0.5 + 0.08), m["wall_deck"] - 0.02, 0.22, 0.24, 0.28, tint=s["plinth_tint"])

    b.box_z(s["trim_role"], 0.0, 0.0, m["wall_deck"] + 0.08, m["wall_top"], m["wall_w"] + 0.04, m["wall_d"] + 0.16, tint=s["trim_tint"])

    # Symmetrical crenellations on BOTH faces (-Y front & +Y back)
    parapet_y = m["wall_d"] * 0.5 - 0.12
    merlon_d = 0.32 if fort else 0.28
    for side in (-1.0, 1.0):
        # Continuous parapet sill
        b.box_z(body_role, 0.0, side * parapet_y, m["wall_top"] - 0.04, m["wall_top"] + 0.14, m["wall_w"], merlon_d + 0.04, tint=body_tint)
        for mx in (-1.02, 0.0, 1.02):
            b.box_z(body_role, mx, side * parapet_y, m["wall_top"] + 0.12, m["wall_top"] + m["merlon_h"], 0.62, merlon_d, tint=body_tint)
            if civ == "sun":
                # Stepped desert merlon crown
                b.box_z(s["accent_role"], mx, side * parapet_y, m["wall_top"] + m["merlon_h"], m["wall_top"] + m["merlon_h"] + 0.18, 0.36, merlon_d + 0.04, tint=s["body_tint"])
            elif civ == "iron":
                # Armored ziggurat iron cap
                b.box_z("iron", mx, side * parapet_y, m["wall_top"] + m["merlon_h"], m["wall_top"] + m["merlon_h"] + 0.14, 0.70, merlon_d + 0.10)
            else:
                b.box_z(s["accent_role"], mx, side * parapet_y, m["wall_top"] + m["merlon_h"], m["wall_top"] + m["merlon_h"] + 0.11, 0.70, merlon_d + 0.08, tint=s["trim_tint"])

    # Civilization signature details along the curtain wall
    if civ == "raven":
        for side in (-1.0, 1.0):
            # Nordic timber hoardings & mounted round Viking team shields
            b.box_z("wood", 0.0, side * (m["wall_d"] * 0.5 + 0.04), m["wall_deck"] - 0.25, m["wall_deck"] + 0.06, m["wall_w"] - 0.12, 0.14, tint=s["trim_tint"])
            for sx in (-0.52, 0.52):
                b.shield("team", sx, side * (m["wall_d"] * 0.5 + 0.12), m["wall_deck"] - 0.36, radius=0.30, normal_y=side)
    elif civ == "jade":
        # Lacquered vermilion timber framing posts + recessed glazed stone balustrade accent
        for px in (-1.06, 1.06):
            for side in (-1.0, 1.0):
                b.box_z("brick", px, side * (m["wall_d"] * 0.5 + 0.07), 0.72, m["wall_deck"] + 0.08, 0.18, 0.16, tint=s["trim_tint"])
        b.box_z("teamRoof", 0.0, 0.0, m["wall_deck"] + 0.02, m["wall_deck"] + 0.16, m["wall_w"] + 0.12, m["wall_d"] + 0.36)
    elif civ == "sun":
        # Subtle recessed arrow niche + gold desert studs
        for side in (-1.0, 1.0):
            b.box("darkwood", 0.0, side * (m["wall_d"] * 0.5 + 0.01), m["wall_deck"] * 0.54, 0.20, 0.06, 0.72)
            for bx in (-0.58, 0.58):
                b.box("gold", bx, side * (m["wall_d"] * 0.5 + 0.04), m["wall_top"] + 0.06, 0.14, 0.08, 0.14)
    elif civ == "iron":
        for side in (-1.0, 1.0):
            b.box("iron", 0.0, side * (m["wall_d"] * 0.5 + 0.04), m["wall_deck"] * 0.52, m["wall_w"] - 0.20, 0.08, 0.18)
            for bx in (-0.90, 0.0, 0.90):
                b.box("gold", bx, side * (m["wall_d"] * 0.5 + 0.07), m["wall_deck"] * 0.52, 0.16, 0.08, 0.16)
    else:
        for side in (-1.0, 1.0):
            b.box("darkwood", 0.0, side * (m["wall_d"] * 0.5 + 0.01), m["wall_deck"] * 0.52, 0.18, 0.06, 0.80)
            if fort:
                b.box("team", 0.0, side * (m["wall_d"] * 0.5 + 0.05), m["wall_deck"] - 0.42, 0.44, 0.06, 0.58)

    return b.finalize(col)


def build_corner_bastion(civ, tier, mats, col):
    key = f"building:wallcorner:{civ}:{tier}"
    s = CIV_STYLES[civ]
    m = _tier_metrics(tier)
    fort = tier == "fortified"
    body_role = s["fort_role"] if fort else s["wall_role"]
    body_tint = s["fort_tint"] if fort else s["body_tint"]
    b = FortBuilder(key, mats)

    # Wide 4-way ground plinth reaching -0.46m so orthogonal legs meet flush
    b.tapered_box(
        "stoneDark", 0.0, 0.0, -0.46, 0.86,
        m["corner_plinth"], m["corner_plinth"],
        m["corner_w"] + 0.16, m["corner_w"] + 0.16,
        tint=s["plinth_tint"], z_grad=0.14,
    )
    # Crossed wall shoulders flush with straight wall height
    b.box_z(body_role, 0.0, 0.0, -0.46, m["wall_top"] - 0.06, 3.04 if fort else 2.98, m["wall_d"], tint=body_tint, z_grad=0.16)
    b.box_z(body_role, 0.0, 0.0, -0.46, m["wall_top"] - 0.06, m["wall_d"], 3.04 if fort else 2.98, tint=body_tint, z_grad=0.16)

    # Central bastion tower shaft
    b.box_z(body_role, 0.0, 0.0, 0.72, m["corner_deck"], m["corner_w"], m["corner_w"], tint=body_tint, z_grad=0.18)
    # Corner pilasters / quoins
    q_off = m["corner_w"] * 0.5 - 0.12
    for sx in (-q_off, q_off):
        for sy in (-q_off, q_off):
            b.box_z(s["trim_role"], sx, sy, 0.56, m["corner_deck"] + 0.08, 0.44, 0.44, tint=s["trim_tint"])

    # Belt course + machicolations
    b.box_z(s["trim_role"], 0.0, 0.0, m["corner_deck"] * 0.56, m["corner_deck"] * 0.56 + 0.22, m["corner_w"] + 0.18, m["corner_w"] + 0.18, tint=s["trim_tint"])
    for off in (-0.84, 0.0, 0.84):
        for side in (-1.0, 1.0):
            b.box("stoneDark", off, side * (m["corner_w"] * 0.5 + 0.08), m["corner_deck"] - 0.14, 0.22, 0.26, 0.34, tint=s["plinth_tint"])
            b.box("stoneDark", side * (m["corner_w"] * 0.5 + 0.08), off, m["corner_deck"] - 0.14, 0.26, 0.22, 0.34, tint=s["plinth_tint"])

    # Parapet collar + recessed deck
    deck_w = m["corner_w"] + 0.28
    b.box_z(s["trim_role"], 0.0, 0.0, m["corner_deck"], m["corner_deck"] + 0.24, deck_w, deck_w, tint=s["trim_tint"])
    b.box_z("stoneDark", 0.0, 0.0, m["corner_deck"] + 0.16, m["corner_deck"] + 0.28, m["corner_w"] - 0.40, m["corner_w"] - 0.40, tint=(0.76, 0.76, 0.74))

    # 8 perimeter merlons + finials
    edge = deck_w * 0.5 - 0.22
    mz0, mz1 = m["corner_deck"] + 0.24, m["corner_deck"] + 0.24 + m["merlon_h"] + 0.10
    for sx in (-edge, edge):
        for sy in (-edge, edge):
            b.box_z(body_role, sx, sy, mz0, mz1, 0.60, 0.60, tint=body_tint)
            b.box_z(s["accent_role"], sx, sy, mz1, mz1 + 0.14, 0.68, 0.68, tint=s["trim_tint"])
            if fort:
                b.prism(s["finial_role"], sx, sy, mz1 + 0.14, mz1 + 0.44, 0.16, 0.03, segs=6)
    for side in (-1.0, 1.0):
        b.box_z(body_role, 0.0, side * edge, mz0, mz1 - 0.06, 0.68, 0.40, tint=body_tint)
        b.box_z(body_role, side * edge, 0.0, mz0, mz1 - 0.06, 0.40, 0.68, tint=body_tint)

    # Slit arrow windows + team crest shields
    for side in (-1.0, 1.0):
        b.box("iron", 0.0, side * (m["corner_w"] * 0.5 + 0.03), m["corner_deck"] * 0.68, 0.18, 0.07, 0.86)
        b.box("iron", side * (m["corner_w"] * 0.5 + 0.03), 0.0, m["corner_deck"] * 0.68, 0.07, 0.18, 0.86)
        b.box("team", 0.0, side * (m["corner_w"] * 0.5 + 0.04), m["corner_deck"] - 0.65, 0.58, 0.07, 0.54)
        b.box("team", side * (m["corner_w"] * 0.5 + 0.04), 0.0, m["corner_deck"] - 0.65, 0.07, 0.58, 0.54)

    # Distinct civ roofline accent on top of corner bastion
    banner_z0 = m["corner_deck"] + 0.24
    if civ == "jade":
        b.tapered_box("teamRoof", 0.0, 0.0, mz1 - 0.05, mz1 + 0.68, deck_w + 0.72, deck_w + 0.72, 1.28, 1.28)
        b.box_z("gold", 0.0, 0.0, mz1 + 0.66, mz1 + 0.82, 1.38, 0.22)
        banner_z0 = mz1 + 0.70
    elif civ == "raven":
        b.tapered_box("teamRoof", 0.0, 0.0, mz1 - 0.04, mz1 + 0.85, deck_w + 0.34, deck_w + 0.34, 0.78, 0.78)
        for side in (-1.0, 1.0):
            b.shield("team", 0.0, side * (m["corner_w"] * 0.5 + 0.14), m["corner_deck"] - 0.62, radius=0.34, normal_y=side)
        banner_z0 = mz1 + 0.68
    elif civ == "sun" and fort:
        b.prism("teamRoof", 0.0, 0.0, mz0 + 0.05, mz1 + 0.55, 0.96, 0.16, segs=8)
        banner_z0 = mz1 + 0.42
    elif civ == "alder" and fort:
        b.prism("teamRoof", 0.0, 0.0, mz0 + 0.20, mz1 + 1.05, 0.88, 0.08, segs=8)
        banner_z0 = mz1 + 0.85

    ftris = b.banner(0.0, 0.0, banner_z0, banner_z0 + (1.72 if fort else 1.48), flag_w=m["banner_w"], flag_h=m["banner_h"], pole_role=s["pole_role"], finial_role=s["finial_role"], col=col)
    root, tris = b.finalize(col)
    return root, tris + ftris


def build_angled_hub(civ, tier, mats, col):
    """8-sided cylindrical/octagonal bastion hub for non-90° bends (45°/60°/120°/135°)."""
    key = f"building:wallhub:{civ}:{tier}"
    s = CIV_STYLES[civ]
    m = _tier_metrics(tier)
    fort = tier == "fortified"
    body_role = s["fort_role"] if fort else s["wall_role"]
    body_tint = s["fort_tint"] if fort else s["body_tint"]
    b = FortBuilder(key, mats)

    b.prism("stoneDark", 0.0, 0.0, -0.46, 0.84, m["hub_plinth_r"], m["hub_r"] + 0.08, segs=8, rot_z=math.pi / 8.0, tint=s["plinth_tint"], z_grad=0.14)
    b.prism(body_role, 0.0, 0.0, 0.78, m["hub_deck"], m["hub_r"], m["hub_r"] * 0.96, segs=8, rot_z=math.pi / 8.0, tint=body_tint, z_grad=0.18)
    b.prism(s["trim_role"], 0.0, 0.0, m["hub_deck"] * 0.56, m["hub_deck"] * 0.56 + 0.22, m["hub_r"] + 0.10, m["hub_r"] + 0.10, segs=8, rot_z=math.pi / 8.0, tint=s["trim_tint"])
    b.prism(s["trim_role"], 0.0, 0.0, m["hub_deck"], m["hub_deck"] + 0.26, m["hub_r"] + 0.22, m["hub_r"] + 0.26, segs=8, rot_z=math.pi / 8.0, tint=s["trim_tint"])
    b.prism("stoneDark", 0.0, 0.0, m["hub_deck"] + 0.18, m["hub_deck"] + 0.30, m["hub_r"] - 0.18, m["hub_r"] - 0.18, segs=8, rot_z=math.pi / 8.0, tint=(0.76, 0.76, 0.74))

    # 8 radial crenellated merlons around the octagonal perimeter
    ring_r = m["hub_r"] + 0.04
    mz0, mz1 = m["hub_deck"] + 0.24, m["hub_deck"] + 0.24 + m["merlon_h"]
    for i in range(8):
        ang = i * math.pi / 4.0
        mx, my = math.cos(ang) * ring_r, math.sin(ang) * ring_r
        b.box_z(body_role, mx, my, mz0, mz1, 0.42, 0.56, rot_z=ang, tint=body_tint)
        b.box_z(s["accent_role"], mx, my, mz1, mz1 + 0.13, 0.48, 0.62, rot_z=ang, tint=s["trim_tint"])
        if fort and i % 2 == 0:
            b.prism(s["finial_role"], mx, my, mz1 + 0.13, mz1 + 0.40, 0.13, 0.02, segs=6)

    # 4 cardinal slits & team shield bands
    for i in range(4):
        ang = i * math.pi / 2.0
        cx, cy = math.cos(ang) * (m["hub_r"] + 0.02), math.sin(ang) * (m["hub_r"] + 0.02)
        b.box("iron", cx, cy, m["hub_deck"] * 0.68, 0.08, 0.18, 0.78, rot_z=ang)
        if civ == "raven":
            b.box("team", cx, cy, m["hub_deck"] - 0.66, 0.12, 0.52, 0.52, rot_z=ang)

    # Civ conical roof / dome cap on angled hubs
    banner_z0 = m["hub_deck"] + 0.28
    if civ in ("alder", "raven", "jade") or (civ == "sun" and fort):
        r_cap = m["hub_r"] + (0.42 if civ == "jade" else 0.22)
        h_cap = 1.05 if civ == "raven" else (0.78 if civ == "jade" else 0.90)
        b.prism("teamRoof", 0.0, 0.0, mz1 - 0.06, mz1 + h_cap, r_cap, 0.12 if civ != "sun" else 0.24, segs=8, rot_z=math.pi / 8.0)
        banner_z0 = mz1 + h_cap - 0.12
    elif civ == "iron":
        b.prism("iron", 0.0, 0.0, mz0 + 0.10, mz1 + 0.55, m["hub_r"] * 0.72, 0.34, segs=8, rot_z=math.pi / 8.0)
        banner_z0 = mz1 + 0.45

    ftris = b.banner(0.0, 0.0, banner_z0, banner_z0 + (1.65 if fort else 1.42), flag_w=m["banner_w"], flag_h=m["banner_h"], pole_role=s["pole_role"], finial_role=s["finial_role"], col=col)
    root, tris = b.finalize(col)
    return root, tris + ftris


def build_gatehouse(civ, tier, mats, col):
    """Dedicated unstretched masonry gatehouse with exact +-1.25m clear passage & 0.00m portcullis gap."""
    key = f"building:gate:{civ}:{tier}"
    s = CIV_STYLES[civ]
    m = _tier_metrics(tier)
    fort = tier == "fortified"
    body_role = s["fort_role"] if fort else s["wall_role"]
    body_tint = s["fort_tint"] if fort else s["body_tint"]
    b = FortBuilder(key, mats)

    arch_h = m["gate_arch_h"]
    cx = m["gate_tower_cx"]
    tw, td = m["gate_tower_w"], m["gate_tower_d"]
    ttop = m["gate_tower_top"]
    bridge_top = m["gate_bridge_top"]

    # Flat flush cobblestone threshold apron (top strictly at z = 0.04m -> ZERO ray hits at y=0.25/1.2/2.4!)
    b.box_z("stoneDark", 0.0, 0.0, -0.46, 0.04, 2.94, td + 0.62, tint=s["plinth_tint"])

    # Side tower footings (matching gate-footings-v1 depth & grounding)
    for side_x in (-1.0, 1.0):
        tx = side_x * cx
        b.tapered_box(
            "stoneDark", tx, 0.0, -0.46, 0.88,
            tw + 0.30, td + 0.54, tw + 0.08, td + 0.16,
            tint=s["plinth_tint"], z_grad=0.14,
        )
        # Main flanking tower shaft (strictly |X| >= 1.26 so passage X in [-1.25, +1.25] is 100% clear!)
        b.box_z(body_role, tx, 0.0, 0.84, ttop, tw, td, tint=body_tint, z_grad=0.18)
        # Outer corner buttresses (placed at outer edges, clear of center window glass!)
        outer_x = tx + side_x * (tw * 0.5 - 0.10)
        for sy in (-td * 0.5 + 0.10, td * 0.5 - 0.10):
            b.tapered_box(s["trim_role"], outer_x, sy, -0.46, ttop - 0.55, 0.44, 0.44, 0.34, 0.34, tint=s["trim_tint"])
        # Horizontal belt courses
        b.box_z(s["trim_role"], tx, 0.0, arch_h + 0.12, arch_h + 0.34, tw + 0.14, td + 0.16, tint=s["trim_tint"])
        b.box_z(s["trim_role"], tx, 0.0, ttop - 0.16, ttop + 0.12, tw + 0.24, td + 0.26, tint=s["trim_tint"])
        # Recessed lit slit windows on front & back tower faces (ZERO pier overlap!)
        for side_y in (-1.0, 1.0):
            win_y = side_y * (td * 0.5 + 0.025)
            b.box_z("glass", tx, win_y, arch_h - 0.88, arch_h + 0.02, 0.30, 0.06)
            b.box_z("iron", tx, win_y + side_y * 0.03, arch_h - 0.90, arch_h + 0.04, 0.05, 0.04)
            b.box_z("iron", tx, win_y + side_y * 0.03, arch_h - 0.48, arch_h - 0.43, 0.32, 0.04)
            if fort:
                # Upper tower lancet window & glowing brazier sconce
                b.box_z("glass", tx, win_y, ttop - 2.15, ttop - 1.15, 0.28, 0.06)
                b.box("glow", tx - side_x * 0.52, side_y * (td * 0.5 + 0.14), 2.15, 0.20, 0.20, 0.26)
                b.box("iron", tx - side_x * 0.52, side_y * (td * 0.5 + 0.14), 1.94, 0.26, 0.26, 0.12)
            # Heraldic team pennant plaque below parapet
            b.box_z("team", tx, side_y * (td * 0.5 + 0.05), ttop - 0.92, ttop - 0.24, 0.58, 0.07)

        # Flanking tower parapet & crenellations
        pz0, pz1 = ttop + 0.10, ttop + 0.10 + m["merlon_h"]
        for side_y in (-1.0, 1.0):
            b.box_z(body_role, tx, side_y * (td * 0.5 - 0.08), pz0 - 0.04, pz0 + 0.16, tw + 0.22, 0.32, tint=body_tint)
            for mx in (-tw * 0.36, tw * 0.36):
                b.box_z(body_role, tx + mx, side_y * (td * 0.5 - 0.08), pz0 + 0.12, pz1, 0.52, 0.30, tint=body_tint)
                b.box_z(s["accent_role"], tx + mx, side_y * (td * 0.5 - 0.08), pz1, pz1 + 0.12, 0.60, 0.36, tint=s["trim_tint"])

        # Distinct civ roof turrets crowning both gate towers
        if civ == "alder":
            b.prism("teamRoof", tx, 0.0, ttop + 0.16, m["gate_roof_top"], min(tw, td) * 0.60, 0.08, segs=8)
            b.prism("gold", tx, 0.0, m["gate_roof_top"] - 0.06, m["gate_roof_top"] + 0.28, 0.12, 0.02, segs=6)
        elif civ == "sun":
            b.prism("teamRoof", tx, 0.0, ttop + 0.14, m["gate_roof_top"] - 0.05, min(tw, td) * 0.54, 0.18, segs=8)
            b.prism("gold", tx, 0.0, m["gate_roof_top"] - 0.08, m["gate_roof_top"] + 0.26, 0.12, 0.02, segs=6)
        elif civ == "raven":
            b.tapered_box("teamRoof", tx, 0.0, ttop + 0.14, m["gate_roof_top"], tw + 0.42, td + 0.36, 0.36, td + 0.22)
            b.shield("team", tx, -(td * 0.5 + 0.12), arch_h - 1.35, radius=0.34, normal_y=-1.0)
            b.shield("team", tx, (td * 0.5 + 0.12), arch_h - 1.35, radius=0.34, normal_y=1.0)
        elif civ == "iron":
            b.prism("iron", tx, 0.0, ttop + 0.14, m["gate_roof_top"] - 0.15, min(tw, td) * 0.58, 0.28, segs=4, rot_z=math.pi / 4.0)
            b.prism("gold", tx, 0.0, m["gate_roof_top"] - 0.18, m["gate_roof_top"] + 0.24, 0.16, 0.03, segs=6)
        elif civ == "jade":
            b.tapered_box("teamRoof", tx, 0.0, ttop + 0.12, m["gate_roof_top"] - 0.10, tw + 0.78, td + 0.72, 0.88, 0.82)
            b.box_z("gold", tx, 0.0, m["gate_roof_top"] - 0.12, m["gate_roof_top"] + 0.14, 0.96, 0.22)

    # Central bridge header housing strictly ABOVE z = arch_h (3.20 / 3.60m)
    bridge_w = 2.66
    bridge_d = td * 0.92
    b.box_z(body_role, 0.0, 0.0, arch_h, bridge_top, bridge_w, bridge_d, tint=body_tint, z_grad=0.14)
    # Recessed hollow chamfered arch haunches strictly in |X| >= 0.94, Z >= arch_h - 0.44 (clear of ±0.6, 2.4 rays!)
    for side_x in (-1.0, 1.0):
        b.box_z(s["trim_role"], side_x * 1.12, 0.0, arch_h - 0.42, arch_h + 0.04, 0.30, bridge_d + 0.08, tint=s["trim_tint"])
    # Keystone crest at top center of arch (front & back)
    for side_y in (-1.0, 1.0):
        b.box("gold" if fort else s["accent_role"], 0.0, side_y * (bridge_d * 0.5 + 0.07), arch_h + 0.22, 0.42, 0.14, 0.54)
        b.box_z(s["trim_role"], 0.0, side_y * (bridge_d * 0.5 + 0.06), bridge_top - 0.18, bridge_top + 0.10, bridge_w + 0.08, 0.24, tint=s["trim_tint"])
        for mx in (-0.88, 0.0, 0.88):
            b.box_z(body_role, mx, side_y * (bridge_d * 0.5 - 0.10), bridge_top + 0.06, bridge_top + 0.06 + m["merlon_h"], 0.52, 0.28, tint=body_tint)
            b.box_z(s["accent_role"], mx, side_y * (bridge_d * 0.5 - 0.10), bridge_top + 0.06 + m["merlon_h"], bridge_top + 0.18 + m["merlon_h"], 0.60, 0.34, tint=s["trim_tint"])
    if civ == "jade":
        b.tapered_box("teamRoof", 0.0, 0.0, bridge_top + 0.34, bridge_top + 1.08, bridge_w + 0.96, bridge_d + 0.84, 1.24, 0.52)

    # Portcullis child group (`gate=True`) spanning EXACTLY X in [-1.265, +1.265] (0.00m jamb gap!)
    gate_pivot = bpy.data.objects.new(f"{key}:portcullis", None)
    gate_pivot["gate"] = True
    gate_pivot.parent = b.root
    col.objects.link(gate_pivot)
    gb = FortBuilder(f"{key}:gateleaf", mats, parent=gate_pivot)
    leaf_top = arch_h - 0.04
    leaf_role = "iron" if civ != "raven" else "darkwood"
    trim_leaf = "steel" if fort else "iron"
    # Vertical iron bars seated flush into both stone jambs (±1.225 ± 0.04 = ±1.265!)
    num_bars = 9
    for i in range(num_bars):
        bx = -1.225 + (2.45 * i) / (num_bars - 1)
        bw = 0.085 if i in (0, num_bars - 1) else 0.065
        gb.box_z(leaf_role, bx, 0.0, 0.14, leaf_top, bw, 0.095)
        # Forged bottom spear tip
        gb.prism(trim_leaf, bx, 0.0, 0.02, 0.16, bw * 0.58, 0.012, segs=4)
    # 4 heavy studded horizontal crossbars spanning full width ±1.265
    for hz in (0.58, 1.38, 2.18, leaf_top - 0.18):
        gb.box_z(trim_leaf if fort else leaf_role, 0.0, 0.0, hz - 0.055, hz + 0.055, 2.53, 0.13)
        for rx in (-0.92, -0.31, 0.31, 0.92):
            gb.box("gold" if fort else "iron", rx, -0.075, hz, 0.08, 0.04, 0.08)
            gb.box("gold" if fort else "iron", rx, 0.075, hz, 0.08, 0.04, 0.08)
    _, gtris = gb.finalize(col, link_root=False)

    # Central unstretched animated banner above bridge parapet
    banner_z0 = bridge_top + (0.98 if civ == "jade" else 0.08)
    ftris = b.banner(0.0, 0.0, banner_z0, banner_z0 + (1.75 if fort else 1.48), flag_w=m["banner_w"], flag_h=m["banner_h"], pole_role=s["pole_role"], finial_role=s["finial_role"], col=col)

    root, tris = b.finalize(col, extra_props={
        "gateHousingHeight": m["gate_housing_h"],
        "artRevision": "gate-footings-v1",
    })
    return root, tris + gtris + ftris


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True)
    args = parser.parse_args(argv)
    os.makedirs(args.output, exist_ok=True)

    clear_scene()
    mats = init_materials()
    col = bpy.context.scene.collection
    summary = {}
    total_tris = 0

    for civ in ("alder", "sun", "raven", "iron", "jade"):
        for tier in ("stone", "fortified"):
            for key, fn in (
                (f"building:wall:{civ}:{tier}", build_straight_wall),
                (f"building:wallcorner:{civ}:{tier}", build_corner_bastion),
                (f"building:wallhub:{civ}:{tier}", build_angled_hub),
                (f"building:gate:{civ}:{tier}", build_gatehouse),
            ):
                root, tris = fn(civ, tier, mats, col)
                assert root["assetKey"] == key, f"Mismatch {root['assetKey']} vs {key}"
                summary[key] = {"tris": tris}
                total_tris += tris

    glb_path = os.path.join(args.output, "frontier-fortifications-raw.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_yup=True,
        export_extras=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_vertex_color="ACTIVE",
        export_materials="EXPORT",
    )
    report = {
        "keys": sorted(summary.keys()),
        "count": len(summary),
        "totalTris": total_tris,
        "summary": summary,
    }
    with open(os.path.join(args.output, "report.json"), "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2)
    print(json.dumps({"glb": glb_path, "count": len(summary), "totalTris": total_tris}))


if __name__ == "__main__":
    main()
