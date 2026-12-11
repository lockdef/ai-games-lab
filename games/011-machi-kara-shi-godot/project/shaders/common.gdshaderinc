// Shared terms for every material of the diorama. Measured on the Compatibility path (Godot 4.7.2 Web): ALBEDO and
// EMISSION are read as sRGB and linearised, DIFFUSE_LIGHT / SPECULAR_LIGHT and FOG.rgb are linear, and the result is
// encoded to sRGB into the (HDR) world viewport. So every colour here is worked in linear light and handed over with
// lin_to_srgb(); the composite decodes, tone-maps (PBR Neutral) and encodes like the three.js OutputPass.
// Sky fill as a hemisphere (cool sky above, grey ground bounce below) added as emission, so the sun's shadows only
// darken the key light; linear fog by view depth towards 空 (smoothstep, like three.js Fog).
uniform vec3 hemi_sky = vec3(0.48, 0.59, 0.67);
uniform vec3 hemi_ground = vec3(0.48, 0.46, 0.39);
uniform float hemi_k = 0.334;
uniform vec3 fog_color = vec3(0.58, 0.67, 0.72);
uniform float fog_near = 60.0;
uniform float fog_far = 130.0;
uniform vec3 sun_color = vec3(1.0, 0.768, 0.509);
uniform float sun_k = 1.178;

vec3 srgb_to_lin(vec3 c) {
	return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045)));
}
vec3 lin_to_srgb(vec3 c) {
	c = max(c, vec3(0.0));
	return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308)));
}
vec3 hemi(vec3 albedo, vec3 view_normal, mat4 inv_view) {
	vec3 wn = (inv_view * vec4(view_normal, 0.0)).xyz;
	return albedo * mix(hemi_ground, hemi_sky, clamp(wn.y * 0.5 + 0.5, 0.0, 1.0)) * hemi_k;
}
vec4 fog_of(vec3 view_vertex) {
	return vec4(fog_color, smoothstep(fog_near, fog_far, -view_vertex.z));
}
