// Flow lines on the river, a swash band and short wave dashes on the sea: flat colour lines, no glow.
shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled, fog_disabled, shadows_disabled;
uniform float u_time = 0.0;
uniform float u_seed = 1.0;
uniform vec3 u_foam;
varying float v_k;
varying vec2 v_w;
float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743); }
void vertex() {
	v_k = UV.x;
	v_w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xz;
}
void fragment() {
	float a = 0.0;
	if (v_k < 0.5) {
		vec2 q = vec2(v_w.x * 5.0, v_w.y * 1.4 - u_time * 0.35);
		vec2 c = floor(q);
		float f = fract(q.y);
		float on = step(0.72, h21(c)) * smoothstep(0.0, 0.12, f) * (1.0 - smoothstep(0.32, 0.5, f));
		// alphas are the three.js ones raised for blending on the sRGB-encoded buffer (0.22 -> 0.27, 0.55 -> 0.70, 0.16 -> 0.33)
		a = on * 0.27 * smoothstep(0.08, 0.2, fract(q.x)) * (1.0 - smoothstep(0.8, 0.92, fract(q.x)));
	} else {
		float cz = 9.0 + sin((v_w.x + 11.5) * 0.45 + u_seed) * 0.8;
		float d = v_w.y - cz;
		if (d < 0.0) discard;
		float swell = fract(d * 0.9 - u_time * 0.18);
		float band = smoothstep(0.0, 0.06, swell) * (1.0 - smoothstep(0.1, 0.2, swell)) * (1.0 - smoothstep(0.5, 3.0, d));
		vec2 q = vec2(v_w.x * 2.2, v_w.y * 3.0 - u_time * 0.25);
		vec2 c = floor(q);
		float dash = step(0.86, h21(c)) * smoothstep(0.1, 0.3, fract(q.y)) * (1.0 - smoothstep(0.4, 0.6, fract(q.y))) * smoothstep(0.1, 0.25, fract(q.x)) * (1.0 - smoothstep(0.6, 0.9, fract(q.x)));
		a = band * 0.70 + dash * 0.33 * (1.0 - smoothstep(4.0, 18.0, d));
	}
	if (a < 0.01) discard;
	ALBEDO = pow(max(u_foam, vec3(0.0)), vec3(1.0 / 2.2)); // linear foam handed over as sRGB
	ALPHA = a;
}
