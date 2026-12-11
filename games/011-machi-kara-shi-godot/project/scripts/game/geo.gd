class_name Geo
extends RefCounted
## Procedural model kit: every building, tree, car and prop of the diorama is built here in code (no downloaded or
## purchased models). The shapes are the catalogue of city-render.js (three.js build). Each part carries an sRGB colour
## and a "tint" weight read by model.gdshader: 1 = roof tiles (instance colour + tile rows), 0.97/0.95 = instance colour,
## 0.5 = a wall colour picked per building, 0.3 = a flat-roof colour picked per building, 0 = the part's own colour.

const G := Pal.GARASU
const SH := Pal.SHIKKUI
const KM := Pal.KAMI
const KO := Pal.KONKURI
const SL := Pal.SLATE
const SU := Pal.SUMI


## A part: triangles (counter-clockwise from outside, the three.js convention), colour and tint.
static func part(tris: PackedVector3Array, color: Color, tint: float) -> Dictionary:
	return {"p": tris, "c": color, "t": tint}


static func _tri_out(out: PackedVector3Array, a: Vector3, b: Vector3, c: Vector3, centre: Vector3) -> void:
	var n := (b - a).cross(c - a)
	if n.length_squared() < 1e-14:
		return
	if n.dot((a + b + c) / 3.0 - centre) < 0.0:
		out.append_array([a, c, b])
	else:
		out.append_array([a, b, c])


static func _moved(tris: PackedVector3Array, off: Vector3) -> PackedVector3Array:
	var out := PackedVector3Array()
	out.resize(tris.size())
	for i in tris.size():
		out[i] = tris[i] + off
	return out


static func box(w: float, h: float, d: float, color: Color, x := 0.0, y := 0.0, z := 0.0, tint := 0.0) -> Dictionary:
	var hx := w / 2.0
	var hy := h / 2.0
	var hz := d / 2.0
	var tris := PackedVector3Array()
	for axis in 3:
		for s in [-1.0, 1.0]:
			var q: Array[Vector3] = []
			for u in [-1.0, 1.0]:
				for v in [-1.0, 1.0]:
					var p := Vector3.ZERO
					p[axis] = s
					p[(axis + 1) % 3] = u
					p[(axis + 2) % 3] = v
					q.append(Vector3(p.x * hx, p.y * hy, p.z * hz))
			_tri_out(tris, q[0], q[1], q[3], Vector3.ZERO)
			_tri_out(tris, q[0], q[3], q[2], Vector3.ZERO)
	return part(_moved(tris, Vector3(x, y, z)), color, tint)


## THREE.CylinderGeometry(rt, rb, h, seg, 1, open): x = r sin(theta), z = r cos(theta), theta from 0.
static func cyl(rt: float, rb: float, h: float, seg: int, color: Color, x := 0.0, y := 0.0, z := 0.0, tint := 0.0, open := false) -> Dictionary:
	var tris := PackedVector3Array()
	var hh := h / 2.0
	for k in seg:
		var a0 := TAU * float(k) / float(seg)
		var a1 := TAU * float(k + 1) / float(seg)
		var t0 := Vector3(rt * sin(a0), hh, rt * cos(a0))
		var t1 := Vector3(rt * sin(a1), hh, rt * cos(a1))
		var b0 := Vector3(rb * sin(a0), -hh, rb * cos(a0))
		var b1 := Vector3(rb * sin(a1), -hh, rb * cos(a1))
		var mid_y := Vector3(0.0, 0.0, 0.0)
		_tri_out(tris, t0, b0, t1, Vector3(0.0, (t0.y + b0.y + t1.y) / 3.0, 0.0) + mid_y)
		_tri_out(tris, b0, b1, t1, Vector3(0.0, (b0.y + b1.y + t1.y) / 3.0, 0.0))
		if not open:
			if rt > 0.0:
				_tri_out(tris, Vector3(0.0, hh, 0.0), t0, t1, Vector3(0.0, 0.0, 0.0))
			if rb > 0.0:
				_tri_out(tris, Vector3(0.0, -hh, 0.0), b0, b1, Vector3(0.0, 0.0, 0.0))
	return part(_moved(tris, Vector3(x, y, z)), color, tint)


static func cone(r: float, h: float, seg: int, color: Color, x := 0.0, y := 0.0, z := 0.0, tint := 0.0) -> Dictionary:
	return cyl(0.0, r, h, seg, color, x, y, z, tint)


const ICO_V := [[-1, 1.618033988749895, 0], [1, 1.618033988749895, 0], [-1, -1.618033988749895, 0], [1, -1.618033988749895, 0],
	[0, -1, 1.618033988749895], [0, 1, 1.618033988749895], [0, -1, -1.618033988749895], [0, 1, -1.618033988749895],
	[1.618033988749895, 0, -1], [1.618033988749895, 0, 1], [-1.618033988749895, 0, -1], [-1.618033988749895, 0, 1]]
const ICO_F := [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
	3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1]


## THREE.IcosahedronGeometry(r, 0) scaled by (1, sy, 1).
static func blob(r: float, color: Color, x: float, y: float, z: float, sy := 0.85, tint := 0.0) -> Dictionary:
	var v: Array[Vector3] = []
	for p in ICO_V:
		var q := Vector3(p[0], p[1], p[2]).normalized() * r
		v.append(Vector3(q.x, q.y * sy, q.z))
	var tris := PackedVector3Array()
	for k in range(0, ICO_F.size(), 3):
		_tri_out(tris, v[ICO_F[k]], v[ICO_F[k + 1]], v[ICO_F[k + 2]], Vector3.ZERO)
	return part(_moved(tris, Vector3(x, y, z)), color, tint)


static func _tri_list(v: Array, tris: Array) -> PackedVector3Array:
	var out := PackedVector3Array()
	for t in tris:
		for k in t:
			out.append(Vector3(v[k][0], v[k][1], v[k][2]))
	return out


## Gable roof, ridge along x: the slopes take the roof tint (tile rows in the shader), the gable ends are plaster.
static func gable(w: float, h: float, d: float, color: Color, x := 0.0, y := 0.0, z := 0.0, tint := 0.0, end_color := Pal.SHIKKUI) -> Array:
	var hw := w / 2.0
	var hd := d / 2.0
	var v := [[-hw, 0, -hd], [hw, 0, -hd], [hw, h, 0], [-hw, h, 0], [-hw, 0, hd], [hw, 0, hd]]
	var off := Vector3(x, y, z)
	return [part(_moved(_tri_list(v, [[0, 3, 2], [0, 2, 1], [4, 5, 2], [4, 2, 3], [0, 1, 5], [0, 5, 4]]), off), color, tint),
		part(_moved(_tri_list(v, [[0, 4, 3], [1, 2, 5]]), off), end_color, 0.0)]


## One sawtooth bay: a steep north light (glass) and a long south slope.
static func saw_bay(w: float, h: float, d: float, x: float, y: float, z: float, roof_tint: float) -> Array:
	var hd := d / 2.0
	var hw := w / 2.0
	var v := [[-hw, 0, -hd], [hw, 0, -hd], [hw, h, -hd + 0.02], [-hw, h, -hd + 0.02], [-hw, 0, hd], [hw, 0, hd]]
	var off := Vector3(x, y, z)
	return [part(_moved(_tri_list(v, [[3, 4, 5], [3, 5, 2], [0, 4, 3], [1, 2, 5]]), off), Pal.KAWARA, roof_tint),
		part(_moved(_tri_list(v, [[0, 3, 2], [0, 2, 1]]), off), Pal.GARASU, 0.0)]


## Red-and-white chimney (紅白煙突): open bands and a dark cap.
static func chimney(r: float, h: float, x: float, z: float, base := 0.0, bands := 5) -> Array:
	var parts := []
	var bh := h / float(bands)
	for k in bands:
		parts.append(cyl(r * (1.0 - k * 0.04), r * (1.0 - (k - 1) * 0.04), bh, 7, Pal.SHIKKUI if k % 2 else Pal.BENI, x, base + bh * (k + 0.5), z, 0.0, true))
	parts.append(cyl(r * 0.82, r * 0.82, 0.02, 7, Pal.SUMI, x, base + h, z))
	return parts


static func flat(items: Array) -> Array:
	var out := []
	for it in items:
		if it is Array:
			out.append_array(flat(it))
		else:
			out.append(it)
	return out


## Merge parts into one mesh with flat normals (computeVertexNormals on a non-indexed geometry).
## Colours stay sRGB in COLOR (decoded in the shader); the tint goes to UV.x. Godot's front faces are clockwise.
static func build(parts: Array) -> ArrayMesh:
	var verts := PackedVector3Array()
	var norms := PackedVector3Array()
	var cols := PackedColorArray()
	var uvs := PackedVector2Array()
	for p in flat(parts):
		var c: Color = Color.WHITE if p.t > 0.0 else p.c
		var pos: PackedVector3Array = p.p
		var uv := Vector2(p.t, 0.0)
		for k in range(0, pos.size(), 3):
			var a := pos[k]
			var b := pos[k + 1]
			var cc := pos[k + 2]
			var n := (cc - b).cross(a - b).normalized()
			verts.append_array([a, cc, b])
			norms.append_array([n, n, n])
			cols.append_array([c, c, c])
			uvs.append_array([uv, uv, uv])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = verts
	arr[Mesh.ARRAY_NORMAL] = norms
	arr[Mesh.ARRAY_COLOR] = cols
	arr[Mesh.ARRAY_TEX_UV] = uvs
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	return m


# ---- model catalogue. Front faces +z (the road side); the renderer turns each lot to its road. -----------------
static func model(key: String) -> Array:
	match key:
		"R1":
			return flat([box(0.54, 0.26, 0.42, SH, 0, 0.13, -0.05, 0.5), gable(0.66, 0.17, 0.54, Pal.KAWARA, 0, 0.26, -0.05, 1),
				box(0.1, 0.17, 0.02, SU, 0.15, 0.085, 0.165), box(0.17, 0.09, 0.02, G, -0.1, 0.15, 0.165),
				box(0.86, 0.07, 0.05, Pal.AOTA, 0, 0.035, 0.41), box(0.05, 0.07, 0.6, Pal.AOTA, -0.41, 0.035, 0.1), box(0.05, 0.07, 0.6, Pal.AOTA, 0.41, 0.035, 0.1)])
		"R2":
			return flat([box(0.52, 0.44, 0.42, SH, 0, 0.22, -0.06, 0.5), gable(0.62, 0.15, 0.54, Pal.IBUSHI, 0, 0.44, -0.06, 1),
				box(0.56, 0.025, 0.08, Pal.IBUSHI, 0, 0.215, 0.18), box(0.1, 0.17, 0.02, SU, 0.15, 0.085, 0.155), box(0.16, 0.09, 0.02, G, -0.11, 0.11, 0.155),
				box(0.14, 0.09, 0.02, G, -0.12, 0.33, 0.155), box(0.14, 0.09, 0.02, G, 0.12, 0.33, 0.155),
				box(0.3, 0.06, 0.09, KM, 0.1, 0.27, 0.2), box(0.84, 0.07, 0.05, Pal.AOTA, 0, 0.035, 0.41)])
		"R3":
			var p := [box(0.76, 0.66, 0.46, KM, 0, 0.33, -0.1, 0.5), box(0.8, 0.04, 0.5, SL, 0, 0.68, -0.1, 0.3), box(0.11, 0.72, 0.13, KO, -0.43, 0.36, 0.12),
				box(0.62, 0.5, 0.01, G, 0, 0.36, 0.135)]
			for yy in [0.22, 0.44, 0.66]:
				p.append(box(0.76, 0.07, 0.13, SH, 0, yy - 0.005, 0.2))
			for xx in [-0.24, 0.0, 0.24]:
				p.append(box(0.07, 0.12, 0.02, SU, xx, 0.06, 0.135))
			for yy in [0.13, 0.35, 0.57]:
				p.append(box(0.64, 0.08, 0.01, G, 0, yy, -0.335)) # back windows
			return p
		"R4":
			var p := [box(0.74, 1.4, 0.5, SH, 0, 0.7, -0.12, 0.5), box(0.68, 1.3, 0.01, G, 0, 0.7, 0.135), box(0.78, 0.04, 0.54, SL, 0, 1.42, -0.12, 0.3), box(0.22, 0.12, 0.18, KO, 0.15, 1.5, -0.2)]
			for k in range(1, 7):
				p.append(box(0.78, 0.075, 0.14, KM, 0, k * 0.2 - 0.012, 0.21))
			for k in 7:
				p.append(box(0.6, 0.08, 0.01, G, 0, 0.1 + k * 0.2, -0.375)) # back windows (corridor side)
			p.append(box(0.3, 0.14, 0.02, G, -0.1, 0.07, 0.14))
			return p
		"C1":
			return [box(0.68, 0.3, 0.5, SH, 0, 0.15, -0.04, 0.5), box(0.72, 0.03, 0.54, SL, 0, 0.315, -0.04, 0.3), box(0.52, 0.15, 0.02, G, 0, 0.09, 0.215),
				box(0.64, 0.03, 0.14, Pal.BENI, 0, 0.205, 0.28, 0.95), box(0.46, 0.09, 0.02, KM, 0, 0.27, 0.215)]
		"C2":
			return flat([box(0.6, 0.46, 0.48, KM, 0, 0.23, -0.05, 0.5), gable(0.7, 0.15, 0.58, Pal.IBUSHI, 0, 0.46, -0.05, 1), box(0.46, 0.14, 0.02, G, 0, 0.085, 0.195),
				box(0.62, 0.03, 0.14, Pal.BENI, 0, 0.19, 0.26, 0.95), box(0.14, 0.09, 0.02, G, -0.13, 0.34, 0.195), box(0.14, 0.09, 0.02, G, 0.13, 0.34, 0.195)])
		"C3":
			var p := [box(0.7, 1.0, 0.62, KO, 0, 0.5, -0.06, 0.5), box(0.74, 0.04, 0.66, SL, 0, 1.02, -0.06, 0.3), box(0.52, 0.15, 0.02, G, 0, 0.09, 0.255),
				box(0.04, 0.48, 0.14, Pal.BENI, 0.37, 0.6, 0.18, 0.95), box(0.14, 0.08, 0.12, SH, -0.18, 1.08, -0.2), box(0.14, 0.08, 0.12, SH, 0.05, 1.08, -0.2)]
			for k in 4:
				p.append(box(0.62, 0.08, 0.01, G, 0, 0.3 + k * 0.2, 0.255))
				p.append(box(0.58, 0.08, 0.01, G, 0, 0.3 + k * 0.2, -0.375))
			return p
		"C4":
			var p := [box(0.86, 1.5, 0.84, KM, 0, 0.75, 0, 0.5), box(0.62, 0.16, 0.6, KO, 0, 1.58, -0.05), box(0.9, 0.04, 0.88, SL, 0, 1.5, 0, 0.3),
				box(0.68, 0.18, 0.025, G, 0, 0.11, 0.425), box(0.8, 0.035, 0.12, Pal.BENI, 0, 0.23, 0.47, 0.95),
				box(0.58, 0.22, 0.03, Pal.BENI, 0, 1.86, 0.15, 0.95), box(0.03, 0.2, 0.03, SU, -0.22, 1.7, 0.15), box(0.03, 0.2, 0.03, SU, 0.22, 1.7, 0.15)]
			for k in 6:
				p.append(box(0.76, 0.07, 0.01, G, 0, 0.38 + k * 0.19, 0.425))
				p.append(box(0.01, 0.07, 0.7, G, 0.435, 0.38 + k * 0.19, 0))
			return p
		"I1":
			return flat([box(0.76, 0.28, 0.64, SL, 0, 0.14, -0.04), saw_bay(0.76, 0.14, 0.213, 0, 0.28, -0.253, 1), saw_bay(0.76, 0.14, 0.213, 0, 0.28, -0.04, 1),
				saw_bay(0.76, 0.14, 0.213, 0, 0.28, 0.173, 1), box(0.26, 0.2, 0.02, KO, 0.16, 0.1, 0.285), box(0.1, 0.17, 0.02, SU, -0.18, 0.085, 0.285)])
		"I2":
			return flat([box(0.84, 0.42, 0.72, KO, 0, 0.21, -0.04), gable(0.9, 0.12, 0.78, Pal.ASAGI, 0, 0.42, -0.04, 1, KO), box(0.4, 0.3, 0.02, SL, 0, 0.15, 0.325),
				box(0.84, 0.06, 0.12, SL, 0, 0.03, 0.38)])
		"I3":
			return flat([box(0.66, 0.44, 0.62, SL, -0.1, 0.22, -0.02), saw_bay(0.66, 0.16, 0.207, -0.1, 0.44, -0.227, 1), saw_bay(0.66, 0.16, 0.207, -0.1, 0.44, -0.02, 1),
				saw_bay(0.66, 0.16, 0.207, -0.1, 0.44, 0.187, 1), box(0.3, 0.24, 0.02, KO, -0.05, 0.12, 0.295), chimney(0.06, 1.05, 0.33, -0.26), box(0.2, 0.22, 0.2, KO, 0.33, 0.11, 0.18)])
		"I4":
			return flat([box(0.42, 0.46, 0.4, KO, -0.2, 0.23, 0.18), box(0.46, 0.03, 0.44, SL, -0.2, 0.475, 0.18), cyl(0.17, 0.17, 0.42, 10, SH, 0.2, 0.21, 0.18), cyl(0.17, 0.17, 0.02, 10, SL, 0.2, 0.43, 0.18),
				cyl(0.13, 0.13, 0.5, 10, SH, -0.18, 0.25, -0.26), cyl(0.13, 0.13, 0.02, 10, SL, -0.18, 0.51, -0.26), box(0.5, 0.035, 0.035, SL, 0.05, 0.36, -0.06), box(0.035, 0.035, 0.42, SL, 0.05, 0.36, 0.05),
				chimney(0.055, 1.2, 0.32, -0.3), box(0.2, 0.04, 0.2, Pal.ASAGI, -0.2, 0.5, 0.18, 0.95)])
		"COAL":
			return flat([box(1.7, 0.06, 1.7, KO, 0, 0.03, 0), box(1.1, 0.5, 0.62, KO, 0.18, 0.25, 0.42), gable(1.14, 0.12, 0.66, Pal.ASAGI, 0.18, 0.5, 0.42, 1, KO),
				box(0.62, 0.92, 0.6, SL, -0.3, 0.46, -0.3), box(0.66, 0.04, 0.64, SU, -0.3, 0.94, -0.3), chimney(0.1, 1.9, 0.42, -0.55, 0, 7), chimney(0.1, 1.9, 0.42, -0.1, 0, 7),
				cone(0.36, 0.22, 7, SU, -0.48, 0.11, 0.5), box(0.06, 0.06, 0.7, SL, -0.05, 0.4, 0.15), box(0.08, 0.32, 0.08, SL, 0.42, 0.16, 0.25)])
		"HYDRO":
			return flat([box(0.98, 0.32, 0.2, KO, 0, 0.1, 0), box(0.98, 0.04, 0.26, SL, 0, 0.27, 0), box(0.16, 0.1, 0.22, SU, -0.25, 0.32, 0), box(0.16, 0.1, 0.22, SU, 0.0, 0.32, 0), box(0.16, 0.1, 0.22, SU, 0.25, 0.32, 0),
				box(0.9, 0.012, 0.3, SH, 0, -0.03, 0.26), box(0.28, 0.22, 0.26, SH, 0.33, 0.11, -0.3), gable(0.32, 0.08, 0.3, Pal.ASAGI, 0.33, 0.22, -0.3, 1)])
		"POLICE":
			return [box(0.6, 0.4, 0.46, SH, 0, 0.2, -0.06), box(0.62, 0.05, 0.48, SU, 0, 0.405, -0.06), box(0.62, 0.025, 0.48, SL, 0, 0.44, -0.06), box(0.3, 0.025, 0.12, SL, 0.05, 0.2, 0.22),
				box(0.16, 0.16, 0.02, G, 0.05, 0.085, 0.175), box(0.06, 0.05, 0.03, Pal.BENI, 0.05, 0.25, 0.185), box(0.14, 0.09, 0.02, G, -0.17, 0.3, 0.175), box(0.14, 0.09, 0.02, G, 0.17, 0.3, 0.175),
				box(0.24, 0.05, 0.12, SH, -0.22, 0.05, 0.36), box(0.24, 0.035, 0.12, SU, -0.22, 0.017, 0.36), box(0.12, 0.04, 0.1, G, -0.23, 0.095, 0.36)]
		"PARK":
			return [box(0.9, 0.012, 0.16, KM, 0, 0.006, 0.0), box(0.28, 0.03, 0.24, Pal.SUNA, 0.2, 0.015, 0.24), box(0.3, 0.035, 0.03, KO, 0.2, 0.018, 0.375), box(0.3, 0.035, 0.03, KO, 0.2, 0.018, 0.105),
				box(0.18, 0.04, 0.05, Pal.SABISHU, -0.22, 0.05, 0.2), cyl(0.02, 0.025, 0.18, 5, Pal.SABISHU, -0.25, 0.09, -0.24), blob(0.17, Pal.AOTA, -0.25, 0.3, -0.24),
				cyl(0.02, 0.025, 0.16, 5, Pal.SABISHU, 0.24, 0.08, -0.26), blob(0.14, Pal.mix(Pal.AOTA, Pal.WAKANAE, 0.4), 0.24, 0.26, -0.26)]
		"BRIDGE":
			return [box(1.0, 0.05, 0.035, KO, 0, 0.1, -0.43), box(1.0, 0.05, 0.035, KO, 0, 0.1, 0.43), box(1.0, 0.08, 0.06, KO, 0, 0.03, -0.46), box(1.0, 0.08, 0.06, KO, 0, 0.03, 0.46),
				box(0.06, 0.1, 0.9, KO, 0, -0.05, 0)]
	return []


static func car_z(x: float, z: float) -> Array: # parked nose-in, along z
	return [box(0.12, 0.062, 0.23, SH, x, 0.043, z, 0.97), box(0.108, 0.05, 0.11, G, x, 0.095, z - 0.012)]


static func car_x(x: float, z: float) -> Array: # parked along the road
	return [box(0.23, 0.062, 0.12, SH, x, 0.043, z, 0.97), box(0.11, 0.05, 0.108, G, x - 0.012, 0.095, z)]


static func nobori(x: float, z: float) -> Array:
	return [box(0.012, 0.22, 0.012, SU, x, 0.11, z), box(0.006, 0.13, 0.05, Pal.BENI, x, 0.15, z + 0.028, 0.95)]


## Lot props baked into the HIGH-tier models (cars take the instance colour; ブロック塀 + 植木; 自販機; 幟).
static func props(key: String) -> Array:
	match key:
		"R1":
			return flat([car_z(0.34, 0.24), box(0.08, 0.06, 0.05, SL, -0.33, 0.03, -0.05), box(0.05, 0.05, 0.05, Pal.SABISHU, -0.06, 0.025, 0.22), box(0.05, 0.05, 0.05, Pal.SABISHU, 0.04, 0.025, 0.22),
				box(0.42, 0.06, 0.025, Pal.HAIJIRO, -0.2, 0.03, 0.46), box(0.025, 0.06, 0.5, Pal.HAIJIRO, -0.46, 0.03, 0.2), blob(0.07, Pal.mix(Pal.AOTA, Pal.SUGIMORI, 0.35), -0.36, 0.09, 0.37)])
		"R2":
			return flat([car_z(0.34, 0.27), box(0.08, 0.06, 0.05, SL, -0.31, 0.03, -0.06), box(0.07, 0.05, 0.04, SL, 0.18, 0.3, 0.2),
				box(0.42, 0.06, 0.025, Pal.KONKURI, -0.2, 0.03, 0.46), box(0.025, 0.06, 0.5, Pal.KONKURI, -0.46, 0.03, 0.2), blob(0.06, Pal.mix(Pal.AOTA, Pal.SUGIMORI, 0.35), -0.4, 0.08, 0.3), blob(0.06, Pal.AOTA, -0.4, 0.08, 0.1)])
		"R3":
			return flat([car_x(-0.2, 0.41), car_x(0.16, 0.41)])
		"R4":
			return flat([car_x(-0.22, 0.42), car_x(0.14, 0.42), box(0.3, 0.04, 0.08, SL, 0.25, 0.02, 0.33)])
		"C1":
			return flat([car_x(-0.2, 0.43), car_x(0.1, 0.43), box(0.07, 0.13, 0.05, SH, 0.3, 0.065, 0.25, 0.95), nobori(-0.38, 0.3)])
		"C2":
			return flat([nobori(-0.34, 0.31), nobori(0.34, 0.31), box(0.07, 0.13, 0.05, SH, 0.22, 0.065, 0.3, 0.95)])
		"C3":
			return flat([car_x(-0.18, 0.41), car_x(0.14, 0.41)])
		"I1":
			return [box(0.1, 0.05, 0.1, Pal.SABISHU, -0.3, 0.025, 0.4), box(0.1, 0.05, 0.1, Pal.SABISHU, -0.3, 0.075, 0.4), box(0.1, 0.05, 0.1, Pal.SABISHU, -0.18, 0.025, 0.41)]
	return []


static func cedar() -> Array:
	return [cyl(0.028, 0.038, 0.2, 5, Pal.SABISHU, 0, 0.1, 0), cone(0.2, 0.4, 7, Pal.SUGIMORI, 0, 0.36, 0, 0.97), cone(0.15, 0.3, 7, Pal.SUGIMORI, 0, 0.56, 0, 0.97)]


static func broad() -> Array:
	return [cyl(0.028, 0.038, 0.22, 5, Pal.SABISHU, 0, 0.11, 0), blob(0.21, Pal.AOTA, 0, 0.38, 0, 0.85, 0.97), blob(0.13, Pal.AOTA, 0.1, 0.5, 0.05, 0.85, 0.97)]


static func car() -> Array:
	return [box(0.26, 0.07, 0.13, SH, 0, 0.055, 0, 0.97), box(0.14, 0.06, 0.12, G, -0.02, 0.115, 0), box(0.27, 0.025, 0.14, SU, 0, 0.0125, 0)]


static func peg() -> Array: # survey stake, head in the zone colour
	return [box(0.035, 0.12, 0.035, SH, 0, 0.06, 0), box(0.05, 0.03, 0.05, Pal.BENI, 0, 0.125, 0, 0.97)]


static func pole() -> Array: # 電柱
	return [cyl(0.02, 0.026, 0.62, 5, Pal.KAWARA, 0, 0.31, 0), box(0.026, 0.026, 0.2, Pal.SUMI, 0, 0.56, 0), box(0.05, 0.06, 0.05, Pal.SLATE, 0, 0.46, 0.03)]


static func scaffold() -> Array:
	var t := 0.03
	var s := 0.8
	var h := 0.62
	var p := []
	for x in [-s / 2.0, s / 2.0]:
		for z in [-s / 2.0, s / 2.0]:
			p.append(box(t, h, t, Pal.SCAFFOLD, x, h / 2.0, z))
	for y in [0.2, 0.41, h]:
		for z in [-s / 2.0, s / 2.0]:
			p.append(box(s + t, t, t, Pal.SCAFFOLD, 0, y, z))
		for x in [-s / 2.0, s / 2.0]:
			p.append(box(t, t, s + t, Pal.SCAFFOLD, x, y, 0))
	return p


static func ghost_edge() -> Array:
	return [box(1.0, 0.05, 0.1, SU, 0, 0, -0.45), box(1.0, 0.05, 0.1, SU, 0, 0, 0.45), box(0.1, 0.05, 1.0, SU, -0.45, 0, 0), box(0.1, 0.05, 1.0, SU, 0.45, 0, 0)]
