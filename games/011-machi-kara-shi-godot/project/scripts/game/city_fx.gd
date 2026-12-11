class_name CityFX
extends Node3D
## Pooled deterministic transients: placement dust, camera punch, hitstop and the tally popups (port of fx.js).

const DUST_COUNT := 110

var rand := MachiSim.Rng.new(1)
var clock := 0.0
var shake := 0.0
var shake_v := 0.0
var hitstop := 0.0
var dust: Array = []
var dust_mm: MultiMeshInstance3D
var popups: Array = []
var pop_parent: Control
var pop_style: StyleBox
var pop_font: Font


func setup(render: CityRender, parent_2d: Control, style: StyleBox, font: Font) -> void:
	pop_parent = parent_2d
	pop_style = style
	pop_font = font
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.use_custom_data = true
	mm.mesh = Geo.build([Geo.blob(0.075, Pal.SMOKE, 0, 0, 0, 1.0)])
	mm.instance_count = DUST_COUNT
	for i in DUST_COUNT:
		mm.set_instance_color(i, Color.WHITE)
	mm.visible_instance_count = DUST_COUNT
	dust_mm = MultiMeshInstance3D.new()
	dust_mm.multimesh = mm
	dust_mm.material_override = render._flat(true, false, null, 0.48, 4)
	dust_mm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	dust_mm.custom_aabb = AABB(Vector3(-130, -2, -130), Vector3(260, 30, 260))
	add_child(dust_mm)
	for i in DUST_COUNT:
		dust.append({"life": 0.0, "max": 1.0, "p": Vector3.ZERO, "v": Vector3.ZERO, "s": 1.0, "born": -1.0})
		mm.set_instance_custom_data(i, Pal.SMOKE.srgb_to_linear())
	clear_transients()


func reset(seed_value: int) -> void:
	rand = MachiSim.Rng.new((seed_value * 92821 + 19) & 0xFFFFFFFF)
	clear_transients()


func spawn_dust(x: float, y: float, z: float, big := false) -> void:
	var it = null
	for p in dust:
		if p.life <= 0.0:
			it = p
			break
	if it == null:
		return
	it.max = 0.72 if big else 0.48
	it.life = it.max
	it.p = Vector3(x + (rand.next() - 0.5) * 0.45, y + 0.06 + rand.next() * 0.1, z + (rand.next() - 0.5) * 0.45)
	it.v = Vector3((rand.next() - 0.5) * 0.4, 0.22 + rand.next() * 0.28, (rand.next() - 0.5) * 0.4)
	it.s = 1.7 if big else 1.0
	it.born = clock


func spawn_placement(p: Vector3, big := false) -> void:
	for i in (11 if big else 6):
		spawn_dust(p.x, p.y, p.z, i == 0 or big)
	punch(0.08 if big else 0.045, 0.06 if big else 0.025, 0.0)


func punch(s := 0.06, vertical := 0.04, hs := 0.0) -> void:
	shake = maxf(shake, s)
	shake_v = maxf(shake_v, vertical)
	hitstop = maxf(hitstop, hs)


func city_moment() -> void:
	punch(0.075, 0.11, 0.15)


func bankruptcy() -> void:
	punch(0.18, 0.12, 0.08)


## A tally popup (−50万円) at a fraction of the screen, rising 20 px and fading over 0.95 s.
func popup(text: String, x01: float, y01: float) -> void:
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", pop_style)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var lab := Label.new()
	lab.text = text
	lab.add_theme_font_override("font", pop_font)
	lab.add_theme_font_size_override("font_size", 15)
	lab.add_theme_color_override("font_color", Pal.SUMI)
	panel.add_child(lab)
	pop_parent.add_child(panel)
	panel.size = panel.get_combined_minimum_size()
	popups.append({"node": panel, "life": 0.95, "max": 0.95, "born": clock, "x01": x01, "y01": y01})
	_place_popup(popups.back())


func _place_popup(p: Dictionary) -> void:
	var vs: Vector2 = pop_parent.size
	var u := maxf(0.0, p.life / p.max)
	var n: Control = p.node
	n.position = Vector2(p.x01 * vs.x - n.size.x / 2.0, p.y01 * vs.y - 20.0 * (1.0 - u))
	n.modulate.a = minf(1.0, u * 2.0)


func clear_popups() -> void:
	for p in popups:
		p.node.queue_free()
	popups.clear()


func clear_transients() -> void:
	for p in dust:
		p.life = 0.0
	if dust_mm:
		for i in DUST_COUNT:
			dust_mm.multimesh.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ZERO), Vector3(0, -50, 0)))
	shake = 0.0
	shake_v = 0.0
	hitstop = 0.0
	clear_popups()


func update(dt: float) -> void:
	clock += maxf(0.0, dt)
	hitstop = maxf(0.0, hitstop - dt)
	shake = maxf(0.0, shake - dt * 1.8)
	shake_v = maxf(0.0, shake_v - dt * 2.35)
	var mm := dust_mm.multimesh
	for i in DUST_COUNT:
		var p: Dictionary = dust[i]
		if p.life > 0.0:
			p.life -= dt
			p.v.y -= 0.45 * dt
			p.p += p.v * dt
			var u := maxf(0.0, p.life / p.max)
			var sc: float = p.s * (0.35 + (1.0 - u) * 1.25) * maxf(0.05, u)
			mm.set_instance_transform(i, Transform3D(Basis.from_euler(Vector3(p.life, p.life * 1.7, 0)).scaled(Vector3(sc, sc, sc)), p.p))
		elif p.born >= 0.0:
			p.born = -1.0
			mm.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ZERO), Vector3(0, -50, 0)))
	for i in range(popups.size() - 1, -1, -1):
		var p: Dictionary = popups[i]
		p.life -= dt
		_place_popup(p)
		if p.life <= 0.0:
			p.node.queue_free()
			popups.remove_at(i)


func transient_count() -> int:
	var n := popups.size()
	for p in dust:
		if p.life > 0.0:
			n += 1
	if shake > 0.012 or shake_v > 0.012:
		n += 1
	return n
