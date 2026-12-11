// 13-tap disc (centre, inner ring of 6, outer ring of 6), radius in source pixels. Pass A reads the linear HDR world and
// tone-maps every tap first (encode_src), so both blurs average display values as tiltshift.js does.
shader_type canvas_item;
#include "res://shaders/tone.gdshaderinc"
uniform sampler2D src : filter_linear;
uniform vec2 texel = vec2(0.001);
uniform float radius = 3.0;
uniform bool encode_src = false;
vec3 tap(vec2 uv) {
	vec3 s = texture(src, uv).rgb;
	return encode_src ? to_display(s) : s;
}
void fragment() {
	vec2 r = texel * radius;
	vec3 a = tap(UV);
	for (int i = 0; i < 6; i++) {
		float t = float(i) * 1.0471976;
		a += tap(UV + r * 0.5 * vec2(cos(t + 0.5236), sin(t + 0.5236)));
		a += tap(UV + r * vec2(cos(t), sin(t)));
	}
	COLOR = vec4(a / 13.0, 1.0);
}
