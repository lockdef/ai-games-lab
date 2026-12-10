// tiltshift.js — depth-based reverse-tilt miniature focus (Honjo Naoki's 逆あおり on a 4x5 view camera).
// The focus plane is tilted against the ground, so only one horizontal strip through the camera target stays sharp;
// everything nearer or farther than that strip blurs by its depth difference (tall buildings above the strip blur too).
// Saturation and contrast are raised in the same pass, the way tilt-shift fakes are graded (high view, gradient blur, colour up).
import * as THREE from 'three';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
// 13-tap disc (centre, inner ring of 6, outer ring of 6), radius in source pixels.
const DiscBlur = {
  uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2(1, 1) }, uRadius: { value: 3 } },
  vertexShader: VS,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uRadius; varying vec2 vUv;
void main(){
  vec2 r = uTexel * uRadius;
  vec3 a = texture2D(tDiffuse, vUv).rgb;
  for (int i = 0; i < 6; i++) {
    float t = float(i) * 1.0471976;
    a += texture2D(tDiffuse, vUv + r * 0.5 * vec2(cos(t + 0.5236), sin(t + 0.5236))).rgb;
    a += texture2D(tDiffuse, vUv + r * vec2(cos(t), sin(t))).rgb;
  }
  gl_FragColor = vec4(a / 13.0, 1.0);
}`,
};
const Composite = {
  uniforms: {
    tSharp: { value: null }, tBlurA: { value: null }, tBlurB: { value: null }, tDepth: { value: null },
    uNear: { value: 0.1 }, uFar: { value: 400 }, uFocusDist: { value: 70 }, uFocusV: { value: 0.5 }, uTilt: { value: 0.3 },
    uCocScale: { value: 40 }, uSharpPx: { value: 2.2 }, uMaxCoc: { value: 11 }, uDpr: { value: 1 },
    uSaturation: { value: 1.12 }, uContrast: { value: 1.06 }, uVignette: { value: 0.1 }, uAspect: { value: 1 },
  },
  vertexShader: VS,
  fragmentShader: `uniform sampler2D tSharp, tBlurA, tBlurB, tDepth;
uniform float uNear, uFar, uFocusDist, uFocusV, uTilt, uCocScale, uSharpPx, uMaxCoc, uDpr, uSaturation, uContrast, uVignette, uAspect;
varying vec2 vUv;
void main(){
  vec3 sharp = texture2D(tSharp, vUv).rgb;
  float depth = texture2D(tDepth, vUv).x;
  float dist = (uNear * uFar) / (uFar - depth * (uFar - uNear));
  // reverse tilt: the focus distance falls above the strip and rises below it, against the ground's slope
  float focus = uFocusDist * (1.0 - uTilt * (vUv.y - uFocusV));
  float coc = clamp(uCocScale * abs(dist - focus) / dist, 0.0, uMaxCoc);
  float k1 = smoothstep(uSharpPx, uMaxCoc * 0.45, coc), k2 = smoothstep(uMaxCoc * 0.45, uMaxCoc, coc);
  vec3 col = mix(sharp, texture2D(tBlurA, vUv).rgb, k1);
  col = mix(col, texture2D(tBlurB, vUv).rgb, k2);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSaturation);
  col = (col - 0.5) * uContrast + 0.5;
  // a lens vignette, as on a view-camera print: the corners darken a little and the eye stays on the board
  vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
  col *= 1.0 - uVignette * smoothstep(0.55, 1.0, length(q) / (0.5 * length(vec2(uAspect, 1.0)))); // 0 centre, 1 corner
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
};

export class TiltShift {
  constructor() {
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rtA = rt(); this.rtB = rt();
    this.blurMat = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(DiscBlur.uniforms), vertexShader: DiscBlur.vertexShader, fragmentShader: DiscBlur.fragmentShader });
    this.compMat = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(Composite.uniforms), vertexShader: Composite.vertexShader, fragmentShader: Composite.fragmentShader });
    this.blurQuad = new FullScreenQuad(this.blurMat); this.compQuad = new FullScreenQuad(this.compMat);
    this.uniforms = this.compMat.uniforms;
    this.low = false; this.focusDistance = 70; this.focusV = 0.5; this.enabled = true; this.strength = 40; this.w = 1; this.h = 1;
  }
  setQuality(low) { this.low = !!low; this.setSize(this.w, this.h, this.dpr || 1); }
  setSize(w, h, dpr = 1) {
    this.w = w; this.h = h; this.dpr = dpr;
    const s = this.low ? 0.25 : 0.5;
    const bw = Math.max(1, Math.floor(w * s)), bh = Math.max(1, Math.floor(h * s));
    this.rtA.setSize(bw, bh); this.rtB.setSize(bw, bh);
    this.blurScale = s;
    this.uniforms.uDpr.value = dpr; this.uniforms.uAspect.value = w / Math.max(1, h);
  }
  update(camera, target, dt = 1 / 60, snap = false) {
    const wanted = camera.position.distanceTo(target);
    const a = snap ? 1 : 1 - Math.exp(-dt * 5.5);
    this.focusDistance += (wanted - this.focusDistance) * a;
    const p = target.clone().project(camera), v = 0.5 + 0.5 * p.y;
    if (Number.isFinite(v)) this.focusV += (v - this.focusV) * a;
    const u = this.uniforms;
    u.uFocusDist.value = this.focusDistance; u.uFocusV.value = this.focusV;
    u.uNear.value = camera.near; u.uFar.value = camera.far;
  }
  render(renderer, src, depthTexture) {
    // blur radii are in full-resolution CSS pixels so the look is the same on every DPR and tier
    const px = this.dpr * this.blurScale;
    this.blurMat.uniforms.tDiffuse.value = src;
    this.blurMat.uniforms.uTexel.value.set(1 / this.rtA.width, 1 / this.rtA.height);
    this.blurMat.uniforms.uRadius.value = 4.5 * px;
    renderer.setRenderTarget(this.rtA); this.blurQuad.render(renderer);
    this.blurMat.uniforms.tDiffuse.value = this.rtA.texture;
    this.blurMat.uniforms.uRadius.value = 9 * px;
    renderer.setRenderTarget(this.rtB); this.blurQuad.render(renderer);
    const u = this.uniforms;
    u.tSharp.value = src; u.tBlurA.value = this.rtA.texture; u.tBlurB.value = this.rtB.texture; u.tDepth.value = depthTexture;
    u.uCocScale.value = this.enabled ? this.strength : 0;
    renderer.setRenderTarget(null); this.compQuad.render(renderer);
  }
  dispose() { this.rtA.dispose(); this.rtB.dispose(); this.blurMat.dispose(); this.compMat.dispose(); this.blurQuad.dispose(); this.compQuad.dispose(); }
}

export function createTiltShiftComposer(renderer, scene, camera) {
  // One scene target with an explicit depth texture, a tone-mapping OutputPass into a display target, then the tilt pass.
  const postRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  let sceneRT = null;
  const tilt = new TiltShift();
  const output = new OutputPass();
  let cssW = 1, cssH = 1;
  function allocate(width, height) {
    cssW = width; cssH = height;
    const pr = renderer.getPixelRatio(), w = Math.max(1, Math.floor(width * pr)), h = Math.max(1, Math.floor(height * pr));
    if (sceneRT) sceneRT.dispose();
    sceneRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h), samples: 0 });
    postRT.setSize(w, h);
    tilt.setSize(w, h, pr);
  }
  const size = renderer.getSize(new THREE.Vector2()); allocate(size.x, size.y);
  const composer = {
    tilt,
    render() {
      renderer.setRenderTarget(sceneRT); renderer.clear(); renderer.render(scene, camera);
      output.render(renderer, postRT, sceneRT);
      tilt.render(renderer, postRT.texture, sceneRT.depthTexture);
    },
    setSize(width, height) { allocate(width, height); },
    setPixelRatio() { allocate(cssW, cssH); },
    dispose() { sceneRT.dispose(); postRT.dispose(); tilt.dispose(); output.dispose(); },
  };
  return { composer, tilt };
}
