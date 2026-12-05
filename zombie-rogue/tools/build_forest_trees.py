"""Rebuild the metrically scaled forest library using stock Blender 4.5 LTS.

blender -b --python-exit-code 1 --python zombie-rogue/tools/build_forest_trees.py

Geometry and procedural atlas sources live beside this entry point. No network
access, add-ons or third-party Python installation needed. Do not multiply
COLOR_0 into diffuse: RGB carries AO, moss blend and wind weight respectively.
"""
import sys
import tempfile
from pathlib import Path
import bpy

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from forest_geometry import build_meshes
from forest_pbr import build_materials


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    output = HERE.parent / 'assets' / 'models' / 'forest_trees.glb'
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='forest-atlas-') as tmp:
        bark, leaves = build_materials(Path(tmp))
        build_meshes(bark, leaves)
        assert len([obj for obj in bpy.context.scene.objects if obj.type == 'MESH']) == 9
        # Use a sibling file for atomic replacement; a failed generation leaves
        # the last known good GLB usable.
        candidate = output.with_name('forest_trees.build.glb')
        try:
            result = bpy.ops.export_scene.gltf(filepath=str(candidate), export_format='GLB',
                export_yup=True, export_texcoords=True, export_normals=True, export_tangents=True,
                export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_extras=True,
                export_animations=False, export_image_format='AUTO')
            if result != {'FINISHED'}:
                raise RuntimeError(str(result))
            candidate.replace(output)
        finally:
            candidate.unlink(missing_ok=True)
    print('Forest library:', output, output.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
