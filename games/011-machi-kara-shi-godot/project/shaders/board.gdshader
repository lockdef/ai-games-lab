// The 24x24 board: one vertex-coloured mesh (lots, roads and white lines, levees, ropes, revetments, skirts).
shader_type spatial;
render_mode cull_back, diffuse_lambert, specular_schlick_ggx;
#include "res://shaders/common.gdshaderinc"
#include "res://shaders/sun.gdshaderinc"
varying vec3 v_col;
void vertex() {
	v_fog = smoothstep(fog_near, fog_far, -(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z);
	v_col = srgb_to_lin(COLOR.rgb);
}
void fragment() {
	ALBEDO = lin_to_srgb(v_col);
	ROUGHNESS = 0.9;
	SPECULAR = 0.5;
}
