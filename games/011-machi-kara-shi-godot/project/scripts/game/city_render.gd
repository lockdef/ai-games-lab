class_name CityRender
extends Node3D
## Procedural diorama of 「町から市へ」: a Japanese river-mouth town photographed as a miniature (Honjo Naoki,
## small planet): painted flat materials, contact shadows, roofs with tile rows, a patchwork of paddies to the haze.
## Port of city-render.js (three.js build, visual2) to Godot: MultiMesh per archetype, one board mesh, a terrain mesh.

const W := MachiSim.W
const H := MachiSim.H
const N := MachiSim.N
const MODEL_KEYS: Array[String] = ["R1", "R2", "R3", "R4", "C1", "C2", "C3", "C4", "I1", "I2", "I3", "I4", "COAL", "HYDRO", "POLICE", "PARK", "BRIDGE"]
const TALL: Array[String] = ["R3", "R4", "C3", "C4"]
## glass facade per model for the unpowered flicker: [front z, centre y, width, height]
const FACADE := {"R1": [0.178, 0.15, 0.2, 0.1], "R2": [0.168, 0.33, 0.4, 0.1], "R3": [0.142, 0.36, 0.62, 0.5], "R4": [0.142, 0.7, 0.68, 1.3],
	"C1": [0.228, 0.09, 0.52, 0.15], "C2": [0.208, 0.34, 0.4, 0.1], "C3": [0.264, 0.6, 0.62, 0.7], "C4": [0.434, 0.85, 0.76, 1.0]}
const LIGHT_H := {"R1": 0.5, "R2": 0.7, "R3": 0.95, "R4": 1.65, "C1": 0.55, "C2": 0.75, "C3": 1.3, "C4": 2.1, "I1": 0.6, "I2": 0.7, "I3": 1.3, "I4": 1.4}

var low := false
var time := 0.0
var overlay := "none"
var overlay_dirty := true
var anims := {}
var g: MachiSim
var world_seed := -1
var world_game := 0
var world := {"seed": 1, "river_x": 0.0, "road_z": 0.0}
var far_trees: Array = []
var hamlets: Array = []
var far_dirty := true
var rand := MachiSim.Rng.new(11)
var last_dt := 0.0

var model_mat: ShaderMaterial
var board_mat: ShaderMaterial
var terrain_mat: ShaderMaterial
var water_mat: ShaderMaterial
var lit_materials: Array[ShaderMaterial] = []
var flat_materials: Array[ShaderMaterial] = []

var terrain: MeshInstance3D
var water: MeshInstance3D
var board: MeshInstance3D
var arch := {}
var shadow_mm: MultiMeshInstance3D
var peg_mm: MultiMeshInstance3D
var tree_near := {}
var tree_far := {}
var scaffold_mm: MultiMeshInstance3D
var window_mm: MultiMeshInstance3D
var lightning_mm: MultiMeshInstance3D
var smoke_mm: MultiMeshInstance3D
var car_mm: MultiMeshInstance3D
var pole_mm: MultiMeshInstance3D
var wires: MeshInstance3D
var overlay_mi: MeshInstance3D
var overlay_img: Image
var overlay_tex: ImageTexture
var ghost_mm: MultiMeshInstance3D
var ghost_edge_mm: MultiMeshInstance3D

var window_items: Array = []
var lightning_items: Array = []
var smoke_sources: Array = []
var smoke_puffs: Array = []
var cars: Array = []
var road_tiles := PackedInt32Array()
var road_set := {}


static func hash01(x: int, y: int, s: int = 0) -> float:
	var h := (x * 374761393 + y * 668265263 + s * 2246822519) & 0xFFFFFFFF
	h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
	return float((h ^ (h >> 16)) & 0xFFFFFFFF) / 4294967296.0


static func smooth(a: float, b: float, v: float) -> float:
	var t := clampf((v - a) / (b - a), 0.0, 1.0)
	return t * t * (3.0 - 2.0 * t)


static func coast_z(x: float, seed_value: float) -> float:
	return 9.0 + sin((x + 11.5) * 0.45 + seed_value) * 0.8


static func tile_x(x: float) -> float:
	return x - W / 2.0 + 0.5


static func tile_z(y: float) -> float:
	return y - H / 2.0 + 0.5


static func tile_pos(x: float, y: float, h: float = 0.0) -> Vector3:
	return Vector3(tile_x(x), h, tile_z(y))


static func is_road_at(game: MachiSim, x: int, y: int) -> bool:
	return MachiSim.in_b(x, y) and game.t[MachiSim.idx(x, y)] == MachiSim.T_ROAD


static func tree_tint(which: String, c: float) -> Color:
	if which == "cedar":
		return Pal.SUGIMORI if c < 0.5 else Pal.mix(Pal.SUGIMORI, Pal.AOTA, 0.3)
	return Pal.AOTA if c < 0.55 else Pal.mix(Pal.AOTA, Pal.WAKANAE, 0.35)


static func field_color(c: float, n: float, m: float) -> Color:
	if c > 0.68:
		return Pal.MUGI if n < 0.4 else (Pal.KARITA if n < 0.75 else Pal.HATAKE)
	if n < 0.05:
		return Pal.HATAKE
	return Pal.mix(Pal.TANBO, Pal.SANAE, m * 0.6)


static func value_noise(x: float, y: float, s: int) -> float:
	var ix := floori(x)
	var iy := floori(y)
	var fx := x - ix
	var fy := y - iy
	fx = fx * fx * (3.0 - 2.0 * fx)
	fy = fy * fy * (3.0 - 2.0 * fy)
	var a := hash01(ix, iy, s)
	var b := hash01(ix + 1, iy, s)
	var c := hash01(ix, iy + 1, s)
	var d := hash01(ix + 1, iy + 1, s)
	return (a + (b - a) * fx) * (1.0 - fy) + (c + (d - c) * fx) * fy


static func xf(x: float, y: float, z: float, sx := 1.0, sy := 1.0, sz := 1.0, ry := 0.0) -> Transform3D:
	return Transform3D(Basis(Vector3.UP, ry) * Basis.from_scale(Vector3(sx, sy, sz)), Vector3(x, y, z))


static func lin3(c: Color) -> Vector3:
	var l := c.srgb_to_linear()
	return Vector3(l.r, l.g, l.b)


# ---- materials -----------------------------------------------------------------------------------------------
func _lit(path: String) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load(path)
	lit_materials.append(m)
	return m


## Unshaded instanced colour (INSTANCE_CUSTOM), optional texture and opacity; variants differ in render state.
func _flat(transparent: bool, no_depth := false, tex: Texture2D = null, opacity := 1.0, priority := 0, fog := true) -> ShaderMaterial:
	var rm := "unshaded, cull_disabled, shadows_disabled"
	if transparent:
		rm += ", blend_mix, depth_draw_never"
	if no_depth:
		rm += ", depth_test_disabled"
	var code := "shader_type spatial;\nrender_mode %s;\n#include \"res://shaders/common.gdshaderinc\"\n" % rm
	code += "uniform sampler2D tex : filter_linear_mipmap;\nuniform float opacity = 1.0;\nuniform bool use_tex = false;\nuniform bool fog_on = true;\n"
	code += "varying vec4 v_c;\nvoid vertex() { v_c = INSTANCE_CUSTOM; }\nvoid fragment() {\n\tvec4 t = use_tex ? texture(tex, UV) : vec4(1.0);\n\tALBEDO = lin_to_srgb(v_c.rgb * srgb_to_lin(t.rgb));\n"
	if transparent:
		code += "\tALPHA = t.a * opacity * v_c.a;\n"
	code += "\tif (fog_on) FOG = fog_of(VERTEX);\n}\n"
	var sh := Shader.new()
	sh.code = code
	var m := ShaderMaterial.new()
	m.shader = sh
	m.set_shader_parameter("use_tex", tex != null)
	if tex:
		m.set_shader_parameter("tex", tex)
	m.set_shader_parameter("opacity", opacity)
	m.set_shader_parameter("fog_on", fog)
	m.render_priority = priority
	flat_materials.append(m)
	return m


func set_light_params(sky: Color, ground: Color, k: float, fog_col: Color, fog_near: float, fog_far: float) -> void:
	for m in lit_materials:
		m.set_shader_parameter("sun_color", lin3(Color("#ffe3bd")))
		m.set_shader_parameter("sun_k", 3.7 / PI)
	for m in lit_materials + flat_materials:
		m.set_shader_parameter("hemi_sky", lin3(sky))
		m.set_shader_parameter("hemi_ground", lin3(ground))
		m.set_shader_parameter("hemi_k", k)
		m.set_shader_parameter("fog_color", lin3(fog_col))
		m.set_shader_parameter("fog_near", fog_near)
		m.set_shader_parameter("fog_far", fog_far)


func set_fog_range(fog_near: float, fog_far: float) -> void:
	for m in lit_materials + flat_materials:
		m.set_shader_parameter("fog_near", fog_near)
		m.set_shader_parameter("fog_far", fog_far)


func _mm(mesh: Mesh, mat: Material, cap: int, shadow: bool) -> MultiMeshInstance3D:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	# Compatibility multiplies the vertex COLOR by the instance colour, so every instance carries white
	mm.use_colors = true
	mm.use_custom_data = true
	mm.mesh = mesh
	mm.instance_count = cap
	for i in cap:
		mm.set_instance_color(i, Color.WHITE)
	mm.visible_instance_count = 0
	var mi := MultiMeshInstance3D.new()
	mi.multimesh = mm
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mi.custom_aabb = AABB(Vector3(-130, -2, -130), Vector3(260, 30, 260))
	add_child(mi)
	return mi


static func _tex_from_image(img: Image) -> ImageTexture:
	img.generate_mipmaps()
	return ImageTexture.create_from_image(img)


static func soft_shadow_texture() -> ImageTexture:
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for y in 64:
		for x in 64:
			var d := Vector2(x + 0.5 - 32.0, y + 0.5 - 32.0).length()
			var t := clampf((d - 4.0) / 27.0, 0.0, 1.0)
			var a := lerpf(0.55, 0.3, t / 0.55) if t < 0.55 else lerpf(0.3, 0.0, (t - 0.55) / 0.45)
			img.set_pixel(x, y, Color(0, 0, 0, a))
	return _tex_from_image(img)


static func puff_texture() -> ImageTexture:
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for y in 64:
		for x in 64:
			var d := Vector2(x + 0.5 - 32.0, y + 0.5 - 32.0).length()
			var t := clampf((d - 3.0) / 27.0, 0.0, 1.0)
			var a := lerpf(0.9, 0.45, t / 0.6) if t < 0.6 else lerpf(0.45, 0.0, (t - 0.6) / 0.4)
			img.set_pixel(x, y, Color(1, 1, 1, a))
	return _tex_from_image(img)


static func lightning_texture() -> ImageTexture:
	var svg := '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="28" fill="#ebe4d4" stroke="#26231f" stroke-width="4"/><path d="M36 9L19 35H30L26 56L45 27H34Z" fill="#e3c35a" stroke="#26231f" stroke-width="3" stroke-linejoin="round"/></svg>'
	var img := Image.new()
	img.load_svg_from_string(svg, 2.0)
	return _tex_from_image(img)


static func _quad_mesh(w: float, d: float) -> ArrayMesh:
	var hw := w / 2.0
	var hd := d / 2.0
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = PackedVector3Array([Vector3(-hw, 0, -hd), Vector3(hw, 0, -hd), Vector3(hw, 0, hd), Vector3(-hw, 0, -hd), Vector3(hw, 0, hd), Vector3(-hw, 0, hd)])
	arr[Mesh.ARRAY_NORMAL] = PackedVector3Array([Vector3.UP, Vector3.UP, Vector3.UP, Vector3.UP, Vector3.UP, Vector3.UP])
	arr[Mesh.ARRAY_TEX_UV] = PackedVector2Array([Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 0), Vector2(1, 1), Vector2(0, 1)])
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	return m


static func _billboard_mesh(s: float) -> ArrayMesh:
	var h := s / 2.0
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = PackedVector3Array([Vector3(-h, h, 0), Vector3(h, h, 0), Vector3(h, -h, 0), Vector3(-h, h, 0), Vector3(h, -h, 0), Vector3(-h, -h, 0)])
	arr[Mesh.ARRAY_NORMAL] = PackedVector3Array([Vector3.BACK, Vector3.BACK, Vector3.BACK, Vector3.BACK, Vector3.BACK, Vector3.BACK])
	arr[Mesh.ARRAY_TEX_UV] = PackedVector2Array([Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 0), Vector2(1, 1), Vector2(0, 1)])
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	return m


# ---- setup -----------------------------------------------------------------------------------------------------
func setup() -> void:
	model_mat = _lit("res://shaders/model.gdshader")
	var kabe := PackedVector3Array()
	for c in Pal.KABE:
		kabe.append(lin3(c))
	var okujo := PackedVector3Array()
	for c in Pal.OKUJO:
		okujo.append(lin3(c))
	model_mat.set_shader_parameter("kabe", kabe)
	model_mat.set_shader_parameter("okujo", okujo)
	board_mat = _lit("res://shaders/board.gdshader")
	terrain_mat = _lit("res://shaders/terrain.gdshader")
	var tc := {"c_aota": Pal.AOTA, "c_sugi": Pal.SUGIMORI, "c_kawa": Pal.KAWA, "c_umi": Pal.UMI, "c_oki": Pal.OKI, "c_suna": Pal.SUNA,
		"c_aze": Pal.AZE, "c_hatake": Pal.HATAKE, "c_namari": Pal.NAMARI, "c_line": Pal.WHITE_LINE, "c_sumi": Pal.SUMI, "c_tanbo": Pal.TANBO,
		"c_sanae": Pal.SANAE, "c_mugi": Pal.MUGI, "c_karita": Pal.KARITA, "c_asase": Pal.ASASE}
	for k in tc:
		terrain_mat.set_shader_parameter(k, lin3(tc[k]))
	water_mat = ShaderMaterial.new()
	water_mat.shader = load("res://shaders/water.gdshader")
	water_mat.set_shader_parameter("u_foam", lin3(Pal.WHITE_LINE))
	water_mat.render_priority = 1

	terrain = MeshInstance3D.new()
	terrain.material_override = terrain_mat
	terrain.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF # three.js meshes cast no shadow unless asked
	terrain.custom_aabb = AABB(Vector3(-120, -2, -120), Vector3(240, 20, 240))
	add_child(terrain)
	water = MeshInstance3D.new()
	water.material_override = water_mat
	water.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	water.custom_aabb = AABB(Vector3(-120, -2, -120), Vector3(240, 4, 240))
	add_child(water)
	board = MeshInstance3D.new()
	board.material_override = board_mat
	board.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(board)

	for k in MODEL_KEYS:
		var base_mesh := Geo.build(Geo.model(k))
		var pr := Geo.props(k)
		var detail := Geo.build(Geo.model(k) + pr) if not pr.is_empty() else base_mesh
		var cap := 100 if k == "COAL" else N + 64
		arch[k] = {"mi": _mm(detail, model_mat, cap, true), "items": [], "base": base_mesh, "detail": detail}
	var shadow_mat := _flat(true, false, soft_shadow_texture(), 0.5, 0)
	shadow_mm = _mm(_quad_mesh(1, 1), shadow_mat, N + 1700, false)
	peg_mm = _mm(Geo.build(Geo.peg()), model_mat, N * 4, false)
	var cedar := Geo.build(Geo.cedar())
	var broad := Geo.build(Geo.broad())
	tree_near = {"cedar": _mm(cedar, model_mat, 1400, true), "broad": _mm(broad, model_mat, 1400, true)}
	tree_far = {"cedar": _mm(cedar, model_mat, 1400, false), "broad": _mm(broad, model_mat, 1400, false)}
	scaffold_mm = _mm(Geo.build(Geo.scaffold()), model_mat, 220, false)
	var wbox := Geo.build([Geo.box(1, 1, 0.012, Color.WHITE)])
	window_mm = _mm(wbox, _flat(false), N, false)
	lightning_mm = _mm(_billboard_mesh(0.42), _flat(true, true, lightning_texture(), 1.0, 7, false), N, false)
	# 0.35 in three.js (linear-light blend); 0.5 gives the same read on Godot's sRGB-encoded buffer
	smoke_mm = _mm(_billboard_mesh(0.5), _flat(true, false, puff_texture(), 0.5, 3), 120, false)
	car_mm = _mm(Geo.build(Geo.car()), model_mat, 64, true)
	pole_mm = _mm(Geo.build(Geo.pole()), model_mat, N, false)
	wires = MeshInstance3D.new()
	var wm := ShaderMaterial.new()
	var wsh := Shader.new()
	wsh.code = "shader_type spatial;\nrender_mode unshaded, blend_mix, depth_draw_never, shadows_disabled;\n#include \"res://shaders/common.gdshaderinc\"\nuniform vec3 col;\nvoid fragment() {\n\tALBEDO = lin_to_srgb(col);\n\tALPHA = 0.8;\n\tFOG = fog_of(VERTEX);\n}\n"
	wm.shader = wsh
	wm.render_priority = 3 # the wires stay on top of the map overlay (priority 2), as in three.js
	wm.set_shader_parameter("col", lin3(Pal.SUMI))
	flat_materials.append(wm)
	wires.material_override = wm
	wires.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(wires)

	overlay_img = Image.create(W, H, false, Image.FORMAT_RGBA8)
	overlay_tex = ImageTexture.create_from_image(overlay_img)
	overlay_mi = MeshInstance3D.new()
	var om := _quad_mesh(W, H)
	overlay_mi.mesh = om
	var omat := ShaderMaterial.new()
	var osh := Shader.new()
	osh.code = "shader_type spatial;\nrender_mode unshaded, blend_mix, depth_draw_never, cull_disabled, shadows_disabled;\n#include \"res://shaders/common.gdshaderinc\"\nuniform sampler2D tex : filter_nearest;\nvoid fragment() {\n\tvec4 t = texture(tex, UV);\n\tALBEDO = t.rgb;\n\tALPHA = t.a * 0.86;\n\tFOG = fog_of(VERTEX);\n}\n"
	omat.shader = osh
	omat.set_shader_parameter("tex", overlay_tex)
	omat.render_priority = 2
	flat_materials.append(omat)
	overlay_mi.material_override = omat
	overlay_mi.position.y = 0.03
	overlay_mi.visible = false
	overlay_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(overlay_mi)

	ghost_mm = _mm(_quad_mesh(0.94, 0.94), _flat(true, false, null, 0.82, 5), N, false)
	var edge_mat := _flat(true, false, null, 1.0, 6)
	ghost_edge_mm = _mm(Geo.build(Geo.ghost_edge()), edge_mat, N, false)


# ---- terrain -------------------------------------------------------------------------------------------------
func terrain_height(x: float, z: float) -> float:
	var sd: float = world.seed
	var cz := coast_z(x, sd)
	if z > cz + 0.3:
		return -0.07
	if absf(x) < 12.4 and absf(z) < 12.4:
		return -0.09
	if z > cz - 0.5:
		return -0.035
	var out := smooth(12.4, 17.0, maxf(absf(x), absf(z)))
	var u := (-x - z) / sqrt(2.0)
	var n := 0.55 * sin(x * 0.29 + z * 0.13 + sd) + 0.35 * sin(x * 0.61 - z * 0.47) + 0.2 * sin(z * 0.9 + x * 0.2)
	var h := (smooth(13.0, 34.0, u) * 5.4 + smooth(-13.0, -40.0, z) * 2.6 + smooth(14.0, 40.0, -x) * 1.2) * (1.0 + 0.35 * n) * out
	if z < -11.9:
		var dr := absf(x - river_x_at(z))
		if dr < 1.4:
			h = minf(h, -0.04 + dr * 0.25)
	if x < -11.9 and absf(z - world.road_z) < 1.2:
		h = minf(h, -0.02 + maxf(0.0, absf(z - world.road_z) - 0.45) * 0.6)
	return maxf(-0.04, h - 0.02)


func river_x_at(z: float) -> float:
	var k := clampf((-12.0 - z) / 6.0, 0.0, 1.0)
	return world.river_x + sin((z + 12.0) * 0.23) * 1.6 * k


func _build_terrain_mesh() -> void:
	var seg := 80 if low else 120
	var size := 220.0
	var n1 := seg + 1
	var pos := PackedVector3Array()
	pos.resize(n1 * n1)
	for iy in n1:
		for ix in n1:
			var x := -size / 2.0 + size * ix / seg
			var z := -size / 2.0 + size * iy / seg
			pos[iy * n1 + ix] = Vector3(x, terrain_height(x, z), z)
	var idx := PackedInt32Array()
	var nor := PackedVector3Array()
	nor.resize(pos.size())
	nor.fill(Vector3.ZERO)
	for iy in seg:
		for ix in seg:
			var a := ix + n1 * iy
			var b := ix + n1 * (iy + 1)
			var c := (ix + 1) + n1 * (iy + 1)
			var d := (ix + 1) + n1 * iy
			# three.js faces (a, b, d), (b, c, d) counter-clockwise; Godot wants clockwise
			idx.append_array([a, d, b, b, d, c])
			var n0 := (pos[b] - pos[a]).cross(pos[d] - pos[a])
			var n2 := (pos[c] - pos[b]).cross(pos[d] - pos[b])
			nor[a] += n0
			nor[b] += n0 + n2
			nor[d] += n0 + n2
			nor[c] += n2
	for i in nor.size():
		nor[i] = nor[i].normalized()
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = pos
	arr[Mesh.ARRAY_NORMAL] = nor
	arr[Mesh.ARRAY_INDEX] = idx
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	terrain.mesh = m


func set_world(game: MachiSim) -> void:
	if world_seed == game.seed and world_game == game.get_instance_id():
		return
	world_seed = game.seed
	world_game = game.get_instance_id()
	var rx := W / 2
	for x in W:
		if game.base[MachiSim.idx(x, 0)] == MachiSim.B_RIVER:
			rx = x
			break
	@warning_ignore("integer_division")
	world = {"seed": float(game.seed), "river_x": tile_x(rx), "road_z": tile_z(game.edge_road / W)}
	terrain_mat.set_shader_parameter("u_seed", float(game.seed))
	terrain_mat.set_shader_parameter("u_river_x", world.river_x)
	terrain_mat.set_shader_parameter("u_road_z", world.road_z)
	var coast := PackedFloat32Array()
	for x in W:
		var z := 99.0
		for y in H:
			if game.base[MachiSim.idx(x, y)] == MachiSim.B_SEA:
				z = y - H / 2.0
				break
		coast.append(z)
	terrain_mat.set_shader_parameter("u_coast", coast)
	_build_terrain_mesh()
	# Trees on the hills; a few lone trees and shrine groves (鎮守の森) in the paddies.
	var r := MachiSim.Rng.new((game.seed * 977 + 5) & 0xFFFFFFFF)
	far_trees = []
	var k := 0
	while k < 9000 and far_trees.size() < 1400:
		k += 1
		var x := -70.0 + r.next() * 110.0
		var z := -75.0 + r.next() * 95.0
		if absf(x) < 12.8 and absf(z) < 12.8:
			continue
		if z > coast_z(x, world.seed) - 0.7:
			continue
		if z < -11.9 and absf(x - river_x_at(z)) < 0.8:
			continue
		if x < -11.9 and absf(z - world.road_z) < 0.7:
			continue
		var h := terrain_height(x, z)
		var grove := sin(x * 0.7 + world.seed) * sin(z * 0.53) > 0.93
		var ok := (r.next() < 0.92) if h > 0.25 else ((r.next() < 0.8) if grove else (r.next() < 0.012))
		if not ok:
			continue
		var s := (1.1 if h > 0.25 else 0.9) + r.next() * 0.7
		var is_cedar := (r.next() < 0.62) if h > 0.25 else (r.next() < 0.35)
		far_trees.append({"x": x, "y": h - 0.02, "z": z, "s": s, "cedar": is_cedar, "c": r.next()})
	# 集落: farm hamlets behind a row of 屋敷林 on the plain outside the board
	hamlets = []
	var hr := MachiSim.Rng.new((game.seed * 613 + 9) & 0xFFFFFFFF)
	for kk in 600:
		if hamlets.size() >= 8:
			break
		var cx := -34.0 + hr.next() * 70.0
		var cz := -36.0 + hr.next() * 42.0
		var near_other := false
		for hm in hamlets:
			if Vector2(hm.cx - cx, hm.cz - cz).length() < 7.0:
				near_other = true
				break
		if maxf(absf(cx), absf(cz)) < 15.5 or cz > coast_z(cx, world.seed) - 2.5 or terrain_height(cx, cz) > 0.15 or (cz < -11.9 and absf(cx - river_x_at(cz)) < 3.4) or (cx < -11.9 and absf(cz - world.road_z) < 2.4) or near_other:
			continue
		var r2 := MachiSim.Rng.new((game.seed * 31 + kk * 7 + 1) & 0xFFFFFFFF)
		var S := [[-0.95, -0.5], [0, -0.5], [0.95, -0.5], [-0.95, 0.5], [0, 0.5], [0.95, 0.5], [-1.9, 0], [1.9, 0]]
		for i in range(7, 0, -1):
			var j := floori(r2.next() * (i + 1))
			var tmp = S[i]
			S[i] = S[j]
			S[j] = tmp
		var houses := []
		var nh := 4 + floori(r2.next() * 4)
		for i in nh:
			houses.append({"x": cx + S[i][0], "z": cz + S[i][1], "ry": floori(r2.next() * 4) * PI / 2.0, "key": "R1" if r2.next() < 0.7 else "R2", "c": r2.next()})
		var trees := []
		for t in 5:
			trees.append({"x": cx - 1.8 + t * 0.9 + (r2.next() - 0.5) * 0.3, "z": cz - 1.3, "w": "cedar" if r2.next() < 0.6 else "broad", "s": 0.9 + r2.next() * 0.3, "c": r2.next()})
		hamlets.append({"cx": cx, "cz": cz, "houses": houses, "trees": trees})
	var ham := PackedVector2Array()
	for i in 8:
		ham.append(Vector2(hamlets[i].cx, hamlets[i].cz) if i < hamlets.size() else Vector2(999, 999))
	terrain_mat.set_shader_parameter("u_ham", ham)
	_build_water(game)
	water_mat.set_shader_parameter("u_seed", float(game.seed))
	far_dirty = true


# ---- water -----------------------------------------------------------------------------------------------------
var _wp := PackedVector3Array()
var _wu := PackedVector2Array()


func _wquad(x0: float, z0: float, x1: float, z1: float, y: float, k: float) -> void:
	_wp.append_array([Vector3(x0, y, z0), Vector3(x1, y, z0), Vector3(x1, y, z1), Vector3(x0, y, z0), Vector3(x1, y, z1), Vector3(x0, y, z1)])
	for i in 6:
		_wu.append(Vector2(k, 0))


func _build_water(game: MachiSim) -> void:
	_wp = PackedVector3Array()
	_wu = PackedVector2Array()
	for y in H:
		for x in W:
			var b := game.base[MachiSim.idx(x, y)]
			if b != MachiSim.B_RIVER and b != MachiSim.B_SEA:
				continue
			var cx := tile_x(x)
			var cz := tile_z(y)
			_wquad(cx - 0.5, cz - 0.5, cx + 0.5, cz + 0.5, -0.05, 0.0 if b == MachiSim.B_RIVER else 1.0)
	# the sea beyond the board and the river upstream share the same surface shader
	_wquad(-110, -12, -12, 110, -0.055, 1.0)
	_wquad(12, -12, 110, 110, -0.055, 1.0)
	_wquad(-12, 12, 12, 110, -0.055, 1.0)
	var z := -12.0
	while z > -80.0:
		var a := river_x_at(z)
		var b2 := river_x_at(z - 1.0)
		_wp.append_array([Vector3(a - 0.5, -0.03, z), Vector3(a + 0.5, -0.03, z), Vector3(b2 - 0.5, -0.03, z - 1), Vector3(a + 0.5, -0.03, z), Vector3(b2 + 0.5, -0.03, z - 1), Vector3(b2 - 0.5, -0.03, z - 1)])
		for i in 6:
			_wu.append(Vector2(0, 0))
		z -= 1.0
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = _wp
	arr[Mesh.ARRAY_TEX_UV] = _wu
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	water.mesh = m


# ---- board tiles ---------------------------------------------------------------------------------------------
static func plot_of(x: int, y: int) -> Vector2i:
	var py := y >> 1
	return Vector2i(floori(float(x + (py & 1) * 2) / 3.0), py)


func tile_base_color(game: MachiSim, x: int, y: int) -> Color:
	var i := MachiSim.idx(x, y)
	var t := game.t[i]
	var b := game.base[i]
	var h := hash01(x, y, 2)
	if t == MachiSim.T_ROAD:
		return Pal.KAWA if b == MachiSim.B_RIVER else Pal.NAMARI
	# a built lot shows its ground (garden gravel, shop paving, factory yard) washed with the zone colour; a zoned empty lot
	# is graded earth (造成地) washed 55% with the zone colour and roped in a darker zone colour
	if t == MachiSim.T_RES:
		return Pal.mix(Pal.JARI, Pal.ZONE_RES, 0.2) if game.lvl[i] else Pal.mix(Pal.SARACHI, Pal.ZONE_RES, 0.55)
	if t == MachiSim.T_COM:
		return Pal.mix(Pal.KONKURI, Pal.ZONE_COM, 0.18) if game.lvl[i] else Pal.mix(Pal.SARACHI, Pal.ZONE_COM, 0.55)
	if t == MachiSim.T_IND:
		return Pal.mix(Pal.KOJO, Pal.ZONE_IND, 0.18) if game.lvl[i] else Pal.mix(Pal.SARACHI, Pal.ZONE_IND, 0.55)
	if t == MachiSim.T_COAL or t == MachiSim.T_POLICE:
		return Pal.KONKURI
	if t == MachiSim.T_HYDRO or b == MachiSim.B_RIVER:
		return Pal.KAWA
	if t == MachiSim.T_PARK:
		return Pal.AOTA
	if b == MachiSim.B_SEA:
		return Pal.UMI
	if b == MachiSim.B_FOREST:
		return Pal.mix(Pal.SUGIMORI, Pal.AOTA, 0.3 + h * 0.2)
	# undeveloped land is farmland in plots of 3x2 tiles, rows offset like real paddies
	var p := plot_of(x, y)
	return field_color(value_noise(p.x * 0.45, p.y * 0.45, 21 + (game.seed % 97)), hash01(p.x, p.y, 5), hash01(p.x, p.y, 6))


var _bp := PackedVector3Array()
var _bn := PackedVector3Array()
var _bc := PackedColorArray()


## a quad facing up (clockwise from above for Godot)
func _bquad(x0: float, z0: float, x1: float, z1: float, y: float, c: Color) -> void:
	_bp.append_array([Vector3(x0, y, z0), Vector3(x1, y, z0), Vector3(x1, y, z1), Vector3(x0, y, z0), Vector3(x1, y, z1), Vector3(x0, y, z1)])
	for k in 6:
		_bn.append(Vector3.UP)
		_bc.append(c)


## a vertical wall with a given normal (three.js order [a0, b1, b0], [a0, a1, b1] reversed for Godot)
func _bwall(xa: float, za: float, xb: float, zb: float, y0: float, y1: float, c: Color, nx: float, nz: float) -> void:
	_bp.append_array([Vector3(xa, y0, za), Vector3(xb, y0, zb), Vector3(xb, y1, zb), Vector3(xa, y0, za), Vector3(xb, y1, zb), Vector3(xa, y1, za)])
	var n := Vector3(nx, 0, nz)
	for k in 6:
		_bn.append(n)
		_bc.append(c)


func rebuild_board(game: MachiSim) -> void:
	_bp = PackedVector3Array()
	_bn = PackedVector3Array()
	_bc = PackedColorArray()
	var WY := -0.06
	var LINE := Pal.WHITE_LINE
	for y in H:
		for x in W:
			var i := MachiSim.idx(x, y)
			var t := game.t[i]
			var b := game.base[i]
			var cx := tile_x(x)
			var cz := tile_z(y)
			var is_water := b == MachiSim.B_RIVER or b == MachiSim.B_SEA
			var top := WY if is_water else (0.012 if t == MachiSim.T_ROAD else 0.0)
			if b != MachiSim.B_SEA:
				_bquad(cx - 0.5, cz - 0.5, cx + 0.5, cz + 0.5, top, tile_base_color(game, x, y))
			if is_water: # stone revetment (護岸) where water meets land
				var bank := Pal.SLATE
				if MachiSim.in_b(x - 1, y) and not _is_water(game, x - 1, y):
					_bwall(cx - 0.5, cz + 0.5, cx - 0.5, cz - 0.5, WY, 0.0, bank, 1, 0)
				if MachiSim.in_b(x + 1, y) and not _is_water(game, x + 1, y):
					_bwall(cx + 0.5, cz - 0.5, cx + 0.5, cz + 0.5, WY, 0.0, bank, -1, 0)
				if MachiSim.in_b(x, y - 1) and not _is_water(game, x, y - 1):
					_bwall(cx - 0.5, cz - 0.5, cx + 0.5, cz - 0.5, WY, 0.0, bank, 0, 1)
				if MachiSim.in_b(x, y + 1) and not _is_water(game, x, y + 1):
					_bwall(cx + 0.5, cz + 0.5, cx - 0.5, cz + 0.5, WY, 0.0, bank, 0, -1)
			else: # perimeter skirt so the board edge never shows a gap to the fields
				var sk := tile_base_color(game, x, y)
				var lo := -0.12
				if x == 0:
					_bwall(cx - 0.5, cz + 0.5, cx - 0.5, cz - 0.5, lo, top, sk, -1, 0)
				if x == W - 1:
					_bwall(cx + 0.5, cz - 0.5, cx + 0.5, cz + 0.5, lo, top, sk, 1, 0)
				if y == 0:
					_bwall(cx + 0.5, cz - 0.5, cx - 0.5, cz - 0.5, lo, top, sk, 0, -1)
				if y == H - 1:
					_bwall(cx - 0.5, cz + 0.5, cx + 0.5, cz + 0.5, lo, top, sk, 0, 1)
			if not is_water and t == 0: # a sand strip where the board's land meets the sea
				var sy := 0.002
				if _is_sea(game, x, y + 1):
					_bquad(cx - 0.5, cz + 0.16, cx + 0.5, cz + 0.5, sy, Pal.SUNA)
				if _is_sea(game, x, y - 1):
					_bquad(cx - 0.5, cz - 0.5, cx + 0.5, cz - 0.16, sy, Pal.SUNA)
				if _is_sea(game, x - 1, y):
					_bquad(cx - 0.5, cz - 0.5, cx - 0.16, cz + 0.5, sy, Pal.SUNA)
				if _is_sea(game, x + 1, y):
					_bquad(cx + 0.16, cz - 0.5, cx + 0.5, cz + 0.5, sy, Pal.SUNA)
			if not is_water and t == 0 and b == MachiSim.B_LAND: # 畦: levees only between plots (3x2 tiles)
				var e := 0.04
				var ly := 0.003
				var p := plot_of(x, y)
				if _farm(game, x - 1, y) and plot_of(x - 1, y) != p:
					_bquad(cx - 0.5, cz - 0.5, cx - 0.5 + e, cz + 0.5, ly, Pal.AZE)
				if _farm(game, x, y - 1) and plot_of(x, y - 1) != p:
					_bquad(cx - 0.5, cz - 0.5, cx + 0.5, cz - 0.5 + e, ly, Pal.AZE)
				if _rim(game, x - 1, y):
					_bquad(cx - 0.5, cz - 0.5, cx - 0.5 + e, cz + 0.5, ly, Pal.AZE)
				if _rim(game, x + 1, y):
					_bquad(cx + 0.5 - e, cz - 0.5, cx + 0.5, cz + 0.5, ly, Pal.AZE)
				if _rim(game, x, y - 1):
					_bquad(cx - 0.5, cz - 0.5, cx + 0.5, cz - 0.5 + e, ly, Pal.AZE)
				if _rim(game, x, y + 1):
					_bquad(cx - 0.5, cz + 0.5 - e, cx + 0.5, cz + 0.5, ly, Pal.AZE)
			if t == MachiSim.T_ROAD:
				var ly := (0.07 if is_water else top) + 0.004
				if is_water:
					_bquad(cx - 0.5, cz - 0.45, cx + 0.5, cz + 0.45, 0.07, Pal.NAMARI)
				var e := 0.09
				var w2 := 0.035
				var n_w := is_road_at(game, x - 1, y) or (x == 0 and i == game.edge_road)
				var n_e := is_road_at(game, x + 1, y)
				var n_n := is_road_at(game, x, y - 1)
				var n_s := is_road_at(game, x, y + 1)
				if not n_n:
					_bquad(cx - 0.5 + (0.0 if n_w else e), cz - 0.5 + e, cx + 0.5 - (0.0 if n_e else e), cz - 0.5 + e + w2, ly, LINE)
				if not n_s:
					_bquad(cx - 0.5 + (0.0 if n_w else e), cz + 0.5 - e - w2, cx + 0.5 - (0.0 if n_e else e), cz + 0.5 - e, ly, LINE)
				if not n_w:
					_bquad(cx - 0.5 + e, cz - 0.5 + (0.0 if n_n else e), cx - 0.5 + e + w2, cz + 0.5 - (0.0 if n_s else e), ly, LINE)
				if not n_e:
					_bquad(cx + 0.5 - e - w2, cz - 0.5 + (0.0 if n_n else e), cx + 0.5 - e, cz + 0.5 - (0.0 if n_s else e), ly, LINE)
				if n_w and n_e and not n_n and not n_s:
					_bquad(cx - 0.34, cz - 0.012, cx - 0.12, cz + 0.012, ly, LINE)
					_bquad(cx + 0.12, cz - 0.012, cx + 0.34, cz + 0.012, ly, LINE)
				if n_n and n_s and not n_w and not n_e:
					_bquad(cx - 0.012, cz - 0.34, cx + 0.012, cz - 0.12, ly, LINE)
					_bquad(cx - 0.012, cz + 0.12, cx + 0.012, cz + 0.34, ly, LINE)
			if MachiSim.is_zone(t) and game.lvl[i] == 0: # surveyed plot: a rope in the zone colour between the stakes
				var e := 0.07
				var w2 := 0.10
				var ly := 0.004
				var R := Pal.mix(Pal.zone_color(t), Pal.SUMI, 0.25)
				_bquad(cx - 0.5 + e, cz - 0.5 + e, cx + 0.5 - e, cz - 0.5 + e + w2, ly, R)
				_bquad(cx - 0.5 + e, cz + 0.5 - e - w2, cx + 0.5 - e, cz + 0.5 - e, ly, R)
				_bquad(cx - 0.5 + e, cz - 0.5 + e, cx - 0.5 + e + w2, cz + 0.5 - e, ly, R)
				_bquad(cx + 0.5 - e - w2, cz - 0.5 + e, cx + 0.5 - e, cz + 0.5 - e, ly, R)
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = _bp
	arr[Mesh.ARRAY_NORMAL] = _bn
	arr[Mesh.ARRAY_COLOR] = _bc
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	board.mesh = m


static func _is_water(game: MachiSim, x: int, y: int) -> bool:
	if not MachiSim.in_b(x, y):
		return true
	var b := game.base[MachiSim.idx(x, y)]
	return b == MachiSim.B_RIVER or b == MachiSim.B_SEA


static func _is_sea(game: MachiSim, x: int, y: int) -> bool:
	return MachiSim.in_b(x, y) and game.base[MachiSim.idx(x, y)] == MachiSim.B_SEA


static func _farm(game: MachiSim, x: int, y: int) -> bool:
	return MachiSim.in_b(x, y) and game.t[MachiSim.idx(x, y)] == 0 and game.base[MachiSim.idx(x, y)] == MachiSim.B_LAND


## a levee rim against roads, lots, woods, river
static func _rim(game: MachiSim, x: int, y: int) -> bool:
	return MachiSim.in_b(x, y) and not _farm(game, x, y) and game.base[MachiSim.idx(x, y)] != MachiSim.B_SEA


# ---- overlay ---------------------------------------------------------------------------------------------------
func overlay_color(name: String, game: MachiSim, i: int) -> Variant:
	if name == "use":
		var t := game.t[i]
		var b := game.base[i]
		if MachiSim.is_zone(t):
			return Pal.zone_color(t)
		if t == MachiSim.T_ROAD:
			return Pal.NAMARI
		if t == MachiSim.T_COAL or t == MachiSim.T_HYDRO:
			return Pal.BENI
		if t == MachiSim.T_PARK:
			return Pal.AOTA
		if t == MachiSim.T_POLICE:
			return Pal.SHIKKUI
		if b == MachiSim.B_SEA:
			return Pal.UMI
		if b == MachiSim.B_RIVER:
			return Pal.KAWA
		if b == MachiSim.B_FOREST:
			return Pal.SUGIMORI
		return Pal.KAMI
	if game.base[i] == MachiSim.B_SEA or (game.base[i] == MachiSim.B_RIVER and game.t[i] == 0):
		return null # overlays read on land; the water stays water
	if name == "power":
		if game.t[i] == 0:
			return null
		return Pal.POWER_ON if game.powered[i] else Pal.POWER_OFF
	if name == "traffic":
		return _ramp("traffic", game.traffic[i], MachiSim.ROAD_CAP * 1.3) if game.t[i] == MachiSim.T_ROAD else null
	if name == "pollution":
		return _ramp("pollution", game.pol[i], 115.0)
	if name == "landvalue":
		return _ramp("landvalue", game.lv[i], 210.0) if game.lv[i] != 0.0 else null
	if name == "crime":
		return _ramp("crime", game.crime[i], 190.0) if game.lv[i] != 0.0 else null
	return null


static func _ramp(name: String, v: float, mx: float) -> Color:
	return Pal.RAMPS[name][clampi(floori(v / mx * 5.0), 0, 4)]


func rebuild_overlay(game: MachiSim) -> void:
	if overlay == "none" or game == null:
		overlay_mi.visible = false
		return
	for y in H:
		for x in W:
			var i := MachiSim.idx(x, y)
			var c = overlay_color(overlay, game, i)
			if c == null:
				overlay_img.set_pixel(x, y, Color(0, 0, 0, 0))
				continue
			# printed-map ink: the grade adds 12% saturation, so the ramp is laid down 11% calmer to land on its hue; the lowest
			# step is a thin wash (three.js 96/255 in linear light = 128/255 on Godot's sRGB-encoded buffer)
			var l: float = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
			var k := 1.0 / 1.12
			var first: bool = Pal.RAMPS.has(overlay) and Pal.RAMPS[overlay][0] == c
			overlay_img.set_pixel(x, y, Color(l + (c.r - l) * k, l + (c.g - l) * k, l + (c.b - l) * k, 128.0 / 255.0 if first else 1.0))
	overlay_tex.update(overlay_img)
	overlay_mi.visible = true


func set_overlay(name: String) -> void:
	overlay = name
	overlay_dirty = true


# ---- ghosts ----------------------------------------------------------------------------------------------------
func set_ghost(cells: Array) -> void:
	var n := mini(N, cells.size())
	var mm := ghost_mm.multimesh
	var me := ghost_edge_mm.multimesh
	for k in n:
		var c: Dictionary = cells[k]
		var t := xf(tile_x(c.x), 0.11 + k * 0.0002, tile_z(c.y))
		mm.set_instance_transform(k, t)
		me.set_instance_transform(k, t)
		var col: Color = Pal.SHU if c.get("valid", true) == false else c.get("color", Pal.SHIKKUI)
		mm.set_instance_custom_data(k, col.srgb_to_linear())
		me.set_instance_custom_data(k, Pal.SUMI.srgb_to_linear())
	mm.visible_instance_count = n
	me.visible_instance_count = n


# ---- instances -------------------------------------------------------------------------------------------------
func key_for(game: MachiSim, i: int) -> String:
	var t := game.t[i]
	var l := game.lvl[i]
	if t == MachiSim.T_RES and l > 0:
		return "R%d" % l
	if t == MachiSim.T_COM and l > 0:
		return "C%d" % l
	if t == MachiSim.T_IND and l > 0:
		return "I%d" % l
	if t == MachiSim.T_COAL and game.anchor[i] == i:
		return "COAL"
	if t == MachiSim.T_HYDRO:
		return "HYDRO"
	if t == MachiSim.T_POLICE:
		return "POLICE"
	if t == MachiSim.T_PARK:
		return "PARK"
	if t == MachiSim.T_ROAD and game.base[i] == MachiSim.B_RIVER:
		return "BRIDGE"
	return ""


## turn the front (+z) to a road: south, east, west, north
func facing(game: MachiSim, x: int, y: int) -> float:
	if is_road_at(game, x, y + 1):
		return 0.0
	if is_road_at(game, x + 1, y):
		return PI / 2.0
	if is_road_at(game, x - 1, y):
		return -PI / 2.0
	if is_road_at(game, x, y - 1):
		return PI
	if is_road_at(game, x, y + 2) or is_road_at(game, x + 1, y + 1) or is_road_at(game, x - 1, y + 1):
		return 0.0
	if is_road_at(game, x + 2, y):
		return PI / 2.0
	if is_road_at(game, x - 2, y):
		return -PI / 2.0
	return PI


func note_build(x: int, y: int) -> void:
	anims["%d,%d" % [x, y]] = {"age": 0.0}


func note_events(events: Array) -> void:
	for e in events:
		if (e.k == "build" or e.k == "up") and e.has("x"):
			note_build(e.x, e.y)


static func placement_scale(age: float) -> float:
	if age < 0.4:
		return 0.001
	if age < 0.52:
		var u := (age - 0.4) / 0.12
		return 1.0 + sin(u * PI) * 0.16 - sin(u * PI * 2.0) * 0.08
	return 1.0


func _put(mi: MultiMeshInstance3D, slot: int, t: Transform3D, c: Color = Color.WHITE) -> void:
	mi.multimesh.set_instance_transform(slot, t)
	mi.multimesh.set_instance_custom_data(slot, c)


func sync(game: MachiSim) -> void:
	g = game
	set_world(game)
	rebuild_board(game)
	for k in arch:
		arch[k].items = []
	var shadow_count := 0
	var peg_count := 0
	var win_count := 0
	var near_count := {"cedar": 0, "broad": 0}
	window_items = []
	lightning_items = []
	for y in H:
		for x in W:
			var i := MachiSim.idx(x, y)
			var t := game.t[i]
			var key := key_for(game, i)
			var h := hash01(x, y, 9)
			if key != "":
				var a: Dictionary = arch[key]
				var slot: int = a.items.size()
				var wx := tile_x(x)
				var wz := tile_z(y)
				var fp := 1.0
				var ry := 0.0
				if key == "COAL":
					wx += 0.5
					wz += 0.5
					fp = 1.9
				elif key == "BRIDGE":
					ry = PI / 2.0 if (is_road_at(game, x, y - 1) and not is_road_at(game, x - 1, y)) else 0.0
				elif key != "HYDRO":
					ry = facing(game, x, y)
				var anim = anims.get("%d,%d" % [x, y])
				var sc := placement_scale(anim.age) if anim else 1.0
				var y0 := -0.06 if key == "HYDRO" else 0.0
				var hv := 0.85 + hash01(x, y, 11) * 0.45 if TALL.has(key) else 1.0 # mid-rise heights vary per lot
				var tints := Pal.ROOF_TINTS if (key[0] == "R" or key == "POLICE") else (Pal.SIGN_TINTS if key[0] == "C" else Pal.IND_TINTS)
				_put(a.mi, slot, xf(wx, y0, wz, 1, sc * hv, 1, ry), tints[floori(h * tints.size()) % tints.size()].srgb_to_linear())
				a.items.append({"x": x, "y": y, "wx": wx, "wz": wz, "y0": y0, "slot": slot, "key": key, "ry": ry, "hv": hv})
				if (key == "R1" or key == "R2") and hash01(x, y, 13) < 0.55: # 庭木 in the back corner of a house lot
					var which := "cedar" if hash01(x, y, 16) < 0.3 else "broad"
					var n: int = near_count[which]
					near_count[which] = n + 1
					var ox := -0.36
					var oz := -0.42
					var ts := 0.55 + hash01(x, y, 14) * 0.2
					_put(tree_near[which], n, xf(wx + ox * cos(ry) + oz * sin(ry), 0, wz - ox * sin(ry) + oz * cos(ry), ts, ts, ts, hash01(x, y, 17) * 6.28), tree_tint(which, hash01(x, y, 15)).srgb_to_linear())
				if key != "BRIDGE" and key != "PARK":
					_put(shadow_mm, shadow_count, xf(wx, 0.006, wz, fp * 0.95, 1, fp * 0.95), Color(1, 1, 1, 1))
					shadow_count += 1
				if MachiSim.is_zone(t) and game.powered[i] == 0:
					var hgt: float = LIGHT_H.get(key, 0.8)
					lightning_items.append({"x": wx, "y": hgt * hv + 0.2, "z": wz, "phase": hash01(x, y, 15) * 6.0})
					if FACADE.has(key) and win_count < N:
						var fw: Array = FACADE[key]
						_put(window_mm, win_count, xf(wx + sin(ry) * fw[0], fw[1] * hv, wz + cos(ry) * fw[0], fw[2], fw[3] * hv, 1, ry), Pal.SUMI.srgb_to_linear())
						window_items.append({"slot": win_count, "phase": hash01(x, y, 3) * 7.0})
						win_count += 1
			if MachiSim.is_zone(t) and game.lvl[i] == 0:
				var pc := Pal.mix(Pal.zone_color(t), Pal.SUMI, 0.12).srgb_to_linear()
				for d in [Vector2(-0.42, -0.42), Vector2(0.42, -0.42), Vector2(-0.42, 0.42), Vector2(0.42, 0.42)]:
					_put(peg_mm, peg_count, xf(tile_x(x) + d.x, 0, tile_z(y) + d.y), pc)
					peg_count += 1
			if game.base[i] == MachiSim.B_FOREST and t == 0:
				var nn := 2 + (1 if h < 0.5 else 0)
				for k in nn:
					var which := "cedar" if hash01(x, y, 40 + k) < 0.55 else "broad"
					var s: int = near_count[which]
					near_count[which] = s + 1
					var c := hash01(x, y, 70 + k)
					var sz := 0.85 + hash01(x, y, 50 + k) * 0.4
					_put(tree_near[which], s, xf(tile_x(x) + (hash01(x, y, 20 + k) - 0.5) * 0.62, 0, tile_z(y) + (hash01(x, y, 30 + k) - 0.5) * 0.62, sz, sz * (0.9 + c * 0.25), sz, hash01(x, y, 60 + k) * 6.28), tree_tint(which, c).srgb_to_linear())
	for hm in hamlets:
		for hh in hm.houses:
			var a: Dictionary = arch[hh.key]
			var slot: int = a.items.size()
			var yy := terrain_height(hh.x, hh.z)
			_put(a.mi, slot, xf(hh.x, yy, hh.z, 1, 1, 1, hh.ry), Pal.ROOF_TINTS[floori(hh.c * 5) % 5].srgb_to_linear())
			a.items.append({"x": -99, "y": -99, "wx": hh.x, "wz": hh.z, "y0": yy, "slot": slot, "key": hh.key, "ry": hh.ry, "hv": 1.0})
			_put(shadow_mm, shadow_count, xf(hh.x, yy + 0.006, hh.z, 0.95, 1, 0.95), Color(1, 1, 1, 1))
			shadow_count += 1
		for tt in hm.trees:
			var n: int = near_count[tt.w]
			near_count[tt.w] = n + 1
			_put(tree_near[tt.w], n, xf(tt.x, terrain_height(tt.x, tt.z), tt.z, tt.s, tt.s, tt.s, tt.c * 6.28), tree_tint(tt.w, tt.c).srgb_to_linear())
	if low: # LOW casts no tree shadows; each near tree gets a small contact blob so it does not float (2 triangles)
		for w in ["cedar", "broad"]:
			var tm: MultiMesh = tree_near[w].multimesh
			for i in near_count[w]:
				var tx := tm.get_instance_transform(i)
				var sc := tx.basis.get_scale().x * 0.75
				_put(shadow_mm, shadow_count, xf(tx.origin.x, tx.origin.y + 0.006, tx.origin.z, sc, 1, sc), Color(1, 1, 1, 1))
				shadow_count += 1
	for k in arch:
		arch[k].mi.multimesh.visible_instance_count = arch[k].items.size()
	shadow_mm.multimesh.visible_instance_count = shadow_count
	peg_mm.multimesh.visible_instance_count = peg_count
	for w in ["cedar", "broad"]:
		tree_near[w].multimesh.visible_instance_count = near_count[w]
	window_mm.multimesh.visible_instance_count = win_count
	sync_poles(game)
	if far_dirty:
		sync_far_trees()
	sync_cars(game)
	sync_smoke(game)
	overlay_dirty = true


## 電柱と電線: concrete poles every other tile along straight roads, two dark wires between them
func sync_poles(game: MachiSim) -> void:
	var poles := {}
	var order: Array = []
	var n := 0
	var lines := PackedVector3Array()
	var h0 := 0.555
	for y in H:
		for x in W:
			var i := MachiSim.idx(x, y)
			if game.t[i] != MachiSim.T_ROAD or game.base[i] == MachiSim.B_RIVER:
				continue
			var ew := is_road_at(game, x - 1, y) or is_road_at(game, x + 1, y)
			var ns := is_road_at(game, x, y - 1) or is_road_at(game, x, y + 1)
			var key := "%d,%d" % [x, y]
			if ew and not ns and x % 2 == 0:
				poles[key] = {"x": tile_x(x), "z": tile_z(y) + 0.44, "ry": 0.0, "dir": "ew", "gx": x, "gy": y}
				order.append(key)
			elif ns and not ew and y % 2 == 0:
				poles[key] = {"x": tile_x(x) + 0.44, "z": tile_z(y), "ry": PI / 2.0, "dir": "ns", "gx": x, "gy": y}
				order.append(key)
	for key in order:
		var p: Dictionary = poles[key]
		_put(pole_mm, n, xf(p.x, 0.012, p.z, 1, 1, 1, p.ry))
		n += 1
		var qk := ("%d,%d" % [p.gx + 2, p.gy]) if p.dir == "ew" else ("%d,%d" % [p.gx, p.gy + 2])
		if not poles.has(qk) or poles[qk].dir != p.dir:
			continue
		var q: Dictionary = poles[qk]
		for o in [-0.08, 0.08]:
			if p.dir == "ew":
				lines.append_array([Vector3(p.x, h0, p.z + o), Vector3(q.x, h0, q.z + o)])
			else:
				lines.append_array([Vector3(p.x + o, h0, p.z), Vector3(q.x + o, h0, q.z)])
	pole_mm.multimesh.visible_instance_count = n
	if lines.is_empty():
		wires.mesh = null
		return
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = lines
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_LINES, arr)
	wires.mesh = m


func sync_far_trees() -> void:
	far_dirty = false
	var cnt := {"cedar": 0, "broad": 0}
	var lim := 300 if low else 1400
	for k in mini(far_trees.size(), lim):
		var t: Dictionary = far_trees[k]
		var w := "cedar" if t.cedar else "broad"
		var n: int = cnt[w]
		cnt[w] = n + 1
		_put(tree_far[w], n, xf(t.x, t.y, t.z, t.s, t.s * (0.9 + t.c * 0.3), t.s, t.c * 6.28), tree_tint(w, t.c).srgb_to_linear())
	for w in ["cedar", "broad"]:
		tree_far[w].multimesh.visible_instance_count = cnt[w]


func sync_cars(game: MachiSim) -> void:
	road_tiles = PackedInt32Array()
	for i in N:
		if game.t[i] == MachiSim.T_ROAD:
			road_tiles.append(i)
	road_set = {}
	for i in road_tiles:
		road_set[i] = true
	var mx := 24 if low else 60
	var load := 0.0
	for i in road_tiles:
		load += game.traffic[i]
	var desired := clampi(roundi(load / MachiSim.ROAD_CAP * 1.6 + road_tiles.size() / 30.0), 0, mx)
	var r := MachiSim.Rng.new((game.seed * 193 + road_tiles.size()) & 0xFFFFFFFF)
	while cars.size() > desired:
		cars.pop_back()
	while cars.size() < desired and road_tiles.size() > 1:
		var a := road_tiles[floori(r.next() * road_tiles.size())]
		cars.append({"a": a, "b": a, "u": 1.0, "speed": 0.7 + r.next() * 0.5, "color": r.next()})


func road_neighbor(game: MachiSim, i: int, prev: int) -> int:
	var x := i % W
	@warning_ignore("integer_division")
	var y := i / W
	var ns: Array[int] = []
	for d in MachiSim.NB4:
		var xx := x + d.x
		var yy := y + d.y
		if MachiSim.in_b(xx, yy) and game.t[MachiSim.idx(xx, yy)] == MachiSim.T_ROAD and MachiSim.idx(xx, yy) != prev:
			ns.append(MachiSim.idx(xx, yy))
	if not ns.is_empty():
		return ns[floori(rand.next() * ns.size())]
	return prev if prev >= 0 else i


func update_cars(game: MachiSim, dt: float) -> void:
	var colors: Array[Color] = [Pal.SHIKKUI, Pal.BENI, Pal.ASAGI, Pal.SLATE, Pal.SHIKKUI, Pal.IBUSHI]
	var n := 0
	for car in cars:
		if not road_set.has(car.a) or not road_set.has(car.b):
			car.a = road_tiles[floori(rand.next() * road_tiles.size())] if road_tiles.size() else 0
			car.b = car.a
			car.u = 1.0
		var jam := clampf(game.traffic[car.b] / MachiSim.ROAD_CAP, 0.0, 2.2)
		car.u += dt * car.speed * (1.0 / (1.0 + jam * 2.2))
		if car.u >= 1.0:
			car.u = 0.0
			var prev: int = car.a
			car.a = car.b
			car.b = road_neighbor(game, car.a, prev)
		@warning_ignore("integer_division")
		var ax := tile_x(car.a % W)
		@warning_ignore("integer_division")
		var az := tile_z(car.a / W)
		@warning_ignore("integer_division")
		var bx := tile_x(car.b % W)
		@warning_ignore("integer_division")
		var bz := tile_z(car.b / W)
		var dx := bx - ax
		var dz := bz - az
		var ln := Vector2(dx, dz).length()
		if ln == 0.0:
			ln = 1.0
		var ox := dz / ln * 0.17 # keep left (Japan drives on the left)
		var oz := -dx / ln * 0.17
		var bridge := game.base[car.a] == MachiSim.B_RIVER or game.base[car.b] == MachiSim.B_RIVER
		_put(car_mm, n, xf(ax + dx * car.u + ox, 0.075 if bridge else 0.014, az + dz * car.u + oz, 1, 1, 1, atan2(dx, dz) - PI / 2.0), colors[floori(car.color * colors.size()) % colors.size()].srgb_to_linear())
		n += 1
	car_mm.multimesh.visible_instance_count = n


func sync_smoke(game: MachiSim) -> void:
	smoke_sources = []
	for key in ["I3", "I4", "COAL"]:
		var tops: Array = [[0.42, 1.95, -0.55], [0.42, 1.95, -0.1]] if key == "COAL" else ([[0.33, 1.08, -0.26]] if key == "I3" else [[0.32, 1.23, -0.3]])
		for it in arch[key].items:
			for tp in tops:
				var c := cos(it.ry)
				var s := sin(it.ry)
				smoke_sources.append({"x": it.wx + tp[0] * c + tp[2] * s, "z": it.wz - tp[0] * s + tp[2] * c, "h": tp[1], "coal": key == "COAL"})
	var mx := 36 if low else 120
	var per := 3 if low else 5
	var r := MachiSim.Rng.new((game.seed * 71 + smoke_sources.size() * 3) & 0xFFFFFFFF)
	smoke_puffs = []
	var n := clampi(smoke_sources.size() * per, 0, mx)
	for k in n:
		smoke_puffs.append({"src": k % maxi(1, smoke_sources.size()), "phase": r.next(), "side": r.next() * 2.0 - 1.0, "rate": 0.11 + r.next() * 0.05})


func update_smoke(game: MachiSim, cam_basis: Basis) -> void:
	var n := 0
	if not smoke_sources.is_empty():
		var wd := game.wind_of()
		var ws: float = wd[3]
		var ln := Vector2(wd[0], wd[1]).length()
		var dx: float = wd[0] / ln
		var dz: float = wd[1] / ln
		for p in smoke_puffs:
			var src: Dictionary = smoke_sources[p.src % smoke_sources.size()]
			var u := fmod(time * p.rate + p.phase, 1.0)
			var age := u * 4.5
			var drift := age * (0.3 + ws * 0.45)
			var spread := 0.06 + age * 0.09
			var x: float = src.x + dx * drift + p.side * spread * -dz
			var z: float = src.z + dz * drift + p.side * spread * dx
			var sc := (0.32 + age * 0.3) * (1.25 if src.coal else 1.0) * ((1.0 - u) / 0.15 if u > 0.85 else 1.0)
			_put(smoke_mm, n, Transform3D(cam_basis.scaled(Vector3(sc, sc, sc)), Vector3(x, src.h + age * 0.32, z)), Pal.SMOKE.srgb_to_linear())
			n += 1
	smoke_mm.multimesh.visible_instance_count = n


func update_lightning(cam_basis: Basis) -> void:
	var n := 0
	for it in lightning_items:
		var on := sin(time * 5.0 + it.phase) > -0.35
		var sc := 1.0 if on else 0.8
		_put(lightning_mm, n, Transform3D(cam_basis.scaled(Vector3(sc, sc, sc)), Vector3(it.x, it.y + (0.04 if on else 0.0), it.z)))
		n += 1
	lightning_mm.multimesh.visible_instance_count = n
	for w in window_items:
		window_mm.multimesh.set_instance_custom_data(w.slot, (Pal.SUMI if sin(time * 11.0 + w.phase * 7.0) > 0.2 else Pal.GLASS_DARK).srgb_to_linear())


func update_construction() -> void:
	var sn := 0
	var done: Array = []
	for key in anims:
		var anim: Dictionary = anims[key]
		anim.age += last_dt
		var xy: PackedStringArray = key.split(",")
		var x := int(xy[0])
		var y := int(xy[1])
		var found = null
		for k in arch:
			for it in arch[k].items:
				if it.x == x and it.y == y:
					found = it
					break
			if found:
				break
		if found:
			if anim.age < 0.4 and found.key != "BRIDGE":
				var big := 2.0 if found.key == "COAL" else 1.0
				_put(scaffold_mm, sn, xf(found.wx, 0, found.wz, big, 1, big, found.ry))
				sn += 1
			var sc := placement_scale(anim.age)
			arch[found.key].mi.multimesh.set_instance_transform(found.slot, xf(found.wx, found.y0, found.wz, 1.0 + (1.0 - sc) * 0.18, sc * found.hv, 1.0 + (1.0 - sc) * 0.18, found.ry))
		if anim.age >= 0.55:
			done.append(key)
	for key in done:
		anims.erase(key)
	scaffold_mm.multimesh.visible_instance_count = sn


func update(game: MachiSim, dt: float, cam: Camera3D) -> void:
	time += dt
	last_dt = dt
	water_mat.set_shader_parameter("u_time", time)
	if overlay_dirty:
		rebuild_overlay(game)
		overlay_dirty = false
	update_construction()
	if game:
		update_cars(game, dt)
		update_smoke(game, cam.global_transform.basis)
	update_lightning(cam.global_transform.basis)


func set_quality(is_low: bool) -> void:
	var changed := low != is_low
	low = is_low
	if changed and world_seed >= 0:
		_build_terrain_mesh()
	car_mm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF if low else GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	for w in tree_near: # LOW: trees keep their contact look without a shadow pass
		tree_near[w].cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF if low else GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	for k in arch:
		arch[k].mi.multimesh.mesh = arch[k].base if low else arch[k].detail
	far_dirty = true
	if g:
		sync_far_trees()
		sync_cars(g)
		sync_smoke(g)


## The board cell hit by a ray: the plane y = 0.02.
func pick_ray(o: Vector3, d: Vector3) -> Dictionary:
	if absf(d.y) < 1e-6:
		return {}
	var t := (0.02 - o.y) / d.y
	if t < 0.0:
		return {}
	var hit := o + d * t
	var x := floori(hit.x + W / 2.0)
	var y := floori(hit.z + H / 2.0)
	return {"x": x, "y": y, "wx": hit.x, "wz": hit.z, "outside": not MachiSim.in_b(x, y)}
