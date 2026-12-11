class_name UI
extends CanvasLayer
## Town-hall paper UI of 「町から市へ」 (visual2 layout of the three.js build, rebuilt with Godot Controls):
## 町の札 top left, 日付・速さ and 財政 top right, grouped tools at the bottom with key and cost tags and demand meters,
## the preview tag beside the ghost, 決算 card, 市制施行 stamp, title / how / result cards. Units are CSS pixels
## (the window's content scale is the device pixel ratio). Phones (<= 760 px) and tablets (761-960 px) re-flow.

signal action(name: String, arg: Variant)

const TOOL_ORDER: Array[String] = ["road", "res", "com", "ind", "coal", "hydro", "park", "police", "doze"]
const TOOL_INFO := {
	"road": ["道路", "10万", "1"], "res": ["住宅地", "50万", "2"], "com": ["商業地", "50万", "3"], "ind": ["工業地", "50万", "4"],
	"coal": ["火力", "3,000万", "5"], "hydro": ["水力", "2,500万", "6"], "park": ["公園", "20万", "7"], "police": ["警察署", "500万", "8"],
	"doze": ["撤去", "5万", "9"]}
const GROUPS := [["road"], ["res", "com", "ind"], ["coal", "hydro"], ["park", "police"], ["doze", "map"]]
const S := 'fill="none" stroke="#26231f"'
const ICONS := {
	"start": [32, 32, '<path d="M9 5v22l17-11z" fill="none" stroke="#26231f" stroke-width="3" stroke-linejoin="round"/>'],
	"how": [32, 32, '<path d="M8 5h16v22H8z M12 10h8 M12 15h8 M12 20h5" fill="none" stroke="#26231f" stroke-width="2.3"/>'],
	"sound_on": [32, 32, '<path d="M5 12v8h6l8 7V5l-8 7z" fill="none" stroke="#26231f" stroke-width="2.4" stroke-linejoin="round"/><path d="M22 11c2 2 2 8 0 10 M25 8c4 4 4 12 0 16" fill="none" stroke="#26231f" stroke-width="2.2" stroke-linecap="round"/>'],
	"sound_off": [32, 32, '<path d="M5 12v8h6l8 7V5l-8 7z" fill="none" stroke="#26231f" stroke-width="2.4" stroke-linejoin="round"/><path d="M22 11c2 2 2 8 0 10 M25 8c4 4 4 12 0 16" fill="none" stroke="#26231f" stroke-opacity="0.18" stroke-width="2.2" stroke-linecap="round"/>'],
	"close": [32, 32, '<path d="M8 8l16 16M24 8L8 24" stroke="#26231f" stroke-width="3" stroke-linecap="round"/>'],
	"wind": [40, 40, '<path d="M20 6v26 M20 32l-7-7 M20 32l7-7" fill="none" stroke="#26231f" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>'],
	"pause": [32, 32, '<path d="M11 7v18M21 7v18" stroke="#26231f" stroke-width="4" stroke-linecap="round"/>'],
	"normal": [32, 32, '<path d="M10 7v18l14-9z" fill="none" stroke="#26231f" stroke-width="2.7" stroke-linejoin="round"/>'],
	"fast": [32, 32, '<path d="M5 7l10 9-10 9zM16 7l10 9-10 9z" fill="none" stroke="#26231f" stroke-width="2.5" stroke-linejoin="round"/>'],
	"minus": [32, 32, '<path d="M7 16h18" stroke="#26231f" stroke-width="3" stroke-linecap="round"/>'],
	"plus": [32, 32, '<path d="M7 16h18M16 7v18" stroke="#26231f" stroke-width="3" stroke-linecap="round"/>'],
	"road": [40, 32, '<path d="M4 26h32M9 26L14 5M31 26L26 5M20 8v3M20 15v3M20 22v3" fill="none" stroke="#26231f" stroke-width="2.4" stroke-linecap="round"/>'],
	"res": [40, 32, '<path d="M8 27V14l12-9 12 9v13h-8v-7h-8v7z" fill="#9cc16a" stroke="#26231f" stroke-width="2.3" stroke-linejoin="round"/>'],
	"com": [40, 32, '<path d="M7 27V11h26v16zM7 16h26M13 27v-7h6v7M24 20h5v4h-5z" fill="#e39a9a" stroke="#26231f" stroke-width="2.2" stroke-linejoin="round"/>'],
	"ind": [40, 32, '<path d="M5 27V14l8 5v-5l8 5v-5l8 5V5h5v22z" fill="#8fb4d6" stroke="#26231f" stroke-width="2.2" stroke-linejoin="round"/>'],
	"coal": [40, 32, '<path d="M6 27V15h14v12zM24 27V5h5v22M24 11h5M24 18h5M32 4c2 1 3 3 1 5" fill="none" stroke="#26231f" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>'],
	"hydro": [40, 32, '<path d="M5 12h30v8H5zM10 12V7M20 12V7M30 12V7M7 25c3-2 5-2 8 0s5 2 8 0 5-2 8 0" fill="none" stroke="#26231f" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>'],
	"park": [40, 32, '<circle cx="15" cy="12" r="7" fill="#6f8f45" stroke="#26231f" stroke-width="2.2"/><path d="M15 19v8M25 27h9M26 27v-4h7v4M5 27h30" fill="none" stroke="#26231f" stroke-width="2.2" stroke-linecap="round"/>'],
	"police": [40, 32, '<path d="M8 27V12h24v15zM16 27v-7h8v7M18 12V7h4v5" fill="none" stroke="#26231f" stroke-width="2.3" stroke-linejoin="round"/><rect x="18" y="4" width="4" height="3" fill="#b8402e"/>'],
	"doze": [40, 32, '<path d="M5 25h20v-8H9zM25 21h5l4 4M9 17l3-7h8l2 7M30 13l5 12" fill="none" stroke="#26231f" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>'],
	"map": [40, 32, '<path d="M6 8l9-3 10 3 9-3v20l-9 3-10-3-9 3zM15 5v20M25 8v20" fill="none" stroke="#26231f" stroke-width="2.2" stroke-linejoin="round"/>'],
	"retry": [32, 32, '<path d="M24 8a10 10 0 1 0 1 9 M24 3v6h-6" fill="none" stroke="#26231f" stroke-width="2.5" stroke-linecap="round"/>'],
	"newtown": [32, 32, '<path d="M5 22c5-8 9-8 13-3 3 3 5 3 9 0M6 25h20" fill="none" stroke="#26231f" stroke-width="2.4" stroke-linecap="round"/>'],
}

## 町役場の書類: paper, 1.5 px ink rule, square corners, a flat offset shadow (no blur).
class PaperBox:
	extends StyleBox
	var fill: Color = Pal.KAMI
	var border: Color = Pal.SUMI
	var bw := 1.5
	var shadow := 3.0
	var shift := 0.0

	func _init(f := Pal.KAMI, sh := 3.0, b := 1.5, pad := Vector4(12, 8, 12, 8), sft := 0.0, bc := Pal.SUMI) -> void:
		fill = f
		shadow = sh
		bw = b
		shift = sft
		border = bc
		content_margin_left = pad.x
		content_margin_top = pad.y
		content_margin_right = pad.z
		content_margin_bottom = pad.w

	func _draw(ci: RID, rect: Rect2) -> void:
		var r := Rect2(rect.position + Vector2(shift, shift), rect.size)
		if shadow > 0.0:
			RenderingServer.canvas_item_add_rect(ci, Rect2(r.position + Vector2(shadow, shadow), r.size), Color(0.149, 0.137, 0.122, 0.22))
		if fill.a > 0.0:
			RenderingServer.canvas_item_add_rect(ci, r.grow(-bw), fill)
		if bw > 0.0: # four edges, so a stamp with a clear fill stays a frame
			RenderingServer.canvas_item_add_rect(ci, Rect2(r.position, Vector2(r.size.x, bw)), border)
			RenderingServer.canvas_item_add_rect(ci, Rect2(r.position.x, r.end.y - bw, r.size.x, bw), border)
			RenderingServer.canvas_item_add_rect(ci, Rect2(r.position.x, r.position.y + bw, bw, r.size.y - bw * 2.0), border)
			RenderingServer.canvas_item_add_rect(ci, Rect2(r.end.x - bw, r.position.y + bw, bw, r.size.y - bw * 2.0), border)


## Demand (需要) meter on a zone tool: up from the middle = wanted, down = surplus.
class Meter:
	extends Control
	var v := 0.0
	var mx := 2000.0
	var color := Pal.ZONE_RES

	func _draw() -> void:
		var r := Rect2(Vector2.ZERO, size)
		draw_rect(r, Pal.SUMI)
		draw_rect(r.grow(-1), Pal.KAMI)
		var half := size.y / 2.0
		if v != 0.0:
			var hgt := maxf(1.5, sqrt(clampf(absf(v) / mx, 0.0, 1.0)) * (half - 1.0))
			if v >= 0.0:
				draw_rect(Rect2(1, half - hgt, size.x - 2, hgt), color)
			else:
				draw_rect(Rect2(1, half, size.x - 2, hgt), Pal.SLATE)
		draw_rect(Rect2(-3, half - 0.5, size.x + 6, 1), Pal.SUMI)


class GoalBar:
	extends Control
	var ratio := 0.0

	func _draw() -> void:
		draw_rect(Rect2(Vector2.ZERO, size), Pal.SUMI)
		var inner := Rect2(Vector2.ZERO, size).grow(-1.5)
		draw_rect(inner, Pal.KAMI)
		draw_rect(Rect2(inner.position, Vector2(inner.size.x * ratio, inner.size.y)), Pal.AOTA)


class Steps:
	extends Control
	var colors: Array = []

	func _draw() -> void:
		draw_rect(Rect2(Vector2.ZERO, size), Pal.SUMI)
		var inner := Rect2(Vector2.ZERO, size).grow(-1)
		var n := maxi(1, colors.size())
		for k in colors.size():
			var x0 := inner.position.x + inner.size.x * k / n
			var x1 := inner.position.x + inner.size.x * (k + 1) / n
			draw_rect(Rect2(x0, inner.position.y, x1 - x0, inner.size.y), colors[k])
			if k > 0:
				draw_rect(Rect2(x0, inner.position.y, 1, inner.size.y), Color(0.149, 0.137, 0.122, 0.25))


var f_murecho: Font
var f_zen_m: Font
var f_zen_b: Font
var f_num: Font
var tex := {}
var css := Vector2(1280, 720)
var phone := false
var tablet := false
var portrait := false
var coarse := false
var root: Control
var hide_text := false

var title_screen: Control
var title_card: PanelContainer
var how_screen: Control
var how_card: PanelContainer
var hud: Control
var town_card: PanelContainer
var time_card: PanelContainer
var money_card: PanelContainer
var advisor: PanelContainer
var ticker: PanelContainer
var preview: PanelContainer
var legend: PanelContainer
var tool_bar: PanelContainer
var kessan_card: PanelContainer
var city_stamp: Control
var result_screen: Control
var result_card: PanelContainer
var pop_layer: Control
var err_box: PanelContainer

var n := {} # named nodes (labels, buttons, meters)
var tool_buttons := {}
var speed_buttons := {}
var labels_text: Array[Label] = []


func _font(path: String, fallback: Font = null, spacing := 0) -> Font:
	var f: FontFile = load(path)
	if fallback:
		f.fallbacks = [fallback]
	if spacing == 0:
		return f
	var v := FontVariation.new()
	v.base_font = f
	v.spacing_glyph = spacing
	return v


func icon_tex(name: String, light := false) -> Texture2D:
	var key := name + ("_l" if light else "")
	if tex.has(key):
		return tex[key]
	var d: Array = ICONS[name]
	var body: String = d[2]
	if light:
		body = body.replace('stroke="#26231f"', 'stroke="#ebe4d4"')
	var svg := '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">%s</svg>' % [d[0], d[1], d[0], d[1], body]
	var img := Image.new()
	img.load_svg_from_string(svg, 4.0)
	img.generate_mipmaps()
	var t := ImageTexture.create_from_image(img)
	tex[key] = t
	return t


func lbl(text: String, font: Font, size: int, color := Pal.SUMI) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", font)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	labels_text.append(l)
	return l


func icon(name: String, w: float, h: float) -> TextureRect:
	var t := TextureRect.new()
	t.texture = icon_tex(name)
	t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	t.custom_minimum_size = Vector2(w, h)
	t.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	t.mouse_filter = Control.MOUSE_FILTER_IGNORE
	t.set_meta("icon", name)
	return t


func paper(pad := Vector4(12, 8, 12, 8), sh := 3.0, fill := Pal.KAMI) -> PanelContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", PaperBox.new(fill, sh, 1.5, pad))
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return p


func _btn_styles(b: Button, fill := Pal.KAMI, pad := Vector4(14, 8, 14, 8)) -> void:
	b.add_theme_stylebox_override("normal", PaperBox.new(fill, 2.0, 1.5, pad))
	b.add_theme_stylebox_override("hover", PaperBox.new(fill, 2.0, 1.5, pad))
	b.add_theme_stylebox_override("pressed", PaperBox.new(fill, 1.0, 1.5, pad, 1.0))
	b.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	b.add_theme_stylebox_override("disabled", PaperBox.new(fill, 2.0, 1.5, pad))
	b.set_meta("fill", fill)
	b.set_meta("pad", pad)
	b.focus_mode = Control.FOCUS_NONE
	b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND


func set_selected(b: Button, on: bool) -> void:
	var fill: Color = b.get_meta("fill")
	var pad: Vector4 = b.get_meta("pad")
	var st := PaperBox.new(Pal.SUMI if on else fill, 1.0 if on else 2.0, 1.5, pad, 1.0 if on else 0.0)
	b.add_theme_stylebox_override("normal", st)
	b.add_theme_stylebox_override("hover", st)
	b.set_meta("selected", on)
	if b.has_meta("icon_name"):
		b.icon = icon_tex(b.get_meta("icon_name"), on)
		for k in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color", "font_hover_pressed_color"]:
			b.add_theme_color_override(k, Pal.KAMI if on else Pal.SUMI)
	_recolor(b, on)


func _recolor(node: Node, on: bool) -> void:
	for c in node.get_children():
		if c is TextureRect and c.has_meta("icon"):
			c.texture = icon_tex(c.get_meta("icon"), on)
		elif c is Label:
			var base: Color = c.get_meta("base_color", c.get_theme_color("font_color"))
			if not c.has_meta("base_color"):
				c.set_meta("base_color", base)
			c.add_theme_color_override("font_color", Pal.KAMI if on else base)
		_recolor(c, on)


func _btn_text(b: Button, font: Font, size: int, color := Pal.SUMI) -> void:
	b.add_theme_font_override("font", font)
	b.add_theme_font_size_override("font_size", size)
	for k in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color", "font_hover_pressed_color", "font_disabled_color"]:
		b.add_theme_color_override(k, color)
	for k in ["icon_normal_color", "icon_hover_color", "icon_pressed_color", "icon_focus_color", "icon_hover_pressed_color", "icon_disabled_color"]:
		b.add_theme_color_override(k, Color.WHITE)


func ink_button(icon_name: String, text: String, big := false, key_hint := "") -> Button:
	var b := Button.new()
	var pad := Vector4(14, 8, 14 + (26 if key_hint != "" else 0), 8)
	_btn_styles(b, Pal.WAKANAE if big else Pal.KAMI, pad)
	b.custom_minimum_size = Vector2(0, 44)
	b.text = text
	b.icon = icon_tex(icon_name)
	b.set_meta("icon_name", icon_name)
	b.expand_icon = false
	b.add_theme_constant_override("icon_max_width", 26)
	b.add_theme_constant_override("h_separation", 7)
	_btn_text(b, f_zen_b if big else f_zen_m, 15)
	if key_hint != "":
		var kp := PanelContainer.new()
		kp.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 0.0, 1.5, Vector4(5, 1, 5, 1)))
		kp.mouse_filter = Control.MOUSE_FILTER_IGNORE
		kp.add_child(lbl(key_hint, f_num, 14))
		b.add_child(kp)
		b.set_meta("key_hint", kp)
		b.resized.connect(func():
			var ks := kp.get_combined_minimum_size()
			kp.size = ks
			kp.position = Vector2(b.size.x - 12 - ks.x, (b.size.y - ks.y) / 2.0))
	return b


func _fit_ink(_b: Button) -> void:
	pass


# ---- build -----------------------------------------------------------------------------------------------------
func build() -> void:
	layer = 10
	f_zen_m = _font("res://fonts/ZenKakuGothicNew-Medium.woff2")
	f_zen_b = _font("res://fonts/ZenKakuGothicNew-Bold.woff2")
	f_murecho = _font("res://fonts/Murecho-Black.woff2", f_zen_b)
	f_num = _font("res://fonts/AzeretMono-SemiBold.woff2", f_zen_m)
	root = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	pop_layer = Control.new()
	pop_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	pop_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(pop_layer)
	_build_hud()
	_build_floaters()
	_build_tools()
	_build_cards()
	_build_title()
	_build_how()
	_build_result()
	err_box = paper(Vector4(10, 10, 10, 10), 0.0)
	err_box.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 0.0, 2.0, Vector4(10, 10, 10, 10), 0.0, Pal.SHU))
	n.err = lbl("", f_zen_m, 14)
	err_box.add_child(n.err)
	err_box.visible = false
	root.add_child(err_box)


func _build_hud() -> void:
	hud = Control.new()
	hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.add_child(hud)
	# 町の札
	town_card = paper(Vector4(12, 8, 12, 8))
	var tv := VBoxContainer.new()
	tv.add_theme_constant_override("separation", 0)
	tv.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var head := HBoxContainer.new()
	head.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.town_name = lbl("鷺ノ浦町", _font("res://fonts/ZenKakuGothicNew-Bold.woff2", null, 2), 15)
	n.town_name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(n.town_name)
	n.rank_box = PanelContainer.new()
	n.rank_box.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 0.0, 2.0, Vector4(4, 0, 4, 0)))
	n.rank_box.custom_minimum_size = Vector2(28, 28)
	n.rank_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.rank = lbl("町", f_murecho, 16)
	n.rank.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	n.rank.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	n.rank_box.add_child(n.rank)
	head.add_child(n.rank_box)
	tv.add_child(head)
	n.town_head = head
	var popl := HBoxContainer.new()
	popl.add_theme_constant_override("separation", 8)
	popl.alignment = BoxContainer.ALIGNMENT_BEGIN
	popl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.pop_lbl = lbl("人口", f_zen_m, 13, Pal.INK2)
	n.pop_lbl.size_flags_vertical = Control.SIZE_SHRINK_END
	popl.add_child(n.pop_lbl)
	n.pop = lbl("0人", f_num, 26)
	popl.add_child(n.pop)
	tv.add_child(popl)
	n.pop_row = popl
	n.town_v = tv
	var gb_wrap := MarginContainer.new()
	gb_wrap.add_theme_constant_override("margin_top", 3)
	gb_wrap.add_theme_constant_override("margin_bottom", 5)
	gb_wrap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.goal_bar = GoalBar.new()
	n.goal_bar.custom_minimum_size = Vector2(0, 10)
	n.goal_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	gb_wrap.add_child(n.goal_bar)
	tv.add_child(gb_wrap)
	var gl := HBoxContainer.new()
	gl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.goal = lbl("市まで あと50,000人", f_num, 14)
	n.goal.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	gl.add_child(n.goal)
	var ab := HBoxContainer.new()
	ab.add_theme_constant_override("separation", 5)
	ab.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.appr_lbl = lbl("支持率", f_zen_m, 13, Pal.INK2)
	n.appr_lbl.size_flags_vertical = Control.SIZE_SHRINK_END
	ab.add_child(n.appr_lbl)
	n.appr = lbl("60%", f_num, 15)
	ab.add_child(n.appr)
	gl.add_child(ab)
	tv.add_child(gl)
	town_card.add_child(tv)
	hud.add_child(town_card)
	# 日付・風・速さ
	time_card = paper(Vector4(12, 5, 6, 5))
	var trow := HBoxContainer.new()
	trow.add_theme_constant_override("separation", 10)
	trow.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.time_row = trow
	var db := VBoxContainer.new()
	db.add_theme_constant_override("separation", 0)
	db.custom_minimum_size = Vector2(102, 0)
	db.alignment = BoxContainer.ALIGNMENT_CENTER
	db.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.date_box = db
	n.date = lbl("1年4月", f_murecho, 21)
	db.add_child(n.date)
	var wb := HBoxContainer.new()
	wb.add_theme_constant_override("separation", 4)
	wb.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.wind_arrow = icon("wind", 20, 20)
	n.wind_arrow.pivot_offset = Vector2(10, 10)
	var wwrap := Control.new()
	wwrap.custom_minimum_size = Vector2(20, 20)
	wwrap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	wwrap.add_child(n.wind_arrow)
	n.wind_wrap = wwrap
	wb.add_child(wwrap)
	n.wind = lbl("北西の風", f_zen_b, 13)
	wb.add_child(n.wind)
	db.add_child(wb)
	n.wind_box = wb
	trow.add_child(db)
	var sb := HBoxContainer.new()
	sb.add_theme_constant_override("separation", 4)
	sb.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.speed_box = sb
	for m in [["pause", "一時停止", 62], ["normal", "普通", 52], ["fast", "速い", 52]]:
		var b := _mini(m[0], m[1], Vector2(m[2], 48))
		b.pressed.connect(func(): action.emit("speed", m[0]))
		b.set_meta("qa", "speed_" + m[0])
		speed_buttons[m[0]] = b
		sb.add_child(b)
	trow.add_child(sb)
	time_card.add_child(trow)
	hud.add_child(time_card)
	# 財政
	money_card = paper(Vector4(12, 8, 12, 8))
	var mv := VBoxContainer.new()
	mv.add_theme_constant_override("separation", 0)
	mv.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var fl := HBoxContainer.new()
	fl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.funds_lbl = lbl("資金", f_zen_m, 13, Pal.INK2)
	n.funds_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	n.funds_lbl.size_flags_vertical = Control.SIZE_SHRINK_END
	fl.add_child(n.funds_lbl)
	n.funds = lbl("1億5,000万円", f_num, 22)
	fl.add_child(n.funds)
	mv.add_child(fl)
	var fw := HBoxContainer.new()
	fw.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.flow_lbl = lbl("今年度の収支", f_zen_m, 13, Pal.INK2)
	n.flow_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	n.flow_lbl.size_flags_vertical = Control.SIZE_SHRINK_END
	fw.add_child(n.flow_lbl)
	n.flow = lbl("±0万円", f_num, 15)
	fw.add_child(n.flow)
	mv.add_child(fw)
	n.flow_line = fw
	n.funds_line = fl
	var tl := HBoxContainer.new()
	tl.add_theme_constant_override("separation", 4)
	tl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.tax_line = tl
	var tm := MarginContainer.new()
	tm.add_theme_constant_override("margin_top", 6)
	tm.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.tax_margin = tm
	n.tax_down = _mini("minus", "", Vector2(46, 38))
	n.tax_down.pressed.connect(func(): action.emit("tax", -1))
	n.tax_down.set_meta("qa", "tax_down")
	tl.add_child(n.tax_down)
	var tt := PanelContainer.new()
	tt.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 0.0, 1.5, Vector4(6, 0, 6, 0)))
	tt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tt.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.tax = lbl("税率 7%", f_num, 15)
	n.tax.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	n.tax.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	tt.add_child(n.tax)
	tl.add_child(tt)
	n.tax_up = _mini("plus", "", Vector2(46, 38))
	n.tax_up.pressed.connect(func(): action.emit("tax", 1))
	n.tax_up.set_meta("qa", "tax_up")
	tl.add_child(n.tax_up)
	tm.add_child(tl)
	mv.add_child(tm)
	money_card.add_child(mv)
	hud.add_child(money_card)


func _mini(icon_name: String, text: String, sz: Vector2) -> Button:
	var b := Button.new()
	_btn_styles(b, Pal.KAMI, Vector4(2, 2, 2, 2))
	b.custom_minimum_size = sz
	b.icon = icon_tex(icon_name)
	b.set_meta("icon_name", icon_name)
	b.expand_icon = false
	b.add_theme_constant_override("icon_max_width", 18 if text == "" else 20)
	b.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
	b.vertical_icon_alignment = VERTICAL_ALIGNMENT_TOP if text != "" else VERTICAL_ALIGNMENT_CENTER
	b.add_theme_constant_override("h_separation", 1)
	b.text = text
	b.set_meta("text", text)
	_btn_text(b, f_zen_m, 12)
	return b


func _build_floaters() -> void:
	advisor = paper(Vector4(12, 7, 12, 7))
	var ah := HBoxContainer.new()
	ah.add_theme_constant_override("separation", 10)
	ah.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.advisor_b = lbl("助役", f_zen_b, 15)
	ah.add_child(n.advisor_b)
	n.advisor = lbl("まず道路から。県道につなげましょう", f_zen_m, 15)
	ah.add_child(n.advisor)
	advisor.add_child(ah)
	advisor.visible = false
	root.add_child(advisor)
	ticker = paper(Vector4(12, 5, 12, 5))
	n.ticker = lbl("", f_zen_m, 14)
	ticker.add_child(n.ticker)
	ticker.visible = false
	root.add_child(ticker)
	preview = paper(Vector4(12, 6, 12, 6))
	var ph := HBoxContainer.new()
	ph.add_theme_constant_override("separation", 10)
	ph.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.prev_tool = lbl("道路", f_zen_b, 15)
	n.prev_cost = lbl("10万円", f_num, 15)
	n.prev_effect = lbl("つなぐ", f_zen_m, 15)
	for l in [n.prev_tool, n.prev_cost, n.prev_effect]:
		l.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
		ph.add_child(l)
	preview.add_child(ph)
	n.prev_row = ph
	preview.visible = false
	root.add_child(preview)
	legend = paper(Vector4(10, 8, 10, 8))
	var lv := VBoxContainer.new()
	lv.add_theme_constant_override("separation", 3)
	lv.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.legend_name = lbl("公害", f_zen_b, 15)
	lv.add_child(n.legend_name)
	n.steps = Steps.new()
	n.steps.custom_minimum_size = Vector2(0, 16)
	n.steps.mouse_filter = Control.MOUSE_FILTER_IGNORE
	lv.add_child(n.steps)
	var ll := HBoxContainer.new()
	ll.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var lo := lbl("低", f_zen_m, 14)
	lo.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ll.add_child(lo)
	ll.add_child(lbl("高", f_zen_m, 14))
	lv.add_child(ll)
	legend.add_child(lv)
	n.legend_wind = icon("wind", 30, 30)
	n.legend_wind.pivot_offset = Vector2(15, 15)
	n.legend_wind.size = Vector2(30, 30)
	var lwrap := Control.new()
	lwrap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	lwrap.add_child(n.legend_wind)
	n.legend_wrap = lwrap
	legend.add_child(lwrap)
	legend.visible = false
	root.add_child(legend)


func _build_tools() -> void:
	tool_bar = paper(Vector4(6, 5, 6, 5))
	tool_bar.mouse_filter = Control.MOUSE_FILTER_STOP
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 0)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.tool_row = row
	var grid := GridContainer.new()
	grid.columns = 5
	grid.add_theme_constant_override("h_separation", 4)
	grid.add_theme_constant_override("v_separation", 4)
	grid.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.tool_grid = grid
	n.separators = []
	for gi in GROUPS.size():
		if gi > 0:
			var sep := ColorRect.new()
			sep.color = Color(0.149, 0.137, 0.122, 0.32)
			sep.custom_minimum_size = Vector2(1, 0)
			sep.mouse_filter = Control.MOUSE_FILTER_IGNORE
			n.separators.append(sep)
		for t in GROUPS[gi]:
			var b := _tool(t)
			tool_buttons[t] = b
	tool_bar.add_child(row)
	root.add_child(tool_bar)
	_arrange_tools(false)


func _tool(t: String) -> Button:
	var b := Button.new()
	_btn_styles(b, Pal.KAMI, Vector4(2, 5, 2, 3))
	b.custom_minimum_size = Vector2(66, 62)
	var info: Array = TOOL_INFO.get(t, ["地図", "なし", "O"])
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 0)
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var ic := icon(t, 30, 24)
	ic.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	v.add_child(ic)
	var tl := lbl(info[0], f_zen_b, 13)
	tl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(tl)
	var cl := lbl(info[1], f_num if t != "map" else f_zen_m, 11, Pal.INK2)
	cl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(cl)
	b.add_child(v)
	var kb := lbl(info[2], f_num if t != "map" else f_zen_b, 10 if t != "map" else 11, Pal.INK2)
	kb.position = Vector2(4, 1)
	b.add_child(kb)
	b.set_meta("v", v)
	b.set_meta("tlabel", tl)
	b.set_meta("cost", cl)
	b.set_meta("key", kb)
	if t == "res" or t == "com" or t == "ind":
		var m := Meter.new()
		m.mx = MachiSim.VALVE_R if t == "res" else MachiSim.VALVE_CI
		m.color = Pal.ZONE_RES if t == "res" else (Pal.ZONE_COM if t == "com" else Pal.ZONE_IND)
		m.mouse_filter = Control.MOUSE_FILTER_IGNORE
		b.add_child(m)
		b.set_meta("meter", m)
		n["meter_" + t] = m
	b.set_meta("qa", "map" if t == "map" else "tool_" + t)
	if t == "map":
		n.map_state = cl
		b.pressed.connect(func(): action.emit("map", null))
	else:
		b.pressed.connect(func(): action.emit("tool", t))
	b.resized.connect(func(): _layout_tool(b))
	return b


func _layout_tool(b: Button) -> void:
	var v: VBoxContainer = b.get_meta("v")
	var zone := b.has_meta("meter")
	var pr := (12.0 if phone else 14.0) if zone else 2.0
	v.position = Vector2(2, 0)
	v.size = Vector2(b.size.x - 2 - pr, b.size.y)
	if zone:
		var m: Meter = b.get_meta("meter")
		var mw := 8.0 if phone else 9.0
		var inset := 5.0 if phone else 6.0
		m.position = Vector2(b.size.x - (3.0 if phone else 4.0) - mw, inset)
		m.size = Vector2(mw, b.size.y - inset * 2.0)
		m.queue_redraw()


func _arrange_tools(as_grid: bool) -> void:
	var row: HBoxContainer = n.tool_row
	var grid: GridContainer = n.tool_grid
	for t in tool_buttons:
		var b: Button = tool_buttons[t]
		if b.get_parent():
			b.get_parent().remove_child(b)
	for sep in n.separators:
		if sep.get_parent():
			sep.get_parent().remove_child(sep)
	for c in row.get_children():
		row.remove_child(c)
		c.queue_free()
	if grid.get_parent():
		grid.get_parent().remove_child(grid)
	if as_grid:
		if row.get_parent():
			row.get_parent().remove_child(row)
		tool_bar.add_child(grid)
		for gi in GROUPS.size():
			for t in GROUPS[gi]:
				grid.add_child(tool_buttons[t])
	else:
		if not row.get_parent():
			tool_bar.add_child(row)
		var si := 0
		for gi in GROUPS.size():
			if gi > 0:
				var sp := MarginContainer.new()
				sp.add_theme_constant_override("margin_left", 7)
				sp.add_theme_constant_override("margin_right", 7)
				sp.mouse_filter = Control.MOUSE_FILTER_IGNORE
				var sep: ColorRect = n.separators[si]
				if sep.get_parent():
					sep.get_parent().remove_child(sep)
				sp.add_child(sep)
				row.add_child(sp)
				si += 1
			var g := HBoxContainer.new()
			g.add_theme_constant_override("separation", 4)
			g.mouse_filter = Control.MOUSE_FILTER_IGNORE
			for t in GROUPS[gi]:
				g.add_child(tool_buttons[t])
			row.add_child(g)


func _build_cards() -> void:
	kessan_card = paper(Vector4(16, 13, 16, 13))
	kessan_card.mouse_filter = Control.MOUSE_FILTER_STOP
	var kv := VBoxContainer.new()
	kv.add_theme_constant_override("separation", 0)
	kv.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.kessan_title = lbl("決算", f_murecho, 27)
	kv.add_child(n.kessan_title)
	var kg := GridContainer.new()
	kg.columns = 2
	kg.add_theme_constant_override("h_separation", 15)
	kg.add_theme_constant_override("v_separation", 5)
	kg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for row in [["歳入", "k_income"], ["歳出", "k_upkeep"], ["収支", "k_net"], ["人口", "k_pop"]]:
		var a := lbl(row[0], f_zen_m, 15)
		a.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		kg.add_child(a)
		var b := lbl("0", f_num, 15)
		b.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		kg.add_child(b)
		n[row[1]] = b
	var kgm := MarginContainer.new()
	kgm.add_theme_constant_override("margin_top", 10)
	kgm.mouse_filter = Control.MOUSE_FILTER_IGNORE
	kgm.add_child(kg)
	kv.add_child(kgm)
	var rule := ColorRect.new()
	rule.color = Color(0.149, 0.137, 0.122, 0.4)
	rule.custom_minimum_size = Vector2(0, 1)
	rule.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var rm := MarginContainer.new()
	rm.add_theme_constant_override("margin_top", 10)
	rm.add_theme_constant_override("margin_bottom", 8)
	rm.mouse_filter = Control.MOUSE_FILTER_IGNORE
	rm.add_child(rule)
	kv.add_child(rm)
	kv.add_child(lbl("市民の声", f_zen_b, 15))
	n.voices = VBoxContainer.new()
	n.voices.add_theme_constant_override("separation", 2)
	n.voices.mouse_filter = Control.MOUSE_FILTER_IGNORE
	kv.add_child(n.voices)
	n.kessan_hint = lbl("クリックで閉じる", f_zen_m, 14)
	n.kessan_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	var hm := MarginContainer.new()
	hm.add_theme_constant_override("margin_top", 8)
	hm.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hm.add_child(n.kessan_hint)
	kv.add_child(hm)
	kessan_card.add_child(kv)
	kessan_card.gui_input.connect(func(e):
		if (e is InputEventMouseButton and e.pressed) or (e is InputEventScreenTouch and e.pressed):
			action.emit("kessan_close", null))
	kessan_card.visible = false
	root.add_child(kessan_card)
	# 市制施行
	city_stamp = Control.new()
	city_stamp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sp := PanelContainer.new()
	sp.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 4.0, 6.0, Vector4(18, 12, 18, 12), 0.0, Pal.SHU))
	sp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.stamp_label = lbl("市制施行", _font("res://fonts/Murecho-Black.woff2", null, 6), 84, Pal.SHU)
	sp.add_child(n.stamp_label)
	city_stamp.add_child(sp)
	n.stamp_panel = sp
	city_stamp.visible = false
	root.add_child(city_stamp)


func _build_title() -> void:
	title_screen = Control.new()
	title_screen.set_anchors_preset(Control.PRESET_FULL_RECT)
	title_screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	title_card = paper(Vector4(34, 34, 34, 34))
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 0)
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.eyebrow = lbl("鷺ノ浦町 町長", _font("res://fonts/ZenKakuGothicNew-Bold.woff2", null, 2), 15)
	n.eyebrow.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(n.eyebrow)
	n.h1 = lbl("町から市へ", _font("res://fonts/Murecho-Black.woff2", null, 2), 92)
	n.h1.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var hm := MarginContainer.new()
	hm.add_theme_constant_override("margin_top", 8)
	hm.add_theme_constant_override("margin_bottom", 6)
	hm.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hm.add_child(n.h1)
	v.add_child(hm)
	n.title_copy = lbl("人口5万。12年の任期。", f_zen_m, 17)
	n.title_copy.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var cm := MarginContainer.new()
	cm.add_theme_constant_override("margin_bottom", 20)
	cm.mouse_filter = Control.MOUSE_FILTER_IGNORE
	cm.add_child(n.title_copy)
	v.add_child(cm)
	var bf := HFlowContainer.new()
	bf.alignment = FlowContainer.ALIGNMENT_CENTER
	bf.add_theme_constant_override("h_separation", 10)
	bf.add_theme_constant_override("v_separation", 10)
	bf.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.start = ink_button("start", "はじめる", true)
	n.start.set_meta("qa", "start")
	n.start.pressed.connect(func(): action.emit("start", null))
	n.how = ink_button("how", "遊び方")
	n.how.set_meta("qa", "how")
	n.how.pressed.connect(func(): action.emit("how", null))
	n.sound = ink_button("sound_on", "音 あり")
	n.sound.set_meta("qa", "sound")
	n.sound.pressed.connect(func(): action.emit("sound", null))
	for b in [n.start, n.how, n.sound]:
		_fit_ink(b)
		bf.add_child(b)
	v.add_child(bf)
	n.credit = lbl("音 Powered by Stability AI", f_zen_m, 14)
	n.credit.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var crm := MarginContainer.new()
	crm.add_theme_constant_override("margin_top", 18)
	crm.mouse_filter = Control.MOUSE_FILTER_IGNORE
	crm.add_child(n.credit)
	v.add_child(crm)
	title_card.add_child(v)
	title_screen.add_child(title_card)
	root.add_child(title_screen)


func _build_how() -> void:
	how_screen = Control.new()
	how_screen.set_anchors_preset(Control.PRESET_FULL_RECT)
	how_screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	how_card = paper(Vector4(28, 28, 28, 28))
	how_card.mouse_filter = Control.MOUSE_FILTER_STOP
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.add_child(lbl("遊び方", f_murecho, 28))
	var items := ["道具を選び、タップで確認、同じ敷地をもう一度タップ。", "道路と用途地域は引きずって連続指定。",
		"住宅地・商業地・工業地の横の棒が需要。上に伸びている用途を広げる。", "発電所を先に。煙は風下へ流れる。", "12年以内に人口5万。資金不足は財政破綻。"]
	n.how_items = []
	for k in items.size():
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 6)
		row.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var num := lbl("%d." % (k + 1), f_zen_m, 15)
		num.custom_minimum_size = Vector2(18, 0)
		num.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		num.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		row.add_child(num)
		var t := lbl(items[k], f_zen_m, 15)
		t.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
		t.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(t)
		n.how_items.append(t)
		v.add_child(row)
	n.close_how = ink_button("close", "とじる")
	_fit_ink(n.close_how)
	n.close_how.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	n.close_how.set_meta("qa", "close_how")
	n.close_how.pressed.connect(func(): action.emit("close_how", null))
	v.add_child(n.close_how)
	how_card.add_child(v)
	how_screen.add_child(how_card)
	how_screen.visible = false
	root.add_child(how_screen)


func _build_result() -> void:
	result_screen = Control.new()
	result_screen.set_anchors_preset(Control.PRESET_FULL_RECT)
	result_screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	result_card = paper(Vector4(28, 28, 28, 28))
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 0)
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sh := Control.new() # a plain Control: containers would reset the stamp's 7 degree turn
	sh.mouse_filter = Control.MOUSE_FILTER_IGNORE
	sh.custom_minimum_size = Vector2(0, 92)
	n.stamp_holder = sh
	var st := PanelContainer.new()
	st.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.rank_stamp_panel = st
	n.rank_stamp = lbl("優", f_murecho, 50, Pal.SHU)
	n.rank_stamp.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	n.rank_stamp.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	st.add_child(n.rank_stamp)
	sh.add_child(st)
	v.add_child(sh)
	n.result_title = lbl("12年の記録", f_murecho, 28)
	n.result_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(n.result_title)
	var gc := CenterContainer.new()
	gc.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var g := GridContainer.new()
	g.columns = 2
	g.add_theme_constant_override("h_separation", 18)
	g.add_theme_constant_override("v_separation", 6)
	g.custom_minimum_size = Vector2(300, 0)
	g.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.result_grid = g
	for row in [["人口", "r_pop"], ["支持率", "r_appr"], ["市になった年", "r_year"], ["資金", "r_funds"]]:
		var a := lbl(row[0], f_zen_m, 16)
		a.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		g.add_child(a)
		var b := lbl("0", f_num, 18)
		b.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		g.add_child(b)
		n[row[1]] = b
	var gm := MarginContainer.new()
	gm.add_theme_constant_override("margin_top", 12)
	gm.add_theme_constant_override("margin_bottom", 12)
	gm.mouse_filter = Control.MOUSE_FILTER_IGNORE
	gc.add_child(g)
	gm.add_child(gc)
	v.add_child(gm)
	n.result_note = lbl("人口5万は市の第一条件", f_zen_m, 14)
	n.result_note.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var nm := MarginContainer.new()
	nm.add_theme_constant_override("margin_bottom", 16)
	nm.mouse_filter = Control.MOUSE_FILTER_IGNORE
	nm.add_child(n.result_note)
	v.add_child(nm)
	var bf := HFlowContainer.new()
	bf.alignment = FlowContainer.ALIGNMENT_CENTER
	bf.add_theme_constant_override("h_separation", 10)
	bf.add_theme_constant_override("v_separation", 10)
	bf.mouse_filter = Control.MOUSE_FILTER_IGNORE
	n.again = ink_button("retry", "もう一度", true, "R")
	n.again.set_meta("qa", "again")
	n.again.pressed.connect(func(): action.emit("retry", null))
	n.new_town = ink_button("newtown", "別の町")
	n.new_town.set_meta("qa", "new_town")
	n.new_town.pressed.connect(func(): action.emit("new_town", null))
	for b in [n.again, n.new_town]:
		_fit_ink(b)
		bf.add_child(b)
	v.add_child(bf)
	result_card.add_child(v)
	result_screen.add_child(result_card)
	result_screen.visible = false
	root.add_child(result_screen)


# ---- layout ----------------------------------------------------------------------------------------------------
func _fs(l: Label, size: int) -> void:
	l.add_theme_font_size_override("font_size", size)


func layout(size: Vector2, is_coarse: bool) -> void:
	css = size
	coarse = is_coarse
	var was_phone := phone
	phone = css.x <= 760.0
	tablet = css.x > 760.0 and css.x <= 960.0
	portrait = css.y > css.x
	if phone != was_phone or tool_bar.get_meta("arranged", -1) != int(phone):
		_arrange_tools(phone)
		tool_bar.set_meta("arranged", int(phone))
	# fonts and sizes per breakpoint (style.css @media (max-width: 760px))
	var lbl_size := 14 if phone else 13
	for l in [n.pop_lbl, n.appr_lbl, n.funds_lbl, n.flow_lbl]:
		_fs(l, lbl_size)
	_fs(n.town_name, 14 if phone else 15)
	_fs(n.rank, 15 if phone else 16)
	n.rank_box.custom_minimum_size = Vector2(26, 26) if phone else Vector2(28, 28)
	_fs(n.pop, 22 if phone else 26)
	_fs(n.goal, 14)
	_fs(n.appr, 14 if phone else 15)
	_fs(n.date, 18 if phone else 21)
	_fs(n.wind, 14 if phone else 13)
	var aw := Vector2(18, 18) if phone else Vector2(20, 20)
	n.wind_arrow.custom_minimum_size = aw
	n.wind_arrow.size = aw
	n.wind_arrow.pivot_offset = aw / 2.0
	n.wind_wrap.custom_minimum_size = aw
	_fs(n.funds, 18 if phone else 22)
	_fs(n.tax, 14 if phone else 15)
	n.funds_lbl.visible = not phone
	n.funds.size_flags_horizontal = Control.SIZE_EXPAND_FILL if phone else Control.SIZE_FILL
	n.funds.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	n.flow_line.visible = not phone
	n.tax_margin.add_theme_constant_override("margin_top", 3 if phone else 6)
	for b in [n.tax_down, n.tax_up]:
		b.custom_minimum_size = Vector2(44, 44) if phone else Vector2(46, 38)
	for k in speed_buttons:
		var b: Button = speed_buttons[k]
		b.custom_minimum_size = Vector2(50, 46) if phone else Vector2(62 if k == "pause" else 52, 48)
		b.text = "" if phone else String(b.get_meta("text"))
		b.vertical_icon_alignment = VERTICAL_ALIGNMENT_CENTER if phone else VERTICAL_ALIGNMENT_TOP
	_fs(n.advisor, 14 if phone else 15)
	_fs(n.advisor_b, 14 if phone else 15)
	for l in [n.prev_tool, n.prev_cost, n.prev_effect]:
		_fs(l, 14 if phone else 15)
	n.prev_row.add_theme_constant_override("separation", 7 if phone else 10)
	preview.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 3.0, 1.5, Vector4(9, 5, 9, 5) if phone else Vector4(12, 6, 12, 6)))
	for c in [town_card, money_card]:
		c.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 3.0, 1.5, Vector4(9, 6, 9, 6) if phone else Vector4(12, 8, 12, 8)))
	time_card.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 3.0, 1.5, Vector4(6, 5, 6, 5) if phone else Vector4(12, 5, 6, 5)))
	advisor.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 3.0, 1.5, Vector4(9, 6, 9, 6) if phone else Vector4(12, 7, 12, 7)))
	for t in tool_buttons:
		var b: Button = tool_buttons[t]
		var tl: Label = b.get_meta("tlabel")
		_fs(tl, 14 if phone else 13)
		var cl: Label = b.get_meta("cost")
		cl.visible = not phone
		var kb: Label = b.get_meta("key")
		kb.visible = not coarse
		var ic: TextureRect = b.get_meta("v").get_child(0)
		ic.custom_minimum_size = Vector2(26, 22) if phone else Vector2(30, 24)
	# phones: the town name and its rank chip move up into the population row (visual2's compact card)
	var head: HBoxContainer = n.town_head
	var want_row: Control = n.pop_row if phone else n.town_v
	if head.get_parent() != want_row:
		head.get_parent().remove_child(head)
		if phone:
			head.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			head.alignment = BoxContainer.ALIGNMENT_END
			n.town_name.size_flags_horizontal = Control.SIZE_SHRINK_END
			want_row.add_child(head)
		else:
			head.size_flags_horizontal = Control.SIZE_FILL
			head.alignment = BoxContainer.ALIGNMENT_BEGIN
			n.town_name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			want_row.add_child(head)
			want_row.move_child(head, 0)
	# touch screens: no key tags on the retry button
	if n.again.has_meta("key_hint"):
		var kp: Control = n.again.get_meta("key_hint")
		kp.visible = not coarse
		var pad := Vector4(14, 8, 14 + (0 if coarse else 26), 8)
		_btn_styles(n.again, Pal.WAKANAE, pad)
	_layout_time_card()
	_place_hud()
	_place_cards()
	_place_centers()
	# wrapping containers know their height only after a sort at the final width: measure again next frame
	if title_screen.visible or result_screen.visible or how_screen.visible:
		call_deferred("_settle_centers")


func _place_centers() -> void:
	if title_screen.visible:
		_place_center_card(title_card, minf(520.0, css.x - 32.0))
	if result_screen.visible:
		_place_center_card(result_card, minf(520.0, css.x - 30.0))
	if how_screen.visible:
		_place_how()


func _settle_centers() -> void:
	var before := [title_card.size, result_card.size, how_card.size]
	_place_centers()
	if [title_card.size, result_card.size, how_card.size] != before:
		action.emit("relayout", null)


func _layout_time_card() -> void:
	var trow: HBoxContainer = n.time_row
	var db: VBoxContainer = n.date_box
	var sb: HBoxContainer = n.speed_box
	var want_col := phone
	if trow.has_meta("col") and trow.get_meta("col") == want_col:
		return
	trow.set_meta("col", want_col)
	for c in time_card.get_children():
		time_card.remove_child(c)
	for c in trow.get_children():
		trow.remove_child(c)
	if want_col:
		var col := VBoxContainer.new()
		col.add_theme_constant_override("separation", 4)
		col.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var top := HBoxContainer.new()
		top.mouse_filter = Control.MOUSE_FILTER_IGNORE
		top.add_theme_constant_override("separation", 6)
		if db.get_parent():
			db.get_parent().remove_child(db)
		for c in db.get_children():
			db.remove_child(c)
		n.date.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		top.add_child(n.date)
		top.add_child(n.wind_box)
		col.add_child(top)
		sb.alignment = BoxContainer.ALIGNMENT_CENTER
		sb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		col.add_child(sb)
		time_card.add_child(col)
		n.time_col = col
	else:
		if n.has("time_col") and n.time_col:
			for c in n.time_col.get_children():
				n.time_col.remove_child(c)
			var top_children: Array = []
			n.time_col.queue_free()
			n.time_col = null
		for c in [n.date, n.wind_box]:
			if c.get_parent():
				c.get_parent().remove_child(c)
		n.date.size_flags_horizontal = Control.SIZE_FILL
		db.add_child(n.date)
		db.add_child(n.wind_box)
		if sb.get_parent():
			sb.get_parent().remove_child(sb)
		trow.add_child(db)
		trow.add_child(sb)
		time_card.add_child(trow)


func _sz(c: Control, w := -1.0) -> Vector2:
	var m := c.get_combined_minimum_size()
	c.size = Vector2(maxf(m.x, w), m.y)
	return c.size


func _place_hud() -> void:
	var m := 8.0
	if phone:
		var gap := 5.0
		var full := css.x - m * 2.0
		_sz(town_card, full)
		town_card.position = Vector2(m, m)
		# 町の札 head sits at the top right on phones
		var half := (full - gap) / 2.0
		var y2 := m + town_card.size.y + gap
		var tc := _sz(time_card, half)
		var mc := _sz(money_card, half)
		var h := maxf(tc.y, mc.y)
		time_card.size = Vector2(half, h)
		money_card.size = Vector2(half, h)
		time_card.position = Vector2(m, y2)
		money_card.position = Vector2(m + half + gap, y2)
	elif tablet:
		var gap := 6.0
		_sz(town_card, 304)
		town_card.position = Vector2(m, m)
		_sz(money_card, 266)
		money_card.position = Vector2(css.x - m - money_card.size.x, m)
		_sz(time_card)
		time_card.position = Vector2(m, m + town_card.size.y + gap)
	else:
		_sz(town_card, 304)
		town_card.position = Vector2(m, m)
		_sz(money_card, 266)
		money_card.position = Vector2(css.x - m - money_card.size.x, m)
		_sz(time_card)
		time_card.position = Vector2(money_card.position.x - 6.0 - time_card.size.x, m)
	# tool bar
	if phone:
		var w := css.x - 10.0
		var bw := (w - 8.0 - 16.0) / 5.0
		for t in tool_buttons:
			tool_buttons[t].custom_minimum_size = Vector2(bw, 52)
		tool_bar.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 3.0, 1.5, Vector4(4, 4, 4, 4)))
		_sz(tool_bar, w)
		tool_bar.position = Vector2(5, css.y - 5.0 - tool_bar.size.y)
	else:
		for t in tool_buttons:
			tool_buttons[t].custom_minimum_size = Vector2(66, 62)
		tool_bar.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 3.0, 1.5, Vector4(6, 5, 6, 5)))
		_sz(tool_bar)
		tool_bar.position = Vector2(roundf((css.x - tool_bar.size.x) / 2.0), css.y - 8.0 - tool_bar.size.y)
	for t in tool_buttons:
		_layout_tool(tool_buttons[t])


## the lowest card edge on the left / right half (the advisor hangs under the left, legend and 決算 under the right)
func hud_bottoms() -> Vector2:
	var left := 72.0
	var right := 72.0
	var cards := [town_card, time_card, money_card]
	var lb := -1.0
	var rb := -1.0
	for c in cards:
		var r := Rect2(c.position, c.size)
		if r.position.x < css.x / 2.0:
			lb = maxf(lb, r.end.y)
		if r.end.x > css.x / 2.0:
			rb = maxf(rb, r.end.y)
	if lb >= 0.0:
		left = lb + 2.0
	if rb >= 0.0:
		right = rb + 2.0
	return Vector2(left, right)


func _place_cards() -> void:
	var hb := hud_bottoms()
	var m := 8.0
	# advisor under the left cluster
	var aw := minf(470.0, css.x - 16.0)
	_sz(advisor)
	if advisor.size.x > aw:
		advisor.size.x = aw
	advisor.position = Vector2(m, hb.x + 4.0)
	# legend under the right cluster
	var lw := 160.0 if phone else 188.0
	_sz(legend, lw)
	legend.size.x = lw
	var ly := hb.y + 4.0
	if phone and advisor.visible:
		ly = hb.y + 48.0
	legend.position = Vector2(css.x - m - lw, ly)
	# the legend's wind arrow floats at the top right of the card (outside the container flow)
	n.legend_wrap.custom_minimum_size = Vector2.ZERO
	n.legend_wind.position = Vector2(lw - 8.0 - 30.0 - 10.0, -4.0)
	# ticker above the tool bar
	_sz(ticker)
	ticker.position = Vector2(roundf((css.x - ticker.size.x) / 2.0), tool_bar.position.y - 8.0 - ticker.size.y)
	# 決算 under the right cluster (phones: full width)
	if phone:
		_sz(kessan_card, css.x - 16.0)
		kessan_card.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 3.0, 1.5, Vector4(13, 11, 13, 11)))
		kessan_card.size.x = css.x - 16.0
		kessan_card.position = Vector2(8, hb.y + 4.0)
	else:
		kessan_card.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 3.0, 1.5, Vector4(16, 13, 16, 13)))
		var kw := minf(266.0, css.x - 16.0)
		_sz(kessan_card, kw)
		kessan_card.size.x = kw
		kessan_card.position = Vector2(css.x - m - kw, hb.y + 4.0)
	# 市制施行 stamp, centred, turned -7 degrees
	var fs := int(clampf(css.x * 0.09, 44.0, 84.0))
	_fs(n.stamp_label, fs)
	var sp: PanelContainer = n.stamp_panel
	_sz(sp)
	city_stamp.size = sp.size
	city_stamp.position = (css - sp.size) / 2.0
	city_stamp.pivot_offset = sp.size / 2.0
	city_stamp.rotation = deg_to_rad(-7.0)


func _place_center_card(card: PanelContainer, w: float) -> void:
	var pad := clampf(css.x * 0.04, 20.0, 34.0) if card == title_card else clampf(css.x * 0.04, 18.0, 28.0)
	card.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 3.0, 1.5, Vector4(pad, pad, pad, pad)))
	if card == title_card:
		_fs(n.h1, int(clampf(css.x * 0.14, 50.0, 64.0)) if phone else int(clampf(css.x * 0.11, 56.0, 92.0)))
	else:
		var big := not phone
		var st: PanelContainer = n.rank_stamp_panel
		var loss: bool = st.get_meta("loss", false)
		var long: bool = st.get_meta("long", false)
		var fsz := (32 if long else (46 if loss else 50)) if big else (26 if long else (36 if loss else 40))
		_fs(n.rank_stamp, fsz)
		var col := Pal.SUMI if loss else Pal.SHU
		n.rank_stamp.add_theme_color_override("font_color", col)
		st.add_theme_stylebox_override("panel", PaperBox.new(Color(0, 0, 0, 0), 0.0, 5.0, Vector4(14, 0, 14, 0), 0.0, col))
		st.custom_minimum_size = Vector2(82, 82) if big else Vector2(66, 66)
		var ss := st.get_combined_minimum_size()
		st.size = ss
		n.stamp_holder.custom_minimum_size = Vector2(0, ss.y + 10.0)
		st.position = Vector2((w - pad * 2.0 - ss.x) / 2.0, 2.0)
		st.pivot_offset = ss / 2.0
		st.rotation = deg_to_rad(7.0)
		n.result_grid.custom_minimum_size.x = minf(360.0, w - pad * 2.0) if not phone else minf(320.0, w - pad * 2.0)
	_sz(card, w)
	card.size.x = w
	var landscape_wide := css.x > 760.0 and css.x >= css.y
	if landscape_wide:
		card.position = Vector2(maxf(28.0, css.x * 0.04), roundf((css.y - card.size.y) / 2.0))
	elif css.x > 760.0:
		card.position = Vector2(roundf((css.x - card.size.x) / 2.0), css.y - 8.0 - 24.0 - card.size.y)
	else:
		card.position = Vector2(roundf((css.x - card.size.x) / 2.0), css.y - 8.0 - 12.0 - card.size.y)


func _place_how() -> void:
	var w := minf(560.0, css.x - 30.0)
	var pad := clampf(css.x * 0.04, 18.0, 28.0)
	how_card.add_theme_stylebox_override("panel", PaperBox.new(Pal.KAMI, 3.0, 1.5, Vector4(pad, pad, pad, pad)))
	how_card.size = Vector2(w, 0)
	_sz(how_card, w)
	how_card.size.x = w
	how_card.position = ((css - how_card.size) / 2.0).round()


## The rects the board must not sit under (corner clusters, tool bar, title/result card), CSS px with a 6 px margin.
func blockers(phase: String) -> Array[Rect2]:
	var out: Array[Rect2] = []
	var items: Array = []
	if hud.visible:
		items = [town_card, time_card, money_card]
	if tool_bar.visible:
		items.append(tool_bar)
	if phase == "title" and title_screen.visible:
		items.append(title_card)
	if phase == "result" and result_screen.visible:
		items.append(result_card)
	for c in items:
		out.append(Rect2(c.position, c.size).grow(6.0))
	return out


func set_hide_text(on: bool) -> void:
	hide_text = on
	for l in labels_text:
		if is_instance_valid(l):
			l.self_modulate.a = 0.0 if on else 1.0


## Visible text and buttons for the layout scan of the harness (CSS px).
func layout_report() -> Dictionary:
	var texts: Array = []
	var buttons: Array = []
	_scan(root, texts, buttons)
	var cards := {}
	for k in ["kessan_card", "town_card", "time_card", "money_card", "tool_bar", "title_card", "result_card", "legend", "preview", "advisor", "ticker"]:
		var c: Control = get(k)
		if c and c.is_visible_in_tree():
			var r := c.get_global_rect()
			cards[k] = [r.position.x, r.position.y, r.size.x, r.size.y]
	return {"w": css.x, "h": css.y, "texts": texts, "buttons": buttons, "cards": cards}


func _scan(node: Node, texts: Array, buttons: Array) -> void:
	if node is CanvasItem and not node.visible:
		return
	if node is Label and node.text.strip_edges() != "":
		var l: Label = node
		var box := _box_of(l)
		var r := _text_rect(l)
		texts.append({"text": l.text.substr(0, 14), "x": r.position.x, "y": r.position.y, "w": r.size.x, "h": r.size.y,
			"size": l.get_theme_font_size("font_size"), "box": [box.position.x, box.position.y, box.size.x, box.size.y] if box.size.x > 0 else null,
			"id": str(l.get_instance_id())})
	if node is Button:
		var b: Button = node
		var gr := b.get_global_rect()
		var has_icon := b.icon != null
		for c in b.find_children("*", "TextureRect", true, false):
			if (c as TextureRect).texture != null and c.visible:
				has_icon = true
		buttons.append({"x": gr.position.x, "y": gr.position.y, "w": gr.size.x, "h": gr.size.y, "name": b.get_meta("qa", ""), "icon": has_icon})
	for c in node.get_children():
		_scan(c, texts, buttons)


## the drawn extent of a label's text (the label rect shrunk to its text width for the alignment)
func _text_rect(l: Label) -> Rect2:
	var gr := l.get_global_rect()
	var font := l.get_theme_font("font")
	var fs := l.get_theme_font_size("font_size")
	var tw := 0.0
	var lines := l.get_line_count()
	if l.autowrap_mode != TextServer.AUTOWRAP_OFF:
		tw = gr.size.x
	else:
		tw = font.get_string_size(l.text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
	var th := font.get_height(fs) * lines
	var x := gr.position.x
	if l.horizontal_alignment == HORIZONTAL_ALIGNMENT_CENTER:
		x += (gr.size.x - tw) / 2.0
	elif l.horizontal_alignment == HORIZONTAL_ALIGNMENT_RIGHT:
		x += gr.size.x - tw
	var y := gr.position.y + (gr.size.y - th) / 2.0
	return Rect2(x, y, tw, th)


func _box_of(c: Control) -> Rect2:
	var p := c.get_parent()
	while p:
		if p is Button or p is PanelContainer:
			return (p as Control).get_global_rect()
		p = p.get_parent()
	return Rect2()
