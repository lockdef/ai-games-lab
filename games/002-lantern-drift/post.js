import * as THREE from 'three';
import { PALETTE, HEX, rgb01 } from './palette.js';

function v3(hex) {
  const [r, g, b] = rgb01(hex);
  return `vec3(${r.toFixed(5)},${g.toFixed(5)},${b.toFixed(5)})`;
}

function skyFunction(name, ramp) {
  const lines = ramp.map((hex, i) => `  if (idx < ${i + 0.5}) return ${v3(hex)};`).join('\n');
  return `vec3 ${name}(float idx) {\n${lines}\n  return ${v3(ramp[ramp.length - 1])};\n}`;
}

export class PixelPipeline {
  constructor(renderer) {
    this.renderer = renderer;
    this.width = 320;
    this.height = 180;
    this.normalMaterial = new THREE.MeshNormalMaterial({ flatShading: true });
    this.quadScene = new THREE.Scene();
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.uniforms = {
      tColor: { value: null }, tNormal: { value: null }, tDepth: { value: null },
      uResolution: { value: new THREE.Vector2(320, 180) },
      uSubpixel: { value: new THREE.Vector2(0, 0) },
      uNight: { value: 0 },
      uNearFar: { value: new THREE.Vector2(1, 120) }
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
      fragmentShader: `
uniform sampler2D tColor;
uniform sampler2D tNormal;
uniform sampler2D tDepth;
uniform vec2 uResolution;
uniform vec2 uSubpixel;
uniform vec2 uNearFar;
uniform float uNight;
varying vec2 vUv;

${skyFunction('masterSky', HEX.skyMaster)}

float bayer4(vec2 p) {
  float x = mod(p.x, 4.0), y = mod(p.y, 4.0);
  if (y < 1.0) return (x < 1.0 ? 0.0 : x < 2.0 ? 8.0 : x < 3.0 ? 2.0 : 10.0) / 16.0;
  if (y < 2.0) return (x < 1.0 ? 12.0 : x < 2.0 ? 4.0 : x < 3.0 ? 14.0 : 6.0) / 16.0;
  if (y < 3.0) return (x < 1.0 ? 3.0 : x < 2.0 ? 11.0 : x < 3.0 ? 1.0 : 9.0) / 16.0;
  return (x < 1.0 ? 15.0 : x < 2.0 ? 7.0 : x < 3.0 ? 13.0 : 5.0) / 16.0;
}

float depthAt(vec2 uv) { return texture2D(tDepth, uv).x; }
float worldDepth(vec2 uv) { return depthAt(uv) * (uNearFar.y - uNearFar.x); }
vec3 normalAt(vec2 uv) { return texture2D(tNormal, uv).xyz * 2.0 - 1.0; }

vec3 skyColor(vec2 uv, float night) {
  float px = gl_FragCoord.x, py = gl_FragCoord.y;
  float th = bayer4(vec2(px, py)) - 0.5;
  float sy = clamp((uv.y - 0.70) / 0.30, 0.0, 1.0);
  float duskIndex = sy * 5.0;
  float nightIndex = 4.0 + sy * 4.0;
  float index = mix(duskIndex, nightIndex, night);
  index = floor(index + th * 0.28 + 0.5);
  return masterSky(clamp(index, 0.0, 8.0));
}

vec3 quantizePalette(vec3 c) {
  vec3 best = vec3(0.0);
  float bd = 999.0;
  ${PALETTE.map((hex, i) => {
    const [r, g, b] = rgb01(hex);
    return `{ vec3 p = vec3(${r.toFixed(5)},${g.toFixed(5)},${b.toFixed(5)}); float d = dot(c-p,c-p); if (d < bd) { bd=d; best=p; } }`;
  }).join('\n  ')}
  return best;
}

void main() {
  vec2 uv = vUv + uSubpixel / uResolution;
  vec4 base = texture2D(tColor, uv);
  vec3 col = base.rgb;
  float d0 = worldDepth(uv);
  bool sky = base.a < 0.5;
  if (sky) col = skyColor(uv, uNight);

  vec2 px = 1.0 / uResolution;
  vec3 n0 = normalAt(uv);
  float depthDiff = 0.0;
  float normalDiff = 0.0;
  vec2 offs[4];
  offs[0] = vec2(px.x, 0.0); offs[1] = vec2(-px.x, 0.0);
  offs[2] = vec2(0.0, px.y); offs[3] = vec2(0.0, -px.y);
  for (int i = 0; i < 4; i++) {
    vec2 nuv = uv + offs[i];
    float dk = worldDepth(nuv);
    depthDiff += max(0.0, dk - d0);
    vec3 nk = normalAt(nuv);
    float bias = dot(n0 - nk, vec3(0.45, 0.78, 0.43));
    if (abs(dk - d0) < 0.45) {
      normalDiff += max(0.0, 1.0 - dot(n0, nk)) * smoothstep(0.0, 0.15, bias);
    }
  }
  float sil = sky ? 0.0 : smoothstep(0.24, 0.72, depthDiff);
  float bev = sky ? 0.0 : smoothstep(0.28, 0.65, normalDiff) * (1.0 - sil);
  col = mix(col, ${v3(HEX.lantern[4])}, bev * 0.34);
  col = mix(col, ${v3(HEX.outline)}, sil);
  gl_FragColor = vec4(quantizePalette(col), 1.0);
}`
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    this.quadScene.add(quad);
    this.allocate(this.width, this.height);
  }

  allocate(w, h) {
    this.disposeTargets();
    this.width = w; this.height = h;
    const depthTexture = new THREE.DepthTexture(w, h);
    this.colorRT = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      depthBuffer: true, depthTexture, stencilBuffer: false
    });
    this.normalRT = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      depthBuffer: true, stencilBuffer: false
    });
    this.uniforms.tColor.value = this.colorRT.texture;
    this.uniforms.tNormal.value = this.normalRT.texture;
    this.uniforms.tDepth.value = depthTexture;
    this.uniforms.uResolution.value.set(w, h);
    this.renderer.setSize(w, h, false);
  }

  disposeTargets() {
    if (this.colorRT) this.colorRT.dispose();
    if (this.normalRT) this.normalRT.dispose();
  }

  resize(cssWidth, cssHeight) {
    const aspect = cssWidth / Math.max(1, cssHeight);
    let w, h;
    if (aspect >= 1) { h = 180; w = Math.round(180 * aspect); }
    else { w = 180; h = Math.round(180 / aspect); }
    w = Math.max(180, Math.min(480, w));
    h = Math.max(180, Math.min(320, h));
    if (w !== this.width || h !== this.height) this.allocate(w, h);
  }

  setSubpixel(x, y) { this.uniforms.uSubpixel.value.set(x, y); }
  setNight(v) { this.uniforms.uNight.value = v; }
  setNearFar(near, far) { this.uniforms.uNearFar.value.set(near, far); }

  render(scene, camera) {
    const r = this.renderer;
    r.setRenderTarget(this.colorRT);
    r.clear();
    r.render(scene, camera);

    const hidden = [];
    scene.traverse(o => {
      if (o.visible && o.userData.noNormal) { hidden.push(o); o.visible = false; }
    });
    scene.overrideMaterial = this.normalMaterial;
    r.setRenderTarget(this.normalRT);
    r.clear();
    r.render(scene, camera);
    scene.overrideMaterial = null;
    for (const o of hidden) o.visible = true;

    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCamera);
  }
}
