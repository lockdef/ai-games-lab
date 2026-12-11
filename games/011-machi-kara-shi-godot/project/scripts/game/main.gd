extends Node
## 「町から市へ」 Godot version: shell, input, UI flow, quality tiers, QA states and the deterministic record mode
## (port of main.js). The simulation is MachiSim (bit-exact port of game-core.js); rules and balance are unchanged.

const W := MachiSim.W
const H := MachiSim.H
const N := MachiSim.N
const TOOL_ORDER: Array[String] = ["road", "res", "com", "ind", "coal", "hydro", "park", "police", "doze"]
const TOOL_EFFECT := {"road": "つなぐ", "res": "人が住む・働き口が要る", "com": "住宅の近くで育つ", "ind": "働き口・煙が出る",
	"coal": "安いが煙", "hydro": "高いがきれい・川だけ", "park": "地価を上げる", "police": "治安", "doze": "取り壊す"}
const PROBLEM_LINE := {"power": "電力が足りません。発電所を建ててください", "traffic": "交通渋滞がひどくなっています", "pollution": "公害が広がっています",
	"crime": "犯罪が増えています", "tax": "税金が高いという声が出ています", "jobs": "働き口が足りません", "housing": "住宅地が足りません"}
const OVERLAY_ORDER: Array[String] = ["use", "power", "traffic", "pollution", "landvalue", "crime", "none"]
const OVERLAY_NAME := {"use": "用途", "power": "電力", "traffic": "交通", "pollution": "公害", "landvalue": "地価", "crime": "治安"}
const ADVISOR: Array[String] = ["まず道路から。県道につなげましょう", "発電所を建てないと町は育ちません", "冬は北西の風で煙が南東へ。工業地は海側へ"]

var view: View
var city: CityRender
var fx: CityFX
var audio: CityAudio
var ui: UI

var params := {}
var initial_seed := 7
var rec := 0
var bot := false
var seed_value := 7
var game: MachiSim
var ui_phase := "title"
var selected_tool := "road"
var speed_mode := "pause"
var month_acc := 0.0
var ui_time := 0.0
var hover_cell = null
var preview_cell = null
var drag_rect = null
var overlay_name := "none"
var player_actions := 0
var result_data = null
var result_shown := false
var qa_hold_cards := false
var closeup_mode := false
var closeup_target = null
var previous_problems := {}
var timers: Array = []
var bot_timer := -1.0
var bot_ghost_on := false
var bot_done_for_month := true
var bot_policy: MachiAgents.Policy = null
var bot_pending: Array = []
var title_town: MachiSim = null
var ticker_line := ""
var ticker_until := 0.0
var ticker_next := 0.0
var paused_for_shot := false
var quality := {"tier": "high", "auto": true, "acc": 0.0, "frames": 0}
var css := Vector2(1280, 720)
var dpr := 1.0
var coarse := false
var pointers := {}
var pointer_start = null
var dragging_paint := false
var panning := false
var pinch = null
var ready_flag := false
var js_cb
var js_window
var rec_state := {}
var sync_pending := false


# ---- boot ------------------------------------------------------------------------------------------------------
func _ready() -> void:
	_read_params()
	initial_seed = maxi(1, int(params.get("seed", "7")))
	rec = maxi(0, int(params.get("record", "0")))
	bot = params.get("bot", "") == "1" or rec > 0
	var q := String(params.get("q", "auto")).to_lower()
	quality.tier = "low" if q == "low" else "high"
	quality.auto = q != "high" and q != "low" and rec == 0
	seed_value = initial_seed
	game = MachiSim.new_game(seed_value)

	view = View.new()
	add_child(view)
	view.setup(self)
	city = CityRender.new()
	view.root3d.add_child(city)
	city.setup()
	city.set_light_params(Color("#b8cad6"), Pal.KONKURI, 1.05 / PI, Pal.SORA, 100.0, 220.0)
	ui = UI.new()
	add_child(ui)
	ui.build()
	ui.action.connect(_on_ui)
	fx = CityFX.new()
	view.root3d.add_child(fx)
	fx.setup(city, ui.pop_layer, UI.PaperBox.new(Pal.KAMI, 0.0, 1.5, Vector4(7, 3, 7, 3)), ui.f_num)
	audio = CityAudio.new()
	add_child(audio)
	audio.setup(seed_value)
	get_window().size_changed.connect(_on_resize)
	if params.has("dbg_noshadow"):
		view.sun.shadow_enabled = false
	if params.has("dbg_nomsaa"):
		view.world_vp.msaa_3d = Viewport.MSAA_DISABLED
	if params.has("dbg_notilt"):
		view.tilt_enabled = false
	if params.has("dbg_nosun"):
		for m in city.lit_materials:
			m.set_shader_parameter("sun_k", 0.0)
	if params.has("dbg_white"): # white terrain, white sun at strength 1, no sky fill: the readback is N.L (+ spec)
		for k in ["c_aota", "c_sugi", "c_kawa", "c_umi", "c_oki", "c_suna", "c_aze", "c_hatake", "c_namari", "c_line", "c_sumi", "c_tanbo", "c_sanae", "c_mugi", "c_karita", "c_asase"]:
			city.terrain_mat.set_shader_parameter(k, Vector3.ONE * 0.5)
		city.terrain_mat.set_shader_parameter("sun_k", 0.0 if params.has("dbg_raw") else 1.0)
		city.terrain_mat.set_shader_parameter("sun_color", Vector3.ONE)
	if params.has("dbg_raw"): # albedo out as emission: white sky fill at strength 1, no sun
		city.terrain_mat.set_shader_parameter("sun_k", 0.0)
		city.terrain_mat.set_shader_parameter("hemi_sky", Vector3.ONE)
		city.terrain_mat.set_shader_parameter("hemi_ground", Vector3.ONE)
	if OS.has_feature("web"):
		coarse = bool(JavaScriptBridge.eval("matchMedia('(pointer: coarse)').matches", true))
	_on_resize()
	_apply_quality()
	reset_run(seed_value, true)
	_install_bridge()
	if params.has("state"):
		await qa_set_state(params.state)
	ready_flag = true
	if OS.has_feature("web"):
		JavaScriptBridge.eval("window.__godotReady && window.__godotReady()", true)


func _read_params() -> void:
	var qs := ""
	if OS.has_feature("web"):
		qs = str(JavaScriptBridge.eval("location.search", true))
	else:
		for a in OS.get_cmdline_user_args():
			if a.begins_with("?"):
				qs = a
	for part in qs.trim_prefix("?").split("&", false):
		var kv := part.split("=")
		params[kv[0]] = kv[1].uri_decode() if kv.size() > 1 else ""


func _on_resize() -> void:
	var win := get_window()
	dpr = DisplayServer.screen_get_scale() if OS.has_feature("web") else 1.0
	if dpr <= 0.0:
		dpr = 1.0
	css = Vector2(win.size) / dpr
	win.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	win.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	win.content_scale_size = Vector2i(maxi(1, roundi(css.x)), maxi(1, roundi(css.y)))
	view.resize(css, dpr)
	ui.layout(css, coarse)
	refit()


func _apply_quality() -> void:
	var low: bool = quality.tier == "low"
	view.set_quality(low)
	if params.has("dbg_nomsaa"):
		view.world_vp.msaa_3d = Viewport.MSAA_DISABLED
	city.set_quality(low)
	if city.g:
		city.sync(city.g)
	_on_resize()


# ---- formatting --------------------------------------------------------------------------------------------------
static func comma(v: float) -> String:
	var s := str(absi(roundi(v)))
	var out := ""
	var k := 0
	for i in range(s.length() - 1, -1, -1):
		out = s[i] + out
		k += 1
		if k % 3 == 0 and i > 0:
			out = "," + out
	return ("-" if roundi(v) < 0 else "") + out


static func funds_format(v: float) -> String:
	var sign := "−" if v < 0 else ""
	var a := absi(roundi(v))
	if a >= 10000:
		@warning_ignore("integer_division")
		var oku := a / 10000
		var man := a % 10000
		return "%s%d億%s円" % [sign, oku, (comma(man) + "万") if man else ""]
	return "%s%s万円" % [sign, comma(a)]


func format_date() -> String:
	var d := MachiSim.date_of(game.month)
	return "%d年%d月" % [d.x, d.y]


# ---- camera ------------------------------------------------------------------------------------------------------
## Fit the board's land as large as it goes without any UI cluster over it (port of refit() in main.js):
## the board's outline stays on screen and outside every cluster, and no cluster corner falls inside the board.
func refit() -> void:
	var w := css.x
	var h := css.y
	var rects := ui.blockers(ui_phase)
	var shore: Array[float] = []
	for x in W:
		var y := 0
		while y < H and game.base[MachiSim.idx(x, y)] != MachiSim.B_SEA:
			y += 1
		shore.append(minf(12.0, y - H / 2.0 + 0.3))
	var quad: Array[Vector2] = [Vector2(-12, -12), Vector2(12, -12)]
	for x in range(W - 1, -1, -1):
		quad.append(Vector2(x - W / 2.0 + 1.0, shore[x]))
		quad.append(Vector2(x - W / 2.0, shore[x]))
	var edge: Array[Vector2] = []
	for k in quad.size():
		var a := quad[k]
		var b := quad[(k + 1) % quad.size()]
		var nn := maxi(2, ceili(a.distance_to(b) / 2.0))
		for t in nn:
			edge.append(a + (b - a) * float(t) / nn)
	# view-space coordinates with the target at the origin; the distance only moves z
	var basis := View.camera_xform(Vector3.ZERO, 1.0, View.PITCH).basis.inverse()
	var ve := PackedVector3Array()
	for p in edge:
		ve.append(basis * Vector3(p.x, 0, p.y))
	var vq := PackedVector3Array()
	for p in quad:
		vq.append(basis * Vector3(p.x, 0, p.y))
	var s := 2.0 * tan(deg_to_rad(View.FOV) / 2.0)
	var proj := func(v: Vector3, d: float, oxp: float, oyp: float) -> Vector2:
		var z := -(v.z - d)
		return Vector2(w / 2.0 + v.x / z * h / s - oxp, h / 2.0 - v.y / z * h / s - oyp)
	var fits := func(d: float, oxp: float, oyp: float) -> bool:
		for v in ve:
			var sp: Vector2 = proj.call(v, d, oxp, oyp)
			if sp.x < 6 or sp.x > w - 6 or sp.y < 6 or sp.y > h - 6:
				return false
			for r in rects:
				if r.has_point(sp) and sp.x > r.position.x and sp.y > r.position.y:
					return false
		var poly := PackedVector2Array()
		for v in vq:
			poly.append(proj.call(v, d, oxp, oyp))
		for r in rects:
			for pt in [r.position, Vector2(r.end.x, r.position.y), r.end, Vector2(r.position.x, r.end.y)]:
				if Geometry2D.is_point_in_polygon(pt, poly):
					return false
		return true
	var best := {"d": 400.0, "ox": 0.0, "oy": 0.0, "cy": h / 2.0}
	var title_like := ui_phase == "title" or ui_phase == "result"
	var card = rects.back() if (rects.size() and title_like and w > 760 and w > h) else null
	var cx: float = (card.end.x + w) / 2.0 if card else w / 2.0
	var top_b := 6.0
	var bot_b := h - 6.0
	for r in rects:
		if r.end.y < h / 2.0:
			top_b = maxf(top_b, r.end.y)
		if r.position.y > h / 2.0:
			bot_b = minf(bot_b, r.position.y)
	var mid := (top_b + bot_b) / 2.0
	for k in 41:
		var cy := h * (0.25 + 0.0125 * k)
		var oxp := roundf(w / 2.0 - cx)
		var oyp := roundf(h / 2.0 - cy)
		var lo := 12.0
		var hi := 400.0
		if not fits.call(hi, oxp, oyp):
			continue
		for it in 22:
			var dm := (lo + hi) / 2.0
			if fits.call(dm, oxp, oyp):
				hi = dm
			else:
				lo = dm
		var better: bool = hi < best.d * 0.99 or (hi < best.d * 1.01 and absf(cy - mid) < absf(best.cy - mid))
		if better:
			best = {"d": hi, "ox": oxp, "oy": oyp, "cy": cy}
	view.fit_dist = best.d
	view.ox = best.ox
	view.oy = best.oy
	view.oy_now = 0.0 if closeup_mode else best.oy
	view.apply_projection(view.ox, view.oy_now)
	view.place(view.target, view.dist, view.pitch)


func update_camera(dt: float, snap := false) -> void:
	var k := 1.0 if snap else 1.0 - exp(-dt * 5.0)
	var close: bool = closeup_mode and closeup_target != null
	var want_dist: float = view.close_dist if close else view.fit_dist * view.zoom
	var want_pitch := View.CLOSE_PITCH if close else View.PITCH
	var focus: Vector3 = closeup_target if close else view.target
	view.dist += (want_dist - view.dist) * k
	view.pitch += (want_pitch - view.pitch) * k
	var oy_t := 0.0 if close else view.oy
	if absf(oy_t - view.oy_now) > 0.5 or snap:
		view.oy_now += (oy_t - view.oy_now) * k
		view.apply_projection(view.ox, roundf(view.oy_now))
	if close:
		view.target = view.target.lerp(closeup_target, k)
	var sx := sin(ui_time * 77.0) * fx.shake * 0.35 if fx.shake > 0.0 else 0.0
	var sy := sin(ui_time * 91.0) * fx.shake_v * 0.28 if fx.shake_v > 0.0 else 0.0
	view.place(view.target, view.dist, view.pitch, Vector2(sx, sy))
	# aerial perspective: the land past the board fades into the haze, so the board has the most contrast
	if params.has("dbg_fog"):
		var fr: PackedStringArray = String(params.dbg_fog).split(",")
		city.set_fog_range(float(fr[0]), float(fr[1]))
	else: # aerial perspective as three.js: the land past the board fades into the haze (+6..+72, close-up +30..+140)
		city.set_fog_range(view.dist + (30.0 if close else 6.0), view.dist + (140.0 if close else 72.0))
	view.sun.directional_shadow_max_distance = maxf(90.0, view.dist + 45.0) # the shadow range covers far fits too
	if params.has("dbg_hemi"):
		for m in city.lit_materials:
			m.set_shader_parameter("hemi_k", float(params.dbg_hemi))
	if params.has("dbg_raw"):
		city.terrain_mat.set_shader_parameter("hemi_k", 1.0)
	if params.has("dbg_white") and not params.has("dbg_raw"):
		city.terrain_mat.set_shader_parameter("hemi_k", 0.0)
	view.strength = 26.0 if close else 30.0
	view.update_focus(focus, dt, snap)


# ---- ghost and preview -------------------------------------------------------------------------------------------
func ghost_color(tool: String) -> Color:
	match tool:
		"res":
			return Pal.ZONE_RES
		"com":
			return Pal.ZONE_COM
		"ind":
			return Pal.ZONE_IND
		"road":
			return Pal.NAMARI
		"doze":
			return Pal.SHU
	return Pal.SHIKKUI


static func compass(dx: int, dy: int) -> String:
	var ns := "南" if dy > 0 else ("北" if dy < 0 else "")
	var ew := "東" if dx > 0 else ("西" if dx < 0 else "")
	return ns + ew if ns + ew != "" else "北"


func wind_effect_line() -> String:
	var wd := game.wind_of()
	return "煙は%sへ（%sの風）" % [compass(wd[0], wd[1]), wd[2]]


func tool_cells(tool: String, x: int, y: int) -> Array:
	if tool == "coal":
		var out := []
		for c in [Vector2i(x, y), Vector2i(x + 1, y), Vector2i(x, y + 1), Vector2i(x + 1, y + 1)]:
			if MachiSim.in_b(c.x, c.y):
				out.append({"x": c.x, "y": c.y})
		return out
	return [{"x": x, "y": y}]


func update_ghost() -> void:
	if ui_phase != "play" and ui_phase != "kessan" and ui_phase != "city":
		city.set_ghost([])
		return
	var cells := []
	if drag_rect:
		var dr: Dictionary = drag_rect
		for y in range(mini(dr.y0, dr.y1), maxi(dr.y0, dr.y1) + 1):
			for x in range(mini(dr.x0, dr.x1), maxi(dr.x0, dr.x1) + 1):
				if MachiSim.in_b(x, y):
					var c := game.cost_of(selected_tool, x, y)
					cells.append({"x": x, "y": y, "valid": not is_inf(c) and c <= game.funds, "color": ghost_color(selected_tool)})
	elif hover_cell and MachiSim.in_b(hover_cell.x, hover_cell.y):
		var valid := game.legal_build(selected_tool, hover_cell.x, hover_cell.y)
		for c in tool_cells(selected_tool, hover_cell.x, hover_cell.y):
			c.valid = valid
			c.color = ghost_color(selected_tool)
			cells.append(c)
		if (selected_tool == "ind" or selected_tool == "coal") and valid:
			var wd := game.wind_of()
			for k in range(1, 4):
				var x: int = hover_cell.x + wd[0] * k
				var y: int = hover_cell.y + wd[1] * k
				if MachiSim.in_b(x, y):
					cells.append({"x": x, "y": y, "valid": true, "color": Pal.SMOKE})
	if game.month == 0 and player_actions == 0 and not drag_rect: # the end of the 県道 at the river: start building here
		@warning_ignore("integer_division")
		var ey := game.edge_road / W
		var ex := game.edge_road % W
		while ex + 1 < W and game.t[MachiSim.idx(ex + 1, ey)] == MachiSim.T_ROAD:
			ex += 1
		cells.append({"x": ex, "y": ey, "valid": true, "color": Pal.POWER_ON})
	city.set_ghost(cells)
	update_preview_panel()


func update_preview_panel(force_text := "") -> void:
	if hover_cell == null or ui_phase == "title" or ui_phase == "result":
		ui.preview.visible = false
		return
	var cost := 0.0
	var nn := 1
	if drag_rect:
		var pc := game.paint_cost(selected_tool, drag_rect.x0, drag_rect.y0, drag_rect.x1, drag_rect.y1)
		cost = pc.x
		nn = int(pc.y)
	else:
		cost = game.cost_of(selected_tool, hover_cell.x, hover_cell.y)
	var effect: String = TOOL_EFFECT.get(selected_tool, "")
	if selected_tool == "ind" or selected_tool == "coal":
		effect += "・" + wind_effect_line()
	if is_inf(cost):
		effect = "置けません"
	elif cost > game.funds:
		effect = "資金不足"
	ui.n.prev_tool.text = MachiSim.TOOLS[selected_tool].label
	ui.n.prev_cost.text = ("%s万円%s" % [comma(cost), ("・%d区画" % nn) if nn > 1 else ""]) if not is_inf(cost) else "—"
	ui.n.prev_effect.text = force_text if force_text != "" else effect
	ui.preview.visible = true
	place_preview(hover_cell.x + (0.5 if selected_tool == "coal" else 0.0), hover_cell.y + (0.5 if selected_tool == "coal" else 0.0))


## The preview tag sits just above the ghost lot (ISLANDERS shows the result where you are about to place),
## kept inside the screen and off the UI clusters; when there is no room above, it goes below the lot.
func place_preview(x: float, y: float) -> void:
	var sp := screen_of(CityRender.tile_pos(x, y, 0.15))
	var el := ui.preview
	var sz := el.get_combined_minimum_size()
	el.size = sz
	var lift := 64.0 if coarse else 26.0
	var rects: Array[Rect2] = []
	for c in [ui.town_card, ui.time_card, ui.money_card, ui.tool_bar, ui.advisor]:
		if c.is_visible_in_tree():
			rects.append(Rect2(c.position, c.size).grow(4.0))
	var hit := func(l: float, t: float) -> bool:
		var r := Rect2(l, t, sz.x, sz.y)
		for q in rects:
			if q.intersects(r):
				return true
		return false
	var left := clampf(sp.x - sz.x / 2.0, 8.0, css.x - sz.x - 8.0)
	var top := sp.y - lift - sz.y
	if top < 8.0 or hit.call(left, top):
		top = sp.y + 22.0
	if top + sz.y > css.y - 8.0 or hit.call(left, top):
		top = clampf(sp.y - lift - sz.y, 8.0, css.y - sz.y - 8.0)
	el.position = Vector2(roundf(left), roundf(top))


func screen_of(p: Vector3) -> Vector2:
	if not view.camera.is_inside_tree():
		return Vector2.ZERO
	var wp := view.camera.unproject_position(p)
	return Vector2(wp.x * css.x / view.world_px.x, wp.y * css.y / view.world_px.y)


func show_tax_preview(d: int) -> void:
	var now := MachiSim.tax_effect(game.tax)
	var before_tax := game.tax + (1 if game.tax > 0 and d < 0 else (-1 if game.tax < 20 and d > 0 else 0))
	var diff := roundi(now - MachiSim.tax_effect(before_tax))
	ui.preview.visible = true
	ui.n.prev_tool.text = "税率"
	ui.n.prev_cost.text = "%d%%" % game.tax
	ui.n.prev_effect.text = "需要 %s%d" % ["＋" if diff >= 0 else "−", absi(diff)]
	var r := Rect2(ui.money_card.position, ui.money_card.size)
	var sz := ui.preview.get_combined_minimum_size()
	ui.preview.size = sz
	ui.preview.position = Vector2(roundf(clampf(r.get_center().x - sz.x / 2.0, 8.0, css.x - sz.x - 8.0)), roundf(r.end.y + 8.0))
	schedule(func(): update_ghost(), 1.5)


# ---- HUD ---------------------------------------------------------------------------------------------------------
func update_hud() -> void:
	ui.n.date.text = format_date()
	ui.n.funds.text = funds_format(game.funds)
	ui.n.appr.text = "%d%%" % roundi(game.approval)
	ui.n.pop.text = "%s人" % comma(game.pop)
	var left := maxi(0, MachiSim.GOAL_POP - game.pop)
	var is_city := game.city_month >= 0
	ui.n.goal.text = "市制施行済み" if is_city else "市まで あと%s人" % comma(left)
	ui.n.goal_bar.ratio = clampf(float(game.pop) / MachiSim.GOAL_POP, 0.0, 1.0)
	ui.n.goal_bar.queue_redraw()
	ui.n.town_name.text = "鷺ノ浦市" if is_city else "鷺ノ浦町" # the town card is renamed the month it becomes a city
	ui.n.rank.text = "市" if is_city else "町"
	ui.n.rank.add_theme_color_override("font_color", Pal.SHU if is_city else Pal.SUMI)
	ui.n.rank_box.add_theme_stylebox_override("panel", UI.PaperBox.new(Pal.KAMI, 0.0, 2.0, Vector4(4, 0, 4, 0), 0.0, Pal.SHU if is_city else Pal.SUMI))
	# this fiscal year's income minus upkeep so far (construction excluded); right after 決算, last year's
	var this_year := game.year_income != 0 or game.year_upkeep != 0
	var net := 0
	if this_year:
		net = game.year_income - game.year_upkeep
	elif not game.last_year.is_empty():
		net = game.last_year.income - game.last_year.upkeep
	ui.n.flow_lbl.text = "今年度の収支" if this_year or game.last_year.is_empty() else "前年度の収支"
	ui.n.flow.text = ("＋" if net > 0 else ("" if net < 0 else "±")) + funds_format(net)
	ui.n.flow.add_theme_color_override("font_color", Pal.BENI if net < 0 else Pal.SUMI)
	ui.n.flow.set_meta("base_color", Pal.BENI if net < 0 else Pal.SUMI)
	for k in [["res", game.valve_r], ["com", game.valve_c], ["ind", game.valve_i]]:
		var m: UI.Meter = ui.n["meter_" + k[0]]
		m.v = k[1]
		m.queue_redraw()
	var wd := game.wind_of()
	ui.n.wind.text = "%sの風" % wd[2]
	var rot := -atan2(float(wd[0]), float(wd[1]))
	ui.n.wind_arrow.rotation = rot
	ui.n.legend_wind.rotation = rot
	ui.n.tax.text = "税率 %d%%" % game.tax
	update_ticker()
	ui._place_hud()


func update_ticker() -> void:
	var line := ""
	if not game.problems.is_empty():
		line = PROBLEM_LINE.get(game.problems[0][0], "")
	if line == "":
		var vals := MachiAgents.sort_desc([[game.valve_r, "住宅地が足りません"], [game.valve_c, "商業地が足りません"], [game.valve_i, "工業地が足りません"]])
		if vals[0][0] > 350.0:
			line = vals[0][1]
	# a message shows for 6 s when it changes and again every 30 s while it lasts
	if line != ticker_line:
		ticker_line = line
		ticker_until = ui_time + 6.0
		ticker_next = ui_time + 30.0
	elif line != "" and ui_time >= ticker_next:
		ticker_until = ui_time + 6.0
		ticker_next = ui_time + 30.0
	ui.n.ticker.text = line
	var hide := line == "" or ui_time > ticker_until or ui_phase in ["title", "result", "kessan", "city"] or ui.advisor.visible or ui.preview.visible
	ui.ticker.visible = not hide
	if ui.ticker.visible:
		ui._place_cards()


func update_advisor() -> void:
	if player_actions < ADVISOR.size() and game.month <= 3 and ui_phase != "title":
		ui.n.advisor.text = ADVISOR[player_actions]
		ui.advisor.visible = true
	else:
		ui.advisor.visible = false
	ui._place_cards()


func update_overlay_legend() -> void:
	if overlay_name == "none":
		ui.legend.visible = false
		return
	ui.n.legend_name.text = OVERLAY_NAME[overlay_name]
	var colors: Array
	if overlay_name == "power":
		colors = [Pal.POWER_OFF, Color("#566378"), Color("#73806d"), Color("#a99b62"), Pal.POWER_ON]
	elif overlay_name == "use":
		colors = [Pal.WAKANAE, Pal.ZONE_RES, Pal.ZONE_COM, Pal.ZONE_IND, Pal.NAMARI]
	else:
		colors = Pal.RAMPS.get(overlay_name, Pal.RAMPS.pollution)
	ui.n.steps.colors = colors
	ui.n.steps.queue_redraw()
	ui.n.legend_wind.visible = overlay_name == "pollution"
	ui.legend.visible = true
	ui._place_cards()


func set_overlay(name: String) -> void:
	overlay_name = name
	ui.n.map_state.text = OVERLAY_NAME.get(name, "なし")
	city.set_overlay(name)
	update_overlay_legend()
	audio.play("ui_tick")


func cycle_overlay() -> void:
	var i := OVERLAY_ORDER.find(overlay_name)
	set_overlay(OVERLAY_ORDER[(i + 1) % OVERLAY_ORDER.size()])


# ---- building ----------------------------------------------------------------------------------------------------
static func sound_for_tool(tool: String) -> String:
	if tool == "road":
		return "place_road"
	if tool == "res" or tool == "com" or tool == "ind":
		return "place_zone"
	if tool == "doze":
		return "bulldoze"
	return "place_plant"


func pop_at(text: String, p: Vector3) -> void:
	var sp := screen_of(p)
	fx.popup(text, clampf(sp.x / css.x, 0.05, 0.95), clampf((sp.y - 40.0) / css.y, 0.05, 0.9))


func perform_build(tool: String, x: int, y: int) -> bool:
	if not game.legal_build(tool, x, y):
		return false
	var c := game.cost_of(tool, x, y)
	if not game.build(tool, x, y):
		return false
	player_actions += 1
	city.note_build(x, y)
	city.sync(game)
	var p := CityRender.tile_pos(x, y, 0.08)
	fx.spawn_placement(p, tool == "coal")
	pop_at("−%s万円" % comma(c), p)
	audio.play(sound_for_tool(tool))
	update_advisor()
	update_hud()
	update_ghost()
	return true


func perform_paint(tool: String, x0: int, y0: int, x1: int, y1: int) -> int:
	var before := {}
	for y in range(mini(y0, y1), maxi(y0, y1) + 1):
		for x in range(mini(x0, x1), maxi(x0, x1) + 1):
			if game.t[MachiSim.idx(x, y)] != 0:
				before[MachiSim.idx(x, y)] = true
	var cost := game.paint_cost(tool, x0, y0, x1, y1).x
	var nn := game.paint(tool, x0, y0, x1, y1)
	if nn == 0:
		return 0
	player_actions += nn
	var cx := 0.0
	var cy := 0.0
	var cn := 0
	for y in range(mini(y0, y1), maxi(y0, y1) + 1):
		for x in range(mini(x0, x1), maxi(x0, x1) + 1):
			var i := MachiSim.idx(x, y)
			if game.t[i] != 0 and not before.has(i):
				city.note_build(x, y)
				cx += x
				cy += y
				cn += 1
	city.sync(game)
	if cn:
		var p := CityRender.tile_pos(cx / cn, cy / cn, 0.08)
		fx.spawn_placement(p, false)
		pop_at("−%s万円" % comma(cost), p)
	audio.play(sound_for_tool(tool))
	update_advisor()
	update_hud()
	return nn


# ---- phases ------------------------------------------------------------------------------------------------------
func enter_phase(name: String) -> void:
	ui_phase = name
	ui.title_screen.visible = name == "title"
	ui.how_screen.visible = false
	ui.hud.visible = name != "title" and name != "result"
	ui.tool_bar.visible = name != "title" and name != "result"
	ui.result_screen.visible = name == "result"
	if name != "result":
		ui.kessan_card.visible = false
		ui.city_stamp.visible = false
	ui.layout(css, coarse)
	refit()
	if name == "title":
		audio.scene("title")
	if name == "play":
		audio.scene("play")
	if name == "result":
		audio.scene("result")
	update_advisor()
	update_ticker()


func reset_run(s: int, to_title := false) -> MachiSim:
	seed_value = s & 0xFFFFFFFF
	if seed_value == 0:
		seed_value = 1
	game = MachiSim.new_game(seed_value)
	month_acc = 0.0
	ui_time = 0.0
	timers = []
	hover_cell = null
	preview_cell = null
	drag_rect = null
	ticker_line = ""
	speed_mode = "pause"
	selected_tool = "road"
	player_actions = 0
	result_data = null
	result_shown = false
	qa_hold_cards = false
	closeup_mode = false
	closeup_target = null
	previous_problems = {}
	bot_policy = MachiAgents.informed(s) if bot else null
	bot_done_for_month = not bot
	bot_timer = -1.0
	overlay_name = "none"
	city.set_overlay("none")
	update_overlay_legend()
	ui.n.map_state.text = "なし"
	for t in ui.tool_buttons:
		if t != "map":
			ui.set_selected(ui.tool_buttons[t], t == selected_tool)
	view.target = Vector3.ZERO
	view.zoom = 1.0
	fx.reset(seed_value)
	fx.clear_transients()
	ui.kessan_card.visible = false
	ui.city_stamp.visible = false
	city.sync(game)
	if to_title and rec == 0: # the title shows what this town can become (display only; はじめる re-syncs the real empty game)
		if title_town == null or title_town.seed != seed_value:
			title_town = TitleTown.load_or_play(seed_value)
		city.sync(title_town)
	update_hud()
	update_ghost()
	enter_phase("title" if to_title else "play")
	set_speed("pause")
	view.dist = view.fit_dist
	view.pitch = View.PITCH
	update_camera(0.0, true)
	return game


func start_game() -> void:
	if ui_phase == "title":
		reset_run(seed_value, false)
	enter_phase("play")
	audio.play("ui_tick")


func set_speed(mode: String) -> void:
	speed_mode = mode
	for k in ui.speed_buttons:
		ui.set_selected(ui.speed_buttons[k], k == mode)
	update_hud()


func cycle_speed() -> void:
	set_speed("normal" if speed_mode == "pause" else ("fast" if speed_mode == "normal" else "pause"))


func select_tool(tool: String) -> void:
	if not MachiSim.TOOLS.has(tool):
		return
	selected_tool = tool
	for k in ui.tool_buttons:
		if k != "map":
			ui.set_selected(ui.tool_buttons[k], k == tool)
	preview_cell = null
	audio.play("ui_tick")
	update_ghost()


func change_tax(d: int) -> void:
	var nt := clampi(game.tax + d, 0, 20)
	if nt == game.tax:
		return
	game.set_tax(nt)
	audio.play("ui_tick")
	update_hud()
	show_tax_preview(d)


func show_kessan(permanent := false) -> void:
	var y: Dictionary = game.last_year if not game.last_year.is_empty() else {"income": 0, "upkeep": 0, "net": 0, "pop": game.pop}
	ui.n.k_income.text = funds_format(y.income)
	ui.n.k_upkeep.text = funds_format(y.upkeep)
	ui.n.k_net.text = ("＋" if y.net > 0 else "") + funds_format(y.net)
	ui.n.kessan_title.text = "%d年度 決算" % (MachiSim.date_of(game.month).x - 1)
	ui.n.kessan_hint.text = "タップで閉じる" if coarse else "クリックで閉じる"
	var prev: int = game.pop_hist[game.month - 13] if game.month >= 13 else 0
	var dp: int = y.pop - prev # the year's change (Sakurai: goal in front of the player)
	ui.n.k_pop.text = "%s人（%s%s）" % [comma(y.pop), "＋" if dp >= 0 else "−", comma(absi(dp))]
	for c in ui.n.voices.get_children():
		c.queue_free()
	var voices: Array = []
	for p in game.problems.slice(0, 2):
		if PROBLEM_LINE.has(p[0]):
			voices.append(PROBLEM_LINE[p[0]])
	if voices.is_empty():
		voices = ["特になし"]
	var inner := (css.x - 16.0 - 26.0) if ui.phone else (minf(266.0, css.x - 16.0) - 32.0)
	for v in voices:
		var l := ui.lbl(v, ui.f_zen_m, 15)
		l.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
		l.custom_minimum_size = Vector2(inner, 0)
		ui.n.voices.add_child(l)
	ui.kessan_card.visible = true
	ui._place_cards()
	ui_phase = "kessan"
	audio.play("kessan")
	if not permanent and not qa_hold_cards:
		schedule(func():
			ui.kessan_card.visible = false
			if ui_phase == "kessan":
				ui_phase = "play", 1.5)


func hide_kessan() -> void:
	ui.kessan_card.visible = false
	if ui_phase == "kessan":
		ui_phase = "play"
	audio.play("ui_tick")


func show_city_moment(permanent := false) -> void:
	ui.city_stamp.visible = true
	ui._place_cards()
	ui_phase = "city"
	fx.city_moment()
	audio.play("city_fanfare")
	if not permanent:
		schedule(func():
			ui.city_stamp.visible = false
			if ui_phase == "city":
				ui_phase = "play", 1.9)


func show_result() -> void:
	if result_shown:
		return
	result_shown = true
	result_data = game.result_of()
	var bankrupt := game.end_reason == "bankrupt"
	ui.n.rank_stamp.text = "財政破綻" if bankrupt else result_data.rank
	ui.n.rank_stamp_panel.set_meta("loss", result_data.rank == "不可" or bankrupt)
	ui.n.rank_stamp_panel.set_meta("long", bankrupt)
	ui.n.result_title.text = ("%sまでの記録" % format_date()) if bankrupt else "12年の記録"
	ui.n.r_pop.text = "%s人" % comma(result_data.pop)
	ui.n.r_appr.text = "%d%%" % result_data.approval
	ui.n.r_year.text = ("%d年" % result_data.city_year) if result_data.city else "—"
	ui.n.r_funds.text = funds_format(result_data.funds)
	ui.n.result_note.text = "決算で資金が不足" if bankrupt else "人口5万は市の第一条件"
	enter_phase("result")
	audio.play("result_good" if result_data.rank == "優" or result_data.rank == "良" else "result_bad")
	if bankrupt:
		fx.bankruptcy()


func handle_month_events(events: Array) -> void:
	audio.play("month_tick")
	city.note_events(events)
	city.sync(game)
	var ups := 0
	for e in events:
		if e.k == "up" and ups < 3:
			audio.play("build_up")
			ups += 1
		if e.k == "city":
			show_city_moment()
		if e.k == "kessan" and (rec == 0 or game.month == 12 or game.over): # the video shows the first card only (and the last)
			show_kessan()
	var now_keys := {}
	for p in game.problems:
		now_keys[p[0]] = true
	for k in now_keys:
		if not previous_problems.has(k):
			audio.play("alert")
			break
	previous_problems = now_keys
	update_advisor()
	update_hud()
	update_ghost()
	if game.over:
		schedule(func(): show_result(), 0.45 if game.end_reason == "bankrupt" else 0.8)


func month_duration() -> float:
	if rec > 0:
		return 1.0
	return 0.6 if speed_mode == "fast" else 2.0


# Record bot: the informed policy decides the month's builds at once (same order as playEpisode: act, then step);
# the screen shows them like a player would: tool lit, a ~0.45 s ghost on the first lot, then the pop, dust and sound.
func update_bot(dt: float) -> void:
	if not bot or game.over or ui_phase == "title" or ui_phase == "result":
		return
	if bot_done_for_month:
		return
	if bot_timer < 0.0:
		var n0 := game.events.size()
		if bot_policy == null:
			bot_policy = MachiAgents.informed(seed_value)
		bot_policy.act(game)
		bot_pending = []
		for e in game.events.slice(n0):
			if e.k == "build":
				bot_pending.append(e)
		if not bot_pending.is_empty():
			var e: Dictionary = bot_pending[0]
			for k in ui.tool_buttons:
				if k != "map":
					ui.set_selected(ui.tool_buttons[k], k == e.tool)
			var cells := []
			for c in tool_cells(e.tool, e.x, e.y):
				c.valid = true
				c.color = ghost_color(e.tool)
				cells.append(c)
			city.set_ghost(cells)
			ui.n.prev_tool.text = MachiSim.TOOLS[e.tool].label
			ui.n.prev_cost.text = "%s万円%s" % [comma(MachiSim.TOOLS[e.tool].cost), ("・%d区画" % bot_pending.size()) if bot_pending.size() > 1 else ""]
			ui.n.prev_effect.text = TOOL_EFFECT[e.tool] + (("・" + wind_effect_line()) if e.tool == "ind" or e.tool == "coal" else "")
			ui.preview.visible = true
			place_preview(e.x + (0.5 if e.tool == "coal" else 0.0), e.y + (0.5 if e.tool == "coal" else 0.0))
			bot_ghost_on = true
		bot_timer = 0.45 if not bot_pending.is_empty() else 0.0
	bot_timer -= dt
	if bot_timer <= 0.0:
		bot_done_for_month = true
		bot_timer = -1.0
		if not bot_pending.is_empty():
			var e: Dictionary = bot_pending[0]
			player_actions += 1
			update_advisor()
			city.note_events(bot_pending)
			audio.play(sound_for_tool(e.tool))
			var p := CityRender.tile_pos(e.x + (0.5 if e.tool == "coal" else 0.0), e.y + (0.5 if e.tool == "coal" else 0.0), 0.08)
			fx.spawn_placement(p, e.tool == "coal")
		bot_pending = []
		if bot_ghost_on:
			bot_ghost_on = false
			ui.preview.visible = false
			city.set_ghost([])
		city.sync(game)
		update_hud()


func month_float() -> float:
	return game.month + month_acc / maxf(0.001, month_duration())


func update_simulation(raw_dt: float) -> void:
	if paused_for_shot:
		return
	var dt := raw_dt * 0.2 if fx.hitstop > 0.0 else raw_dt
	update_bot(raw_dt)
	if (ui_phase == "play" or ui_phase == "kessan" or ui_phase == "city") and speed_mode != "pause" and not game.over:
		month_acc += dt
		var dur := month_duration()
		if month_acc >= dur:
			month_acc -= dur
			if bot:
				bot_done_for_month = false
				bot_timer = -1.0
			game.step()
			handle_month_events(game.events)
			if bot:
				bot_done_for_month = false
				bot_timer = -1.0
	if rec > 0:
		_rec_director(month_float())


func schedule(fn: Callable, delay: float) -> void:
	timers.append({"at": ui_time + delay, "fn": fn})


func run_timers() -> void:
	var i := 0
	while i < timers.size():
		if timers[i].at <= ui_time:
			var f: Callable = timers[i].fn
			timers.remove_at(i)
			f.call()
		else:
			i += 1


# ---- frame -------------------------------------------------------------------------------------------------------
func _process(delta: float) -> void:
	if rec > 0:
		_rec_process()
		return
	frame(clampf(delta, 0.001, 0.06))


func frame(raw_dt: float) -> void:
	ui_time += raw_dt
	run_timers()
	update_simulation(raw_dt)
	if ui_phase != "title":
		update_ticker()
	city.update(game, raw_dt * 0.25 if fx.hitstop > 0.0 else raw_dt, view.camera)
	fx.update(raw_dt)
	update_camera(raw_dt)
	audio.drive(float(game.pop) / MachiSim.GOAL_POP, ui_phase != "title" and ui_phase != "result")
	audio.update(raw_dt)
	if quality.auto:
		quality.acc += raw_dt
		quality.frames += 1
		if quality.acc >= 2.0:
			var avg_ms: float = quality.acc / quality.frames * 1000.0
			if quality.tier == "high" and avg_ms > 18.5:
				quality.tier = "low"
				_apply_quality()
			quality.acc = 0.0
			quality.frames = 0


# ---- UI actions and input ----------------------------------------------------------------------------------------
func _on_ui(name: String, arg: Variant) -> void:
	match name:
		"start":
			start_game()
		"how":
			ui.how_screen.visible = true
			ui._place_how()
			audio.play("ui_tick")
		"close_how":
			ui.how_screen.visible = false
			audio.play("ui_tick")
		"sound":
			audio.toggle_mute()
			update_sound_label()
		"tool":
			select_tool(arg)
		"map":
			cycle_overlay()
		"tax":
			change_tax(arg)
		"speed":
			set_speed(arg)
		"kessan_close":
			hide_kessan()
		"retry":
			restart_same()
		"new_town":
			restart_new()
		"relayout":
			refit()


func update_sound_label() -> void:
	ui.n.sound.icon = ui.icon_tex("sound_off" if audio.muted else "sound_on")
	ui.n.sound.set_meta("icon_name", "sound_off" if audio.muted else "sound_on")
	ui.n.sound.text = "音 なし" if audio.muted else "音 あり"


func restart_same() -> void:
	reset_run(seed_value, false)
	enter_phase("play")
	audio.play("ui_tick")


func restart_new() -> void:
	reset_run((seed_value * 48271 + 97) % 2147483646 + 1, false)
	enter_phase("play")
	audio.play("ui_tick")


func _unhandled_key_input(e: InputEvent) -> void:
	if not (e is InputEventKey) or not e.pressed or e.echo:
		return
	var k: Key = e.physical_keycode
	if (k == KEY_ENTER or k == KEY_KP_ENTER) and ui_phase == "title":
		start_game()
	elif k == KEY_SPACE and ui_phase != "title":
		set_speed("normal" if speed_mode == "pause" else "pause")
	elif k == KEY_F and ui_phase != "title":
		cycle_speed()
	elif k == KEY_M:
		audio.toggle_mute()
		update_sound_label()
	elif (k == KEY_O or k == KEY_0) and ui_phase != "title":
		cycle_overlay()
	elif k == KEY_R and ui_phase == "result":
		restart_same()
	elif k >= KEY_1 and k <= KEY_9 and ui_phase != "title":
		select_tool(TOOL_ORDER[k - KEY_1])
	elif k == KEY_ESCAPE:
		if ui.how_screen.visible:
			ui.how_screen.visible = false
		elif ui_phase == "kessan":
			hide_kessan()
	get_viewport().set_input_as_handled()


func paintable(tool: String) -> bool:
	return tool == "road" or tool == "res" or tool == "com" or tool == "ind"


## The board cell under a CSS-pixel point. Camera3D.project_ray_normal ignores frustum_offset (it uses the symmetric
## half extents), so the ray comes from the inverse of the real projection.
func pick(p: Vector2) -> Dictionary:
	var inv := view.camera.get_camera_projection().inverse()
	var ndc := Vector2(p.x / css.x * 2.0 - 1.0, 1.0 - p.y / css.y * 2.0)
	var a := inv * Vector4(ndc.x, ndc.y, -1.0, 1.0)
	var b := inv * Vector4(ndc.x, ndc.y, 1.0, 1.0)
	var xf: Transform3D = view.camera.global_transform
	var o := xf * (Vector3(a.x, a.y, a.z) / a.w)
	var d := (xf * (Vector3(b.x, b.y, b.z) / b.w) - o).normalized()
	return city.pick_ray(o, d)


func pan_by(dx: float, dy: float) -> void:
	var scale := view.dist * 2.0 * tan(deg_to_rad(View.FOV) / 2.0) / maxf(1.0, css.y)
	var b := view.camera.global_transform.basis
	var right := Vector3(b.x.x, 0, b.x.z).normalized()
	var up := Vector3(b.y.x, 0, b.y.z).normalized()
	view.target += right * (-dx * scale)
	view.target += up * (dy * scale)
	var lim := 12.0 * maxf(0.0, 1.0 - 1.0 / maxf(1.0, 1.0 / view.zoom)) + 4.0
	view.target.x = clampf(view.target.x, -lim, lim)
	view.target.z = clampf(view.target.z, -lim, lim)


func _unhandled_input(e: InputEvent) -> void:
	if ui_phase == "title" or ui_phase == "result":
		return
	if e is InputEventScreenTouch:
		_pointer(e.index, e.position, e.pressed, 0, true)
	elif e is InputEventScreenDrag:
		_move(e.index, e.position)
	elif e is InputEventMouseButton:
		if e.button_index == MOUSE_BUTTON_WHEEL_UP and e.pressed:
			view.zoom = clampf(view.zoom * 0.92, 0.35, 1.25)
		elif e.button_index == MOUSE_BUTTON_WHEEL_DOWN and e.pressed:
			view.zoom = clampf(view.zoom * 1.09, 0.35, 1.25)
		elif e.button_index in [MOUSE_BUTTON_LEFT, MOUSE_BUTTON_RIGHT, MOUSE_BUTTON_MIDDLE] and not e.device == InputEvent.DEVICE_ID_EMULATION:
			_pointer(-1, e.position, e.pressed, 0 if e.button_index == MOUSE_BUTTON_LEFT else (2 if e.button_index == MOUSE_BUTTON_RIGHT else 1), false)
	elif e is InputEventMouseMotion and e.device != InputEvent.DEVICE_ID_EMULATION:
		_move(-1, e.position)


func _pointer(id: int, pos: Vector2, pressed: bool, button: int, touch: bool) -> void:
	if pressed:
		pointers[id] = {"x": pos.x, "y": pos.y, "button": button}
		if pointers.size() == 2:
			var ps: Array = pointers.values()
			pinch = {"d": Vector2(ps[0].x - ps[1].x, ps[0].y - ps[1].y).length(), "zoom": view.zoom}
			pointer_start = null
			dragging_paint = false
			panning = false
			return
		var cell := pick(pos)
		pointer_start = {"x": pos.x, "y": pos.y, "cell": cell, "button": button, "last": Vector2.ZERO}
		dragging_paint = false
		panning = false
		return
	pointers.erase(id)
	if pinch:
		if pointers.size() < 2:
			pinch = null
		return
	var cell := pick(pos)
	if dragging_paint and drag_rect:
		perform_paint(selected_tool, drag_rect.x0, drag_rect.y0, drag_rect.x1, drag_rect.y1)
		drag_rect = null
		dragging_paint = false
		pointer_start = null
		update_ghost()
		return
	if panning:
		panning = false
		pointer_start = null
		return
	if pointer_start == null:
		return
	var sc: Dictionary = pointer_start.cell
	if not cell.is_empty() and not cell.outside and not sc.is_empty() and not sc.outside and cell.x == sc.x and cell.y == sc.y:
		var same_preview: bool = preview_cell != null and preview_cell.x == cell.x and preview_cell.y == cell.y
		if same_preview or selected_tool == "doze":
			if perform_build(selected_tool, cell.x, cell.y):
				preview_cell = null
		else:
			preview_cell = {"x": cell.x, "y": cell.y}
		hover_cell = {"x": cell.x, "y": cell.y}
		update_ghost()
	elif not cell.is_empty() and not cell.outside:
		hover_cell = {"x": cell.x, "y": cell.y}
		preview_cell = {"x": cell.x, "y": cell.y}
		update_ghost()
	pointer_start = null


func _move(id: int, pos: Vector2) -> void:
	if pointers.has(id):
		pointers[id].x = pos.x
		pointers[id].y = pos.y
	if pinch and pointers.size() >= 2:
		var ps: Array = pointers.values()
		var d := Vector2(ps[0].x - ps[1].x, ps[0].y - ps[1].y).length()
		view.zoom = clampf(pinch.zoom * pinch.d / maxf(20.0, d), 0.35, 1.25)
		return
	var cell := pick(pos)
	if pointer_start == null:
		hover_cell = {"x": cell.x, "y": cell.y} if not cell.is_empty() and not cell.outside else null
		update_ghost()
		return
	var dx: float = pos.x - pointer_start.x
	var dy: float = pos.y - pointer_start.y
	var moved := Vector2(dx, dy).length()
	var sc: Dictionary = pointer_start.cell
	if not dragging_paint and not panning and moved > 9.0:
		if pointer_start.button == 1 or pointer_start.button == 2 or not paintable(selected_tool):
			panning = true
		elif not sc.is_empty() and not sc.outside and paintable(selected_tool):
			dragging_paint = true
			drag_rect = {"x0": sc.x, "y0": sc.y, "x1": sc.x, "y1": sc.y}
		else:
			panning = true
	if dragging_paint and not cell.is_empty():
		drag_rect.x1 = clampi(cell.x, 0, W - 1)
		drag_rect.y1 = clampi(cell.y, 0, H - 1)
		hover_cell = {"x": drag_rect.x1, "y": drag_rect.y1}
		update_ghost()
	elif panning:
		var last: Vector2 = pointer_start.last
		pan_by(dx - last.x, dy - last.y)
	elif not cell.is_empty() and not cell.outside:
		hover_cell = {"x": cell.x, "y": cell.y}
		update_ghost()
	pointer_start.last = Vector2(dx, dy)


# ---- QA states (every state comes from the real simulation core) -------------------------------------------------
func simulate_to(s: int, target: int) -> MachiSim:
	var g := MachiSim.new_game(s)
	var pol := MachiAgents.informed(s)
	var guard := 0
	while not g.over and g.month < target and guard < 500:
		pol.act(g)
		g.step()
		guard += 1
	return g


func install_game(g: MachiSim, speed := "pause") -> void:
	game = g
	seed_value = g.seed
	result_data = null
	result_shown = false
	qa_hold_cards = false
	ui.kessan_card.visible = false
	ui.city_stamp.visible = false
	ui.result_screen.visible = false
	month_acc = 0.0
	hover_cell = null
	preview_cell = null
	drag_rect = null
	closeup_mode = false
	closeup_target = null
	ticker_line = ""
	enter_phase("play")
	set_overlay("none")
	set_speed(speed)
	city.sync(game)
	update_hud()
	update_ghost()


## the densest mixed street: R lvl 3-4 next to a C block
func densest_street() -> Vector2i:
	var best := Vector2i(-1, -1)
	var bs := -1.0
	for y in range(2, H - 2):
		for x in range(2, W - 2):
			var s := 0.0
			for yy in range(y - 2, y + 3):
				for xx in range(x - 2, x + 3):
					var j := MachiSim.idx(xx, yy)
					var t := game.t[j]
					var l := game.lvl[j]
					if t == MachiSim.T_RES and l >= 3:
						s += 2.0
					elif t == MachiSim.T_COM and l >= 2:
						s += 2.5
					elif t == MachiSim.T_ROAD:
						s += 0.4
					elif t != 0:
						s += 0.6
			if s > bs:
				bs = s
				best = Vector2i(x, y)
	return best


func find_legal_cell(tool := "road") -> Variant:
	var ex := game.edge_road % W
	@warning_ignore("integer_division")
	var ey := game.edge_road / W
	var best = null
	var bd := 1e9
	for y in H:
		for x in W:
			if not game.legal_build(tool, x, y):
				continue
			var d := Vector2(x - ex - 3, y - ey).length() + Vector2(x - W / 2.0, y - H / 2.0).length() * 0.15
			if d < bd:
				bd = d
				best = {"x": x, "y": y}
	return best


func qa_set_state(name: String) -> Dictionary:
	fx.clear_transients()
	ui.how_screen.visible = false
	match name:
		"title":
			reset_run(initial_seed, true)
		"play-early":
			install_game(simulate_to(initial_seed, 3), "pause")
			select_tool("road")
			hover_cell = find_legal_cell("road")
			if hover_cell == null:
				hover_cell = {"x": 4, "y": 10}
			preview_cell = hover_cell.duplicate()
			update_ghost()
		"play-mid":
			install_game(simulate_to(initial_seed, 52), "normal")
			hover_cell = null
			update_ghost()
		"overlay-pollution", "overlay-landvalue":
			install_game(simulate_to(initial_seed, 64), "normal")
			set_overlay("pollution" if name == "overlay-pollution" else "landvalue")
		"kessan":
			install_game(simulate_to(initial_seed, 36), "pause")
			qa_hold_cards = true
			show_kessan(true)
		"city":
			install_game(simulate_to(2, 96), "normal")
			show_city_moment(true)
		"city-full", "closeup":
			install_game(MachiAgents.play_episode(2, MachiAgents.informed(2)), "pause")
			result_shown = true # the full town is a performance/look state, not the result card
			ui.result_screen.visible = false
			ui_phase = "play"
			if name == "closeup":
				var b := densest_street()
				if b.x >= 0:
					closeup_target = CityRender.tile_pos(b.x, b.y, 0)
					closeup_mode = true
		"result-win", "result-loss":
			var g := MachiAgents.play_episode(2, MachiAgents.informed(2)) if name == "result-win" else MachiAgents.play_episode(1, MachiAgents.RandomPolicy.new(1))
			install_game(g, "pause")
			result_shown = false
			show_result()
	update_camera(1.0 / 60.0, true)
	await get_tree().process_frame
	if js_window:
		js_window.__stateDone = name
	return snapshot()


func snapshot() -> Dictionary:
	return {"phase": ui_phase, "month": game.month, "date": format_date(), "pop": game.pop, "funds": game.funds, "tax": game.tax, "speed": speed_mode,
		"counts": {"placed": game.placed}, "selectedTool": selected_tool, "hoverCell": hover_cell, "previewCell": preview_cell, "overlay": overlay_name,
		"muted": audio.muted, "transientCount": fx.transient_count(), "calls": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME),
		"triangles": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME), "quality": quality.tier,
		"corners": [cell_screen(0, 0), cell_screen(23, 0), cell_screen(0, 23), cell_screen(23, 23)].map(func(v): return [roundi(v.x), roundi(v.y)]),
		"hash": game.hash_js(), "result": result_data, "cityMonth": game.city_month, "over": game.over, "end": game.end_reason if game.end_reason != "" else null,
		"kessanVisible": ui.kessan_card.visible, "stampVisible": ui.city_stamp.visible, "legend": ui.legend.visible, "legendWind": ui.n.legend_wind.visible}


## Draw calls and triangles: the 3D world (main pass + shadow passes) is the budgeted number; the 2D UI and the
## post passes are reported apart.
func metrics() -> Dictionary:
	var rid := view.world_vp.get_viewport_rid()
	var vis_c := RenderingServer.viewport_get_render_info(rid, RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE, RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME)
	var vis_p := RenderingServer.viewport_get_render_info(rid, RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE, RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME)
	var sh_c := RenderingServer.viewport_get_render_info(rid, RenderingServer.VIEWPORT_RENDER_INFO_TYPE_SHADOW, RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME)
	var sh_p := RenderingServer.viewport_get_render_info(rid, RenderingServer.VIEWPORT_RENDER_INFO_TYPE_SHADOW, RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME)
	# the Compatibility counter reports no draw calls for the shadow pass (one orthogonal map): each shadow caster is one
	sh_c = maxi(sh_c, shadow_casters())
	var root := get_viewport().get_viewport_rid()
	var ui_c := RenderingServer.viewport_get_render_info(root, RenderingServer.VIEWPORT_RENDER_INFO_TYPE_CANVAS, RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME)
	return {"calls": vis_c + sh_c, "triangles": vis_p + sh_p, "main_calls": vis_c, "main_triangles": vis_p, "shadow_calls": sh_c, "shadow_triangles": sh_p,
		"ui_calls": ui_c, "total_calls": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME),
		"total_triangles": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME),
		"quality": quality.tier, "dpr": dpr, "world": [view.world_px.x, view.world_px.y], "css": [css.x, css.y],
		"fit": {"d": view.fit_dist, "ox": view.ox, "oy": view.oy, "dist": view.dist},
		"sun_to": -view.sun.global_transform.basis.z, "sun_pos": view.sun.global_position}


func shadow_casters() -> int:
	var n := 0
	for c in city.get_children():
		if c is MultiMeshInstance3D and c.visible and c.cast_shadow != GeometryInstance3D.SHADOW_CASTING_SETTING_OFF and c.multimesh.visible_instance_count > 0:
			n += 1
		elif c is MeshInstance3D and c.visible and c.mesh and c.cast_shadow != GeometryInstance3D.SHADOW_CASTING_SETTING_OFF:
			n += 1
	return n


func cell_screen(x: int, y: int) -> Vector2:
	return screen_of(CityRender.tile_pos(x, y, 0.05))


func find_line(tool := "road", nn := 4) -> Variant:
	@warning_ignore("integer_division")
	var ey := game.edge_road / W
	for dy in [2, -2, 3, -3, 4, -4, 5, -5]:
		var y: int = ey + dy
		if y < 0 or y >= H:
			continue
		for x in range(1, W - nn + 1):
			var ok := true
			for k in nn:
				if not game.legal_build(tool, x + k, y):
					ok = false
					break
			if ok:
				var out := []
				for k in nn:
					var sp := cell_screen(x + k, y)
					out.append({"x": x + k, "y": y, "sx": sp.x, "sy": sp.y})
				return out
	return null


# ---- JS bridge (QA harness, env API, record mode) ----------------------------------------------------------------
func _install_bridge() -> void:
	if not OS.has_feature("web"):
		return
	js_window = JavaScriptBridge.get_interface("window")
	js_cb = JavaScriptBridge.create_callback(_js_call)
	js_window.__godotCall = js_cb


func _ret(v: Variant) -> void:
	js_window.__godotRet = JSON.stringify(v)


func _js_call(args: Array) -> void:
	var a: Array = JSON.parse_string(str(args[0]))
	var name: String = a[0]
	match name:
		"ready":
			_ret(ready_flag)
		"snapshot":
			_ret(snapshot())
		"setState":
			_ret("pending")
			qa_set_state(a[1])
		"metrics":
			_ret(metrics())
		"setQuality":
			quality.tier = a[1]
			quality.auto = false
			_apply_quality()
			_ret(true)
		"cellScreen":
			var p := cell_screen(a[1], a[2])
			_ret({"x": p.x, "y": p.y})
		"findLine":
			_ret(find_line(a[1], a[2]))
		"findBuild":
			var c = find_legal_cell(a[1])
			if c:
				var p := cell_screen(c.x, c.y)
				c.screen = {"x": p.x, "y": p.y}
			_ret(c)
		"build":
			select_tool(a[1])
			_ret(perform_build(a[1], a[2], a[3]))
		"paint":
			select_tool(a[1])
			_ret(perform_paint(a[1], a[2], a[3], a[4], a[5]))
		"setPaused":
			paused_for_shot = bool(a[1])
			_ret(true)
		"hideText":
			ui.set_hide_text(bool(a[1]))
			_ret(true)
		"uiVisible":
			ui.visible = bool(a[1])
			_ret(true)
		"tilt":
			view.tilt_enabled = bool(a[1])
			_ret(true)
		"layout":
			_ret(ui.layout_report())
		"transients":
			_ret(fx.transient_count())
		"capture":
			_ret(_capture(int(a[1]), bool(a[2]) if a.size() > 2 else false))
		"envReset":
			_env = MachiSim.new_game(int(a[1]))
			_ret(_env.observe())
		"envLegal":
			_ret(_env.legal_actions())
		"envStep":
			var act = a[1]
			if act != null:
				if act.type == "tax":
					_env.set_tax(int(act.v))
				elif act.type == "build":
					_env.build(act.tool, int(act.x), int(act.y))
			_env.step()
			_ret({"obs": _env.observe(), "hash": _env.hash_js()})
		"envStatus":
			_ret({"done": _env.over, "end": _env.end_reason if _env.end_reason != "" else null, "month": _env.month, "pop": _env.pop, "funds": _env.funds,
				"hash": _env.hash_js(), "result": _env.result_of() if _env.over else null})
		"audioCheck":
			var out := {"loaded": 0, "short": [], "names": []}
			for nm in CityAudio.SOUND_FILES:
				if audio.streams.has(nm) and audio.streams[nm].get_length() > 0.02:
					out.loaded += 1
					out.names.append(nm)
				else:
					out.short.append(nm)
			out.cues = audio.mix.get("cues", {}).size()
			out.buses = AudioServer.bus_count
			_ret(out)
		"matInfo":
			_ret({"hemi_k": city.terrain_mat.get_shader_parameter("hemi_k"), "hemi_sky": str(city.terrain_mat.get_shader_parameter("hemi_sky")), "sun_k": city.terrain_mat.get_shader_parameter("sun_k"),
				"c_umi": str(city.terrain_mat.get_shader_parameter("c_umi")), "fog": [city.terrain_mat.get_shader_parameter("fog_near"), city.terrain_mat.get_shader_parameter("fog_far")]})
		"worldPixel":
			var img := view.world_vp.get_texture().get_image()
			var out := []
			for pt in a[1]:
				var c := img.get_pixel(int(pt[0] * view.world_px.x / css.x), int(pt[1] * view.world_px.y / css.y))
				out.append([snappedf(c.r, 0.0001), snappedf(c.g, 0.0001), snappedf(c.b, 0.0001), snappedf(c.a, 0.001)])
			_ret({"px": out, "format": img.get_format()})
		"portCheck":
			_ret(_port_check())
		"recBegin":
			_ret(_rec_begin())
		"recStart":
			_rec_start()
			_ret(true)
		"recNext":
			_ret(_rec_next())
		"recLog":
			_ret(audio.log)
		"recInfo":
			_ret(rec_state)
		_:
			_ret(null)


var _env: MachiSim = MachiSim.new_game(7)


## Downsampled pixels of the last frame (rgb rows), for the palette, change and win/loss checks.
func _capture(step: int, stats_only: bool) -> Dictionary:
	var img := get_viewport().get_texture().get_image()
	var w := img.get_width()
	var h := img.get_height()
	img.convert(Image.FORMAT_RGB8)
	var data := img.get_data()
	var out := PackedByteArray()
	var cw := ceili(float(w) / step)
	var ch := ceili(float(h) / step)
	var sum := 0.0
	var sq := 0.0
	var colored := 0
	var cnt := 0
	for y in range(0, h, step):
		for x in range(0, w, step):
			var i := (y * w + x) * 3
			var r := data[i]
			var g := data[i + 1]
			var b := data[i + 2]
			if not stats_only:
				out.append(r)
				out.append(g)
				out.append(b)
			var lum := (r + g + b) / 3.0
			sum += lum
			sq += lum * lum
			if maxi(r, maxi(g, b)) - mini(r, mini(g, b)) > 18:
				colored += 1
			cnt += 1
	var mean := sum / maxf(1, cnt)
	var res := {"width": cw, "height": ch, "mean": mean, "stddev": sqrt(maxf(0.0, sq / maxf(1, cnt) - mean * mean)), "colored": float(colored) / maxf(1, cnt), "full": [w, h]}
	if not stats_only:
		res.data = Marshalls.raw_to_base64(out)
	return res


## The browser runs the same bit-exact checks on a sample: maps of 40 seeds and two informed episodes.
func _port_check() -> Dictionary:
	var hc := HashingContext.new()
	var maps := []
	for s in range(1, 41):
		hc.start(HashingContext.HASH_SHA256)
		hc.update(MachiSim.new_game(s).state_bytes())
		maps.append(hc.finish().hex_encode())
	var eps := []
	for s in [2, 7]:
		var g := MachiSim.new_game(s)
		var pol := MachiAgents.informed(s)
		var h := HashingContext.new()
		h.start(HashingContext.HASH_SHA256)
		h.update(g.state_bytes())
		var t0 := Time.get_ticks_msec()
		while not g.over:
			pol.act(g)
			g.step()
			h.update(g.state_bytes())
		eps.append({"seed": s, "digest": h.finish().hex_encode(), "pop": g.pop, "hash": g.hash_js(), "ms": Time.get_ticks_msec() - t0})
	return {"maps": maps, "episodes": eps}


# ---- record mode -------------------------------------------------------------------------------------------------
# Highlight edit of one informed-bot run: the first year in full, the 公害 overlay with the wind arrow, the 地価 overlay,
# short growth beats, the 市制施行 moment, a push-in on the densest street, the last months and the result.
# Months outside the ranges are simulated but not filmed. JS asks for steps; each step is exactly 1/REC s.
var _rec_cues: Array = []
var _rec_ranges: Array = []
var _rec_queue_n := 0


func _rec_begin() -> Dictionary:
	var pre := MachiAgents.play_episode(seed_value, MachiAgents.informed(seed_value))
	var cm := pre.city_month if pre.city_month > 0 else 96
	_rec_ranges = [[0, 15], [26, 29.5], [40, 43.5], [52, 54.5], [64, 66.5], [76, 78.5], [cm - 2.5, cm + 4], [100, 106], [116, 118.5], [130, 132.5], [138, MachiSim.MONTHS + 1]]
	_rec_cues = [
		{"at": 26.3, "fn": func(): set_overlay("pollution")}, {"at": 29.4, "fn": func(): set_overlay("none")},
		{"at": 40.3, "fn": func(): set_overlay("landvalue")}, {"at": 43.4, "fn": func(): set_overlay("none")},
		{"at": 99.6, "fn": func():
			var b := densest_street()
			if b.x >= 0:
				closeup_target = CityRender.tile_pos(b.x, b.y, 0)
				closeup_mode = true},
		{"at": 105.6, "fn": func():
			closeup_mode = false
			view.target = Vector3.ZERO},
	]
	rec_state = {"vt": 0.0, "filmed": 0, "started": false, "done": false, "result_hold": 0.0, "last_film": true, "seams": [], "city_month": pre.city_month}
	audio.logging = true
	audio.log = []
	audio.now_fn = func(): return float(rec_state.filmed) / rec
	audio.scene("title", true)
	return {"ok": true, "cityMonth": pre.city_month, "ranges": _rec_ranges}


func _rec_start() -> void:
	rec_state.started = true
	start_game()
	set_speed("fast")


func _rec_director(mf: float) -> void:
	for c in _rec_cues:
		if not c.get("done", false) and mf >= c.at:
			c.done = true
			c.fn.call()


func _keep_month(mf: float) -> bool:
	for r in _rec_ranges:
		if mf >= r[0] and mf < r[1]:
			return true
	return false


func _next_film() -> bool:
	if ui_phase == "result" or not rec_state.started:
		return true
	return _keep_month(month_float())


## Run the steps that are not filmed right now (no rendering), then queue the next filmed step for the next frame.
func _rec_next() -> Dictionary:
	var guard := 0
	while not rec_state.done and not _next_film() and guard < 20000:
		_rec_one(false)
		guard += 1
	if not rec_state.done:
		_rec_queue_n = 1
	return {"filmed": rec_state.filmed, "done": rec_state.done, "queued": _rec_queue_n}


func _rec_process() -> void:
	if _rec_queue_n > 0 and not rec_state.get("done", false):
		_rec_one(true)
		_rec_queue_n -= 1
	else:
		city.update(game, 0.0, view.camera)
		update_camera(0.0)


func _rec_one(render: bool) -> void:
	var dtv := 1.0 / rec
	rec_state.vt += dtv
	var mf := month_float()
	var film: bool = _keep_month(mf) if rec_state.started else true
	if ui_phase == "result":
		film = true
	if film != rec_state.last_film:
		fx.clear_transients()
		rec_state.seams.append({"kind": "in" if film else "out", "at": rec_state.filmed, "live": fx.transient_count()})
		rec_state.last_film = film
	audio.rec_film = film
	frame(dtv)
	if film:
		rec_state.filmed += 1
	if ui_phase == "result":
		rec_state.result_hold += dtv
		if rec_state.result_hold > 5.0:
			rec_state.done = true
	rec_state.last = {"film": film, "month": game.month, "phase": ui_phase, "transients": fx.transient_count(),
		"calls": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)}
