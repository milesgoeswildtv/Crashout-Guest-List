"""Build an editable Blender pilot and render selected frames or one full sequence."""
import argparse
import json
import math
from pathlib import Path
import sys
import time

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

SOURCE = Path(__file__).resolve().parent
sys.path.insert(0,str(SOURCE))
from pixel import controls, keyboard, make_pixel
from rig import box, camera_scene

# Independent performance, weapon and footing tracks. End boundary is frame 240.
# frame, weapon center, weapon angles, hip shift, torso twist, head turn
PERFORMANCE = [
    (0, (.00,-.38,1.25), (12,-13, 9), ( .00,  .00,  .00),   0, -9),
    (12,(.02,-.40,1.28), (10,-16, 8), ( .00,  .00,  .00),   3,-13),
    (26,(-.02,-.43,1.35),(13,-23,18), (-.025, .00,-.033), -8,  8),
    (45,(-.035,-.27,1.17),(6,-28,15),(-.072, .00,-.100),-17, 19),
    (57,(-.028,-.27,1.17),(9,-32,12),(-.077, .01,-.108),-18, 23),
    (61,( .002,-.30,1.20),(11,-29,14),(-.054,-.005,-.085),-12, 18),
    (64,( .019,-.34,1.26),(13,-29,17),(-.028,-.01,-.069), -5, 12),
    (70,( .215,-.34,1.61),(-9,-43,17),( .091,-.015,-.022), 22, 21),
    (76,( .240,-.29,1.66),(-11,-48,22),(.108,-.025,-.024),30,24),
    (84,( .230,-.31,1.59),(-12,-51,26),(.101,-.016,-.031),26,24),
    (97,( .205,-.37,1.45),(10,-34,21),(.081,-.024,-.032), 14, 10),
    (118,(.145,-.42,1.27),(20, -4, 4),(.045, .00,-.045),  9,-14),
    (144,(.038,-.41,1.39),( 4,-18,-2),(-.016,.00,-.007), -4, -8),
    (174,(-.02,-.39,1.28),(14,-19,10),(-.018,.00,-.009), -3,-10),
    (204,(.015,-.40,1.24),(14,-12, 9),(.009,.00,-.004),  3,-14),
    (225,(.00,-.38,1.25),(12,-13,9),(.00,.00,.00),0,-9),
    (240,(.00,-.38,1.25),(12,-13,9),(.00,.00,.00),0,-9),
]


def key(data, attributes, frame):
    for attr in attributes:
        data.keyframe_insert(data_path=attr,frame=frame)


def animate(rig,joints,prop,setup):
    bones=rig.pose.bones
    prop.rotation_mode='XYZ'
    for f,location,angles,offset,twist,head in PERFORMANCE:
        prop.location=location
        prop.rotation_euler=[math.radians(a) for a in angles]
        key(prop,('location','rotation_euler'),f)
        pelvis=bones['PELVIS']
        pelvis.location=pelvis.bone.matrix_local.to_3x3().inverted() @ Vector(offset)
        pelvis.rotation_euler=(0,math.radians(twist*.27),math.radians(-offset[0]*32))
        key(pelvis,('location','rotation_euler'),f)
        for name,angles in {
            'SPINE_LOW':(-offset[2]*28,twist*.14,offset[0]*51),
            'SPINE_MID':(-offset[2]*31,twist*.15,offset[0]*40),
            'CHEST':(-offset[2]*25,twist*.53,offset[0]*27),
            'HEAD':(-4+offset[2]*45,head,twist*.24),
            'L_CLAVICLE':(0,offset[2]*12,-twist*.14),
            'R_CLAVICLE':(0,-offset[2]*17,twist*.18),
        }.items():
            bones[name].rotation_euler=[math.radians(a) for a in angles]
            key(bones[name],('rotation_euler',),f)
    for f,hair,skirt in [(0,0,0),(30,4,2),(57,-7,-5),(72,-9,-7),(82,13,8),(95,-6,-4),
                         (113,4,2),(147,-2,-2),(184,1,0),(225,0,0),(240,0,0)]:
        bones['HAIR_FRONT'].rotation_euler=(0,math.radians(hair*.31),math.radians(hair*.58))
        bones['HAIR_BACK'].rotation_euler=(math.radians(hair*.50),0,math.radians(hair*.85))
        bones['SKIRT_FRONT'].rotation_euler=(math.radians(skirt*.60),0,math.radians(skirt*.55))
        for name in ('HAIR_FRONT','HAIR_BACK','SKIRT_FRONT'):
            key(bones[name],('rotation_euler',),f)
    r=setup['R'][0]
    base=Vector(joints['R'][6])
    for f,offset in [(0,(0,0,0)),(53,(0,0,0)),(61,(.078,-.040,.058)),(68,(.127,-.062,0)),
                     (111,(.127,-.062,0)),(130,(.074,-.041,.035)),(147,(0,0,0)),(240,(0,0,0))]:
        r.location=base+Vector(offset)
        key(r,('location',),f)
    mouth=bpy.data.objects['Expression / mouth opening'].data.shape_keys.key_blocks['Open on exertion']
    for f,shape in [(0,0),(54,0),(63,.28),(70,1),(81,.62),(107,0),(240,0)]:
        mouth.value=shape
        key(mouth,('value',),f)
    for action in bpy.data.actions:
        # Actions created by Blender 4.3 use the legacy F-curve interface.
        for fcurve in action.fcurves:
            for point in fcurve.keyframe_points:
                point.handle_left_type=point.handle_right_type='AUTO_CLAMPED'


def make_vfx(scene, colors, cue):
    """Emit independently rendered fragments from the authored weapon marker."""
    collection=bpy.data.collections.new('VFX | '+cue['effect'])
    scene.collection.children.link(collection)
    scene.frame_set(cue['frame'])
    origin=bpy.data.objects[cue['anchor']].matrix_world.translation.copy()
    for i in range(12):
        x=origin.x-.17+(i%4)*.068
        y=origin.y-.02+(i%3)*.037
        z=origin.z-.16+((i*7)%11)*.027
        obj=box('Digital fragment '+str(i),(x,y,z),(.024+(i%3)*.018,.011,.010+(i%4)*.011),
                colors[i%2],bevel=0)
        for old in list(obj.users_collection):
            old.objects.unlink(obj)
        collection.objects.link(obj)
        start=cue['frame']+(i%4)
        for frame,offset,scale in [(0,(0,0,0),0),(start-1,(0,0,0),0),(start,(0,0,0),1),
                                   (start+6,(.09,0,.034),.7),(start+14,(.16,0,.07),0),(240,(.16,0,.07),0)]:
            obj.scale=(scale,)*3
            obj.location=Vector((x,y,z))+Vector(offset)
            key(obj,('scale','location'),frame)
    collection.hide_render=True
    collection.hide_viewport=True
    return collection


def inspect_rig(scene,rig,setup):
    samples=[]
    worst={metric:{'L':[0,0],'R':[0,0]} for metric in ('wrist_error_m','grip_tip_error_m','ankle_error_m')}
    for frame in range(scene.frame_end+2):
        scene.frame_set(frame)
        dependency=bpy.context.evaluated_depsgraph_get()
        arm=rig.evaluated_get(dependency)
        entry={'frame':frame,**{metric:{} for metric in worst}}
        for side,(plant,_,wrist,grip) in setup.items():
            entry['wrist_error_m'][side]=round((arm.pose.bones[side+'_FOREARM'].tail-wrist.matrix_world.translation).length,5)
            entry['grip_tip_error_m'][side]=round((arm.pose.bones[side+'_HAND'].tail-grip.matrix_world.translation).length,5)
            entry['ankle_error_m'][side]=round((arm.pose.bones[side+'_SHIN'].tail-plant.matrix_world.translation).length,5)
        for metric,sides in worst.items():
            for side,record in sides.items():
                value=entry[metric][side]
                if value>record[0]:
                    sides[side]=[value,frame]
        if frame in (0,26,45,57,64,70,76,93,118,144,225,239,240):
            samples.append(entry)
    scene.frame_set(0)
    # Mechanical proof of geometry. Judgment of silhouette remains a separate review.
    mesh=[o for o in scene.objects if o.type=='MESH']
    weight_errors=sum(abs(sum(g.weight for g in v.groups)-1)>1e-5 for o in mesh if any(m.type=='ARMATURE' for m in o.modifiers)
                      for v in o.data.vertices)
    return {'meshObjects':len(mesh),'vertices':sum(len(o.data.vertices) for o in mesh),'bones':len(rig.data.bones),
            'weightErrors':weight_errors,'groundAnchorProjected':list(world_to_camera_view(scene,scene.camera,Vector((.1,0,0)))),
            'maxErrorsWithFrame':worst,'samples':samples}


def check_contract(rig, spec):
    for name, parent in spec['deformationHierarchy'].items():
        bone=rig.data.bones.get(name)
        if not bone or (bone.parent.name if bone.parent else None)!=parent:
            raise ValueError(f'Wrong bone hierarchy for {name}')
    for name in [spec['weaponRoot'],*spec['handSockets'],*spec['vfxAnchors']]:
        if name not in bpy.context.scene.objects:
            raise ValueError(f'Missing socket or VFX anchor: {name}')


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('output',type=Path)
    p.add_argument('--height',type=int,choices=(480,640,960,3840),default=640)
    p.add_argument('--frames',default='',help='Comma-separated frame indices or all')
    p.add_argument('--vfx',action='store_true',help='Enable the separate glitch layer for this render')
    p.add_argument('--fast',action='store_true',help='Use FXAA for review renders')
    args=p.parse_args(sys.argv[sys.argv.index('--')+1:])
    out=args.output.resolve()
    out.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    contract=json.loads((SOURCE/'contract.json').read_text())
    canvas=contract['canvas']
    clip=json.loads((SOURCE/'pixel-high.json').read_text())
    width=args.height*9//16
    scene=camera_scene(width,args.height,canvas['fps'])
    scene.frame_start,scene.frame_end=0,canvas['frameCount']-1
    rig,joints=make_pixel()
    prop,switch,white=keyboard()
    setup=controls(rig,joints,prop)
    check_contract(rig,contract['rig'])
    animate(rig,joints,prop,setup)
    cue=next(marker for marker in clip['timing'] if marker['type']=='VFX_TRIGGER')
    collection=make_vfx(scene,(switch,white),cue)
    collection.hide_render=collection.hide_viewport=not args.vfx
    for marker in clip['timing']:
        scene.timeline_markers.new(marker['type'],frame=marker['frame'])
    metrics=inspect_rig(scene,rig,setup)
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active=rig
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                area.spaces.active.region_3d.view_perspective='CAMERA'
                area.spaces.active.shading.color_type='MATERIAL'
    # The saved editable project always retains the master render target.
    scene.render.resolution_x,scene.render.resolution_y=canvas['width'],canvas['height']
    scene.render.filepath='//rgba/'
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'THE_PIXEL_experimental.blend'))
    scene.render.resolution_x,scene.render.resolution_y=width,args.height
    if args.fast:
        scene.display.render_aa='FXAA'
        scene.render.image_settings.compression=10
    requested=range(canvas['frameCount']) if args.frames=='all' else [int(f) for f in args.frames.split(',') if f]
    for frame in requested:
        if not scene.frame_start<=frame<=scene.frame_end:
            raise ValueError(f'frame {frame} lies outside the 240 delivered samples')
    frame_dir=out/f"rgba-{args.height}"
    frame_dir.mkdir(exist_ok=True)
    ticks=[]
    for frame in requested:
        scene.frame_set(frame)
        scene.render.filepath=str(frame_dir/f'{frame:04d}.png')
        started=time.monotonic()
        bpy.ops.render.render(write_still=True)
        ticks.append(round(time.monotonic()-started,3))
    metrics['render']={'width':width,'height':args.height,'frames':list(requested),'seconds':ticks}
    (out/'blender-qc.json').write_text(json.dumps(metrics,indent=2)+'\n')


if __name__=='__main__':
    main()
