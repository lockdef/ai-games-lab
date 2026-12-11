// Khronos PBR Neutral (as three.js NeutralToneMapping with toneMappingExposure) and sRGB encode: the OutputPass of the
// three.js build. The blur and the composite apply it to scene-linear HDR samples, so the blur averages display values
// like tiltshift.js (which ran after the OutputPass).
uniform float tone_exposure = 0.96;
uniform float stored_k = 1.0;
vec3 tone_enc(vec3 c) { return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308))); }
vec3 tone_neutral(vec3 color) {
	const float start_compression = 0.8 - 0.04;
	const float desaturation = 0.15;
	color *= tone_exposure;
	float x = min(color.r, min(color.g, color.b));
	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
	color -= offset;
	float peak = max(color.r, max(color.g, color.b));
	if (peak < start_compression) return color;
	float d = 1.0 - start_compression;
	float new_peak = 1.0 - d * d / (peak + d - start_compression);
	color *= new_peak / peak;
	float g = 1.0 - 1.0 / (desaturation * (peak - new_peak) + 1.0);
	return mix(color, vec3(new_peak), g);
}
vec3 tone_dec(vec3 c) { c = max(c, vec3(0.0)); return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045))); }
// the world viewport stores sRGB-encoded HDR (Godot encodes the scene output): decode, tone-map, encode
vec3 to_display(vec3 stored) { return tone_enc(clamp(tone_neutral(tone_dec(stored) * stored_k), 0.0, 1.0)); }
