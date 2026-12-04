"""Toon preview sheet (Eevee, Blender 5.3 Light Accumulation per Armin5D 'Toon Shading in Blender 5.3'):
per-lamp NdotL * ShadowRaycast -> Map Range 0.085-0.115, lamp colour*power, cool hue-shifted
shadow fill as emission outside the loop, hard glossy step on metal, rim only for the lamp with
custom property tune_rim (Attribute node, Light mode, Layer Weight Facing step), inverted-hull
outline shell (pushed along smooth normals, flipped, backface culled, no shadow)."""
import bpy, bmesh, math
from mathutils import Vector

def toon_material(img):
    m = bpy.data.materials.new('toon')
    nt = m.node_tree; N = nt.nodes; Lk = nt.links
    for n in list(N): N.remove(n)
    out = N.new('ShaderNodeOutputMaterial')
    tex = N.new('ShaderNodeTexImage'); tex.image = img; tex.interpolation = 'Closest'
    col = N.new('ShaderNodeAttribute'); col.attribute_name = 'Col'; col.attribute_type = 'GEOMETRY'
    sep = N.new('ShaderNodeSeparateColor'); Lk.new(col.outputs['Color'], sep.inputs['Color'])
    aomap = N.new('ShaderNodeMapRange'); aomap.inputs['To Min'].default_value = 0.35
    Lk.new(sep.outputs['Red'], aomap.inputs['Value'])
    base = N.new('ShaderNodeMix'); base.data_type = 'RGBA'; base.blend_type = 'MULTIPLY'; base.inputs['Factor'].default_value = 1
    Lk.new(tex.outputs['Color'], base.inputs['A']); Lk.new(aomap.outputs['Result'], base.inputs['B'])
    baseC = base.outputs['Result']
    # --- light loop
    acc = N.new('ShaderNodeLightAccumulation')
    ev = N.new('ShaderNodeLightEvaluation'); ev.mode = 'DIFFUSE'
    geo = N.new('ShaderNodeNewGeometry')
    dot = N.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
    Lk.new(ev.outputs['Direction'], dot.inputs[0]); Lk.new(geo.outputs['Normal'], dot.inputs[1])
    sr = N.new('ShaderNodeShadowRaycast'); sr.inputs['Softness'].default_value = 0.0
    mul = N.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
    Lk.new(dot.outputs['Value'], mul.inputs[0]); Lk.new(sr.outputs['Color'], mul.inputs[1])
    step = N.new('ShaderNodeMapRange'); step.inputs['From Min'].default_value = 0.085; step.inputs['From Max'].default_value = 0.115
    Lk.new(mul.outputs['Value'], step.inputs['Value'])
    # rim gating for the lamp tagged tune_rim
    lw = N.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.5
    fstep = N.new('ShaderNodeMapRange'); fstep.inputs['From Min'].default_value = 0.80; fstep.inputs['From Max'].default_value = 0.86
    Lk.new(lw.outputs['Facing'], fstep.inputs['Value'])
    rimattr = N.new('ShaderNodeAttribute'); rimattr.attribute_type = 'LIGHT'; rimattr.attribute_name = 'tune_rim'
    gate = N.new('ShaderNodeMix'); gate.data_type = 'FLOAT'
    gate.inputs['A'].default_value = 1.0
    Lk.new(rimattr.outputs['Fac'], gate.inputs['Factor']); Lk.new(fstep.outputs['Result'], gate.inputs['B'])
    m2 = N.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'
    Lk.new(step.outputs['Result'], m2.inputs[0]); Lk.new(gate.outputs['Result'], m2.inputs[1])
    li = N.new('ShaderNodeLightInfo')
    lc = N.new('ShaderNodeVectorMath'); lc.operation = 'SCALE'
    Lk.new(li.outputs['Color'], lc.inputs[0]); Lk.new(li.outputs['Power'], lc.inputs['Scale'])
    dl = N.new('ShaderNodeVectorMath'); dl.operation = 'SCALE'
    Lk.new(lc.outputs['Vector'], dl.inputs[0]); Lk.new(m2.outputs['Value'], dl.inputs['Scale'])
    Lk.new(dl.outputs['Vector'], acc.inputs['Diffuse Light'])
    Lk.new(baseC, acc.inputs['Diffuse Color'])
    # glossy: hard step, metal only, lit only
    evg = N.new('ShaderNodeLightEvaluation'); evg.mode = 'GLOSSY'; evg.inputs['Roughness'].default_value = 0.2
    gstep = N.new('ShaderNodeMath'); gstep.operation = 'GREATER_THAN'; gstep.inputs[1].default_value = 2.0
    Lk.new(evg.outputs['Factor'], gstep.inputs[0])
    gm = N.new('ShaderNodeMath'); gm.operation = 'MULTIPLY'
    Lk.new(gstep.outputs['Value'], gm.inputs[0]); Lk.new(sep.outputs['Green'], gm.inputs[1])
    gm2 = N.new('ShaderNodeMath'); gm2.operation = 'MULTIPLY'
    Lk.new(gm.outputs['Value'], gm2.inputs[0]); Lk.new(step.outputs['Result'], gm2.inputs[1])
    gl = N.new('ShaderNodeVectorMath'); gl.operation = 'SCALE'
    Lk.new(lc.outputs['Vector'], gl.inputs[0]); Lk.new(gm2.outputs['Value'], gl.inputs['Scale'])
    Lk.new(gl.outputs['Vector'], acc.inputs['Glossy Light'])
    acc.inputs['Glossy Color'].default_value = (0.6, 0.6, 0.6, 1)
    # shadow fill: darker + toward blue, outside the loop
    fill = N.new('ShaderNodeMix'); fill.data_type = 'RGBA'; fill.blend_type = 'MULTIPLY'; fill.inputs['Factor'].default_value = 1
    Lk.new(baseC, fill.inputs['A']); fill.inputs['B'].default_value = (0.30, 0.35, 0.50, 1)
    em1 = N.new('ShaderNodeEmission'); Lk.new(fill.outputs['Result'], em1.inputs['Color'])
    # emissive parts
    emc = N.new('ShaderNodeMix'); emc.data_type = 'RGBA'; emc.blend_type = 'MULTIPLY'; emc.inputs['Factor'].default_value = 1
    Lk.new(tex.outputs['Color'], emc.inputs['A']); Lk.new(sep.outputs['Blue'], emc.inputs['B'])
    em2 = N.new('ShaderNodeEmission'); em2.inputs['Strength'].default_value = 2.2
    Lk.new(emc.outputs['Result'], em2.inputs['Color'])
    a1 = N.new('ShaderNodeAddShader'); Lk.new(acc.outputs['Shader'], a1.inputs[0]); Lk.new(em1.outputs['Emission'], a1.inputs[1])
    a2 = N.new('ShaderNodeAddShader'); Lk.new(a1.outputs['Shader'], a2.inputs[0]); Lk.new(em2.outputs['Emission'], a2.inputs[1])
    Lk.new(a2.outputs['Shader'], out.inputs['Surface'])
    return m

def outline_material():
    m = bpy.data.materials.new('outline')
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (0.035, 0.035, 0.045, 1)
    nt.links.new(e.outputs['Emission'], o.inputs['Surface'])
    m.use_backface_culling = True
    return m

def add_outline(ob, mat, width):
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)   # smooth normals by position
    bm.normal_update()
    for v in bm.verts: v.co += v.normal * width
    bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(ob.name + '_ol'); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.material_index = 0
    me.materials.append(mat)
    o2 = bpy.data.objects.new(ob.name + '_ol', me)
    o2.matrix_world = ob.matrix_world
    bpy.context.scene.collection.objects.link(o2)
    o2.visible_shadow = False
    return o2

def add_label(text, loc, rot):
    cu = bpy.data.curves.new(text, 'FONT'); cu.body = text; cu.size = 0.32; cu.align_x = 'CENTER'
    ob = bpy.data.objects.new('lbl_' + text, cu)
    ob.location = loc; ob.rotation_euler = rot
    m = bpy.data.materials.new('lbl'); nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    o = nt.nodes.new('ShaderNodeOutputMaterial'); e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (0.08, 0.08, 0.09, 1); nt.links.new(e.outputs[0], o.inputs[0])
    cu.materials.append(m)
    bpy.context.scene.collection.objects.link(ob)

def sun(name, to_light, color, strength, rim=False):
    ld = bpy.data.lights.new(name, 'SUN'); ld.color = color; ld.energy = strength; ld.angle = 0.0
    if rim: ld['tune_rim'] = 1.0
    ob = bpy.data.objects.new(name, ld)
    ob.rotation_euler = (-Vector(to_light)).normalized().to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(ob)
    return ob

ROWS = [['cell', 'robot', 'sweeper', 'crate', 'terminal', 'conveyor'],
        ['barrier', 'pipe_straight', 'pipe_elbow', 'pipe_support', 'pylon', 'fence', 'platform', 'floor_tile', 'floor_hazard'],
        ['container_a', 'container_b', 'crane']]

def render(objs, img, out_path):
    sc = bpy.context.scene
    toon = toon_material(img); olm = outline_material()
    by = {o.name: o for o in objs}
    y = 0.0
    xs_all = []
    cam_rot = (math.radians(58), 0, math.radians(28))
    for r, row in enumerate(ROWS):
        items = [by[n] for n in row if n in by]
        if not items: continue
        gap = 0.8 if r < 2 else 2.0
        total = sum(o.dimensions.x for o in items) + gap * (len(items) - 1)
        x = -total / 2
        depth = max(o.dimensions.y for o in items)
        for o in items:
            if o.name == 'crane':
                o.scale = (0.33, 0.33, 0.33); bpy.context.view_layer.update()
            o.location = (x + o.dimensions.x / 2, y - depth / 2, 0)
            bpy.context.view_layer.update()
            o.data.materials.clear(); o.data.materials.append(toon)
            size = max(o.dimensions)
            add_outline(o, olm, 0.012 * (1 if size < 3 else 2.5))
            add_label(o.name + (' (1/3)' if o.name == 'crane' else ''), (o.location.x, o.location.y + depth / 2 + 0.5, 0.01), (0, 0, math.pi))
            x += o.dimensions.x + gap
        xs_all.append(total)
        y -= depth + (2.0 if r == 0 else 3.0)
    # ground
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0))
    g = bpy.context.active_object
    ca = g.data.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for d in ca.data: d.color = (1, 0, 0, 1)
    uvl = g.data.uv_layers.active or g.data.uv_layers.new()
    for d in uvl.data: d.uv = (2.5 / 8, 1 - 0.5 / 8)    # mid grey swatch
    g.data.materials.append(toon)
    # lights: warm key (side/front), cool blue top, warm-pink rim from behind
    sun('key', (-0.55, 1.0, 1.15), (1.0, 0.94, 0.84), 3.6)
    sun('top', (0.1, 0.2, 1.0), (0.62, 0.72, 0.95), 1.3)
    sun('rim', (0.7, -1.0, 0.45), (1.0, 0.88, 0.82), 6.0, rim=True)
    # camera
    camd = bpy.data.cameras.new('cam'); camd.type = 'ORTHO'
    camd.ortho_scale = max(xs_all) * 0.62 + 1
    cam = bpy.data.objects.new('cam', camd); sc.collection.objects.link(cam)
    cy = y / 2
    d = 60
    dirv = Vector((math.sin(math.radians(28)) * math.sin(math.radians(58)), -math.cos(math.radians(28)) * math.sin(math.radians(58)), math.cos(math.radians(58))))
    # camera looks toward -dir; place it in front (+Y side) & up
    f = Vector((-math.sin(cam_rot[2]) * -1, 0, 0))
    cam.rotation_euler = (math.radians(58), 0, math.radians(180 + 28))
    look = cam.rotation_euler.to_matrix() @ Vector((0, 0, -1))
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    ctr = sum(pts, Vector()) / len(pts)
    cam.location = ctr - look * d
    camd.ortho_scale = (max(p.x for p in pts) - min(p.x for p in pts)) * 1.0
    sc.camera = cam
    w = bpy.data.worlds.new('w'); sc.world = w
    w.use_nodes = True if hasattr(w, 'use_nodes') else None
    bg = w.node_tree.nodes.get('Background')
    if bg: bg.inputs['Color'].default_value = (0.32, 0.35, 0.38, 1)
    sc.render.engine = 'BLENDER_EEVEE'
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x = 2400; sc.render.resolution_y = 1500
    try: sc.eevee.taa_render_samples = 8
    except Exception: pass
    sc.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    print('PREVIEW', out_path)
