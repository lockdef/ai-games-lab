// Tilt-shift composite (tiltshift.js order): the sharp world sample is tone-mapped (PBR Neutral) and sRGB-encoded like
// the three.js OutputPass, the two blurs already hold display values; they are mixed by the CoC stored in the world's
// alpha, then the photo grade (saturation 1.12, contrast 1.06) and a lens vignette.
shader_type canvas_item;
#include "res://shaders/tone.gdshaderinc"
uniform sampler2D t_sharp : filter_linear;
uniform sampler2D t_blur_a : filter_linear;
uniform sampler2D t_blur_b : filter_linear;
uniform float max_coc = 11.0;
uniform float sharp_px = 2.2;
uniform float saturation = 1.12;
uniform float contrast = 1.06;
uniform float vignette = 0.1;
uniform float aspect = 1.7778;
uniform bool enabled = true;
void fragment() {
	vec4 s = texture(t_sharp, UV);
	vec3 col = to_display(s.rgb);
	if (enabled) {
		float coc = s.a * max_coc;
		float k1 = smoothstep(sharp_px, max_coc * 0.45, coc), k2 = smoothstep(max_coc * 0.45, max_coc, coc);
		col = mix(col, texture(t_blur_a, UV).rgb, k1);
		col = mix(col, texture(t_blur_b, UV).rgb, k2);
	}
	float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
	col = mix(vec3(l), col, saturation);
	col = (col - 0.5) * contrast + 0.5;
	vec2 q = (UV - 0.5) * vec2(aspect, 1.0);
	col *= 1.0 - vignette * smoothstep(0.55, 1.0, length(q) / (0.5 * length(vec2(aspect, 1.0))));
	COLOR = vec4(clamp(col, 0.0, 1.0), 1.0);
}
