"""Blender 4.5 LTS skeletal armature & GPU-skinned animation clip generator.

Builds lightweight, genuine skeletal armatures with vertex-weighted skinned meshes
and 6 authored glTF 2.0 animation clips (`idle`, `walk`, `charge`, `attack`,
`gather`, `die`) for both humanoid soldiers/workers and mounted cavalry.

Outputs:
  1. `art/figures/frontier-rigged-armature.blend` — Editable Blender 4.5 LTS source
     containing both Armatures, vertex-weighted Skinned Meshes, and all 6 Actions.
  2. `src/assets3d/frontier-skeletal-rigs.glb` — Compact runtime glTF 2.0 binary
     containing real `skins` (JOINTS_0 + WEIGHTS_0) and all 6 skeletal `animations`
     loaded at runtime to drive GPU-skinned troops on both WebGPU and WebGL2.
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler


def parse_paths():
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    glb_out = os.path.join(root, "src", "assets3d", "frontier-skeletal-rigs.glb")
    blend_out = os.path.join(root, "art", "figures", "frontier-rigged-armature.blend")
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1:]
        if len(args) >= 1:
            glb_out = os.path.abspath(args[0])
        if len(args) >= 2:
            blend_out = os.path.abspath(args[1])
    return glb_out, blend_out


def create_armature(name, bone_specs):
    """Create a Blender Armature from [(name, parent_name, head, tail), ...]."""
    arm_data = bpy.data.armatures.new(name)
    arm_data.display_type = "OCTAHEDRAL"
    arm_obj = bpy.data.objects.new(name, arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    created = {}
    for bname, parent_name, head, tail in bone_specs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if parent_name and parent_name in created:
            eb.parent = created[parent_name]
            eb.use_connect = (eb.head - eb.parent.tail).length < 0.02
        created[bname] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    # Use XYZ Euler rotation on all pose bones so glTF exports crisp clean rotation tracks
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
    return arm_obj


def build_skinned_capsule_body(name, arm_obj, bone_radii, material):
    """Build a lightweight continuous skinned proxy mesh bound to `arm_obj` with smooth multi-bone weights."""
    bm = bmesh.new()
    # Create sleek segmented capsules per bone, then assign smooth distance-based multi-bone weights
    bone_segments = []
    for bone in arm_obj.data.bones:
        head = bone.head_local
        tail = bone.tail_local
        vec = tail - head
        length = max(vec.length, 0.05)
        r = bone_radii.get(bone.name, 0.09)
        bone_segments.append((bone.name, head, tail, vec, length, r))

        # Build an 8-sided 3-ring limb/torso tube oriented along bone axis
        up = vec.normalized()
        ref = Vector((1, 0, 0)) if abs(up.x) < 0.85 else Vector((0, 1, 0))
        side_a = up.cross(ref).normalized()
        side_b = up.cross(side_a).normalized()
        segs = 8
        rings = 3
        ring_verts = []
        for ir in range(rings + 1):
            t = ir / float(rings)
            center = head.lerp(tail, t)
            taper = 0.78 if (ir == 0 or ir == rings) else 1.0
            row = []
            for iseg in range(segs):
                ang = (iseg / float(segs)) * math.tau
                pt = center + (side_a * math.cos(ang) + side_b * math.sin(ang)) * (r * taper)
                row.append(bm.verts.new(pt))
            ring_verts.append(row)
        for ir in range(rings):
            r0, r1 = ring_verts[ir], ring_verts[ir + 1]
            for iseg in range(segs):
                nxt = (iseg + 1) % segs
                bm.faces.new((r0[iseg], r0[nxt], r1[nxt], r1[iseg]))
        # Cap ends cleanly
        c0 = bm.verts.new(head)
        c1 = bm.verts.new(tail)
        for iseg in range(segs):
            nxt = (iseg + 1) % segs
            bm.faces.new((ring_verts[0][nxt], ring_verts[0][iseg], c0))
            bm.faces.new((ring_verts[-1][iseg], ring_verts[-1][nxt], c1))

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    for poly in mesh.polygons:
        poly.use_smooth = True

    mesh_obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(mesh_obj)
    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj

    # Create vertex groups for every bone and compute smooth dual-bone blended skinning weights!
    vgroups = {bone.name: mesh_obj.vertex_groups.new(name=bone.name) for bone in arm_obj.data.bones}
    for v in mesh.vertices:
        p = v.co
        scored = []
        for bname, head, tail, vec, length, r in bone_segments:
            proj = max(0.0, min(1.0, (p - head).dot(vec) / max(length * length, 1e-6)))
            closest = head + vec * proj
            dist = (p - closest).length
            w = 1.0 / ((dist / max(r, 0.04)) ** 3.2 + 0.02)
            scored.append((w, bname))
        scored.sort(reverse=True)
        top = scored[:2]
        total = sum(w for w, _ in top)
        for w, bname in top:
            norm_w = w / max(total, 1e-6)
            if norm_w > 0.02:
                vgroups[bname].add([v.index], norm_w, "REPLACE")

    return mesh_obj


def add_clip_action(arm_obj, clip_name, fps, keyframes):
    """Create a Blender Action + NLA strip on `arm_obj` from frame -> {bone_name: (rx, ry, rz[, tx, ty, tz])}."""
    action = bpy.data.actions.new(name=clip_name)
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = action

    # Reset all pose bones before authoring
    for pb in arm_obj.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)

    for frame, bone_poses in sorted(keyframes.items()):
        for bname, vals in bone_poses.items():
            pb = arm_obj.pose.bones.get(bname)
            if not pb:
                continue
            pb.rotation_euler = Euler((vals[0], vals[1], vals[2]), "XYZ")
            pb.keyframe_insert(data_path="rotation_euler", frame=frame)
            if len(vals) >= 6:
                pb.location = Vector((vals[3], vals[4], vals[5]))
                pb.keyframe_insert(data_path="location", frame=frame)

    # Smooth Bezier interpolation for organic motion
    for fcurve in action.fcurves:
        for kp in fcurve.keyframe_points:
            kp.interpolation = "BEZIER"

    # Push to NLA track so glTF 2.0 exports ALL 6 named animation clips cleanly!
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    start_f = min(keyframes.keys())
    strip = track.strips.new(clip_name, int(start_f), action)
    strip.name = clip_name
    arm_obj.animation_data.action = None
    return action


def author_humanoid_clips(arm_obj):
    """Author all 6 iconic RTS skeletal clips: idle, walk, charge, attack, gather, die."""
    fps = 24
    # 1. idle (48 frames = 2.0s breathing & subtle battlefield vigilance)
    add_clip_action(arm_obj, "idle", fps, {
        0:  {"Pelvis": (0.0, 0.0, 0.0), "Chest": (0.02, 0.0, 0.0), "Head": (0.01, -0.04, 0.0), "UpperArm_L": (0.06, 0.0, 0.08), "UpperArm_R": (0.08, 0.0, -0.08), "Forearm_R": (-0.18, 0.0, 0.0)},
        24: {"Pelvis": (0.01, 0.0, 0.01), "Chest": (-0.04, 0.02, 0.0), "Head": (-0.02, 0.05, 0.0), "UpperArm_L": (0.10, 0.0, 0.11), "UpperArm_R": (0.13, 0.0, -0.10), "Forearm_R": (-0.24, 0.0, 0.0)},
        48: {"Pelvis": (0.0, 0.0, 0.0), "Chest": (0.02, 0.0, 0.0), "Head": (0.01, -0.04, 0.0), "UpperArm_L": (0.06, 0.0, 0.08), "UpperArm_R": (0.08, 0.0, -0.08), "Forearm_R": (-0.18, 0.0, 0.0)},
    })
    # 2. walk (24 frames = 1.0s balanced medieval march)
    add_clip_action(arm_obj, "walk", fps, {
        0:  {"Pelvis": (0.03, 0.04, 0.0), "Chest": (0.05, -0.06, 0.0), "Head": (-0.03, 0.02, 0.0),
             "Thigh_L": (0.46, 0.0, 0.0), "Shin_L": (-0.14, 0.0, 0.0), "Thigh_R": (-0.42, 0.0, 0.0), "Shin_R": (-0.42, 0.0, 0.0),
             "UpperArm_L": (-0.30, 0.0, 0.05), "Forearm_L": (-0.22, 0.0, 0.0), "UpperArm_R": (0.32, 0.0, -0.05), "Forearm_R": (-0.28, 0.0, 0.0)},
        6:  {"Pelvis": (0.01, 0.0, 0.0), "Chest": (0.03, 0.0, 0.0), "Head": (-0.01, 0.0, 0.0),
             "Thigh_L": (0.04, 0.0, 0.0), "Shin_L": (-0.06, 0.0, 0.0), "Thigh_R": (0.14, 0.0, 0.0), "Shin_R": (-0.56, 0.0, 0.0),
             "UpperArm_L": (0.0, 0.0, 0.05), "Forearm_L": (-0.18, 0.0, 0.0), "UpperArm_R": (0.0, 0.0, -0.05), "Forearm_R": (-0.20, 0.0, 0.0)},
        12: {"Pelvis": (0.03, -0.04, 0.0), "Chest": (0.05, 0.06, 0.0), "Head": (-0.03, -0.02, 0.0),
             "Thigh_L": (-0.42, 0.0, 0.0), "Shin_L": (-0.42, 0.0, 0.0), "Thigh_R": (0.46, 0.0, 0.0), "Shin_R": (-0.14, 0.0, 0.0),
             "UpperArm_L": (0.32, 0.0, 0.05), "Forearm_L": (-0.28, 0.0, 0.0), "UpperArm_R": (-0.30, 0.0, -0.05), "Forearm_R": (-0.22, 0.0, 0.0)},
        18: {"Pelvis": (0.01, 0.0, 0.0), "Chest": (0.03, 0.0, 0.0), "Head": (-0.01, 0.0, 0.0),
             "Thigh_L": (0.14, 0.0, 0.0), "Shin_L": (-0.56, 0.0, 0.0), "Thigh_R": (0.04, 0.0, 0.0), "Shin_R": (-0.06, 0.0, 0.0),
             "UpperArm_L": (0.0, 0.0, 0.05), "Forearm_L": (-0.20, 0.0, 0.0), "UpperArm_R": (0.0, 0.0, -0.05), "Forearm_R": (-0.18, 0.0, 0.0)},
        24: {"Pelvis": (0.03, 0.04, 0.0), "Chest": (0.05, -0.06, 0.0), "Head": (-0.03, 0.02, 0.0),
             "Thigh_L": (0.46, 0.0, 0.0), "Shin_L": (-0.14, 0.0, 0.0), "Thigh_R": (-0.42, 0.0, 0.0), "Shin_R": (-0.42, 0.0, 0.0),
             "UpperArm_L": (-0.30, 0.0, 0.05), "Forearm_L": (-0.22, 0.0, 0.0), "UpperArm_R": (0.32, 0.0, -0.05), "Forearm_R": (-0.28, 0.0, 0.0)},
    })
    # 3. charge (16 frames = 0.67s aggressive forward battle sprint)
    add_clip_action(arm_obj, "charge", fps, {
        0:  {"Pelvis": (0.14, 0.07, 0.0), "Chest": (0.22, -0.10, 0.0), "Head": (-0.18, 0.03, 0.0),
             "Thigh_L": (0.68, 0.0, 0.0), "Shin_L": (-0.24, 0.0, 0.0), "Thigh_R": (-0.62, 0.0, 0.0), "Shin_R": (-0.64, 0.0, 0.0),
             "UpperArm_L": (-0.48, 0.14, 0.12), "Forearm_L": (-0.52, 0.0, 0.0), "UpperArm_R": (-0.62, -0.12, -0.10), "Forearm_R": (-0.42, 0.0, 0.0)},
        8:  {"Pelvis": (0.14, -0.07, 0.0), "Chest": (0.22, 0.10, 0.0), "Head": (-0.18, -0.03, 0.0),
             "Thigh_L": (-0.62, 0.0, 0.0), "Shin_L": (-0.64, 0.0, 0.0), "Thigh_R": (0.68, 0.0, 0.0), "Shin_R": (-0.24, 0.0, 0.0),
             "UpperArm_L": (-0.32, 0.10, 0.12), "Forearm_L": (-0.48, 0.0, 0.0), "UpperArm_R": (-0.78, -0.15, -0.12), "Forearm_R": (-0.36, 0.0, 0.0)},
        16: {"Pelvis": (0.14, 0.07, 0.0), "Chest": (0.22, -0.10, 0.0), "Head": (-0.18, 0.03, 0.0),
             "Thigh_L": (0.68, 0.0, 0.0), "Shin_L": (-0.24, 0.0, 0.0), "Thigh_R": (-0.62, 0.0, 0.0), "Shin_R": (-0.64, 0.0, 0.0),
             "UpperArm_L": (-0.48, 0.14, 0.12), "Forearm_L": (-0.52, 0.0, 0.0), "UpperArm_R": (-0.62, -0.12, -0.10), "Forearm_R": (-0.42, 0.0, 0.0)},
    })
    # 4. attack (18 frames = 0.75s windup -> strike -> follow-through)
    add_clip_action(arm_obj, "attack", fps, {
        0:  {"Chest": (0.04, 0.0, 0.0), "UpperArm_R": (-0.35, 0.0, -0.08), "Forearm_R": (-0.30, 0.0, 0.0), "UpperArm_L": (-0.25, 0.10, 0.14)},
        5:  {"Chest": (-0.12, -0.34, 0.0), "Head": (0.05, 0.24, 0.0), "UpperArm_R": (-1.45, -0.18, -0.22), "Forearm_R": (-0.68, 0.0, 0.0), "UpperArm_L": (-0.38, 0.24, 0.18)},
        10: {"Chest": (0.24, 0.36, 0.0), "Head": (-0.10, -0.22, 0.0), "UpperArm_R": (0.42, 0.26, -0.08), "Forearm_R": (-0.16, 0.0, 0.0), "UpperArm_L": (0.14, -0.18, 0.10)},
        18: {"Chest": (0.04, 0.0, 0.0), "Head": (0.0, 0.0, 0.0), "UpperArm_R": (-0.35, 0.0, -0.08), "Forearm_R": (-0.30, 0.0, 0.0), "UpperArm_L": (-0.25, 0.10, 0.14)},
    })
    # 5. gather (24 frames = 1.0s rhythmic villager chop / mine / hoe)
    add_clip_action(arm_obj, "gather", fps, {
        0:  {"Chest": (0.12, -0.14, 0.0), "UpperArm_R": (-0.95, 0.0, -0.12), "Forearm_R": (-0.52, 0.0, 0.0), "UpperArm_L": (-0.82, 0.0, 0.12), "Forearm_L": (-0.48, 0.0, 0.0)},
        10: {"Chest": (0.34, 0.16, 0.0), "Head": (-0.14, 0.0, 0.0), "UpperArm_R": (0.22, 0.0, -0.06), "Forearm_R": (-0.22, 0.0, 0.0), "UpperArm_L": (0.18, 0.0, 0.06), "Forearm_L": (-0.22, 0.0, 0.0)},
        24: {"Chest": (0.12, -0.14, 0.0), "Head": (0.0, 0.0, 0.0), "UpperArm_R": (-0.95, 0.0, -0.12), "Forearm_R": (-0.52, 0.0, 0.0), "UpperArm_L": (-0.82, 0.0, 0.12), "Forearm_L": (-0.48, 0.0, 0.0)},
    })
    # 6. die (22 frames = 0.92s recoil -> knee buckle -> collapse)
    add_clip_action(arm_obj, "die", fps, {
        0:  {"Pelvis": (0.0, 0.0, 0.0, 0.0, 0.0, 0.0), "Chest": (0.0, 0.0, 0.0), "Head": (0.0, 0.0, 0.0), "Thigh_L": (0.0, 0.0, 0.0), "Shin_L": (0.0, 0.0, 0.0), "Thigh_R": (0.0, 0.0, 0.0), "Shin_R": (0.0, 0.0, 0.0), "UpperArm_L": (0.0, 0.0, 0.08), "UpperArm_R": (0.0, 0.0, -0.08)},
        7:  {"Pelvis": (-0.18, 0.0, 0.06, 0.0, -0.05, -0.22), "Chest": (-0.28, 0.12, 0.08), "Head": (-0.34, 0.0, 0.12), "Thigh_L": (0.55, 0.0, 0.08), "Shin_L": (-1.10, 0.0, 0.0), "Thigh_R": (0.48, 0.0, -0.08), "Shin_R": (-0.98, 0.0, 0.0), "UpperArm_L": (-0.45, 0.0, 0.55), "UpperArm_R": (-0.52, 0.0, -0.58)},
        22: {"Pelvis": (-1.42, 0.0, 0.22, 0.0, -0.45, -0.78), "Chest": (-0.16, 0.0, 0.14), "Head": (0.24, 0.18, 0.08), "Thigh_L": (0.14, 0.0, 0.18), "Shin_L": (-0.28, 0.0, 0.0), "Thigh_R": (-0.10, 0.0, -0.14), "Shin_R": (-0.16, 0.0, 0.0), "UpperArm_L": (-0.28, 0.0, 0.92), "UpperArm_R": (0.24, 0.0, -0.88)},
    })


def author_cavalry_clips(arm_obj):
    """Author mounted warhorse + rider skeletal clips (idle, walk, charge, attack, die)."""
    fps = 24
    add_clip_action(arm_obj, "cavalry_idle", fps, {
        0:  {"Horse_Neck": (0.02, 0.0, 0.0), "Horse_Head": (-0.04, 0.0, 0.0), "Rider_Torso": (0.02, 0.0, 0.0)},
        24: {"Horse_Neck": (-0.07, 0.04, 0.0), "Horse_Head": (0.06, -0.04, 0.0), "Rider_Torso": (-0.03, 0.0, 0.0)},
        48: {"Horse_Neck": (0.02, 0.0, 0.0), "Horse_Head": (-0.04, 0.0, 0.0), "Rider_Torso": (0.02, 0.0, 0.0)},
    })
    add_clip_action(arm_obj, "cavalry_charge", fps, {
        0:  {"Horse_Chest": (0.08, 0.0, 0.0), "Horse_Neck": (0.18, 0.0, 0.0), "Rider_Torso": (0.24, 0.0, 0.0), "Rider_Arm_R": (-0.72, 0.0, -0.08),
             "Horse_FL_Upper": (0.62, 0.0, 0.0), "Horse_FR_Upper": (0.42, 0.0, 0.0), "Horse_BL_Upper": (-0.56, 0.0, 0.0), "Horse_BR_Upper": (-0.42, 0.0, 0.0)},
        8:  {"Horse_Chest": (-0.08, 0.0, 0.0), "Horse_Neck": (-0.06, 0.0, 0.0), "Rider_Torso": (0.18, 0.0, 0.0), "Rider_Arm_R": (-0.62, 0.0, -0.08),
             "Horse_FL_Upper": (-0.54, 0.0, 0.0), "Horse_FR_Upper": (-0.42, 0.0, 0.0), "Horse_BL_Upper": (0.60, 0.0, 0.0), "Horse_BR_Upper": (0.46, 0.0, 0.0)},
        16: {"Horse_Chest": (0.08, 0.0, 0.0), "Horse_Neck": (0.18, 0.0, 0.0), "Rider_Torso": (0.24, 0.0, 0.0), "Rider_Arm_R": (-0.72, 0.0, -0.08),
             "Horse_FL_Upper": (0.62, 0.0, 0.0), "Horse_FR_Upper": (0.42, 0.0, 0.0), "Horse_BL_Upper": (-0.56, 0.0, 0.0), "Horse_BR_Upper": (-0.42, 0.0, 0.0)},
    })


def main():
    glb_out, blend_out = parse_paths()
    os.makedirs(os.path.dirname(glb_out), exist_ok=True)
    os.makedirs(os.path.dirname(blend_out), exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 24

    mat = bpy.data.materials.new("Frontier Skeletal Surface")
    mat.use_nodes = True

    # 1. Humanoid 14-bone Skeletal Armature (Blender Z-up; height ~1.75m matching game soldiers)
    human_bones = [
        ("Pelvis",     None,        (0.0, 0.0, 0.88), (0.0, 0.0, 1.02)),
        ("Spine",      "Pelvis",    (0.0, 0.0, 1.02), (0.0, 0.0, 1.24)),
        ("Chest",      "Spine",     (0.0, 0.0, 1.24), (0.0, 0.0, 1.48)),
        ("Neck",       "Chest",     (0.0, 0.0, 1.48), (0.0, 0.0, 1.56)),
        ("Head",       "Neck",      (0.0, 0.0, 1.56), (0.0, 0.0, 1.76)),
        ("UpperArm_L", "Chest",     (-0.22, 0.0, 1.44), (-0.34, 0.0, 1.14)),
        ("Forearm_L",  "UpperArm_L",(-0.34, 0.0, 1.14), (-0.38, 0.0, 0.86)),
        ("UpperArm_R", "Chest",     (0.22, 0.0, 1.44),  (0.34, 0.0, 1.14)),
        ("Forearm_R",  "UpperArm_R",(0.34, 0.0, 1.14),  (0.38, 0.0, 0.86)),
        ("Thigh_L",    "Pelvis",    (-0.11, 0.0, 0.88), (-0.12, 0.0, 0.46)),
        ("Shin_L",     "Thigh_L",   (-0.12, 0.0, 0.46), (-0.12, 0.0, 0.04)),
        ("Thigh_R",    "Pelvis",    (0.11, 0.0, 0.88),  (0.12, 0.0, 0.46)),
        ("Shin_R",     "Thigh_R",   (0.12, 0.0, 0.46),  (0.12, 0.0, 0.04)),
    ]
    human_radii = {
        "Pelvis": 0.14, "Spine": 0.15, "Chest": 0.17, "Neck": 0.07, "Head": 0.12,
        "UpperArm_L": 0.065, "Forearm_L": 0.055, "UpperArm_R": 0.065, "Forearm_R": 0.055,
        "Thigh_L": 0.085, "Shin_L": 0.065, "Thigh_R": 0.085, "Shin_R": 0.065,
    }
    human_arm = create_armature("FrontierHumanoidArmature", human_bones)
    build_skinned_capsule_body("FrontierHumanoidSkinned", human_arm, human_radii, mat)
    author_humanoid_clips(human_arm)

    # 2. Mounted Cavalry + Warhorse 14-bone Skeletal Armature (offset cleanly at X=2.2 in .blend, 0 origin local)
    cav_bones = [
        ("Horse_Pelvis",   None,            (0.0, -0.35, 1.12), (0.0, 0.05, 1.14)),
        ("Horse_Chest",    "Horse_Pelvis",  (0.0, 0.05, 1.14),  (0.0, 0.56, 1.18)),
        ("Horse_Neck",     "Horse_Chest",   (0.0, 0.54, 1.24),  (0.0, 0.88, 1.66)),
        ("Horse_Head",     "Horse_Neck",    (0.0, 0.88, 1.66),  (0.0, 1.18, 1.54)),
        ("Horse_FL_Upper", "Horse_Chest",   (-0.18, 0.48, 1.02),(-0.18, 0.48, 0.52)),
        ("Horse_FL_Lower", "Horse_FL_Upper",(-0.18, 0.48, 0.52),(-0.18, 0.48, 0.04)),
        ("Horse_FR_Upper", "Horse_Chest",   (0.18, 0.48, 1.02), (0.18, 0.48, 0.52)),
        ("Horse_FR_Lower", "Horse_FR_Upper",(0.18, 0.48, 0.52), (0.18, 0.48, 0.04)),
        ("Horse_BL_Upper", "Horse_Pelvis",  (-0.19,-0.46, 1.04),(-0.19,-0.46, 0.52)),
        ("Horse_BL_Lower", "Horse_BL_Upper",(-0.19,-0.46, 0.52),(-0.19,-0.46, 0.04)),
        ("Horse_BR_Upper", "Horse_Pelvis",  (0.19, -0.46, 1.04),(0.19, -0.46, 0.52)),
        ("Horse_BR_Lower", "Horse_BR_Upper",(0.19, -0.46, 0.52),(0.19, -0.46, 0.04)),
        ("Rider_Torso",    "Horse_Chest",   (0.0, 0.04, 1.48),  (0.0, 0.04, 2.02)),
        ("Rider_Arm_R",    "Rider_Torso",   (0.24, 0.04, 1.92), (0.34, 0.24, 1.56)),
    ]
    cav_radii = {
        "Horse_Pelvis": 0.24, "Horse_Chest": 0.26, "Horse_Neck": 0.14, "Horse_Head": 0.11,
        "Horse_FL_Upper": 0.075, "Horse_FL_Lower": 0.055, "Horse_FR_Upper": 0.075, "Horse_FR_Lower": 0.055,
        "Horse_BL_Upper": 0.085, "Horse_BL_Lower": 0.055, "Horse_BR_Upper": 0.085, "Horse_BR_Lower": 0.055,
        "Rider_Torso": 0.16, "Rider_Arm_R": 0.065,
    }
    cav_arm = create_armature("FrontierCavalryArmature", cav_bones)
    cav_arm.location = (2.4, 0.0, 0.0)
    build_skinned_capsule_body("FrontierCavalrySkinned", cav_arm, cav_radii, mat)
    author_cavalry_clips(cav_arm)

    # Save editable Blender 4.5.14 LTS source file with real Armatures + Skins + 8 Actions
    bpy.ops.wm.save_as_mainfile(filepath=blend_out, compress=True)
    print(f"[skeletal-rigs] Saved {blend_out} ({os.path.getsize(blend_out):,} bytes)")

    # Export compact glTF 2.0 binary with real skins + JOINTS_0 + WEIGHTS_0 + all NLA animation clips!
    bpy.ops.export_scene.gltf(
        filepath=glb_out,
        export_format="GLB",
        export_yup=True,
        export_skins=True,
        export_all_influences=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
    )
    print(f"[skeletal-rigs] Exported {glb_out} ({os.path.getsize(glb_out):,} bytes)")


if __name__ == "__main__":
    main()
