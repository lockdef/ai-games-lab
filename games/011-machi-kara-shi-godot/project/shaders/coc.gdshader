// Reverse-tilt focus (Honjo Naoki's 逆あおり): the CoC of every pixel from the depth buffer, written into the world
// viewport's alpha (blend_mul: rgb x 1, alpha x coc/max), drawn last. The composite blends the blurs by it.
shader_type spatial;
render_mode unshaded, depth_test_disabled, depth_draw_never, cull_disabled, fog_disabled, blend_mul, shadows_disabled;
uniform sampler2D depth_tex : hint_depth_texture, filter_nearest;
uniform float focus_dist = 70.0;
uniform float focus_v = 0.5;
uniform float tilt = 0.3;
uniform float coc_scale = 30.0;
uniform float max_coc = 11.0;
void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}
void fragment() {
	float d = texture(depth_tex, SCREEN_UV).x;
	vec3 ndc = vec3(SCREEN_UV, d) * 2.0 - 1.0;
	vec4 v = INV_PROJECTION_MATRIX * vec4(ndc, 1.0);
	float dist = max(0.001, -v.z / v.w);
	// the focus distance falls above the strip and rises below it, against the ground's slope
	float focus = focus_dist * (1.0 - tilt * ((1.0 - SCREEN_UV.y) - focus_v));
	float coc = clamp(coc_scale * abs(dist - focus) / dist, 0.0, max_coc);
	ALBEDO = vec3(1.0);
	ALPHA = coc / max_coc;
}
