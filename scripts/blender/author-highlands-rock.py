"""Build the original Emerald Highlands limestone outcrop as a game GLB."""
import argparse
import math
from pathlib import Path
import random
import sys

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from importlib import import_module

biome_art = import_module("author-biome-art")


def add_slab(mesh, corners, center, radii, layers, seed):
    """Stack irregular cross sections to make a closed, chipped rock shelf."""
    rng = random.Random(seed)
    outline = [
        (math.tau * i / corners + rng.uniform(-0.13, 0.13), rng.uniform(0.82, 1.12))
        for i in range(corners)
    ]
    rows = []
    for height, width, offset in layers:
        row = []
        for angle, radius in outline:
            x = math.cos(angle) * radius
            y = math.sin(angle) * radius
            row.append(mesh.verts.new((
                center[0] + x * radii[0] * width + offset,
                center[1] + y * radii[1] * width,
                height + x * 0.095 - y * 0.027,
            )))
        rows.append(row)
    mesh.faces.new(list(reversed(rows[0])))
    for lower, upper in zip(rows, rows[1:]):
        for i in range(corners):
            j = (i + 1) % corners
            mesh.faces.new((lower[i], lower[j], upper[j], upper[i]))
    mesh.faces.new(rows[-1])


def limestone_color(position, normal):
    x, y, z = position
    bedding = 0.5 + 0.5 * math.sin((z - x * 0.22) * 26 + y * 2.5)
    fissure = 0.5 + 0.5 * math.sin(x * 9 + y * 6 + z * 3)
    lightness = 0.55 + bedding * 0.22 + fissure * 0.10 + max(0, normal.z) * 0.20
    moss = max(0, normal.z) * max(0, 0.64 - fissure) * 0.62
    return (
        lightness * (1.02 - moss * 0.36),
        lightness * (0.98 - moss * 0.13),
        lightness * (0.88 - moss * 0.46),
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    biome_art.clear_scene()
    material = biome_art.make_material("Highlands limestone", (1, 1, 1, 1), use_vc=True)
    mesh = bmesh.new()
    add_slab(mesh, 8, (-0.12, -0.04), (0.47, 0.39),
             [(-0.36, 0.91, 0.01), (0.15, 1.0, 0.02), (0.57, 0.72, -0.04)], 811)
    add_slab(mesh, 7, (0.34, 0.13), (0.31, 0.29),
             [(-0.30, 1.0, 0.04), (0.23, 0.78, -0.025)], 482)
    name = "cliff:highlands"
    outcrop = bpy.data.objects.new(name, biome_art.finalize_mesh(mesh, name, material, limestone_color))
    outcrop["assetKey"] = name
    bpy.context.scene.collection.objects.link(outcrop)
    bpy.ops.export_scene.gltf(
        filepath=str(args.output.resolve()),
        export_format="GLB",
        export_extras=True,
        export_vertex_color="ACTIVE",
    )


if __name__ == "__main__":
    main()
