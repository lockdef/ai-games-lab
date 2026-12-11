// Painted-model look for every procedural building, tree, car and prop (MultiMesh instances).
// Tint parts take the instance colour; walls (tint 0.5) and flat roofs (0.3) pick a colour from the building's position;
// tile roofs (tint 1) get row lines. Same rules as modelMaterial() of the three.js build.
shader_type spatial;
render_mode cull_back, diffuse_lambert, specular_schlick_ggx;
#include "res://shaders/common.gdshaderinc"
#include "res://shaders/sun.gdshaderinc"
uniform vec3 kabe[5];
uniform vec3 okujo[4];
varying vec3 v_col;
varying float v_tint;
varying vec3 v_obj;

void vertex() {
	v_fog = smoothstep(fog_near, fog_far, -(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z);
	v_tint = UV.x;
	v_obj = VERTEX;
	vec3 c = srgb_to_lin(COLOR.rgb);
	vec2 ip = MODEL_MATRIX[3].xz;
	if (v_tint > 0.4 && v_tint < 0.6) {
		float hh = fract(sin(dot(ip, vec2(12.9898, 78.233))) * 43758.5453);
		c = kabe[int(hh * 4.999)];
	} else if (v_tint > 0.25 && v_tint < 0.35) {
		float h2 = fract(sin(dot(ip, vec2(39.35, 11.13))) * 24634.63);
		c = okujo[int(h2 * 3.999)];
	} else {
		c = c * mix(vec3(1.0), INSTANCE_CUSTOM.rgb, v_tint);
	}
	v_col = c;
}

void fragment() {
	vec3 col = v_col;
	if (v_tint > 0.99) {
		float row = fract(v_obj.z * 30.0);
		col *= 0.86 + 0.14 * smoothstep(0.06, 0.2, row);
	}
	ALBEDO = lin_to_srgb(col);
	ROUGHNESS = 0.85;
	SPECULAR = 0.5;
}
