"""
DEPOT RESTORE — Blender asset builder (headless, Blender 5.3).

  ~/.local/bin/blender -b --factory-startup -P build_assets.py            # build + export .glb
  ~/.local/bin/blender -b --factory-startup -P build_assets.py -- --preview  # + toon preview sheet

Modeling follows the tutorials analysed in /workspace/tutorials/NOTES-modeling.md:
  [V05] Sci-fi crate (Darren McNerney 3D, https://www.youtube.com/watch?v=G4er3i8n9Ko):
        scaled cube (scale applied) -> 1-seg chamfer on vertical edges -> inset top & pull up /
        inset bottom & pull down -> loop cut + bevel + extrude-inward seam -> inset+push latch /
        handle recesses -> 12-vert hinge cylinders rotated 90deg + bracket, Mirror X (applied).
  [V04] Panel grooves (Aaron Van de Weijenberg, https://www.youtube.com/watch?v=k2vTtHj0MME):
        plane with geometry -> mark Sharp on panel edges -> Edge Split (sharp only, no angle)
        -> Solidify (groove depth) -> Bevel (1 seg chamfer for games) -> apply.
  [V06] Palette texturing (Grant Abbitt, https://www.youtube.com/watch?v=Komry1kruHs):
        one material, small palette image with Closest filtering; solid parts collapse UVs to a
        swatch centre, gradient strips map height onto a light->dark strip (baked shading).
Vertex colour COLOR_0 (face-corner): R = baked AO (incl. ground contact), G = metal mask,
B = emissive mask. Front of every asset = Blender +Y = three.js -Z. Origin at feet.
"""
import bpy, bmesh, math, os, sys, random, json
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
ASSETS = os.path.join(GAME, 'assets')
os.makedirs(ASSETS, exist_ok=True)
ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DO_PREVIEW = '--preview' in ARGV
PREVIEW_OUT = os.environ.get('PREVIEW_OUT', '/workspace/ai-games-lab-build/004-blender-preview.png')
ONLY = [a for a in ARGV if not a.startswith('--')]
MAX_TRIS = 1500

# ---------------------------------------------------------------- palette (V06)
# 256x256, 8x8 cells of 32px. Row 0-1 solid swatches, row 2 gradient strips,
# rows 3-4 hazard stripes, row 5 corrugation, row 6 grating, row 7 screen.
def hx(s): s = s.lstrip('#'); return tuple(int(s[i:i+2], 16) / 255 for i in (0, 2, 4))
SOLID = ['white', 'light', 'mid', 'steel', 'dark', 'darker', 'black', 'yellow',
         'yellow_dk', 'orange', 'red', 'bluegray', 'concrete', 'rust', 'emit_yellow', 'emit_white']
SOLID_HEX = ['#E4E4DF', '#C6C7C3', '#9A9C9C', '#6B6F72', '#43474C', '#2A2D32', '#151619', '#FFD429',
             '#C49A12', '#D9802C', '#C64A3B', '#5D7685', '#8C8A83', '#6E5649', '#FFE27A', '#EEF3FF']
GRAD = ['white', 'light', 'mid', 'steel', 'dark', 'yellow', 'concrete', 'orange']
SOLID_I = {n: i for i, n in enumerate(SOLID)}
GRAD_I = {n: i for i, n in enumerate(GRAD)}
CELL = 1 / 8
M_SOLID, M_GRAD, M_HAZ, M_CORR, M_GRATE, M_SCREEN = range(6)
MID_PAINT, MID_METAL, MID_EMIT, MID_RUBBER = range(4)

def make_palette():
    W = 256
    px = [0.0] * (W * W * 4)
    def put(x, y_top, c):   # y_top: 0 = top row of the image
        y = W - 1 - y_top
        i = (y * W + x) * 4
        px[i:i+4] = [c[0], c[1], c[2], 1.0]
    for y in range(W):
        row = y // 32
        for x in range(W):
            col = x // 32
            if row in (0, 1):
                c = hx(SOLID_HEX[row * 8 + col])
            elif row == 2:
                base = hx(SOLID_HEX[SOLID_I[GRAD[col]]])
                t = (y - 64) / 31.0          # 0 top (light) .. 1 bottom (dark)
                k = 1.10 - 0.42 * t
                c = tuple(min(1.0, v * k) for v in base)
            elif row in (3, 4):
                c = hx('#FFD429') if ((x + y) // 16) % 2 == 0 else hx('#1A1B1E')
            elif row == 5:
                light = col < 4
                rib = (x // 8) % 2 == 0
                b = hx('#C9CAC6') if light else hx('#4A4E53')
                c = tuple(v * (1.0 if rib else 0.80) for v in b)
            elif row == 6:
                line = (x % 16) < 3 or (y % 16) < 3
                c = hx('#7D8286') if line else hx('#202226')
            else:
                c = hx('#1E2A31')
                if (y % 8) == 0: c = hx('#2B3B44')
                if col >= 4 and (x % 32) < 4: c = hx('#FFD429')
            put(x, y, c)
    img = bpy.data.images.new('palette', W, W, alpha=False)
    img.pixels = px
    img.filepath_raw = os.path.join(ASSETS, 'palette.png')
    img.file_format = 'PNG'
    img.save()
    return img

def cell_rect(col, row, rows=1, cols=1):
    u0 = col * CELL; u1 = (col + cols) * CELL
    v1 = 1 - row * CELL; v0 = 1 - (row + rows) * CELL
    return u0, v0, u1, v1

# ---------------------------------------------------------------- bmesh helpers
PART = [0]
def new_bm():
    bm = bmesh.new()
    for n in ('sw', 'mode', 'mid', 'part'):
        bm.faces.layers.int.new(n)
    return bm

def L(bm, n): return bm.faces.layers.int[n]

def tag(bm, faces, sw=None, mode=None, mid=None, part=None):
    """sw: swatch name ('white'...) or int; mode: M_*; mid: material id."""
    for f in faces:
        if mode is not None: f[L(bm, 'mode')] = mode
        if sw is not None:
            m = f[L(bm, 'mode')]
            if isinstance(sw, str):
                if m == M_GRAD: sw_i = GRAD_I.get(sw, GRAD_I['mid'])
                elif m == M_SOLID: sw_i = SOLID_I.get(sw, SOLID_I['mid'])
                else: sw_i = 0
            else:
                sw_i = sw
            f[L(bm, 'sw')] = sw_i
        if mid is not None: f[L(bm, 'mid')] = mid
        if part is not None: f[L(bm, 'part')] = part

def linked_faces(verts):
    s = set()
    for v in verts: s.update(v.link_faces)
    return list(s)

def new_part():
    PART[0] += 1
    return PART[0]

def style(bm, faces, sw, mode=M_SOLID, mid=MID_PAINT):
    tag(bm, faces, mode=mode, mid=mid, part=new_part())
    tag(bm, faces, sw=sw)
    return faces

def box(bm, size, loc, sw='mid', mode=M_SOLID, mid=MID_PAINT, rot=None):
    """size (x,y,z); loc = centre of the bottom face (x, y, z_bottom). Scale is 'applied' (V05)."""
    sx, sy, sz = size
    M = Matrix.Translation((loc[0], loc[1], loc[2] + sz / 2))
    if rot: M = M @ rot
    M = M @ Matrix.Diagonal((sx, sy, sz, 1))
    r = bmesh.ops.create_cube(bm, size=1.0, matrix=M)
    fs = linked_faces(r['verts'])
    style(bm, fs, sw, mode, mid)
    return fs

def cyl(bm, r, depth, segs, center, axis='Z', sw='steel', mode=M_SOLID, mid=MID_METAL, r2=None, cap=True):
    R = Matrix.Identity(4)
    if axis == 'X': R = Matrix.Rotation(math.radians(90), 4, 'Y')   # V05: rotate 90 deg
    if axis == 'Y': R = Matrix.Rotation(math.radians(90), 4, 'X')
    M = Matrix.Translation(center) @ R
    res = bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs,
                                radius1=r, radius2=(r if r2 is None else r2), depth=depth, matrix=M)
    fs = linked_faces(res['verts'])
    style(bm, fs, sw, mode, mid)
    return fs

def fnorm(faces, d, th=0.85):
    d = Vector(d)
    return [f for f in faces if f.is_valid and f.normal.dot(d) > th]

def edges_of(faces):
    s = set()
    for f in faces:
        if f.is_valid: s.update(f.edges)
    return list(s)

def vertical_edges(faces, min_len=0.0):
    out = []
    for e in edges_of(faces):
        d = e.verts[1].co - e.verts[0].co
        if d.length > min_len and abs(d.normalized().z) > 0.99: out.append(e)
    return out

def chamfer(bm, edges, w):
    """V05/V04: 1-segment bevel = game-friendly chamfer."""
    edges = [e for e in edges if e.is_valid]
    if not edges: return []
    r = bmesh.ops.bevel(bm, geom=edges, offset=w, offset_type='OFFSET', segments=1,
                        profile=0.5, affect='EDGES', clamp_overlap=True)
    return r['faces']

def inset(bm, face, t, depth):
    """V05: inset face, then pull (depth>0) or push in (depth<0) along its normal.
    Returns (inner_face, ring_faces)."""
    r = bmesh.ops.inset_region(bm, faces=[face], thickness=t, depth=depth, use_even_offset=True)
    return face, r['faces']

def loop_cut_seam(bm, faces_scope, z, gap, depth):
    """V05 lid seam: loop cut at height z, bevel that loop into a narrow strip, extrude the
    strip inward along its normals."""
    geom = list(set(faces_scope) | set(edges_of(faces_scope)) | {v for f in faces_scope for v in f.verts})
    r = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, z), plane_no=(0, 0, 1))
    cut = [g for g in r['geom_cut'] if isinstance(g, bmesh.types.BMEdge)]
    cut = [e for e in cut if all(f.normal.z < 0.5 and f.normal.z > -0.5 for f in e.link_faces)]
    strip = chamfer(bm, cut, gap)
    if not strip: return []
    vn = {}
    for f in strip:
        for v in f.verts: vn.setdefault(v, Vector()); vn[v] += f.normal
    ex = bmesh.ops.extrude_face_region(bm, geom=strip)
    newv = [g for g in ex['geom'] if isinstance(g, bmesh.types.BMVert)]
    # extruded verts are copies: push along the averaged normal of the original strip
    for v in newv:
        n = Vector()
        for f in v.link_faces: n += f.normal
        n.z = 0
        if n.length: v.co -= n.normalized() * depth
    bmesh.ops.delete(bm, geom=strip, context='FACES') if False else None
    newf = [g for g in ex['geom'] if isinstance(g, bmesh.types.BMFace)]
    return newf

def bisect(bm, faces_scope, co, no):
    geom = list(set(faces_scope) | set(edges_of(faces_scope)) | {v for f in faces_scope for v in f.verts})
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no)

def faces_all(bm): return list(bm.faces)

def to_obj(bm, name):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob

def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)
    return ob

def join(obs, name):
    obs = [o for o in obs if o]
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name; ob.data.name = name
    return ob

def bm_into(bm, ob, matrix=None):
    """Append an (already modifier-applied) object's mesh into bm, keeping face attributes."""
    me = ob.data
    if matrix is not None: me.transform(matrix)
    bm.from_mesh(me)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)

# ---------------------------------------------------------------- V04 panel grooves
def panel_plate(w, h, cuts_u, cuts_v, depth=0.02, chamfer_w=0.006, sw='white', mode=M_GRAD,
                mid=MID_PAINT, sharp_filter=None):
    """Plane (in XY, normal +Z, base at z=0) with geometry at the cut positions.
    Mark Sharp on panel edges -> Edge Split (sharp only, Edge Angle off) -> Solidify
    -> Bevel (1 seg) -> apply. Returns an object (modifiers applied)."""
    xs = sorted(set([-w / 2, w / 2] + [c * w - w / 2 for c in cuts_u]))
    ys = sorted(set([-h / 2, h / 2] + [c * h - h / 2 for c in cuts_v]))
    bm = new_bm()
    grid = {}
    for i, x in enumerate(xs):
        for j, y in enumerate(ys):
            grid[i, j] = bm.verts.new((x, y, 0))
    fs = []
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            fs.append(bm.faces.new((grid[i, j], grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1])))
    style(bm, fs, sw, mode, mid)
    for e in bm.edges:
        if e.is_boundary: continue
        mid_pt = (e.verts[0].co + e.verts[1].co) / 2
        if sharp_filter is None or sharp_filter(mid_pt):
            e.smooth = False                      # Mark Sharp (Ctrl+E)
    ob = to_obj(bm, 'panel')
    m = ob.modifiers.new('EdgeSplit', 'EDGE_SPLIT')
    m.use_edge_angle = False; m.use_edge_sharp = True
    s = ob.modifiers.new('Solidify', 'SOLIDIFY')
    s.thickness = depth; s.offset = 1.0; s.use_rim = True; s.use_rim_only = False
    b = ob.modifiers.new('Bevel', 'BEVEL')
    b.width = chamfer_w; b.segments = 1; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(60)
    apply_mods(ob)
    return ob

def place_matrix(origin, normal, up=(0, 0, 1)):
    """Matrix mapping plate local (X right, Y up-on-surface, Z normal) to world."""
    n = Vector(normal).normalized()
    upv = Vector(up)
    if abs(n.dot(upv)) > 0.9: upv = Vector((0, 1, 0))
    x = upv.cross(n).normalized()
    y = n.cross(x).normalized()
    M = Matrix((x, y, n)).transposed().to_4x4()
    M.translation = Vector(origin)
    return M

def add_plate(bm, origin, normal, w, h, cuts_u, cuts_v, **kw):
    ob = panel_plate(w, h, cuts_u, cuts_v, **kw)
    bm_into(bm, ob, place_matrix(origin, normal))

# ---------------------------------------------------------------- V05 hinge with mirror
def hinge_pair(bm, x, y, z, sw='steel'):
    """12-vert cylinder rotated 90deg on Y + small chamfered bracket, Mirror X about origin."""
    hb = new_bm()
    cyl(hb, 0.03, 0.12, 12, (x, y, z), axis='X', sw=sw, mid=MID_METAL)
    br = box(hb, (0.1, 0.04, 0.05), (x, y + 0.02, z - 0.06), sw='dark', mid=MID_METAL)
    chamfer(hb, [e for e in edges_of(br) if e.is_valid][:4], 0.008)
    ob = to_obj(hb, 'hinge')
    m = ob.modifiers.new('Mirror', 'MIRROR'); m.use_axis[0] = True
    apply_mods(ob)                                   # apply mirror before export (V05 note)
    bm_into(bm, ob)

# ---------------------------------------------------------------- assets
def a_crate():
    """[V05] full sci-fi crate workflow."""
    bm = new_bm()
    W, D, H = 1.2, 0.8, 0.62
    body = box(bm, (W, D, H), (0, 0, 0.04), 'white', M_GRAD)
    chamfer(bm, vertical_edges(body), 0.07)                     # chamfer 4 vertical edges
    top = max(bm.faces, key=lambda f: f.calc_center_median().z)
    inner, ring = inset(bm, top, 0.08, 0.035)                    # inset top -> pull up
    tag(bm, [inner], sw='light', mode=M_GRAD)
    bot = min(bm.faces, key=lambda f: f.calc_center_median().z)
    binner, bring = inset(bm, bot, 0.07, 0.04)                   # inset bottom -> pull down
    tag(bm, bring + [binner], sw='dark', mode=M_SOLID)
    sides = [f for f in bm.faces if abs(f.normal.z) < 0.3]
    seam = loop_cut_seam(bm, sides, 0.04 + H * 0.74, 0.012, 0.018)   # lid seam
    tag(bm, seam, sw='black', mode=M_SOLID)
    # latch / handle recesses: inset + push in on the large lower side faces
    for d in ((0, 1, 0), (0, -1, 0), (1, 0, 0), (-1, 0, 0)):
        cands = [f for f in fnorm(bm.faces, d, 0.95) if f.calc_center_median().z < 0.04 + H * 0.7 and f.calc_area() > 0.08]
        if not cands: continue
        f = max(cands, key=lambda f: f.calc_area())
        i, r = inset(bm, f, 0.06, -0.022)
        tag(bm, [i], sw='light' if d[1] else 'mid', mode=M_GRAD)
        tag(bm, r, sw='steel', mode=M_SOLID)
    # yellow latches on the seam (front/back)
    for sx in (-0.38, 0.38):
        for sy in (D / 2 + 0.012, -D / 2 - 0.012):
            box(bm, (0.1, 0.03, 0.12), (sx, sy, 0.04 + H * 0.66), 'yellow', M_SOLID)
    # side handles in the recesses
    for sx in (W / 2 + 0.02, -W / 2 - 0.02):
        box(bm, (0.035, 0.34, 0.035), (sx, 0, 0.04 + H * 0.42), 'steel', mid=MID_METAL)
        for sy in (-0.15, 0.15):
            box(bm, (0.05, 0.035, 0.035), (sx * 0.985, sy, 0.04 + H * 0.42), 'steel', mid=MID_METAL)
    # hazard ID tag on lid + hinges at the back
    box(bm, (0.5, 0.14, 0.012), (0.12, 0.1, 0.04 + H + 0.035), 'x', M_HAZ)
    box(bm, (0.16, 0.14, 0.012), (-0.3, 0.1, 0.04 + H + 0.035), 'dark')
    hinge_pair(bm, 0.36, -D / 2 - 0.01, 0.04 + H * 0.74)
    return bm

def a_container(variant):
    bm = new_bm()
    Lx, Wy, H = 6.0, 2.4, 2.6
    main_sw = 'light' if variant == 'a' else 'dark'
    corr = 0 if variant == 'a' else 1
    body = box(bm, (Lx, Wy, H), (0, 0, 0), main_sw, M_GRAD)
    chamfer(bm, vertical_edges(body), 0.06)
    # split the long sides into 3 bays (loop cuts), then inset each bay & push in
    bisect(bm, list(bm.faces), (-1.0, 0, 0), (1, 0, 0))
    bisect(bm, list(bm.faces), (1.0, 0, 0), (1, 0, 0))
    for d in ((0, 1, 0), (0, -1, 0)):
        for f in fnorm(bm.faces, d, 0.95):
            if f.calc_area() < 1.0: continue
            i, r = inset(bm, f, 0.12, -0.07)
            tag(bm, [i], sw=corr, mode=M_CORR)
            tag(bm, r, sw='steel', mode=M_SOLID)
    # roof: inset & push down
    top = max(bm.faces, key=lambda f: f.calc_center_median().z)
    i, r = inset(bm, top, 0.12, -0.05)
    tag(bm, [i], sw=corr, mode=M_CORR)
    # door end (+X): recessed doors, lock bars
    door = max(fnorm(bm.faces, (1, 0, 0), 0.95), key=lambda f: f.calc_area())
    i, r = inset(bm, door, 0.1, -0.04)
    tag(bm, [i], sw=corr, mode=M_CORR); tag(bm, r, sw='steel', mode=M_SOLID)
    box(bm, (0.02, 0.03, H - 0.25), (Lx / 2 - 0.035, 0, 0.12), 'black')
    for y in (-0.85, -0.45, 0.45, 0.85):
        cyl(bm, 0.025, H - 0.3, 6, (Lx / 2 + 0.0, y, H / 2), 'Z', 'steel')
        box(bm, (0.05, 0.08, 0.05), (Lx / 2 + 0.01, y, 0.6), 'yellow' if variant == 'a' else 'steel')
    # corner castings
    for x in (-Lx / 2 + 0.09, Lx / 2 - 0.09):
        for y in (-Wy / 2 + 0.09, Wy / 2 - 0.09):
            for z in (0, H - 0.16):
                box(bm, (0.2, 0.2, 0.16), (x, y, z), 'darker', mid=MID_METAL)
    # stencil band / hazard strip
    for y in (Wy / 2 + 0.005, -Wy / 2 - 0.005):
        if variant == 'b':
            box(bm, (1.6, 0.012, 0.28), (1.9, y, 1.9), 'yellow')
            box(bm, (0.9, 0.012, 0.24), (-2.2, y, 0.3), 'x', M_HAZ)
        else:
            box(bm, (1.6, 0.012, 0.2), (-1.9, y, 2.05), 'darker')
            box(bm, (0.35, 0.012, 0.2), (-0.85, y, 2.05), 'yellow')
    return bm

def a_robot():
    """Player carrier robot. Body = V05 crate workflow, side panels = V04 grooves."""
    bm = new_bm()
    # tracks
    for sx in (-0.37, 0.37):
        t = box(bm, (0.18, 0.74, 0.26), (sx, 0, 0), 'black', mid=MID_RUBBER)
        for sy in (-0.37, 0.37):
            cyl(bm, 0.13, 0.18, 10, (sx, sy, 0.13), 'X', 'black', mid=MID_RUBBER)
        for sy in (-0.37, 0.0, 0.37):
            cyl(bm, 0.075, 0.03, 8, (sx + math.copysign(0.1, sx), sy, 0.13), 'X', 'steel', mid=MID_METAL)
        box(bm, (0.2, 0.9, 0.05), (sx, 0, 0.27), 'dark', mid=MID_METAL)    # track guard
    # chassis
    ch = box(bm, (0.5, 0.84, 0.2), (0, 0, 0.14), 'dark', M_SOLID, MID_METAL)
    chamfer(bm, vertical_edges(ch), 0.05)
    # body shell (crate workflow)
    W, D, H, Z0 = 0.8, 0.78, 0.3, 0.32
    sh = box(bm, (W, D, H), (0, -0.02, Z0), 'white', M_GRAD)
    chamfer(bm, vertical_edges(sh), 0.08)
    front_top = [e for e in bm.edges if e.is_valid and all(v.co.y > 0.3 for v in e.verts) and all(v.co.z > Z0 + H - 0.01 for v in e.verts)]
    chamfer(bm, front_top, 0.09)
    top = max([f for f in bm.faces if f.normal.z > 0.95], key=lambda f: f.calc_area())
    deck, ring = inset(bm, top, 0.07, -0.035)                        # cargo deck recess
    tag(bm, [deck], sw=0, mode=M_GRATE, mid=MID_METAL); tag(bm, ring, sw='steel', mode=M_SOLID)
    sides = [f for f in bm.faces if abs(f.normal.z) < 0.3 and f.calc_center_median().z > Z0]
    seam = loop_cut_seam(bm, sides, Z0 + 0.1, 0.01, 0.015)
    tag(bm, seam, sw='black', mode=M_SOLID)
    for sx in (1, -1):                                               # V04 side panels
        add_plate(bm, (sx * (W / 2 + 0.001), -0.02, Z0 + 0.19), (sx, 0, 0), 0.6, 0.15,
                  [0.35, 0.7], [], depth=0.012, chamfer_w=0.004, sw='light')
        box(bm, (0.012, 0.5, 0.035), (sx * (W / 2 + 0.006), -0.05, Z0 + 0.04), 'yellow')
    # front bumper with hazard stripes
    bp = box(bm, (0.66, 0.07, 0.11), (0, 0.45, 0.18), 'x', M_HAZ)
    tag(bm, fnorm(bp, (0, 0, 1), 0.9) + fnorm(bp, (0, 0, -1), 0.9), sw='darker', mode=M_SOLID)
    # sensor head
    hd = box(bm, (0.3, 0.2, 0.15), (0, 0.24, Z0 + H + 0.0), 'dark', M_GRAD)
    chamfer(bm, [e for e in edges_of(hd) if e.is_valid and all(v.co.y > 0.3 for v in e.verts)], 0.03)
    box(bm, (0.06, 0.08, 0.06), (0, 0.18, Z0 + H - 0.05), 'steel', mid=MID_METAL)
    for sx in (-0.07, 0.07):
        cyl(bm, 0.035, 0.03, 8, (sx, 0.35, Z0 + H + 0.075), 'Y', 'emit_yellow', mid=MID_EMIT)
    box(bm, (0.24, 0.015, 0.02), (0, 0.345, Z0 + H + 0.12), 'yellow')
    # cargo clamps + antenna + rear light
    for sx in (-0.3, 0.3):
        box(bm, (0.04, 0.3, 0.07), (sx, -0.12, Z0 + H - 0.005), 'yellow')
    cyl(bm, 0.008, 0.32, 5, (-0.3, -0.33, Z0 + H + 0.16), 'Z', 'darker')
    cyl(bm, 0.018, 0.04, 6, (-0.3, -0.33, Z0 + H + 0.33), 'Z', 'orange', mid=MID_EMIT)
    box(bm, (0.3, 0.015, 0.04), (0, -0.41, Z0 + 0.18), 'emit_white', mid=MID_EMIT)
    return bm

def a_cell():
    bm = new_bm()
    cyl(bm, 0.15, 0.05, 8, (0, 0, 0.025), 'Z', 'darker', mid=MID_METAL)
    cyl(bm, 0.15, 0.05, 8, (0, 0, 0.405), 'Z', 'darker', mid=MID_METAL)
    core = cyl(bm, 0.095, 0.33, 8, (0, 0, 0.215), 'Z', 'emit_yellow', mid=MID_EMIT)
    cyl(bm, 0.105, 0.04, 8, (0, 0, 0.215), 'Z', 'dark', mid=MID_METAL)
    for a in range(4):
        ang = a * math.pi / 2 + math.pi / 4
        box(bm, (0.028, 0.028, 0.33), (math.cos(ang) * 0.12, math.sin(ang) * 0.12, 0.05), 'light', M_GRAD)
    for sx in (-0.07, 0.07):
        box(bm, (0.025, 0.03, 0.09), (sx, 0, 0.43), 'yellow')
    box(bm, (0.165, 0.03, 0.025), (0, 0, 0.52), 'yellow')
    box(bm, (0.1, 0.012, 0.05), (0, 0.152, 0.008), 'yellow')
    return bm

def a_terminal():
    bm = new_bm()
    pl = box(bm, (1.6, 1.15, 0.12), (0, 0, 0), 'x', M_HAZ)                      # hazard plinth
    tag(bm, fnorm(pl, (0, 0, 1), 0.9), sw='darker', mode=M_SOLID)
    W, D, H, Z0 = 1.2, 0.72, 1.45, 0.12
    cab = box(bm, (W, D, H), (0, 0, Z0), 'white', M_GRAD)
    chamfer(bm, vertical_edges(cab), 0.06)
    ft = [e for e in bm.edges if e.is_valid and all(v.co.y > D / 2 - 0.01 for v in e.verts) and all(v.co.z > Z0 + H - 0.01 for v in e.verts)]
    chamfer(bm, ft, 0.12)
    front = max(fnorm(bm.faces, (0, 1, 0), 0.95), key=lambda f: f.calc_area())
    bisect(bm, [front], (0, 0, Z0 + 0.82), (0, 0, 1))
    fr = sorted(fnorm(bm.faces, (0, 1, 0), 0.95), key=lambda f: f.calc_center_median().z)
    lower, upper = fr[0], fr[-1]
    scr, ring = inset(bm, upper, 0.08, -0.03)
    tag(bm, [scr], sw=0, mode=M_SCREEN, mid=MID_EMIT); tag(bm, ring, sw='dark', mode=M_SOLID)
    slot, ring2 = inset(bm, lower, 0.14, -0.1)                                  # insertion slot
    tag(bm, [slot], sw='black', mode=M_SOLID); tag(bm, ring2, sw='yellow', mode=M_SOLID)
    for sx in (1, -1):                                                          # V04 side panels
        add_plate(bm, (sx * (W / 2 + 0.001), 0, Z0 + 0.7), (sx, 0, 0), 0.6, 1.2,
                  [0.5], [0.3, 0.65], depth=0.015, chamfer_w=0.006, sw='light',
                  sharp_filter=lambda p: not (p.y > 0.1 and p.x > 0))
    box(bm, (1.32, 0.86, 0.08), (0, -0.02, Z0 + H), 'dark', mid=MID_METAL)       # roof
    box(bm, (0.9, 0.03, 0.06), (0, D / 2 + 0.03, Z0 + H + 0.01), 'emit_white', mid=MID_EMIT)  # status strip
    cyl(bm, 0.06, 0.1, 8, (0.45, -0.2, Z0 + H + 0.13), 'Z', 'emit_yellow', mid=MID_EMIT)
    cyl(bm, 0.07, 0.03, 8, (0.45, -0.2, Z0 + H + 0.095), 'Z', 'darker')
    cyl(bm, 0.07, 1.3, 8, (-0.45, -D / 2 - 0.08, 0.65), 'Z', 'steel', M_GRAD)   # cable conduit
    box(bm, (0.5, 0.012, 0.08), (-0.25, D / 2 + 0.005, Z0 + 0.62), 'yellow')
    return bm

def a_conveyor():
    bm = new_bm()
    Lx, Wy, Z = 2.0, 0.8, 0.55
    for y in (-Wy / 2, Wy / 2):
        box(bm, (Lx, 0.06, 0.16), (0, y, Z - 0.1), 'yellow', M_GRAD)
    box(bm, (Lx - 0.1, Wy - 0.08, 0.04), (0, 0, Z - 0.02), 'black', mid=MID_RUBBER)
    for i in range(7):
        x = -Lx / 2 + 0.15 + i * (Lx - 0.3) / 6
        cyl(bm, 0.045, Wy - 0.06, 8, (x, 0, Z - 0.07), 'Y', 'steel')
    for x in (-Lx / 2 + 0.1, Lx / 2 - 0.1):
        for y in (-Wy / 2 + 0.03, Wy / 2 - 0.03):
            box(bm, (0.07, 0.07, Z - 0.1), (x, y, 0), 'dark', mid=MID_METAL)
        box(bm, (0.07, Wy, 0.06), (x, 0, 0.12), 'dark', mid=MID_METAL)
    box(bm, (0.3, 0.02, 0.06), (0, Wy / 2 + 0.035, Z - 0.06), 'emit_white', mid=MID_EMIT)
    return bm

def a_barrier():
    bm = new_bm()
    prof = [(-0.3, 0), (0.3, 0), (0.3, 0.08), (0.13, 0.3), (0.1, 0.8), (-0.1, 0.8), (-0.13, 0.3), (-0.3, 0.08)]
    Lx = 2.0
    v0 = [bm.verts.new((-Lx / 2, y, z)) for y, z in prof]
    v1 = [bm.verts.new((Lx / 2, y, z)) for y, z in prof]
    fs = [bm.faces.new(v0[::-1]), bm.faces.new(v1)]
    n = len(prof)
    for i in range(n):
        fs.append(bm.faces.new((v0[i], v0[(i + 1) % n], v1[(i + 1) % n], v1[i])))
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    style(bm, fs, 'concrete', M_GRAD)
    ends = [e for e in bm.edges if abs(e.verts[0].co.x - e.verts[1].co.x) < 1e-4]
    bisect(bm, list(bm.faces), (0, 0, 0), (1, 0, 0))
    bisect(bm, list(bm.faces), (0, 0, 0.56), (0, 0, 1))
    bisect(bm, list(bm.faces), (0, 0, 0.74), (0, 0, 1))
    for f in bm.faces:
        c = f.calc_center_median()
        if 0.56 < c.z < 0.74 and abs(f.normal.x) < 0.5:
            tag(bm, [f], mode=M_HAZ)
    chamfer(bm, [e for e in bm.edges if abs(abs(e.verts[0].co.x) - Lx / 2) < 1e-4 and abs(abs(e.verts[1].co.x) - Lx / 2) < 1e-4 and e.verts[0].co.z > 0.7 and e.verts[1].co.z > 0.7], 0.03)
    for x in (-0.6, 0.6):                                       # lifting loops
        box(bm, (0.03, 0.03, 0.08), (x - 0.06, 0, 0.8), 'steel', mid=MID_METAL)
        box(bm, (0.03, 0.03, 0.08), (x + 0.06, 0, 0.8), 'steel', mid=MID_METAL)
        box(bm, (0.15, 0.03, 0.03), (x, 0, 0.88), 'steel', mid=MID_METAL)
    return bm

def a_pipe_straight():
    bm = new_bm()
    R, Lx, Z = 0.18, 2.0, 0.24
    cyl(bm, R, Lx - 0.12, 12, (0, 0, Z), 'X', 'steel', M_GRAD)
    for x in (-Lx / 2 + 0.03, Lx / 2 - 0.03):
        cyl(bm, R + 0.06, 0.06, 12, (x, 0, Z), 'X', 'dark', mid=MID_METAL)
    cyl(bm, R + 0.006, 0.18, 12, (0.35, 0, Z), 'X', 'yellow')
    box(bm, (0.3, 0.01, 0.06), (-0.3, R * 0.98, Z - 0.03), 'white')
    return bm

def a_pipe_elbow():
    bm = new_bm()
    R, Rb, Z, segs, ring = 0.18, 0.55, 0.24, 8, 12
    rings = []
    for i in range(segs + 1):
        a = (math.pi / 2) * i / segs
        c = Vector((Rb - Rb * math.cos(a), Rb * math.sin(a), Z))      # bend in XY plane
        tdir = Vector((math.sin(a), math.cos(a), 0))
        side = Vector((math.cos(a), -math.sin(a), 0))
        up = Vector((0, 0, 1))
        rings.append([bm.verts.new(c + (side * math.cos(t) + up * math.sin(t)) * R)
                      for t in [2 * math.pi * k / ring for k in range(ring)]])
    fs = []
    for i in range(segs):
        for k in range(ring):
            fs.append(bm.faces.new((rings[i][k], rings[i][(k + 1) % ring], rings[i + 1][(k + 1) % ring], rings[i + 1][k])))
    fs.append(bm.faces.new(rings[0])); fs.append(bm.faces.new(rings[-1][::-1]))
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    style(bm, fs, 'steel', M_GRAD)
    cyl(bm, R + 0.06, 0.06, 12, (0, 0.03, Z), 'Y', 'dark')
    cyl(bm, R + 0.06, 0.06, 12, (Rb - 0.03, Rb, Z), 'X', 'dark')
    return bm

def a_pipe_support():
    bm = new_bm()
    H = 1.3
    for x in (-0.35, 0.35):
        box(bm, (0.24, 0.24, 0.03), (x, 0, 0), 'darker', mid=MID_METAL)
        p = box(bm, (0.1, 0.1, H), (x, 0, 0.03), 'mid', M_GRAD, MID_METAL)
        box(bm, (0.104, 0.104, 0.36), (x, 0, 0.03), 'x', M_HAZ)
    box(bm, (0.9, 0.14, 0.1), (0, 0, H), 'yellow', M_GRAD, MID_METAL)
    box(bm, (0.6, 0.05, 0.05), (0, 0, 0.45), 'dark', mid=MID_METAL)
    # saddle cradle: lower half ring under the pipe (pipe radius ~0.2 sits on the crossbar)
    seg = 6; R = 0.21; cz = H + 0.1 + R
    for i in range(seg + 1):
        am = math.pi + math.pi * i / seg
        ln = R * math.pi / seg + 0.012
        ctr = (math.cos(am) * (R + 0.02), 0, cz + math.sin(am) * (R + 0.02))
        box(bm, (0.035, 0.1, ln), (ctr[0], 0, ctr[2] - ln / 2), 'steel', mid=MID_METAL,
            rot=Matrix.Rotation(-am, 4, 'Y'))
    return bm

def a_pylon():
    bm = new_bm()
    box(bm, (0.5, 0.5, 0.05), (0, 0, 0), 'darker', mid=MID_METAL)
    for x in (-0.18, 0.18):
        for y in (-0.18, 0.18):
            cyl(bm, 0.02, 0.05, 6, (x, y, 0.07), 'Z', 'steel')
    cyl(bm, 0.09, 0.6, 10, (0, 0, 0.35), 'Z', 'x', M_HAZ)
    cyl(bm, 0.08, 4.0, 8, (0, 0, 2.05), 'Z', 'mid', M_GRAD, r2=0.06)
    jb = box(bm, (0.22, 0.14, 0.32), (0, 0.11, 1.1), 'light', M_GRAD)
    box(bm, (0.16, 0.01, 0.05), (0, 0.185, 1.3), 'yellow')
    arm = box(bm, (0.08, 1.1, 0.08), (0, 0.5, 3.92), 'mid', M_GRAD, MID_METAL)
    hd = box(bm, (0.32, 0.55, 0.12), (0, 1.0, 3.82), 'dark', M_GRAD)
    chamfer(bm, vertical_edges(hd), 0.04)
    lamp = [f for f in bm.faces if f.normal.z < -0.95 and f.calc_center_median().y > 0.8 and f.calc_center_median().z > 3.7]
    for f in lamp:
        i, r = inset(bm, f, 0.04, -0.01)
        tag(bm, [i], sw='emit_white', mode=M_SOLID, mid=MID_EMIT)
    return bm

def a_sweeper():
    """Enemy cleaner: orange/red accents to separate it from the player's yellow."""
    bm = new_bm()
    sk = box(bm, (1.1, 1.3, 0.2), (0, 0, 0.06), 'x', M_HAZ)
    chamfer(bm, vertical_edges(sk), 0.16)
    tag(bm, fnorm(bm.faces, (0, 0, 1), 0.9) + fnorm(bm.faces, (0, 0, -1), 0.9), sw='darker', mode=M_SOLID)
    for x in (-0.4, 0.4):
        for y in (-0.42, 0.42):
            cyl(bm, 0.07, 0.08, 8, (x, y, 0.07), 'X', 'black', mid=MID_RUBBER)
    bd = box(bm, (0.92, 1.05, 0.38), (0, -0.04, 0.26), 'dark', M_GRAD)
    chamfer(bm, vertical_edges(bd), 0.13)
    top = max(fnorm(bm.faces, (0, 0, 1), 0.95), key=lambda f: f.calc_center_median().z)
    i, r = inset(bm, top, 0.1, -0.04)
    tag(bm, [i], sw='darker', mode=M_SOLID)
    for k in range(4):
        box(bm, (0.5, 0.04, 0.03), (0, -0.3 + k * 0.12, 0.6), 'steel', mid=MID_METAL)
    seam = loop_cut_seam(bm, [f for f in bm.faces if abs(f.normal.z) < 0.3 and f.calc_center_median().z > 0.3], 0.45, 0.01, 0.015)
    tag(bm, seam, sw='black', mode=M_SOLID)
    for x in (-0.38, 0.38):
        cyl(bm, 0.24, 0.05, 12, (x, 0.62, 0.035), 'Z', 'orange', mid=MID_PAINT)
        cyl(bm, 0.27, 0.04, 12, (x, 0.62, 0.0 + 0.02), 'Z', 'black', mid=MID_RUBBER, r2=0.24)
        box(bm, (0.08, 0.3, 0.06), (x * 0.8, 0.5, 0.2), 'steel', mid=MID_METAL)
    box(bm, (0.6, 0.04, 0.06), (0, 0.49, 0.5), 'red', mid=MID_EMIT)
    cyl(bm, 0.08, 0.12, 8, (0.25, -0.3, 0.7), 'Z', 'orange', mid=MID_EMIT)
    cyl(bm, 0.09, 0.03, 8, (0.25, -0.3, 0.63), 'Z', 'darker')
    for sx in (1, -1):
        box(bm, (0.012, 0.6, 0.06), (sx * 0.465, -0.05, 0.36), 'orange')
    return bm

def a_crane():
    bm = new_bm()
    SPAN, DEP, H = 10.0, 3.6, 8.5
    for x in (-SPAN / 2, SPAN / 2):
        for y in (-DEP / 2, DEP / 2):
            box(bm, (0.4, 0.4, H), (x, y, 0.4), 'white', M_GRAD, MID_METAL)
            box(bm, (0.42, 0.42, 1.2), (x, y, 0.4), 'x', M_HAZ)
        box(bm, (0.6, DEP + 0.8, 0.4), (x, 0, 0), 'dark', mid=MID_METAL)   # sill beam / bogie
        for y in (-DEP / 2 - 0.2, DEP / 2 + 0.2):
            cyl(bm, 0.2, 0.3, 8, (x, y, 0.2), 'X', 'black', mid=MID_RUBBER)
        ang = math.atan2(H - 2.0, DEP)
        box(bm, (0.18, 0.18, math.hypot(DEP, H - 2.0) * 0.98), (x, 0, 1.2 - 0.0), 'mid', mid=MID_METAL,
            rot=Matrix.Rotation(-(math.pi / 2 - ang), 4, 'X'))
        box(bm, (0.5, DEP, 0.4), (x, 0, H - 0.2), 'yellow', M_GRAD, MID_METAL)
    gd = box(bm, (SPAN + 1.6, 1.0, 1.0), (0, 0, H + 0.2), 'yellow', M_GRAD, MID_METAL)
    for d in ((0, 1, 0), (0, -1, 0)):
        f = max(fnorm(bm.faces, d, 0.95), key=lambda f: f.calc_area() if f.calc_center_median().z > H else 0)
        i, r = inset(bm, f, 0.18, -0.12)
        tag(bm, [i], sw='dark', mode=M_SOLID)
    tr = box(bm, (1.4, 1.6, 0.8), (1.2, 0, H + 1.2), 'white', M_GRAD, MID_METAL)
    chamfer(bm, vertical_edges(tr), 0.12)
    box(bm, (1.2, 0.02, 0.2), (1.2, 0.81, H + 1.6), 'x', M_HAZ)
    for y in (-0.25, 0.25):
        box(bm, (0.04, 0.04, 4.2), (1.2, y, H + 0.2 - 4.2), 'darker', mid=MID_METAL)
    hb = box(bm, (0.5, 0.7, 0.45), (1.2, 0, H - 4.45), 'x', M_HAZ)
    tag(bm, fnorm(hb, (0, 0, 1), 0.9) + fnorm(hb, (0, 0, -1), 0.9), sw='darker', mode=M_SOLID)
    box(bm, (0.08, 0.08, 0.3), (1.2, 0, H - 4.75), 'steel', mid=MID_METAL)
    box(bm, (0.9, 0.7, 0.9), (-SPAN / 2 + 0.5, DEP / 2 + 0.6, 4.5), 'light', M_GRAD)   # cab
    box(bm, (0.92, 0.02, 0.35), (-SPAN / 2 + 0.5, DEP / 2 + 0.96, 4.95), 'bluegray', mid=MID_METAL)
    return bm

def a_floor_tile(hazard=False):
    bm = new_bm()
    box(bm, (2.0, 2.0, 0.08), (0, 0, 0), 'concrete' if not hazard else 'darker', M_GRAD if not hazard else M_SOLID)
    if not hazard:
        # V04 grooves: 2x2 plates, one plate split again (sharp only on some edges)
        add_plate(bm, (0, 0, 0.08), (0, 0, 1), 1.96, 1.96, [0.5, 0.75], [0.5],
                  depth=0.025, chamfer_w=0.01, sw='concrete', mode=M_GRAD,
                  sharp_filter=lambda p: not (p.x > 0.4 and p.y < 0))
    else:
        add_plate(bm, (0, 0, 0.08), (0, 0, 1), 1.96, 1.96, [0.12, 0.88], [0.12, 0.88],
                  depth=0.025, chamfer_w=0.008, sw='dark', mode=M_SOLID)
        for f in bm.faces:
            c = f.calc_center_median()
            if f.normal.z > 0.9 and c.z > 0.1 and (abs(c.x) > 0.75 or abs(c.y) > 0.75):
                tag(bm, [f], mode=M_HAZ)
    return bm

def a_platform():
    bm = new_bm()
    S, H = 2.0, 1.2
    for x in (-S / 2 + 0.06, S / 2 - 0.06):
        for y in (-S / 2 + 0.06, S / 2 - 0.06):
            box(bm, (0.08, 0.08, H), (x, y, 0), 'mid', M_GRAD, MID_METAL)
            box(bm, (0.16, 0.16, 0.02), (x, y, 0), 'darker', mid=MID_METAL)
    for y in (-S / 2 + 0.06, S / 2 - 0.06):                                 # X braces
        L_ = math.hypot(S - 0.12, H - 0.2)
        a = math.atan2(H - 0.2, S - 0.12)
        box(bm, (L_, 0.03, 0.03), (0, y, H / 2 - 0.015), 'steel', mid=MID_METAL, rot=Matrix.Rotation(a, 4, 'Y'))
        box(bm, (L_, 0.03, 0.03), (0, y, H / 2 - 0.015), 'steel', mid=MID_METAL, rot=Matrix.Rotation(-a, 4, 'Y'))
    dk = box(bm, (S, S, 0.08), (0, 0, H), 'x', M_HAZ, MID_METAL)
    top = fnorm(dk, (0, 0, 1), 0.9)[0]
    i, r = inset(bm, top, 0.12, -0.0)
    tag(bm, [i], sw=0, mode=M_GRATE, mid=MID_METAL); tag(bm, r, mode=M_HAZ)
    tag(bm, fnorm(bm.faces, (0, 0, -1), 0.9), sw='darker', mode=M_SOLID)
    for x in (-S / 2 + 0.03, S / 2 - 0.03):                                   # railings (2 sides)
        for y in (-S / 2 + 0.03, 0, S / 2 - 0.03):
            box(bm, (0.04, 0.04, 1.0), (x, y, H + 0.08), 'yellow', M_GRAD, MID_METAL)
        for z in (H + 0.55, H + 1.05):
            box(bm, (0.04, S, 0.04), (x, 0, z), 'yellow', M_GRAD, MID_METAL)
    return bm

def a_fence():
    bm = new_bm()
    Lx, H = 2.0, 1.7
    for x in (-Lx / 2, Lx / 2):
        box(bm, (0.07, 0.07, H), (x, 0, 0), 'dark', mid=MID_METAL)
        box(bm, (0.2, 0.2, 0.12), (x, 0, 0), 'concrete', M_GRAD)
    for z in (0.12, H - 0.05):
        box(bm, (Lx, 0.04, 0.04), (0, 0, z), 'dark', mid=MID_METAL)
    for k in range(1, 10):
        box(bm, (0.012, 0.012, H - 0.17), (-Lx / 2 + k * Lx / 10, 0, 0.13), 'steel', mid=MID_METAL)
    for z in (0.6, 1.1):
        box(bm, (Lx, 0.012, 0.012), (0, 0, z), 'steel', mid=MID_METAL)
    box(bm, (0.5, 0.02, 0.32), (0.3, 0.03, 0.85), 'yellow')
    box(bm, (0.46, 0.022, 0.08), (0.3, 0.03, 0.87), 'x', M_HAZ)
    for k in range(3):                                                    # barbed top
        box(bm, (Lx, 0.008, 0.008), (0, -0.05 + k * 0.05, H + 0.05 + k * 0.04), 'steel', mid=MID_METAL)
    return bm

ASSET_FUNCS = {
    'robot': a_robot, 'cell': a_cell, 'terminal': a_terminal, 'conveyor': a_conveyor,
    'crate': a_crate, 'container_a': lambda: a_container('a'), 'container_b': lambda: a_container('b'),
    'barrier': a_barrier, 'pipe_straight': a_pipe_straight, 'pipe_elbow': a_pipe_elbow,
    'pipe_support': a_pipe_support, 'pylon': a_pylon, 'sweeper': a_sweeper, 'crane': a_crane,
    'floor_tile': a_floor_tile, 'floor_hazard': lambda: a_floor_tile(True), 'platform': a_platform,
    'fence': a_fence,
}

# ---------------------------------------------------------------- UVs (V06), smoothing, AO
def dominant_axes(n):
    a = max(range(3), key=lambda i: abs(n[i]))
    return [(0, 1), (0, 2), (0, 1)][a] if a != 0 else (1, 2)

def assign_uvs(bm):
    uv = bm.loops.layers.uv.new('UVMap')
    lm, ls, lp = L(bm, 'mode'), L(bm, 'sw'), L(bm, 'part')
    # gradient extents per part
    ext = {}
    for f in bm.faces:
        if f[lm] == M_GRAD:
            p = f[lp]
            for v in f.verts:
                lo, hi = ext.get(p, (1e9, -1e9))
                ext[p] = (min(lo, v.co.z), max(hi, v.co.z))
    def periodic(f, rect, per_uv, world_period, wrap_v=True):
        u0, v0, u1, v1 = rect
        a, b = dominant_axes(f.normal)
        if a == 1 and b == 2 and abs(f.normal.x) > 0.5: pass
        # stripe direction along the horizontal surface axis, v along the other axis
        pts = []
        for l in f.loops:
            c = l.vert.co
            if abs(f.normal.z) > 0.7: s, t = c.x, c.y
            elif abs(f.normal.x) >= abs(f.normal.y): s, t = c.y, c.z
            else: s, t = c.x, c.z
            pts.append((s / world_period * per_uv[0], t / world_period * per_uv[1]))
        smin = min(p[0] for p in pts); tmin = min(p[1] for p in pts)
        so = math.floor(smin / per_uv[0]) * per_uv[0]
        to = math.floor(tmin / per_uv[1]) * per_uv[1] if wrap_v else tmin
        for l, (s, t) in zip(f.loops, pts):
            uu = u0 + 0.002 + min(s - so, (u1 - u0) - 0.004)
            vv = v0 + 0.002 + min(t - to, (v1 - v0) - 0.004)
            l[uv].uv = (uu, vv)
    for f in bm.faces:
        m, sw = f[lm], f[ls]
        if m == M_SOLID:
            col, row = sw % 8, sw // 8
            c = ((col + 0.5) * CELL, 1 - (row + 0.5) * CELL)
            for l in f.loops: l[uv].uv = c
        elif m == M_GRAD:
            col = sw % 8
            lo, hi = ext.get(f[lp], (0, 1))
            for l in f.loops:
                t = 0.5 if hi - lo < 1e-5 else (l.vert.co.z - lo) / (hi - lo)
                vtop, vbot = 1 - 2 * CELL - 0.004, 1 - 3 * CELL + 0.004
                l[uv].uv = ((col + 0.5) * CELL, vbot + (vtop - vbot) * t)
        elif m == M_HAZ:
            periodic(f, cell_rect(0, 3, rows=2, cols=8), (0.125, 0.125), 0.32)
        elif m == M_CORR:
            col0 = 0 if sw == 0 else 4
            periodic(f, cell_rect(col0, 5, cols=4), (16 / 256, CELL * 0.9), 0.3, wrap_v=False)
        elif m == M_GRATE:
            periodic(f, cell_rect(0, 6, cols=8), (16 / 256, 16 / 256), 0.15)
        elif m == M_SCREEN:
            xs = [l.vert.co.x for l in f.loops]; zs = [l.vert.co.z for l in f.loops]
            u0, v0, u1, v1 = cell_rect(0, 7, cols=8)
            for l in f.loops:
                tx = (l.vert.co.x - min(xs)) / max(1e-5, max(xs) - min(xs))
                tz = (l.vert.co.z - min(zs)) / max(1e-5, max(zs) - min(zs))
                l[uv].uv = (u0 + 0.004 + tx * (u1 - u0 - 0.008), v0 + 0.004 + tz * (v1 - v0 - 0.008))

def fib_dirs(n):
    out = []
    for i in range(n):
        z = 1 - (i + 0.5) / n            # cosine-ish weighting: more rays near normal
        z = math.sqrt(z)
        r = math.sqrt(max(0, 1 - z * z))
        a = i * 2.399963
        out.append(Vector((math.cos(a) * r, math.sin(a) * r, z)))
    return out
DIRS = fib_dirs(28)

def bake_ao(bm, maxd):
    """Ray-cast AO per face corner against the asset itself + a ground plane (contact AO)."""
    bm.verts.index_update(); bm.faces.index_update()
    verts = [v.co.copy() for v in bm.verts]
    polys = [[v.index for v in f.verts] for f in bm.faces]
    g = len(verts)
    verts += [Vector((-50, -50, 0)), Vector((50, -50, 0)), Vector((50, 50, 0)), Vector((-50, 50, 0))]
    polys.append([g, g + 1, g + 2, g + 3])
    tree = BVHTree.FromPolygons(verts, polys, epsilon=0.0)
    res = {}
    for f in bm.faces:
        fn = f.normal
        c = f.calc_center_median()
        tang = fn.orthogonal().normalized(); bit = fn.cross(tang)
        for k, l in enumerate(f.loops):
            n = (fn * 0.7 + l.vert.normal * 0.3).normalized()
            p = l.vert.co * 0.92 + c * 0.08 + fn * 0.004
            occ = 0.0
            for d in DIRS:
                w = (tang * d.x + bit * d.y + fn * d.z)
                w = (w + n * 0.0).normalized()
                hit = tree.ray_cast(p, w, maxd)
                if hit[0] is not None:
                    occ += 1.0 - (hit[3] / maxd) * 0.6
            ao = 1.0 - 0.95 * occ / len(DIRS)
            res[(f.index, k)] = max(0.18, min(1.0, ao))
    return res

def finalize(bm, name):
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    bm.normal_update()
    # origin at feet: centre XY, min Z = 0
    xs = [v.co.x for v in bm.verts]; ys = [v.co.y for v in bm.verts]; zs = [v.co.z for v in bm.verts]
    off = Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, min(zs)))
    for v in bm.verts: v.co -= off
    bm.normal_update()
    size = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))
    assign_uvs(bm)
    ao = bake_ao(bm, min(1.2, max(0.25, size * 0.25)))
    col = bm.loops.layers.float_color.new('Col')
    lmid = L(bm, 'mid')
    for f in bm.faces:
        mid = f[lmid]
        for k, l in enumerate(f.loops):
            l[col] = (ao[(f.index, k)], 1.0 if mid == MID_METAL else 0.0, 1.0 if mid == MID_EMIT else 0.0,
                      1.0 if mid == MID_RUBBER else 0.0 if False else 1.0)
    # smooth by angle (30 deg): smooth faces, sharp edges over the angle
    for f in bm.faces: f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) != 2 or e.calc_face_angle(0) > math.radians(30): e.smooth = False
    tris = sum(len(f.verts) - 2 for f in bm.faces)
    ob = to_obj(bm, name)
    ob.data.color_attributes.active_color = ob.data.color_attributes['Col']
    ob.data.color_attributes.render_color_index = ob.data.color_attributes.active_color_index
    for n in ('sw', 'mode', 'part'):
        if n in ob.data.attributes: ob.data.attributes.remove(ob.data.attributes[n])
    return ob, tris

def make_material(img):
    m = bpy.data.materials.new('palette')
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img; tex.interpolation = 'Closest'
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.7
    return m

def export(ob, path):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
                              export_apply=True, export_yup=True, export_texcoords=True,
                              export_normals=True, export_vertex_color='NAME', export_vertex_color_name='Col',
                              export_all_vertex_colors=False, export_materials='EXPORT',
                              export_image_format='AUTO', export_animations=False,
                              export_extras=False, export_cameras=False, export_lights=False)

# ---------------------------------------------------------------- main
def clean_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def main():
    clean_scene()
    img = make_palette()
    mat = make_material(img)
    report = {}
    built = []
    for name, fn in ASSET_FUNCS.items():
        if ONLY and name not in ONLY: continue
        PART[0] = 0
        bm = fn()
        ob, tris = finalize(bm, name)
        ob.data.materials.append(mat)
        dims = tuple(round(d, 2) for d in ob.dimensions)
        export(ob, os.path.join(ASSETS, name + '.glb'))
        report[name] = {'tris': tris, 'size_m': dims}
        flag = '' if tris <= MAX_TRIS else '  <-- OVER BUDGET'
        print(f'ASSET {name:14s} tris={tris:5d} size={dims}{flag}')
        built.append(ob)
    with open(os.path.join(ASSETS, 'assets.json'), 'w') as fp:
        json.dump(report, fp, indent=1)
    if DO_PREVIEW:
        import importlib.util
        spec = importlib.util.spec_from_file_location('preview', os.path.join(HERE, 'preview_sheet.py'))
        mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
        mod.render(built, img, PREVIEW_OUT)

main()
