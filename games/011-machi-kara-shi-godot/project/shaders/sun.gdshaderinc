// The afternoon sun and the sky fill as three.js r170 lights a MeshStandardMaterial: Lambert (intensity / pi), a small
// GGX lobe (roughness from the material, F0 0.04) and the hemisphere light (cool sky above, grey bounce below).
// Godot's Compatibility path draws a shadowed directional light in its own additive pass and adds the passes after the
// sRGB encode, so the sky fill must not go to EMISSION (base pass): it is added here, in the same pass as the sun, and
// the sum is encoded once. ATTENUATION carries the shadow map and only darkens the sun. The haze is done here as well,
// mix(lit, fog colour, a) in linear light like three.js Fog (the FOG output would land in the other pass).
varying float v_fog;
void light() {
	float fa = v_fog;
	float ndl = clamp(dot(NORMAL, LIGHT), 0.0, 1.0);
	vec3 e = sun_color * ndl * ATTENUATION;
	vec3 wn = (INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).xyz;
	DIFFUSE_LIGHT += (e * sun_k + mix(hemi_ground, hemi_sky, clamp(wn.y * 0.5 + 0.5, 0.0, 1.0)) * hemi_k) * (1.0 - fa);
	vec3 h = normalize(VIEW + LIGHT);
	float ndh = clamp(dot(NORMAL, h), 0.0, 1.0);
	float a = ROUGHNESS * ROUGHNESS;
	float a2 = a * a;
	float dd = ndh * ndh * (a2 - 1.0) + 1.0;
	float D = a2 / (PI * dd * dd);
	float F = 0.04 + 0.96 * pow(1.0 - clamp(dot(LIGHT, h), 0.0, 1.0), 5.0);
	SPECULAR_LIGHT += e * sun_k * PI * D * F * 0.25 * (1.0 - fa) + fog_color * fa;
}
