"""Append new paired-clip moves to the published survivor.glb without re-baking it.

Why: build_survivor.py's full re-bake rounds the existing 38 clips differently and
breaks the byte-identical animation test in tests/survivor_gltf.test.mjs. New
clips must be appended onto the published GLB, exactly like append_rifle_clips
does for the rifle pair.

Run:
    blender -b --factory-startup --python tools/build_tagmoves.py -- \
        D:/MuscleDetective/opencode_shape/data/AdultMale_MannyRig18_metres.blend
"""

import sys
from argparse import ArgumentParser
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy

import build_survivor as sb
from survivor_tagmoves import TAGMOVES, add_tagmoves

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
OUTPUT = HERE.parent / 'assets' / 'models' / 'survivor.glb'


def append_clips(baseline, donor, output, names, *, animated_grip=False):
    """Copy only `names` animations (plus their accessors) from donor onto baseline."""
    gltf, binary = sb.read_glb(baseline)
    donor_gltf, donor_binary = sb.read_glb(donor)
    if gltf['nodes'] != donor_gltf['nodes'] or len(gltf['buffers']) != 1 or len(donor_gltf['buffers']) != 1:
        raise SystemExit('New animations require the same survivor node layout and a single binary buffer')
    present = {clip['name'] for clip in gltf['animations']}
    if not present.isdisjoint(names):
        raise SystemExit(f'Clip already present: {sorted(present & set(names))}')
    wanted = [clip for clip in donor_gltf['animations'] if clip['name'] in names]
    if {clip['name'] for clip in wanted} != set(names):
        raise SystemExit('Donor GLB is missing a requested clip')

    accessors, views = {}, {}

    def copy_accessor(index):
        if index not in accessors:
            accessor = donor_gltf['accessors'][index].copy()
            source_view = accessor['bufferView']
            if source_view not in views:
                view = donor_gltf['bufferViews'][source_view].copy()
                start = view.get('byteOffset', 0)
                binary.extend(b'\0' * (-len(binary) % 4))
                view['byteOffset'] = len(binary)
                binary.extend(donor_binary[start:start + view['byteLength']])
                views[source_view] = len(gltf['bufferViews'])
                gltf['bufferViews'].append(view)
            accessor['bufferView'] = views[source_view]
            accessors[index] = len(gltf['accessors'])
            gltf['accessors'].append(accessor)
        return accessors[index]

    for clip in wanted:
        channels, samplers = [], []
        for channel in clip['channels']:
            target = channel['target']
            joint = donor_gltf['nodes'][target['node']]['name']
            if not (target['path'] == 'translation' and joint in ('Root', 'Pelvis')
                    or target['path'] == 'rotation' and joint in sb.JOINTS
                    and joint != 'GunGrip' and (animated_grip or joint != 'MeleeGrip')):
                continue
            sampler = clip['samplers'][channel['sampler']].copy()
            channel['sampler'] = len(samplers)
            sampler['input'] = copy_accessor(sampler['input'])
            sampler['output'] = copy_accessor(sampler['output'])
            samplers.append(sampler)
            channels.append(channel)
        clip.update(channels=channels, samplers=samplers)
        gltf['animations'].append(clip)
    binary.extend(b'\0' * (-len(binary) % 4))
    sb.write_glb(output, gltf, binary)


def make_donor_rig(source):
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False)
    material, surface = sb.texture_and_face()
    for obj in list(bpy.context.scene.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)
    armature = sb.make_rig()
    sb.torso_and_gear(surface)
    sb.limbs(surface)
    sb.hair(surface)
    survivor = surface.make('SurvivorNear', armature, material)
    low = survivor.copy()
    low.data = survivor.data.copy()
    low.name = 'SurvivorFar'
    bpy.context.collection.objects.link(low)
    sb.activate(low)
    dec = low.modifiers.new('Reduce distant silhouette', 'DECIMATE')
    dec.ratio = .31
    bpy.ops.object.modifier_move_up(modifier=dec.name)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    low.data.validate(verbose=False, clean_customdata=False)
    sb.add_armor(armature, material)
    scene = bpy.context.scene
    scene.render.fps = sb.FPS
    scene.frame_start, scene.frame_end = 1, 57
    armature.animation_data_create()
    return armature, survivor


def main(source, output):
    armature, survivor = make_donor_rig(source)
    sb.bake_original_clips(armature, survivor)
    add_tagmoves(REPO, armature, survivor, sb.HEADS, sb.solve_limb, sb.save_action)
    names = tuple(name for move in TAGMOVES for name in move['names'])
    with TemporaryDirectory(dir=output.parent) as tmp:
        baked = Path(tmp) / 'baked.glb'
        sb.export_survivor(armature, baked, keep_constant_bones=True)
        append_clips(output, baked, output, names)
    print('survivor.glb:', output.stat().st_size, 'bytes; appended', names)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='AdultMale_MannyRig18_metres.blend')
    parser.add_argument('--output', type=Path, default=OUTPUT, help='Destination .glb (defaults to the game asset)')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    main(args.source.resolve(), args.output.resolve())
