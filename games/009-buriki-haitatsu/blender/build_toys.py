"""Build the self-made tin-toy asset set for 「ブリキの配達便」.

Blender 5.3, headless:
  python3 .../blender-core/scripts/run_in_blender.py blender/build_toys.py -- --out blender/toys.blend

Units are metres throughout.  The toys are modelled at the game's x10 tabletop scale
(a 15 cm tin truck is 1.5 m here), with object scale left at 1 and all geometry in metres.
"""
import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
out_path = os.path.abspath(argv[argv.index('--out') + 1]) if '--out' in argv else os.path.abspath('toys.blend')

# -----------------------------------------------------------------------------
# scene hygiene (blender-scene-setup: metric units, named collections, no root objects)
# -----------------------------------------------------------------------------
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for col in list(bpy.data.collections):
    if col.name != 'Collection':
        bpy.data.collections.remove(col)
if bpy.data.collections.get('Collection'):
    bpy.data.collections.remove(bpy.data.collections['Collection'])
for datablocks in (bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
    for block in list(datablocks):
        if block.users == 0:
            datablocks.remove(block)

scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0
scene.unit_settings.length_unit = 'METERS'
scene.render.engine = 'BLENDER_EEVEE'
try:
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'None'
except TypeError:
    pass

root = bpy.data.collections.new('TOYS_Root')
scene.collection.children.link(root)
asset_cols = {}
def collection(name):
    c = bpy.data.collections.new(name)
    root.children.link(c)
    asset_cols[name] = c
    return c

COL = {name: collection(name) for name in [
    'ASSET_Truck', 'ASSET_House_A', 'ASSET_House_B', 'ASSET_House_C',
    'ASSET_Parcel', 'ASSET_Sign', 'ASSET_Hen', 'ASSET_Top', 'ASSET_Fence', 'ASSET_Tree'
]}

# -----------------------------------------------------------------------------
# materials: M_* roles.  Runtime litho textures replace the flat base colours,
# but the exported materials already carry the physically plausible metal/coat setup.
# -----------------------------------------------------------------------------
def material(name, rgb, metallic=0.0, roughness=0.42, coat=0.35):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1.0)
    nt = m.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
        bsdf.inputs['Metallic'].default_value = metallic
        bsdf.inputs['Roughness'].default_value = roughness
        if 'Coat Weight' in bsdf.inputs:
            bsdf.inputs['Coat Weight'].default_value = coat
        if 'Coat Roughness' in bsdf.inputs:
            bsdf.inputs['Coat Roughness'].default_value = 0.11
    return m

# Showa palette supplied for the game: dusty red, mustard, deep green, cream, navy, tin.
MAT = {
    'M_TinPrintBody': material('M_TinPrintBody', (0.72, 0.20, 0.16), 0.38, 0.42, 0.55),
    'M_TinPrintCab': material('M_TinPrintCab', (0.94, 0.89, 0.78), 0.34, 0.43, 0.55),
    'M_TinPrintCargo': material('M_TinPrintCargo', (0.18, 0.36, 0.27), 0.34, 0.44, 0.55),
    'M_TinPrintHouseA': material('M_TinPrintHouseA', (0.94, 0.89, 0.78), 0.34, 0.44, 0.5),
    'M_TinPrintHouseB': material('M_TinPrintHouseB', (0.85, 0.65, 0.13), 0.34, 0.44, 0.5),
    'M_TinPrintHouseC': material('M_TinPrintHouseC', (0.14, 0.20, 0.31), 0.34, 0.44, 0.5),
    'M_TinPrintParcel': material('M_TinPrintParcel', (0.94, 0.89, 0.78), 0.05, 0.58, 0.05),
    'M_TinPrintSign': material('M_TinPrintSign', (0.94, 0.89, 0.78), 0.34, 0.42, 0.5),
    'M_TinPrintHen': material('M_TinPrintHen', (0.94, 0.89, 0.78), 0.34, 0.43, 0.5),
    'M_TinPrintTop': material('M_TinPrintTop', (0.85, 0.65, 0.13), 0.34, 0.43, 0.5),
    'M_TinPrintFence': material('M_TinPrintFence', (0.72, 0.20, 0.16), 0.34, 0.44, 0.5),
    'M_TinPrintTree': material('M_TinPrintTree', (0.18, 0.36, 0.27), 0.34, 0.45, 0.5),
    'M_TinPlain': material('M_TinPlain', (0.79, 0.78, 0.74), 1.0, 0.35, 0.65),
    'M_Rubber': material('M_Rubber', (0.12, 0.10, 0.09), 0.0, 0.78, 0.0),
    'M_Celluloid': material('M_Celluloid', (0.95, 0.83, 0.54), 0.0, 0.25, 0.7),
    'M_Ink': material('M_Ink', (0.12, 0.10, 0.09), 0.0, 0.55, 0.0),
}

# -----------------------------------------------------------------------------
# bmesh helpers.  Geometry is created at final scale; object scale remains 1.
# -----------------------------------------------------------------------------
def transform_verts(verts, scale=(1, 1, 1), rot=(0, 0, 0), loc=(0, 0, 0)):
    rmat = Euler(rot, 'XYZ').to_matrix()
    sloc = Vector(loc)
    for v in verts:
        co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
        v.co = rmat @ co + sloc


def finish_object(name, bm, col, mats, bevel=0.0, segments=2, smooth=True, weighted=True):
    try:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    except Exception:
        pass
    mesh = bpy.data.meshes.new(name + '_Mesh')
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    if not isinstance(mats, (list, tuple)):
        mats = [mats]
    for m in mats:
        mesh.materials.append(m)
    for p in mesh.polygons:
        p.use_smooth = smooth
    if bevel > 0:
        mod = obj.modifiers.new('PressedEdge', 'BEVEL')
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = 'ANGLE'
        mod.angle_limit = math.radians(30)
        mod.use_clamp_overlap = True
        mod.harden_normals = True
        try:
            mod.miter_outer = 'MITER_ARC'
        except TypeError:
            pass
        if weighted:
            wn = obj.modifiers.new('WeightedCorners', 'WEIGHTED_NORMAL')
            try:
                wn.mode = 'FACE_AREA'
            except TypeError:
                pass
            try:
                wn.keep_sharp = True
                wn.weight = 50
            except AttributeError:
                pass
    return obj


def box(name, dims, loc, mat, col, rot=(0, 0, 0), bevel=0.02, smooth=True):
    bm = bmesh.new()
    r = bmesh.ops.create_cube(bm, size=1.0)
    transform_verts(r['verts'], dims, rot, loc)
    return finish_object(name, bm, col, mat, bevel, 2, smooth, True)


def boxes_object(name, specs, mat, col, bevel=0.012, smooth=True):
    bm = bmesh.new()
    for dims, loc, rot in specs:
        r = bmesh.ops.create_cube(bm, size=1.0)
        transform_verts(r['verts'], dims, rot, loc)
    return finish_object(name, bm, col, mat, bevel, 2, smooth, True)


def cylinders_object(name, specs, mat, col, segments=14):
    """Several closed cylinders in one mesh; used for rolled tin edges without coplanar box seams."""
    bm = bmesh.new()
    for radius, depth, loc, axis in specs:
        r = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=segments,
                                  radius1=radius, radius2=radius, depth=depth)
        rot = (0, math.pi / 2, 0) if axis == 'X' else (math.pi / 2, 0, 0) if axis == 'Y' else (0, 0, 0)
        transform_verts(r['verts'], (1, 1, 1), rot, loc)
    return finish_object(name, bm, col, mat, 0.0, 2, True, False)


def cyl(name, radius, depth, loc, mat, col, axis='Z', segments=16, bevel=0.008, radius2=None, smooth=True):
    bm = bmesh.new()
    r = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=segments,
                              radius1=radius, radius2=radius if radius2 is None else radius2, depth=depth)
    rot = (0, math.pi / 2, 0) if axis == 'X' else (math.pi / 2, 0, 0) if axis == 'Y' else (0, 0, 0)
    transform_verts(r['verts'], (1, 1, 1), rot, loc)
    return finish_object(name, bm, col, mat, bevel, 2, smooth, False)


def sphere(name, radius, scale, loc, mat, col, segments=16, rings=10):
    bm = bmesh.new()
    r = bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    transform_verts(r['verts'], scale, (0, 0, 0), loc)
    return finish_object(name, bm, col, mat, 0.0, 2, True, False)


def cone(name, r1, r2, depth, loc, mat, col, rot=(0, 0, 0), segments=16, bevel=0.006):
    bm = bmesh.new()
    r = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=segments,
                              radius1=r1, radius2=r2, depth=depth)
    transform_verts(r['verts'], (1, 1, 1), rot, loc)
    return finish_object(name, bm, col, mat, bevel, 2, True, False)


def prism_x(name, profile_yz, width, mat, col, bevel=0.018):
    """Convex Y/Z profile extruded along X, with triangulated caps."""
    bm = bmesh.new()
    n = len(profile_yz)
    left = [bm.verts.new((-width / 2, y, z)) for y, z in profile_yz]
    right = [bm.verts.new((width / 2, y, z)) for y, z in profile_yz]
    # caps as fans (convex profiles only)
    for i in range(1, n - 1):
        bm.faces.new((left[0], left[i + 1], left[i]))
        bm.faces.new((right[0], right[i], right[i + 1]))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((left[i], left[j], right[j], right[i]))
    return finish_object(name, bm, col, mat, bevel, 2, True, True)


def prism_y(name, profile_xz, depth, mat, col, bevel=0.018):
    """Convex X/Z profile extruded along Y, with triangulated caps."""
    bm = bmesh.new()
    n = len(profile_xz)
    front = [bm.verts.new((x, -depth / 2, z)) for x, z in profile_xz]
    back = [bm.verts.new((x, depth / 2, z)) for x, z in profile_xz]
    for i in range(1, n - 1):
        bm.faces.new((front[0], front[i], front[i + 1]))
        bm.faces.new((back[0], back[i + 1], back[i]))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], back[i], back[j], front[j]))
    return finish_object(name, bm, col, mat, bevel, 2, True, True)


def half_cylinder_y(name, radius, depth, base_z, mat, col, segments=18, bevel=0.014):
    """Solid half-cylinder roof, curved side up, axis along Y."""
    bm = bmesh.new()
    rings = []
    for y in (-depth / 2, depth / 2):
        ring = []
        for i in range(segments + 1):
            a = math.pi * i / segments
            ring.append(bm.verts.new((radius * math.cos(a), y, base_z + radius * math.sin(a))))
        rings.append(ring)
    # curved surface
    for i in range(segments):
        bm.faces.new((rings[0][i], rings[1][i], rings[1][i + 1], rings[0][i + 1]))
    # bottom plane and triangulated end caps
    bm.faces.new((rings[0][0], rings[0][segments], rings[1][segments], rings[1][0]))
    for side in (0, 1):
        ring = rings[side]
        for i in range(1, segments):
            if side == 0:
                bm.faces.new((ring[0], ring[i], ring[i + 1]))
            else:
                bm.faces.new((ring[0], ring[i + 1], ring[i]))
    return finish_object(name, bm, col, mat, bevel, 2, True, True)


def rectangular_ring(name, outer_xy, inner_xy, z0, z1, mat, col, bevel=0.006):
    """Closed rectangular frame/parapet as one manifold shell (no corner box overlap)."""
    ox, oy = outer_xy[0] / 2, outer_xy[1] / 2
    ix, iy = inner_xy[0] / 2, inner_xy[1] / 2
    bm = bmesh.new()
    def v(x, y, z):
        return bm.verts.new((x, y, z))
    ob = [v(-ox, -oy, z0), v(ox, -oy, z0), v(ox, oy, z0), v(-ox, oy, z0)]
    ot = [v(-ox, -oy, z1), v(ox, -oy, z1), v(ox, oy, z1), v(-ox, oy, z1)]
    ib = [v(-ix, -iy, z0), v(ix, -iy, z0), v(ix, iy, z0), v(-ix, iy, z0)]
    it = [v(-ix, -iy, z1), v(ix, -iy, z1), v(ix, iy, z1), v(-ix, iy, z1)]
    for i in range(4):
        j = (i + 1) % 4
        # top and bottom horizontal strips
        bm.faces.new((ot[i], ot[j], it[j], it[i]))
        bm.faces.new((ob[i], ib[i], ib[j], ob[j]))
        # outer and inner vertical walls
        bm.faces.new((ob[i], ob[j], ot[j], ot[i]))
        bm.faces.new((ib[i], it[i], it[j], ib[j]))
    return finish_object(name, bm, col, mat, bevel, 2, True, True)


def recalc(obj):
    # Primitive ops create consistent normals; this is a final safety pass for custom prisms.
    if obj.type == 'MESH':
        for p in obj.data.polygons:
            if p.center.length_squared == 0:
                pass
    return obj

# -----------------------------------------------------------------------------
# SM_Truck: cab-over 1950s delivery truck.  Front is Blender -Y (glTF/three +Z).
# -----------------------------------------------------------------------------
truck = COL['ASSET_Truck']
body = box('SM_Truck', (0.78, 1.58, 0.24), (0, 0.05, 0.34), MAT['M_TinPrintBody'], truck, bevel=0.045)
cab_profile = [(-0.90, 0.34), (-0.90, 0.66), (-0.73, 0.99), (-0.30, 0.99), (-0.30, 0.34)]
cab = prism_x('SM_Truck_Cab', cab_profile, 0.76, MAT['M_TinPrintCab'], truck, bevel=0.034)
cargo = box('SM_Truck_Cargo', (0.84, 0.88, 0.66), (0, 0.38, 0.72), MAT['M_TinPrintCargo'], truck, bevel=0.038)
# Rolled/pressed edges around the cargo box: round wire-like tin rolls, not overlapping flat boxes.
trim_specs = []
for x in (-0.425, 0.425):
    for y in (-0.055, 0.815):
        trim_specs.append((0.018, 0.69, (x, y, 0.72), 'Z'))
for z in (0.405, 1.035):
    trim_specs.append((0.018, 0.86, (0, -0.055, z), 'X'))
    trim_specs.append((0.018, 0.86, (0, 0.815, z), 'X'))
    for x in (-0.425, 0.425):
        trim_specs.append((0.018, 0.90, (x, 0.38, z), 'Y'))
trim = cylinders_object('SM_Truck_RolledEdges', trim_specs, MAT['M_TinPlain'], truck, segments=12)
# Separate bumpers overlap the chassis so they read as attached folded tin.
boxes_object('SM_Truck_Bumpers', [
    ((0.82, 0.07, 0.08), (0, -0.77, 0.29), (0, 0, 0)),
    ((0.82, 0.07, 0.08), (0, 0.83, 0.29), (0, 0, 0)),
], MAT['M_TinPlain'], truck, bevel=0.014)
# Folded assembly tabs, deliberately overlapping the panel edges.
tab_specs = []
for x in (-0.407, 0.407):
    for y, z in [(-0.03, 0.55), (-0.03, 0.91), (0.78, 0.55), (0.78, 0.91), (-0.62, 0.47)]:
        tab_specs.append(((0.035, 0.095, 0.12), (x, y, z), (0, 0, 0)))
tabs = boxes_object('SM_Truck_Tabs', tab_specs, MAT['M_TinPlain'], truck, bevel=0.004)
# Axles, separate rubber tyres and tin rims.
for y, tag in [(-0.53, 'F'), (0.50, 'R')]:
    cyl('SM_Truck_Axle_' + tag, 0.035, 0.88, (0, y, 0.205), MAT['M_TinPlain'], truck, axis='X', segments=12, bevel=0.004)
    for x, side in [(-0.43, 'L'), (0.43, 'R')]:
        cyl(f'SM_Truck_Wheel_{side}{tag}_Rubber', 0.205, 0.105, (x, y, 0.205), MAT['M_Rubber'], truck, axis='X', segments=40, bevel=0.008)
        cyl(f'SM_Truck_Wheel_{side}{tag}_Rim', 0.115, 0.116, (x * 1.01, y, 0.205), MAT['M_TinPlain'], truck, axis='X', segments=32, bevel=0.006)
        cyl(f'SM_Truck_Wheel_{side}{tag}_Hub', 0.040, 0.126, (x * 1.012, y, 0.205), MAT['M_TinPrintBody'], truck, axis='X', segments=20, bevel=0.004)
# Small celluloid headlamp lenses on the cab front.
for x in (-0.25, 0.25):
    cyl('SM_Truck_Lamp_L' if x < 0 else 'SM_Truck_Lamp_R', 0.055, 0.036, (x, -0.895, 0.53), MAT['M_Celluloid'], truck, axis='Y', segments=32, bevel=0.004)
    # pressed tin bezel ring behind each lens (r4/r5 review: faceted headlight rims)
    cyl('SM_Truck_LampRim_L' if x < 0 else 'SM_Truck_LampRim_R', 0.071, 0.030, (x, -0.880, 0.53), MAT['M_TinPlain'], truck, axis='Y', segments=32, bevel=0.005)

# Wind-up butterfly key: shaft, hub and two rounded wings are one object, parented to the pressed body.
bm = bmesh.new()
r = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=12, radius1=0.032, radius2=0.032, depth=0.16)
transform_verts(r['verts'], (1, 1, 1), (0, math.pi / 2, 0), (-0.045, 0, 0))
r = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=16, radius1=0.055, radius2=0.055, depth=0.055)
transform_verts(r['verts'], (1, 1, 1), (0, math.pi / 2, 0), (0.035, 0, 0))
# Two flattened round stampings overlap above and below the hub, making the butterfly silhouette.
for z in (-0.095, 0.095):
    r = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=8, radius=1.0)
    transform_verts(r['verts'], (0.035, 0.072, 0.115), (0, 0, 0), (0.060, 0, z))
key = finish_object('SM_Key', bm, truck, MAT['M_TinPlain'], 0.0, 2, True, True)
key.location = (0.50, 0.10, 0.57)
key.parent = body
key.matrix_parent_inverse = body.matrix_world.inverted()

# -----------------------------------------------------------------------------
# Tin toy houses/shops
# -----------------------------------------------------------------------------
ha = COL['ASSET_House_A']
box('SM_House_A', (1.00, 0.82, 0.72), (0, 0, 0.36), MAT['M_TinPrintHouseA'], ha, bevel=0.028)
prism_y('SM_House_A_Roof', [(-0.58, 0.70), (0.58, 0.70), (0, 1.10)], 0.94, MAT['M_TinPrintHouseA'], ha, bevel=0.022)
roof_angle = math.atan2(0.40, 0.58)
boxes_object('SM_House_A_RoofPressing', [
    ((0.035, 0.96, 0.025), (-0.29, 0, 0.91), (0, roof_angle, 0)),
    ((0.035, 0.96, 0.025), (0.29, 0, 0.91), (0, -roof_angle, 0)),
    ((0.07, 0.98, 0.055), (0, 0, 1.09), (0, 0, 0)),
], MAT['M_TinPlain'], ha, bevel=0.006)
box('SM_House_A_Chimney', (0.16, 0.16, 0.34), (0.30, 0.12, 1.05), MAT['M_TinPrintBody'], ha, bevel=0.014)
boxes_object('SM_House_A_Tabs', [
    ((0.018, 0.10, 0.11), (-0.51, -0.25, 0.48), (0, 0, 0)),
    ((0.018, 0.10, 0.11), (0.51, -0.25, 0.48), (0, 0, 0)),
    ((0.12, 0.018, 0.11), (-0.28, -0.42, 0.47), (0, 0, 0)),
    ((0.12, 0.018, 0.11), (0.28, -0.42, 0.47), (0, 0, 0)),
], MAT['M_TinPlain'], ha, bevel=0.003)

hb = COL['ASSET_House_B']
box('SM_House_B', (1.08, 0.84, 0.62), (0, 0, 0.31), MAT['M_TinPrintHouseB'], hb, bevel=0.030)
half_cylinder_y('SM_House_B_Roof', 0.57, 0.94, 0.61, MAT['M_TinPrintHouseB'], hb, segments=20, bevel=0.018)
boxes_object('SM_House_B_RoofPressing', [
    ((0.030, 0.96, 0.025), (-0.31, 0, 0.99), (0, math.radians(31), 0)),
    ((0.030, 0.96, 0.025), (0.31, 0, 0.99), (0, math.radians(-31), 0)),
    ((0.08, 0.98, 0.055), (0, 0, 1.18), (0, 0, 0)),
], MAT['M_TinPlain'], hb, bevel=0.006)
boxes_object('SM_House_B_Tabs', [
    ((0.018, 0.10, 0.11), (-0.55, -0.20, 0.40), (0, 0, 0)),
    ((0.018, 0.10, 0.11), (0.55, -0.20, 0.40), (0, 0, 0)),
    ((0.12, 0.018, 0.11), (-0.27, -0.43, 0.42), (0, 0, 0)),
    ((0.12, 0.018, 0.11), (0.27, -0.43, 0.42), (0, 0, 0)),
], MAT['M_TinPlain'], hb, bevel=0.003)

hc = COL['ASSET_House_C']
box('SM_House_C', (0.96, 0.86, 1.04), (0, 0, 0.52), MAT['M_TinPrintHouseC'], hc, bevel=0.026)
box('SM_House_C_Roof', (1.04, 0.94, 0.12), (0, 0, 1.08), MAT['M_TinPrintHouseC'], hc, bevel=0.022)
rectangular_ring('SM_House_C_Parapet', (1.10, 0.98), (0.96, 0.84), 1.04, 1.22, MAT['M_TinPlain'], hc, bevel=0.007)
box('SM_House_C_Awning', (0.82, 0.24, 0.055), (0, -0.51, 0.67), MAT['M_TinPrintBody'], hc, rot=(math.radians(-10), 0, 0), bevel=0.010)
boxes_object('SM_House_C_Tabs', [
    ((0.018, 0.10, 0.11), (-0.49, -0.20, 0.78), (0, 0, 0)),
    ((0.018, 0.10, 0.11), (0.49, -0.20, 0.78), (0, 0, 0)),
    ((0.12, 0.018, 0.11), (-0.24, -0.44, 0.36), (0, 0, 0)),
    ((0.12, 0.018, 0.11), (0.24, -0.44, 0.36), (0, 0, 0)),
], MAT['M_TinPlain'], hc, bevel=0.003)

# -----------------------------------------------------------------------------
# Small props
# -----------------------------------------------------------------------------
pa = COL['ASSET_Parcel']
box('SM_Parcel', (0.36, 0.29, 0.22), (0, 0, 0.11), MAT['M_TinPrintParcel'], pa, bevel=0.018)
boxes_object('SM_Parcel_String', [
    ((0.375, 0.040, 0.228), (0, 0, 0.116), (0, 0, 0)),
    ((0.045, 0.302, 0.228), (0, 0, 0.116), (0, 0, 0)),
], MAT['M_TinPrintBody'], pa, bevel=0.004)

sg = COL['ASSET_Sign']
cyl('SM_Sign_Post', 0.032, 0.78, (0, 0, 0.43), MAT['M_TinPlain'], sg, axis='Z', segments=12, bevel=0.004)
box('SM_Sign', (0.68, 0.055, 0.34), (0, 0, 0.84), MAT['M_TinPrintSign'], sg, bevel=0.018)
cyl('SM_Sign_Base', 0.12, 0.080, (0, 0, 0.040), MAT['M_TinPlain'], sg, axis='Z', segments=16, bevel=0.006)

hen = COL['ASSET_Hen']
# Showa wind-up hen (refs: Haji / Yonezawa pecking hens, 1950s): plump lithographed body whose back rises
# into an upturned tail, separate stamped tail fan, red comb and wattle, litho wing plates, orange feet, side key.
bm = bmesh.new()
r = bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=14, radius=1.0)
for v in r['verts']:
    x, y, z = v.co
    back = max(0.0, y)
    nx = x * 0.215 * (1.0 - 0.38 * back)
    ny = y * 0.29 - 0.035 * max(0.0, -y) * max(0.0, 1.0 - z)  # chest bulges forward low
    nz = z * 0.185 + 0.16 * back * back * (0.55 + 0.45 * z)  # back sweeps up into the tail
    v.co = Vector((nx, ny + 0.03, max(nz, -0.14) + 0.29))
finish_object('SM_Hen', bm, hen, MAT['M_TinPrintHen'], 0.0, 2, True, False)
cone('SM_Hen_Neck', 0.118, 0.092, 0.17, (0, -0.205, 0.415), MAT['M_TinPrintHen'], hen, rot=(0.48, 0, 0), segments=20, bevel=0.0)
sphere('SM_Hen_Head', 1.0, (0.105, 0.115, 0.112), (0, -0.265, 0.505), MAT['M_TinPrintHen'], hen, segments=20, rings=12)
cone('SM_Hen_Beak', 0.055, 0.0, 0.12, (0, -0.405, 0.495), MAT['M_TinPrintTop'], hen, rot=(math.pi / 2, 0, 0), segments=12, bevel=0.002)
bm = bmesh.new()
for (y, z, sy, sz) in ((-0.315, 0.605, 0.042, 0.052), (-0.262, 0.628, 0.048, 0.062), (-0.208, 0.604, 0.042, 0.050)):
    r = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
    transform_verts(r['verts'], (0.022, sy, sz), (0, 0, 0), (0, y, z))
r = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
transform_verts(r['verts'], (0.018, 0.030, 0.050), (0, 0, 0), (0, -0.345, 0.420))
finish_object('SM_Hen_Comb', bm, hen, MAT['M_TinPrintFence'], 0.0, 2, True, False)
# stamped tail fan: five flat leaf plates, tilted back and spread around Y
bm = bmesh.new()
for k, fan in enumerate((-0.62, -0.31, 0.0, 0.31, 0.62)):
    length = 0.34 if k in (1, 2, 3) else 0.28
    prof = [(0.068 * math.sin(math.pi * i / 10) * (1 if j == 0 else -1), length * (i / 10)) for j in (0, 1) for i in (range(11) if j == 0 else range(10, -1, -1))]
    left = [bm.verts.new((-0.012, py, pz)) for py, pz in prof]
    right = [bm.verts.new((0.012, py, pz)) for py, pz in prof]
    n = len(prof)
    bm.faces.new(left[::-1]); bm.faces.new(right)
    for i in range(n):
        j = (i + 1) % n
        try: bm.faces.new((left[i], left[j], right[j], right[i]))
        except ValueError: pass
    vs = left + right
    rm = Euler((0, 0, fan), 'XYZ').to_matrix() @ Euler((0, math.pi / 2, 0), 'XYZ').to_matrix()
    # local plate lies in YZ (thin in X); turn it to face sideways-on (thin across Y), fan it, tilt it back.
    for v in vs:
        co = Euler((0, 0, math.pi / 2), 'XYZ').to_matrix() @ v.co
        co = Euler((-0.62, 0, 0), 'XYZ').to_matrix() @ co
        co = Euler((0, fan * 1.15, 0), 'XYZ').to_matrix() @ co
        v.co = co + Vector((0, 0.24, 0.40))
bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
finish_object('SM_Hen_Tail', bm, hen, MAT['M_TinPrintTop'], 0.0, 2, True, False)
for x in (-1, 1):
    sphere('SM_Hen_Wing_L' if x < 0 else 'SM_Hen_Wing_R', 1.0, (0.028, 0.150, 0.088), (x * 0.198, 0.06, 0.315), MAT['M_TinPrintBody'], hen, segments=16, rings=10)
for x in (-0.07, 0.07):
    cyl('SM_Hen_Leg_L' if x < 0 else 'SM_Hen_Leg_R', 0.018, 0.15, (x, 0.01, 0.087), MAT['M_TinPlain'], hen, axis='Z', segments=8, bevel=0.002)
boxes_object('SM_Hen_Feet', [((0.075, 0.11, 0.022), (-0.07, -0.025, 0.011), (0, 0, 0)), ((0.075, 0.11, 0.022), (0.07, -0.025, 0.011), (0, 0, 0))], MAT['M_TinPrintTop'], hen, bevel=0.006)
# tiny side key silhouette on the hen
cyl('SM_Hen_KeyStem', 0.018, 0.09, (0.255, 0.02, 0.31), MAT['M_TinPlain'], hen, axis='X', segments=8, bevel=0.001)
box('SM_Hen_KeyWing', (0.025, 0.16, 0.10), (0.30, 0.02, 0.31), MAT['M_TinPlain'], hen, bevel=0.012)

top = COL['ASSET_Top']
cone('SM_Top', 0.23, 0.035, 0.30, (0, 0, 0.20), MAT['M_TinPrintTop'], top, segments=20, bevel=0.008)
cone('SM_Top_Tip', 0.0, 0.055, 0.10, (0, 0, 0.05), MAT['M_TinPlain'], top, segments=12, bevel=0.002)
cyl('SM_Top_Stem', 0.035, 0.20, (0, 0, 0.41), MAT['M_TinPlain'], top, axis='Z', segments=12, bevel=0.003)
cyl('SM_Top_Knob', 0.065, 0.045, (0, 0, 0.52), MAT['M_TinPrintBody'], top, axis='Z', segments=14, bevel=0.005)

fe = COL['ASSET_Fence']
fence_specs = [
    ((1.20, 0.055, 0.075), (0, 0, 0.17), (0, 0, 0)),
    ((1.20, 0.055, 0.075), (0, 0, 0.33), (0, 0, 0)),
]
for x in (-0.50, -0.25, 0, 0.25, 0.50):
    fence_specs.append(((0.075, 0.07, 0.43), (x, 0, 0.215), (0, 0, 0)))
boxes_object('SM_Fence', fence_specs, MAT['M_TinPrintFence'], fe, bevel=0.012)

tr = COL['ASSET_Tree']
cyl('SM_Tree_Stem', 0.055, 0.28, (0, 0, 0.14), MAT['M_TinPlain'], tr, axis='Z', segments=10, bevel=0.004)
cone('SM_Tree', 0.31, 0.04, 0.48, (0, 0, 0.45), MAT['M_TinPrintTree'], tr, segments=18, bevel=0.010)
cone('SM_Tree_Tier', 0.22, 0.025, 0.38, (0, 0, 0.72), MAT['M_TinPrintTree'], tr, segments=18, bevel=0.009)

# -----------------------------------------------------------------------------
# Planned litho UV atlases.  Coordinates are in Blender's bottom-left UV space;
# the glTF exporter performs its usual V conversion for three.js.
# -----------------------------------------------------------------------------
def uv_data(obj):
    uv = obj.data.uv_layers.get('UVMap') or obj.data.uv_layers.new(name='UVMap')
    obj.data.uv_layers.active = uv
    return uv.data


def put_uv(obj, poly, rect, project):
    data = uv_data(obj)
    x0, y0, x1, y1 = rect
    for li in poly.loop_indices:
        co = obj.data.vertices[obj.data.loops[li].vertex_index].co
        u, v = project(co)
        u = max(0.0, min(1.0, u)); v = max(0.0, min(1.0, v))
        data[li].uv = (x0 + u * (x1 - x0), y0 + v * (y1 - y0))


def dominant_box_uv(obj):
    """Readable, non-mirrored outward-face planar UVs over the whole sheet."""
    vs = [v.co for v in obj.data.vertices]
    if not vs:
        return
    mnx, mxx = min(v.x for v in vs), max(v.x for v in vs)
    mny, mxy = min(v.y for v in vs), max(v.y for v in vs)
    mnz, mxz = min(v.z for v in vs), max(v.z for v in vs)
    dx, dy, dz = max(mxx - mnx, 1e-5), max(mxy - mny, 1e-5), max(mxz - mnz, 1e-5)
    for p in obj.data.polygons:
        n = p.normal
        ax = max((abs(n.x), 'x'), (abs(n.y), 'y'), (abs(n.z), 'z'))[1]
        def proj(co, ax=ax, n=n):
            if ax == 'x':
                u = (co.y - mny) / dy
                if n.x < 0: u = 1 - u
                return u, (co.z - mnz) / dz
            if ax == 'y':
                u = (co.x - mnx) / dx
                if n.y > 0: u = 1 - u
                return u, (co.z - mnz) / dz
            return (co.x - mnx) / dx, (co.y - mny) / dy
        put_uv(obj, p, (0.01, 0.01, 0.99, 0.99), proj)


def cube_litho_uv(obj, regions):
    vs = [v.co for v in obj.data.vertices]
    mnx, mxx = min(v.x for v in vs), max(v.x for v in vs)
    mny, mxy = min(v.y for v in vs), max(v.y for v in vs)
    mnz, mxz = min(v.z for v in vs), max(v.z for v in vs)
    dx, dy, dz = max(mxx - mnx, 1e-5), max(mxy - mny, 1e-5), max(mxz - mnz, 1e-5)
    for p in obj.data.polygons:
        n = p.normal
        if abs(n.x) >= abs(n.y) and abs(n.x) >= abs(n.z):
            face = 'right' if n.x > 0 else 'left'
            def proj(co, n=n):
                u = (co.y - mny) / dy
                if n.x < 0: u = 1 - u
                return u, (co.z - mnz) / dz
        elif abs(n.y) >= abs(n.z):
            face = 'back' if n.y > 0 else 'front'
            def proj(co, n=n):
                u = (co.x - mnx) / dx
                if n.y > 0: u = 1 - u
                return u, (co.z - mnz) / dz
        else:
            face = 'top' if n.z > 0 else 'bottom'
            def proj(co):
                return (co.x - mnx) / dx, (co.y - mny) / dy
        put_uv(obj, p, regions.get(face, regions.get('default', (0, 0, 1, 1))), proj)


def cab_uv(obj):
    side_l = (0.02, 0.52, 0.48, 0.97); side_r = (0.52, 0.52, 0.98, 0.97)
    front = (0.04, 0.08, 0.48, 0.43); wind = (0.52, 0.08, 0.96, 0.43)
    narrow = (0.04, 0.005, 0.96, 0.055)
    for p in obj.data.polygons:
        n = p.normal
        if abs(n.x) > 0.55:
            rect = side_r if n.x > 0 else side_l
            def proj(co, n=n):
                u = (co.y + 0.90) / 0.60
                if n.x < 0: u = 1 - u
                return u, (co.z - 0.34) / 0.65
        elif n.y < -0.75 and p.center.z < 0.7:
            rect = front
            def proj(co): return (co.x + 0.38) / 0.76, (co.z - 0.34) / 0.32
        elif n.y < -0.2 and n.z > 0.2:
            rect = wind
            def proj(co): return (co.x + 0.38) / 0.76, (co.z - 0.66) / 0.33
        elif n.y > 0.5:
            rect = narrow
            def proj(co): return (co.x + 0.38) / 0.76, (co.z - 0.34) / 0.65
        else:
            rect = narrow
            def proj(co): return (co.x + 0.38) / 0.76, (co.y + 0.90) / 0.60
        put_uv(obj, p, rect, proj)


def roof_uv(obj, rect=(0.66, 0.02, 0.98, 0.30)):
    vs = [v.co for v in obj.data.vertices]
    mnx, mxx = min(v.x for v in vs), max(v.x for v in vs)
    mny, mxy = min(v.y for v in vs), max(v.y for v in vs)
    mnz, mxz = min(v.z for v in vs), max(v.z for v in vs)
    dx, dy, dz = max(mxx - mnx, 1e-5), max(mxy - mny, 1e-5), max(mxz - mnz, 1e-5)
    for p in obj.data.polygons:
        if abs(p.normal.y) > 0.7:
            put_uv(obj, p, rect, lambda co: ((co.x - mnx) / dx, (co.z - mnz) / dz))
        elif abs(p.normal.x) > 0.7:
            put_uv(obj, p, rect, lambda co: ((co.y - mny) / dy, (co.z - mnz) / dz))
        else:
            put_uv(obj, p, rect, lambda co: ((co.x - mnx) / dx, (co.y - mny) / dy))

# Generic planar print for every mesh first; hero printed panels then get exact atlas islands.
for obj in list(bpy.context.scene.objects):
    if obj.type == 'MESH':
        dominant_box_uv(obj)

cargo_regions = {
    'left': (0.02, 0.36, 0.48, 0.97), 'right': (0.52, 0.36, 0.98, 0.97),
    'front': (0.02, 0.03, 0.48, 0.31), 'back': (0.52, 0.03, 0.98, 0.31),
    'top': (0.35, 0.325, 0.65, 0.35), 'bottom': (0.35, 0.005, 0.65, 0.025),
}
cube_litho_uv(bpy.data.objects['SM_Truck_Cargo'], cargo_regions)
cube_litho_uv(bpy.data.objects['SM_Truck'], cargo_regions)
cab_uv(bpy.data.objects['SM_Truck_Cab'])

house_regions = {
    'front': (0.02, 0.34, 0.48, 0.97), 'back': (0.52, 0.34, 0.98, 0.97),
    'left': (0.02, 0.02, 0.32, 0.30), 'right': (0.34, 0.02, 0.64, 0.30),
    'top': (0.66, 0.02, 0.98, 0.30), 'bottom': (0.66, 0.02, 0.98, 0.30),
}
for hn in ('A', 'B', 'C'):
    cube_litho_uv(bpy.data.objects['SM_House_' + hn], house_regions)
    roof_uv(bpy.data.objects['SM_House_' + hn + '_Roof'])

# -----------------------------------------------------------------------------
# hygiene: all meshes live in named collections, scale/rotation are already 1/0.
# -----------------------------------------------------------------------------
for obj in bpy.context.scene.objects:
    obj.select_set(False)

# Put a few custom properties on the file for downstream verification.
scene['asset_note'] = 'Self-made Showa lithographed tin-toy assets; x10 tabletop scale; metres'
scene['forward_note'] = 'Vehicle fronts face Blender -Y, exported as glTF/three.js +Z'

os.makedirs(os.path.dirname(out_path), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=out_path, copy=False)
print('@@JSON@@{"ok":true,"file":' + repr(out_path).replace("'", '"') + ',"objects":' + str(len(bpy.data.objects)) + ',"materials":' + str(len(bpy.data.materials)) + '}')
