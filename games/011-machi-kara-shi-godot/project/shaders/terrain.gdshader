// Terrain outside the board: paddies in offset plots with levees, crop clusters, wooded hills of round crowns to the
// north-west, hamlet yards, the beach, the shallow band and the sea. Port of TERRAIN_GLSL (three.js build).
shader_type spatial;
render_mode cull_back, diffuse_lambert, specular_schlick_ggx;
#include "res://shaders/common.gdshaderinc"
#include "res://shaders/sun.gdshaderinc"
uniform float u_seed;
uniform float u_river_x;
uniform float u_road_z;
uniform vec3 c_aota;
uniform vec3 c_sugi;
uniform vec3 c_kawa;
uniform vec3 c_umi;
uniform vec3 c_oki;
uniform vec3 c_suna;
uniform vec3 c_aze;
uniform vec3 c_hatake;
uniform vec3 c_namari;
uniform vec3 c_line;
uniform vec3 c_sumi;
uniform vec3 c_tanbo;
uniform vec3 c_sanae;
uniform vec3 c_mugi;
uniform vec3 c_karita;
uniform vec3 c_asase;
uniform vec2 u_ham[8];
uniform float u_coast[24];
varying vec3 v_w;

float th21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(th21(i), th21(i + vec2(1.0, 0.0)), f.x), mix(th21(i + vec2(0.0, 1.0)), th21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float t_coast(float x) { return 9.0 + sin((x + 11.5) * 0.45 + u_seed) * 0.8; }
float t_river(float z) { float k = clamp((-12.0 - z) / 6.0, 0.0, 1.0); return u_river_x + sin((z + 12.0) * 0.23) * 1.6 * k; }
// 浅瀬: a pale band along the shore, then the bay, then the open sea
vec3 sea_col(float d) {
	if (d < 2.4) return mix(c_asase, c_umi, smoothstep(0.1, 2.4, d));
	return mix(c_umi, c_oki, smoothstep(6.0, 16.0, d));
}
// distance from a point on the board's water to the board's stepped shore (u_coast = world z of the first sea row)
float board_shore(vec2 p) {
	int c = int(clamp(floor(p.x + 12.0), 0.0, 23.0));
	float d = 99.0;
	for (int k = -1; k <= 1; k++) {
		int j = c + k;
		if (j < 0 || j > 23) continue;
		float x0 = float(j) - 12.0;
		float dx = max(max(x0 - p.x, p.x - (x0 + 1.0)), 0.0);
		d = min(d, length(vec2(dx, max(0.0, p.y - u_coast[j]))));
	}
	return d;
}
// past the board edge the land loses half its saturation and lifts toward 空 over 8 units
vec3 haze(vec3 c, float ob) {
	float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
	return mix(c, mix(vec3(l), c, 0.5) * 0.85 + vec3(0.118, 0.126, 0.129), ob * 0.7);
}
// crops in clusters (low-frequency c), the rest 青田 and 早苗 with a rare 畑
vec3 field_col(float c, float n, float m) {
	if (c > 0.68) return n < 0.4 ? c_mugi : n < 0.75 ? c_karita : c_hatake;
	if (n < 0.05) return c_hatake;
	return mix(c_tanbo, c_sanae, m * 0.6);
}
vec3 terrain_col(vec3 w, vec3 cam) {
	vec2 p = w.xz;
	if (abs(p.x) < 12.0 && abs(p.y) < 12.0) return sea_col(board_shore(p));
	float cz = t_coast(p.x);
	if (p.y > cz + 0.3) return sea_col(p.y - cz - 0.3);
	if (p.y > cz - 0.5) return c_suna;
	if (p.y < -11.9) { float dr = abs(p.x - t_river(p.y)); if (dr < 0.5) return c_kawa; if (dr < 0.62) return c_aze; }
	if (p.x < -11.9 && abs(p.y - u_road_z) < 0.42) { float e = abs(p.y - u_road_z); return (e > 0.33 && e < 0.37) ? c_line : c_namari; }
	if (w.y > 0.22 + 0.14 * (vn(p * 0.6) - 0.5)) { // wooded hill: a canopy of round crowns, cedar stands and broadleaf patches
		vec2 q = p * 1.5 + 0.5 * (vec2(vn(p * 0.8), vn(p * 0.8 + 4.1)) - 0.5);
		vec2 c0 = floor(q), bc = c0, bd = vec2(0.0);
		float best = 0.0;
		for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
			vec2 c = c0 + vec2(float(i), float(j));
			vec2 d = q - (c + 0.5 + (vec2(th21(c + 1.7), th21(c + 5.3)) - 0.5) * 1.0);
			float r = 0.34 + 0.44 * th21(c + 3.3);
			float k = 1.0 - smoothstep(r * 0.35, r, length(d));
			if (k > best) { best = k; bc = c; bd = d / r * 0.5; }
		}
		float crown = best, side = clamp(0.5 + 0.8 * dot(bd, vec2(-0.94, 0.35)), 0.0, 1.0); // lit on the WSW sun side
		float fade = smoothstep(140.0, 220.0, distance(w, cam));
		crown = mix(crown, 0.6, fade); side = mix(side, 0.5, fade);
		float stand = smoothstep(0.35, 0.75, vn(p * 0.3 + u_seed));
		vec3 lit = mix(c_sugi, c_aota, 0.12 + 0.7 * stand), gap = mix(c_sugi, c_sumi, 0.25);
		return mix(gap, lit, crown * (0.45 + 0.55 * side)) * (0.84 + 0.32 * th21(bc + 9.0));
	}
	float ob = smoothstep(0.5, 8.0, max(abs(p.x), abs(p.y)) - 12.0);
	for (int k = 0; k < 8; k++) { // 屋敷地: each hamlet stands on its own dry yard and kitchen garden
		vec2 d = abs(p - u_ham[k] + vec2(0.0, 0.25)) - vec2(2.2, 0.95);
		if (length(max(d, 0.0)) < 0.35) return haze(th21(floor(p * 2.5) + 3.1) > 0.62 ? c_hatake : c_aze, ob);
	}
	vec2 sz = vec2(2.6, 1.7);
	float row = floor(p.y / sz.y), sh = mod(row, 2.0) * 1.3; // plots in offset rows, not a chequerboard
	vec2 cell = vec2(floor((p.x + sh) / sz.x), row), f = vec2(fract((p.x + sh) / sz.x), fract(p.y / sz.y));
	vec2 ed = min(f, 1.0 - f) * sz;
	float lev = 1.0 - smoothstep(90.0, 150.0, distance(w, cam)); // far levees fade instead of aliasing into a grid
	vec3 fc = (min(ed.x, ed.y) < 0.04 && lev > 0.5) ? c_aze : field_col(vn(cell * 0.3 + u_seed * 0.7), th21(cell + u_seed * 1.37), th21(cell + 7.1));
	return haze(fc, ob);
}

void vertex() {
	v_fog = smoothstep(fog_near, fog_far, -(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z);
	v_w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}
void fragment() {
	vec3 c = terrain_col(v_w, CAMERA_POSITION_WORLD);
	ALBEDO = lin_to_srgb(c);
	ROUGHNESS = 0.95;
	SPECULAR = 0.5;
}
