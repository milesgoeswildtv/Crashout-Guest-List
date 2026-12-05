"""Shared Blender geometry, binding and scene primitives for Guest production."""
import math
import bpy
from mathutils import Vector


def material(name, hex_color):
    color = [int(hex_color[i:i+2],16)/255 for i in (0,2,4)]
    linear = [c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in color]
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*linear, 1)
    return mat


def rigid(obj, arm, bone):
    if bone:
        matrix = obj.matrix_world.copy()
        obj.parent, obj.parent_type, obj.parent_bone = arm, 'BONE', bone
        bpy.context.view_layer.update()
        obj.matrix_world = matrix
    return obj


def loft(name, rings, materials, arm, weights, bands=None, radial=24):
    """Rings specify a center and two cross-section vectors in bind space."""
    vertices = [Vector(center) + math.cos(2*math.pi*i/radial)*Vector(u)
                + math.sin(2*math.pi*i/radial)*Vector(v)
                for center,u,v in rings for i in range(radial)]
    faces = [tuple(range(radial-1,-1,-1))]
    for row in range(len(rings)-1):
        for i in range(radial):
            a = row*radial+i
            b = row*radial+(i+1)%radial
            faces.append((a,b,b+radial,a+radial))
    faces.append(tuple(range(len(vertices)-radial,len(vertices))))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for mat in materials:
        obj.data.materials.append(mat)
    for face in mesh.polygons:
        face.use_smooth = len(face.vertices)==4
        if bands and 0<face.index<len(faces)-1:
            face.material_index = bands[(face.index-1)//radial]
    if isinstance(weights, str):
        return rigid(obj, arm, weights)
    if weights is None:
        return obj
    obj.parent = arm
    groups = {}
    for row, row_weights in enumerate(weights):
        if abs(sum(row_weights.values())-1)>1e-6:
            raise ValueError(f'{name}: unnormalized ring {row}')
        for bone, weight in row_weights.items():
            if bone not in groups:
                groups[bone] = obj.vertex_groups.new(name=bone)
            groups[bone].add(list(range(row*radial,(row+1)*radial)),weight,'REPLACE')
    deform = obj.modifiers.new('Volume-preserving skin', 'ARMATURE')
    deform.object, deform.use_deform_preserve_volume = arm, True
    return obj


def profile(name, sections, materials, arm, weight, bands=None, radial=28):
    return loft(name,[((x,y,z),(w,0,0),(0,d,0)) for x,y,z,w,d in sections],
                materials,arm,weight,bands,radial)


def limb(name, points, materials, arm, bands=None):
    rings = []
    for i,(center,radius,depth,_) in enumerate(points):
        direction = Vector(points[min(i+1,len(points)-1)][0])-Vector(points[max(0,i-1)][0])
        side = Vector((0,1,0)).cross(direction).normalized()
        front = direction.normalized().cross(side).normalized()
        rings.append((center,side*radius,front*depth))
    return loft(name,rings,materials,arm,[p[3] for p in points],bands)


def ball(name, center, scale, mat, arm=None, bone=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, location=center)
    obj = bpy.context.object
    obj.name, obj.scale = name, scale
    obj.data.materials.append(mat)
    for face in obj.data.polygons:
        face.use_smooth=True
    bpy.context.view_layer.update()
    return rigid(obj,arm,bone)


def box(name, center, size, mat, arm=None, bone=None, bevel=.008):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    obj.name, obj.dimensions = name,size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel:
        edge = obj.modifiers.new('Machined edges', 'BEVEL')
        edge.width,edge.segments = bevel,2
        obj.modifiers.new('Corner normals','WEIGHTED_NORMAL')
    return rigid(obj,arm,bone)


def line(name, points, radius, mat, arm=None, bone=None):
    data = bpy.data.curves.new(name,'CURVE')
    data.dimensions, data.bevel_depth, data.bevel_resolution = '3D',radius,2
    spline = data.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    for bp, item in zip(spline.bezier_points,points):
        center, width = item
        bp.co, bp.radius = center,width
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return rigid(obj,arm,bone)


def poly(name, points, mat, arm=None, bone=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(points,[],[list(range(len(points)))])
    obj = bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return rigid(obj,arm,bone)


def control(name, loc, parent=None):
    obj = bpy.data.objects.new(name,None)
    bpy.context.collection.objects.link(obj)
    obj.empty_display_type='CIRCLE'
    obj.empty_display_size=.08
    obj.parent = parent
    obj.location = loc
    return obj


def armature(spec):
    data=bpy.data.armatures.new('Guest deformation skeleton')
    obj=bpy.data.objects.new('GUEST_RIG',data)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    obj.show_in_front=True
    bpy.ops.object.mode_set(mode='EDIT')
    for name,(head,tail,parent) in spec.items():
        bone=data.edit_bones.new(name)
        bone.head,bone.tail=head,tail
        if parent:
            bone.parent=data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    for bone in obj.pose.bones:
        bone.rotation_mode='XYZ'
    return obj


def ik(bone, target, pole, angle):
    constraint=bone.constraints.new('IK')
    constraint.target=target
    constraint.pole_target=pole
    constraint.chain_count=2
    constraint.use_stretch=False
    constraint.pole_angle=angle


def aim(bone, target):
    constraint=bone.constraints.new('DAMPED_TRACK')
    constraint.target=target
    constraint.track_axis='TRACK_Y'


def camera_scene(width, height, fps):
    scene=bpy.context.scene
    scene.render.engine='BLENDER_WORKBENCH'
    scene.render.resolution_x,scene.render.resolution_y=width,height
    scene.render.resolution_percentage=100
    scene.render.film_transparent=True
    scene.render.fps=fps
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGBA'
    scene.render.image_settings.color_depth='8'
    scene.display.render_aa='8'
    shade=scene.display.shading
    shade.light='STUDIO'
    shade.studio_light='paint.sl'
    shade.color_type='MATERIAL'
    shade.show_cavity=True
    shade.cavity_type='BOTH'
    shade.cavity_ridge_factor=1.05
    shade.cavity_valley_factor=1.15
    shade.show_shadows=True
    shade.show_object_outline=True
    shade.object_outline_color=(.012,.006,.013)
    scene.view_settings.view_transform='Standard'
    bpy.ops.object.camera_add(location=(.75,-8,2.27))
    scene.camera=bpy.context.object
    scene.camera.name='MASTER_CAMERA_FIXED'
    scene.camera.data.type='ORTHO'
    scene.camera.data.ortho_scale=2.67
    scene.camera.rotation_euler=(Vector((.10,0,1.08))-scene.camera.location).to_track_quat('-Z','Y').to_euler()
    return scene
