"""Paired Manny → reduced-survivor retarget, evaluated in Blender metres (+Y forward)."""

import math

import bpy
from mathutils import Quaternion, Vector


CLIPS = ('StealthKill_German', 'StealthVictim_German')
FRAMES = 40  # Number of frame intervals; keys include both 0 and 40.
HIT_FRAME = 25
BACK_OFFSET = 1.03
# Source action frames at 24 Hz. 64 is the first shoulder/head landing;
# 79 (the original game's trigger) is the subsequent full-body settle.
BEATS = ((0, 0), (9, 17), (13, 39), (17, 46), (20, 54),
         (HIT_FRAME, 64), (28, 69), (34, 79), (38, 83), (FRAMES, 83))
TURN = Quaternion((0, 0, 1), math.pi)
SCALE = .91
TORSO = {'Pelvis': 'pelvis', 'Spine': 'spine_01', 'Chest': 'spine_03', 'Head': 'Head'}
LIMBS = (('Arm', 'Elbow', 'Hand', 'upperarm', 'lowerarm', 'hand'),
         ('Hip', 'Knee', 'Ankle', 'thigh', 'calf', 'foot'))
SOURCE_BONES = tuple(TORSO.values()) + tuple(
    f'{name}_{side}' for chain in LIMBS for name in chain[3:] for side in 'lr')


def ease(t):
    t = min(1., max(0., t))
    return t * t * (3 - 2 * t)


def source_frame(frame):
    for (a, sa), (b, sb) in zip(BEATS, BEATS[1:]):
        if frame <= b:
            return sa + (sb - sa) * (frame - a) / (b - a)
    return BEATS[-1][1]


def source_samples(path, scene, frames=None, suffix='V4H'):
    before = set(scene.objects)
    actions = set(bpy.data.actions)
    at = scene.frame_current, scene.frame_subframe
    try:
        bpy.ops.import_scene.gltf(filepath=str(path))
        imported = set(scene.objects) - before
        rigs = []
        for side in 'AB':
            rig, = (obj for obj in imported if obj.type == 'ARMATURE' and obj.name == f'Powerbomb_{side}')
            data = rig.animation_data
            strip, = (strip for track in data.nla_tracks for strip in track.strips
                      if strip.action.name == f'Backdrop_{side}_{suffix}')
            data.use_nla = False
            data.action = strip.action
            data.action_slot = strip.action_slot
            rigs.append(rig)
        rest = [{name: (rig.matrix_world @ rig.data.bones[name].matrix_local).to_quaternion()
                 for name in SOURCE_BONES} for rig in rigs]
        result = []
        for frame in frames if frames is not None else map(source_frame, range(FRAMES + 1)):
            scene.frame_set(int(frame), subframe=frame % 1)
            pair = []
            for rig, bind in zip(rigs, rest):
                sample = {}
                for name in SOURCE_BONES:
                    mat = rig.matrix_world @ rig.pose.bones[name].matrix
                    delta = mat.to_quaternion() @ bind[name].inverted()
                    sample[name] = (TURN @ mat.translation * SCALE, TURN @ delta @ TURN.inverted())
                pair.append(sample)
            result.append(pair)
        return result
    finally:
        for obj in set(scene.objects) - before:
            bpy.data.objects.remove(obj, do_unlink=True)
        for action in set(bpy.data.actions) - actions:
            bpy.data.actions.remove(action)
        scene.frame_set(at[0], subframe=at[1])


def retarget(sample, pelvis, root, heads, solve_limb, hands=None, ankles=None, neutral=None, blend=0.):
    # q is the posed anatomical orientation relative to the bind pose, in
    # world axes. Rebuild fixed target offsets before solving shortened limbs.
    world = {'Root': root}
    for name, src in TORSO.items():
        parent = {'Pelvis': 'Root', 'Spine': 'Pelvis', 'Chest': 'Spine', 'Head': 'Chest'}[name]
        pp, pq = world[parent]
        p = pelvis if name == 'Pelvis' else pp + pq @ (heads[name] - heads[parent])
        q = sample[src][1]
        if neutral is not None:
            q = q.slerp(neutral[name][1], blend)
        world[name] = p, q
    for side in 'RL':
        # Rotating the -Y source through 180° maps Manny's anatomical R to
        # the reduced rig's +X side and L to -X.
        for chain in LIMBS:
            fit_limb(world, sample, side, chain, heads, solve_limb, hands, ankles, neutral, blend)
    return world


def fit_limb(world, sample, side, chain, heads, solve_limb, hands, ankles, neutral, blend):
    upper, lower, end, src_u, src_l, src_e = chain
    u, l, e = (name + side for name in (upper, lower, end))
    (su, uq), (sl, lq), (se, eq) = (sample[f'{name}_{side.lower()}'] for name in (src_u, src_l, src_e))
    parent = 'Chest' if upper == 'Arm' else 'Pelvis'
    pp, pq = world[parent]
    start = pp + pq @ (heads[u] - heads[parent])
    a, b = heads[l] - heads[u], heads[e] - heads[l]
    # Fit Manny's segment directions to the target lengths. Keep the measured
    # bend plane even when pinning a palm or foot.
    d1, d2 = (sl - su).normalized(), (se - sl).normalized()
    goal = start + a.length * d1 + b.length * d2
    pole = d1
    if upper == 'Arm' and hands is not None:
        target, weight = hands[side]
        goal = goal.lerp(target, weight)
        # The shorter arm can put Manny's elbow pole on the wrist ray and
        # flip the bend plane between keys. During the hold guide each elbow
        # outward/down in the moving chest frame; keep source roll below.
        sign = 1 if side == 'R' else -1
        guide = pq @ Vector((sign * .84, -.18, -.72)).normalized()
        pole = pole.lerp(guide, weight)
    if upper == 'Hip' and ankles is not None:
        goal, eq = ankles[side]
    if neutral is not None:
        goal = goal.lerp(neutral[e][0], blend)
        pole = pole.lerp((neutral[l][0] - neutral[u][0]).normalized(), blend)
        uq, lq, eq = (q.slerp(neutral[n][1], blend) for q, n in ((uq, u), (lq, l), (eq, e)))
    world[u] = start, uq
    solve_limb(world, u, l, e, goal, pole, eq)
    # Swing source orientations onto the solved directions without discarding
    # forearm/thigh roll. The target bind vector accounts for lowered arms.
    for joint, child, vec, raw in ((u, l, a, uq), (l, e, b, lq)):
        p = world[joint][0]
        world[joint] = p, (raw @ vec).rotation_difference(world[child][0] - p) @ raw


def set_pose(armature, world, heads, frame=None):
    for name, (p, q) in world.items():
        pb = armature.pose.bones[name]
        parent = pb.parent.name if pb.parent else None
        basis = pb.bone.matrix_local.to_quaternion()
        local = world[parent][1].inverted() @ q if parent else q
        local = basis.inverted() @ local @ basis
        local.normalize()
        local.make_compatible(pb.rotation_quaternion)
        pb.rotation_quaternion = local
        if name in ('Root', 'Pelvis'):
            offset = p - heads[name]
            if parent:
                pp, pq = world[parent]
                offset = pq.inverted() @ (p - pp) - (heads[name] - heads[parent])
            pb.location = basis.inverted() @ offset
            if frame is not None:
                pb.keyframe_insert(data_path='location', frame=frame, group=name)
        if frame is not None:
            pb.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=name)


def ground(armature, mesh, world, heads, clearance):
    """Calibrate the contact against the actual weighted near mesh, including gear."""
    set_pose(armature, world, heads)
    bpy.context.view_layer.update()
    evaluated = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
    low = min(v.co.z for v in evaluated.data.vertices)
    if clearance is not None or low < .004:
        shift = Vector((0, 0, (clearance if clearance is not None else .004) - low))
        for name, (p, q) in world.items():
            if name != 'Root':
                world[name] = p + shift, q


def idle_world(armature, scene):
    data = armature.animation_data
    strip = data.nla_tracks['Idle'].strips[0]
    data.action = strip.action
    data.action_slot = strip.action_slot
    scene.frame_set(0)
    result = {pb.name: (pb.head.copy(), pb.matrix.to_quaternion() @ pb.bone.matrix_local.to_quaternion().inverted())
              for pb in armature.pose.bones if pb.bone.use_deform}
    data.action = None
    return result


def add_german(path, armature, mesh, heads, solve_limb, save_action):
    scene = bpy.context.scene
    pairs = source_samples(path, scene)
    idle = idle_world(armature, scene)
    # Common centre line and origin; do not independently centre B, or all
    # contact points and the post-impact world offset would be lost.
    origin = pairs[0][0]['pelvis'][0].copy()
    origin.z = 0
    data = armature.animation_data
    poses = [[], []]
    for i, (a, b) in enumerate(pairs):
        p = a['pelvis'][0] - origin
        v = b['pelvis'][0] - origin
        # Manny's supplied A drops sideways into a seated finish. Keep legs
        # planted, retain the torso arc, then recover toward the shared Idle.
        arch = ease((i - 14) / 9) * (1 - ease((i - 25) / 8))
        p.x *= 1 - .91 * ease((i - 20) / 6)
        reach = ease((i - 16) / 3) * (1 - ease((i - 19) / 3))
        p.y += .13 * reach - .32 * arch
        boost = ease((i - 15) / 4) * (1 - ease((i - 21) / 4))
        p.z += .13 * arch + .39 * ease((i - 20) / 6) + .15 * boost
        # Keep the back arch after the source has started dropping into its
        # seated finish. Let the neck lag the chest as the thrower looks up.
        a = a.copy()
        bridge = ease((i - 20) / 5) * (1 - ease((i - 25) / 8))
        for joint, pitch in (('pelvis', .63), ('spine_01', .87), ('spine_03', 1.02), ('Head', .80)):
            pos, q = a[joint]
            a[joint] = pos, Quaternion((1, 0, 0), pitch * bridge - .14 * reach) @ q
        lift = ease((i - 13) / 4) * (1 - ease((i - 18) / 7))
        v.z += .25 * lift - .064 * ease((i - 17) / 3) * (1 - ease((i - 21) / 4))
        # Let the head and upper torso ride up before the legs overtake them.
        # The waist still follows the paired trajectory and its own rotation.
        b = b.copy()
        for joint, pitch in (('spine_01', -.42), ('spine_03', -.37), ('Head', -.23)):
            pos, q = b[joint]
            b[joint] = pos, Quaternion((1, 0, 0), pitch * lift) @ q
        # Push the landed performer away only as the grip opens. The last
        # poses share an exact pelvis-to-pelvis longitudinal offset.
        v.y -= .26 * ease((i - 22) / 10)
        settle_ratio = ease((i - 30) / 8)
        v.x = v.x * (1 - settle_ratio) + idle['Pelvis'][0].x * settle_ratio
        v.y = v.y * (1 - settle_ratio) + (idle['Pelvis'][0].y - BACK_OFFSET) * settle_ratio
        victim = retarget(b, v, (Vector(), Quaternion()), heads, solve_limb)
        settle = .009 + .065 * math.sin(math.pi * ease((i - HIT_FRAME) / 8)) ** 2
        ground(armature, mesh, victim, heads, .009 if i <= 13 else settle if i >= HIT_FRAME else None)
        vp, vq = victim['Pelvis']
        held = ease((i - 1) / 7) * (1 - ease((i - 22) / 4))
        # Solve the wrists against two points on the moving waist after B's
        # mesh contact correction. As the grip opens, the thrower braces on
        # the stage instead of following the original sideways seated fall.
        brace = ease((i - 22) / 3) * (1 - ease((i - 27) / 6))
        hands = {}
        for side, sign in (('R', 1), ('L', -1)):
            waist = vp + vq @ Vector((sign * .12, .060, .135))
            support = Vector((sign * .31, -.75 if side == 'R' else -.66, .18))
            weight = held + brace * (1 - held)
            target = waist.lerp(support, brace * (1 - held) / weight) if weight else waist
            hands[side] = target, weight
        recover = ease((i - 26) / 14)
        start = 1 - ease(i / 6)
        blend = max(start, recover)
        p = p.lerp(idle['Pelvis'][0], blend)
        ankles = {}
        for side, sign in (('R', 1), ('L', -1)):
            fp, fq = a[f'foot_{side.lower()}']
            ankle = fp - origin
            ankle.x = sign * min(.25, abs(ankle.x) * .86)
            ankle.y = min(ankle.y, .21)
            # Return with staggered steps, not a simultaneous foot skate.
            if i > 25:
                step = ease((i - (26 if side == 'L' else 31)) / 7)
                dest, dest_q = idle[f'Ankle{side}']
                ankle = ankle.lerp(dest, step)
                ankle.z += .092 * math.sin(math.pi * step)
                fq = fq.slerp(dest_q, step)
            ankles[side] = ankle, fq
        root = idle['Root'][0] * blend, Quaternion().slerp(idle['Root'][1], blend)
        thrower = retarget(a, p, root, heads, solve_limb, hands, ankles, idle, blend)
        if i in (0, FRAMES):
            thrower = {name: (p.copy(), q.copy()) for name, (p, q) in idle.items()}
        else:
            ground(armature, mesh, thrower, heads, .009)
            # Calibrating the feet translates the shoulders, so pin the
            # wrists again in the same world space as the grounded victim.
            if held or brace:
                for side in 'RL':
                    fit_limb(thrower, a, side, LIMBS[0], heads, solve_limb, hands, ankles, idle, blend)
                ground(armature, mesh, thrower, heads, None)
        poses[0].append(thrower)
        poses[1].append(victim)
    for name, sequence in zip(CLIPS, poses):
        action = bpy.data.actions.new(name)
        data.action = action
        for frame, world in enumerate(sequence):
            set_pose(armature, world, heads, frame)
        save_action(armature, name, action)
