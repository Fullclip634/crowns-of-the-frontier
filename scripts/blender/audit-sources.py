"""Read-only inspection with Blender 4.5 or the matching bpy Python module."""
import json
import math
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]


def finite(values):
    return all(math.isfinite(value) for value in values)


def inspect(path):
    bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
    data = bpy.data
    errors = []
    meshes = []
    for mesh in list(data.meshes):
        # validate() may repair its argument. Inspect a temporary copy only.
        probe = mesh.copy()
        try:
            if probe.validate(clean_customdata=False):
                errors.append([mesh.name, 'geometry validation would change mesh'])
            if probe.validate_material_indices():
                errors.append([mesh.name, 'material index out of range'])
        finally:
            data.meshes.remove(probe)
        if any(not finite(v.co) or not finite(v.normal) for v in mesh.vertices):
            errors.append([mesh.name, 'nonfinite coordinates or normals'])
        if any(not finite(loop.uv) for layer in mesh.uv_layers for loop in layer.data):
            errors.append([mesh.name, 'nonfinite UV'])
        meshes.append(dict(name=mesh.name, vertices=len(mesh.vertices),
                           faces=len(mesh.polygons), uvLayers=len(mesh.uv_layers),
                           materials=len(mesh.materials),
                           zeroArea=sum(p.area == 0 for p in mesh.polygons)))
    for obj in data.objects:
        if any(not finite(row) for row in obj.matrix_world):
            errors.append([obj.name, 'nonfinite transform'])
    missing = [img.name for img in data.images if img.source == 'FILE' and
               not img.packed_file and not Path(bpy.path.abspath(img.filepath)).is_file()]
    return dict(source=str(path.relative_to(ROOT)), savedWith=list(data.version),
                objects=len(data.objects), meshes=meshes, missingImages=missing,
                armatures={a.name: len(a.bones) for a in data.armatures},
                actions=[a.name for a in data.actions], errors=errors)


if __name__ == '__main__':
    if bpy.app.version[:2] != (4, 5):
        raise RuntimeError('Use Blender 4.5 for the authored figure files')
    files = sorted((ROOT / 'art').rglob('*.blend'))
    if not files:
        raise RuntimeError('No Blender sources found')
    reports = [inspect(path) for path in files]
    output = ROOT / 'test-results' / 'blender-sources.json'
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(dict(blender=list(bpy.app.version), reports=reports), indent=2))
    for report in reports:
        print(report['source'], len(report['meshes']), 'meshes', len(report['errors']),
              'errors', len(report['missingImages']), 'unpacked image paths missing',
              sum(mesh['zeroArea'] for mesh in report['meshes']), 'zero-area faces for review')
    if any(r['errors'] for r in reports):
        raise RuntimeError('Source validation failed. See test-results/blender-sources.json')
