class_name View
extends Node
## The camera, the sun and the tilt-shift pipeline (tiltshift.js rebuilt for Godot's Compatibility renderer):
##   world SubViewport (3D + a CoC quad that writes the depth-based circle of confusion into alpha)
##   -> half-res 13-tap disc blur -> a wider disc blur of that -> composite (blend by CoC, PBR Neutral, grade, vignette).
## The blur viewports nest the world viewport, so Godot renders world -> blur A -> blur B -> screen in one frame.

const AZ := deg_to_rad(14.0)
const PITCH := deg_to_rad(47.0)
const CLOSE_PITCH := deg_to_rad(40.0)
const FOV := 25.0
const NEAR := 1.0
const FAR := 400.0
## the world viewport is HDR (float) and linear; the composite tone-maps it
const STORED_K := 1.0

var blur_b_vp: SubViewport
var blur_a_vp: SubViewport
var world_vp: SubViewport
var blur_a_rect: ColorRect
var blur_b_rect: ColorRect
var comp_rect: ColorRect
var comp_mat: ShaderMaterial
var blur_a_mat: ShaderMaterial
var blur_b_mat: ShaderMaterial
var coc_mat: ShaderMaterial
var camera: Camera3D
var sun: DirectionalLight3D
var env: Environment
var root3d: Node3D

var low := false
var css := Vector2(1280, 720) # UI / CSS pixels
var dpr := 1.0
var world_px := Vector2i(1280, 720)
var focus_distance := 70.0
var focus_v := 0.5
var strength := 30.0
var tilt_enabled := true

## camera state (same fields as main.js)
var target := Vector3.ZERO
var dist := 70.0
var fit_dist := 70.0
var zoom := 1.0
var pitch := PITCH
var close_dist := 19.0
var ox := 0.0
var oy := 0.0
var oy_now := 0.0


func setup(parent: Node) -> void:
	blur_b_vp = SubViewport.new()
	blur_b_vp.disable_3d = true
	blur_b_vp.use_hdr_2d = true
	blur_b_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	parent.add_child(blur_b_vp)
	blur_a_vp = SubViewport.new()
	blur_a_vp.disable_3d = true
	blur_a_vp.use_hdr_2d = true
	blur_a_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	blur_b_vp.add_child(blur_a_vp)
	world_vp = SubViewport.new()
	world_vp.own_world_3d = true
	world_vp.transparent_bg = true
	world_vp.use_hdr_2d = true
	world_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	world_vp.msaa_3d = Viewport.MSAA_4X
	world_vp.positional_shadow_atlas_size = 0
	blur_a_vp.add_child(world_vp)
	root3d = Node3D.new()
	root3d.name = "World3D"
	world_vp.add_child(root3d)

	blur_a_mat = ShaderMaterial.new()
	blur_a_mat.shader = load("res://shaders/disc_blur.gdshader")
	blur_a_mat.set_shader_parameter("src", world_vp.get_texture())
	blur_a_mat.set_shader_parameter("encode_src", true)
	blur_a_rect = ColorRect.new()
	blur_a_rect.material = blur_a_mat
	blur_a_vp.add_child(blur_a_rect)
	blur_b_mat = ShaderMaterial.new()
	blur_b_mat.shader = load("res://shaders/disc_blur.gdshader")
	blur_b_mat.set_shader_parameter("src", blur_a_vp.get_texture())
	blur_b_rect = ColorRect.new()
	blur_b_rect.material = blur_b_mat
	blur_b_vp.add_child(blur_b_rect)

	var layer := CanvasLayer.new()
	layer.layer = -10
	parent.add_child(layer)
	comp_rect = ColorRect.new()
	comp_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	comp_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	comp_mat = ShaderMaterial.new()
	comp_mat.shader = load("res://shaders/composite.gdshader")
	comp_mat.set_shader_parameter("t_sharp", world_vp.get_texture())
	comp_mat.set_shader_parameter("t_blur_a", blur_a_vp.get_texture())
	comp_mat.set_shader_parameter("t_blur_b", blur_b_vp.get_texture())
	comp_mat.set_shader_parameter("stored_k", STORED_K)
	comp_rect.material = comp_mat
	layer.add_child(comp_rect)

	camera = Camera3D.new()
	camera.fov = FOV
	camera.near = NEAR
	camera.far = FAR
	camera.current = true
	root3d.add_child(camera)
	var coc := MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(2, 2)
	coc.mesh = qm
	coc.extra_cull_margin = 16384.0
	coc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	coc_mat = ShaderMaterial.new()
	coc_mat.shader = load("res://shaders/coc.gdshader")
	coc_mat.render_priority = 127
	coc.material_override = coc_mat
	camera.add_child(coc)

	# Key light = the afternoon sun from the west-south-west, elevation ~31 deg, warm; sky fill from 空 (in the shaders).
	sun = DirectionalLight3D.new()
	# colour and strength live in the shaders' light() (sun_color = linear #ffe3bd, sun_k = 3.7 / pi as three.js r170)
	sun.light_color = Color.WHITE
	sun.light_energy = 1.0
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.directional_shadow_max_distance = 110.0 # follows the camera distance (main.gd update_camera)
	sun.directional_shadow_fade_start = 0.95
	sun.directional_shadow_split_1 = 0.45
	sun.directional_shadow_blend_splits = true
	sun.shadow_bias = 0.03
	sun.shadow_normal_bias = 1.0
	sun.shadow_blur = 1.4
	root3d.add_child(sun)
	sun.look_at_from_position(Vector3(-31, 20, 11.5), Vector3.ZERO, Vector3.UP)

	env = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Pal.SORA.srgb_to_linear()
	env.ambient_light_source = Environment.AMBIENT_SOURCE_DISABLED
	env.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	env.tonemap_exposure = 1.0
	var we := WorldEnvironment.new()
	we.environment = env
	root3d.add_child(we)


func set_quality(is_low: bool) -> void:
	low = is_low
	world_vp.msaa_3d = Viewport.MSAA_2X if low else Viewport.MSAA_4X
	RenderingServer.directional_shadow_atlas_set_size(2048 if low else 4096, true)
	sun.shadow_blur = 1.0 if low else 1.4
	resize(css, dpr)


## Sizes: the world renders at min(DPR, 2) (LOW 1.5) per CSS pixel; the blurs at 1/2 (LOW 1/4) of that.
func resize(css_size: Vector2, device_ratio: float) -> void:
	css = css_size
	dpr = device_ratio
	var pr := minf(dpr, 1.5 if low else 2.0)
	world_px = Vector2i(maxi(1, int(css.x * pr)), maxi(1, int(css.y * pr)))
	world_vp.size = world_px
	var s := 0.25 if low else 0.5
	var bw := Vector2i(maxi(1, int(world_px.x * s)), maxi(1, int(world_px.y * s)))
	blur_a_vp.size = bw
	blur_b_vp.size = bw
	blur_a_rect.size = Vector2(bw)
	blur_b_rect.size = Vector2(bw)
	# blur radii are in CSS pixels so the look is the same on every DPR and tier
	var px := float(bw.x) / css.x
	blur_a_mat.set_shader_parameter("texel", Vector2(1.0 / bw.x, 1.0 / bw.y))
	blur_a_mat.set_shader_parameter("radius", 4.5 * px)
	blur_b_mat.set_shader_parameter("texel", Vector2(1.0 / bw.x, 1.0 / bw.y))
	blur_b_mat.set_shader_parameter("radius", 9.0 * px)
	comp_mat.set_shader_parameter("aspect", css.x / maxf(1.0, css.y))


static func cam_dir(p: float) -> Vector3:
	return Vector3(-sin(AZ) * cos(p), sin(p), cos(AZ) * cos(p))


## Perspective with an off-axis window (three.js setViewOffset): +ox moves the window right, +oy down (CSS px).
func apply_projection(off_x: float, off_y: float) -> void:
	var size := 2.0 * NEAR * tan(deg_to_rad(FOV) / 2.0)
	var aspect := css.x / maxf(1.0, css.y)
	camera.projection = Camera3D.PROJECTION_FRUSTUM
	camera.size = size
	camera.frustum_offset = Vector2(off_x / css.x * size * aspect, -off_y / css.y * size)
	camera.near = NEAR
	camera.far = FAR


func projection_matrix(off_x: float, off_y: float) -> Projection:
	var size := 2.0 * NEAR * tan(deg_to_rad(FOV) / 2.0)
	var aspect := css.x / maxf(1.0, css.y)
	var w := size * aspect
	var cx := off_x / css.x * w
	var cy := -off_y / css.y * size
	return Projection.create_frustum(-w / 2.0 + cx, w / 2.0 + cx, -size / 2.0 + cy, size / 2.0 + cy, NEAR, FAR)


static func camera_xform(tgt: Vector3, d: float, p: float) -> Transform3D:
	return Transform3D(Basis.IDENTITY, tgt + cam_dir(p) * d).looking_at(tgt, Vector3.UP)


## World point -> CSS pixels for a camera transform and projection.
func project(p: Vector3, view: Transform3D, proj: Projection) -> Vector2:
	var v := view * p
	var c := proj * Vector4(v.x, v.y, v.z, 1.0)
	if c.w <= 0.0:
		return Vector2(-1e6, -1e6)
	return Vector2((c.x / c.w * 0.5 + 0.5) * css.x, (-c.y / c.w * 0.5 + 0.5) * css.y)


func place(tgt: Vector3, d: float, p: float, shake := Vector2.ZERO) -> void:
	var pos := tgt + cam_dir(p) * d
	pos.x += shake.x
	pos.y += shake.y
	camera.global_transform = Transform3D(Basis.IDENTITY, pos).looking_at(Vector3(tgt.x + shake.x * 0.4, tgt.y + shake.y * 0.2, tgt.z), Vector3.UP)


## Focus follows the camera target: the sharp strip runs through it (dist and screen height, eased).
func update_focus(focus: Vector3, dt: float, snap: bool) -> void:
	var wanted := camera.global_position.distance_to(focus)
	var a := 1.0 if snap else 1.0 - exp(-dt * 5.5)
	focus_distance += (wanted - focus_distance) * a
	var view := camera.global_transform.affine_inverse()
	var v := view * focus
	var c := camera.get_camera_projection() * Vector4(v.x, v.y, v.z, 1.0)
	if c.w > 0.0:
		var fv := 0.5 + 0.5 * c.y / c.w
		focus_v += (fv - focus_v) * a
	coc_mat.set_shader_parameter("focus_dist", focus_distance)
	coc_mat.set_shader_parameter("focus_v", focus_v)
	coc_mat.set_shader_parameter("coc_scale", strength if tilt_enabled else 0.0)
	comp_mat.set_shader_parameter("enabled", tilt_enabled)


## CSS pixel -> world viewport pixel (for Camera3D ray helpers).
func to_world_px(p: Vector2) -> Vector2:
	return Vector2(p.x * world_px.x / css.x, p.y * world_px.y / css.y)
