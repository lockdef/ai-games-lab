import * as THREE from 'three';
import { PALETTE, alpha } from './palette.js';
import { logicalToWorldX, logicalToWorldY } from './paper.js';

const DEFAULT_SETTINGS = Object.freeze({
  hitStop: true,
  shake: true,
  flash: true,
  spring: true,
  particles: true,
  sfx: true,
  floatText: true,
  intensity: 0.9
});

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothNoise(t, seed) {
  return (
    Math.sin(t * 1.13 + seed * 12.7) * 0.52 +
    Math.sin(t * 2.07 + seed * 5.1) * 0.31 +
    Math.sin(t * 3.71 + seed * 2.9) * 0.17
  );
}

function triangleGeometry() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.5, -0.32, 0,
    0.54, -0.25, 0,
    -0.05, 0.58, 0
  ], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  geo.setIndex([0, 1, 2]);
  geo.computeVertexNormals();
  return geo;
}

function shardGeometry() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.45, -0.3, 0,
    0.4, -0.42, 0,
    0.52, 0.28, 0,
    -0.32, 0.46, 0
  ], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeVertexNormals();
  return geo;
}

function comboPitch(combo) {
  const scale = [1, 1.125, 1.25, 1.333, 1.5, 1.667, 1.875, 2];
  return scale[clamp((combo - 1) % scale.length, 0, scale.length - 1)];
}

function makeTextTexture(text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = PALETTE.sky;
  ctx.beginPath();
  ctx.moveTo(14, 20);
  ctx.lineTo(240, 15);
  ctx.lineTo(246, 70);
  ctx.lineTo(18, 76);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = alpha(PALETTE.front, 0.16);
  ctx.fillRect(18, 66, 222, 5);
  ctx.strokeStyle = alpha(PALETTE.lamp, 0.34);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(18, 20);
  ctx.lineTo(238, 16);
  ctx.stroke();
  ctx.fillStyle = PALETTE.vermilion;
  ctx.font = '700 34px "Zen Old Mincho", "Shippori Mincho B1", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 47);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const Juice = {
  settings: { ...DEFAULT_SETTINGS },
  context: null,
  fragments: [],
  texts: [],
  springs: new Map(),
  elapsed: 0,

  init(context) {
    this.context = context;
    this.fragmentGeometries = [triangleGeometry(), shardGeometry()];
    this.fragmentColours = [PALETTE.near, PALETTE.front, PALETTE.sky, PALETTE.far, PALETTE.lamp];
    return this;
  },

  setSettings(next) {
    this.settings = { ...this.settings, ...next };
    if (this.context?.audio) this.context.audio.setMuted(!this.settings.sfx);
  },

  allOff() {
    this.setSettings({
      hitStop: false, shake: false, flash: false, spring: false,
      particles: false, sfx: false, floatText: false
    });
  },

  resetDefaults() {
    this.setSettings({ ...DEFAULT_SETTINGS });
  },

  time: {
    stopRemaining: 0,
    slowRemaining: 0,
    slowScale: 1,
    hitStop(seconds) {
      if (!Juice.settings.hitStop) return;
      this.stopRemaining = Math.max(this.stopRemaining, clamp(seconds, 0, 0.2));
    },
    slowMo(scale, seconds) {
      if (!Juice.settings.hitStop) return;
      this.slowScale = scale;
      this.slowRemaining = Math.max(this.slowRemaining, seconds);
    },
    update(dt) {
      this.stopRemaining = Math.max(0, this.stopRemaining - dt);
      this.slowRemaining = Math.max(0, this.slowRemaining - dt);
    },
    scale() {
      if (this.stopRemaining > 0) return 0;
      if (this.slowRemaining > 0) return this.slowScale;
      return 1;
    }
  },

  shake: {
    trauma: 0,
    add(amount) {
      if (!Juice.settings.shake) return;
      this.trauma = clamp(this.trauma + amount, 0, 1);
    },
    update(dt) {
      this.trauma = Math.max(0, this.trauma - dt * 1.32);
    }
  },

  spring: {
    nudge(obj, vec = {}) {
      if (!obj || !Juice.settings.spring) return;
      let item = Juice.springs.get(obj);
      if (!item) {
        item = { x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0, lastX: 0, lastY: 0, lastR: 0 };
        Juice.springs.set(obj, item);
      }
      item.vx += vec.x || 0;
      item.vy += vec.y || 0;
      item.vr += vec.rot || 0;
    },
    update(dt) {
      const k = 92;
      const damping = 12;
      for (const [obj, s] of Juice.springs) {
        s.vx += (-k * s.x - damping * s.vx) * dt;
        s.vy += (-k * s.y - damping * s.vy) * dt;
        s.vr += (-k * s.r - damping * s.vr) * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.r += s.vr * dt;
        obj.position.x += s.x - s.lastX;
        obj.position.y += s.y - s.lastY;
        obj.rotation.z += s.r - s.lastR;
        s.lastX = s.x;
        s.lastY = s.y;
        s.lastR = s.r;
        if (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.r) + Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(s.vr) < 0.00001) {
          obj.position.x -= s.x;
          obj.position.y -= s.y;
          obj.rotation.z -= s.r;
          Juice.springs.delete(obj);
        }
      }
    }
  },

  toWorld(point, z = -0.058) {
    return new THREE.Vector3(
      logicalToWorldX(point.x || 0),
      logicalToWorldY(point.y || 0),
      point.z ?? z
    );
  },

  flash(obj) {
    if (!this.settings.flash) return;
    const target = obj?.userData?.windowMesh || obj;
    if (target?.userData) target.userData.pulse = Math.max(target.userData.pulse || 0, 1.05);
  },

  burst(point, n = 8) {
    if (!this.settings.particles || !this.context) return;
    const count = Math.min(28, Math.round(n * this.settings.intensity));
    const origin = this.toWorld(point, point.z ?? -0.055);
    for (let i = 0; i < count; i++) {
      if (this.fragments.length > 120) {
        const old = this.fragments.shift();
        this.context.scene.remove(old.mesh);
        old.mesh.material.dispose();
      }
      const colour = this.fragmentColours[Math.floor(Math.random() * this.fragmentColours.length)];
      const mat = new THREE.MeshLambertMaterial({
        color: colour,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.96
      });
      const mesh = new THREE.Mesh(this.fragmentGeometries[i % 2], mat);
      const size = 0.0022 + Math.random() * 0.0038;
      mesh.scale.set(size, size, 1);
      mesh.position.copy(origin);
      mesh.position.z += Math.random() * 0.008;
      mesh.rotation.z = Math.random() * Math.PI * 2;
      mesh.castShadow = true;
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.012 + Math.random() * 0.026;
      const item = {
        mesh,
        vx: Math.cos(angle) * speed * 0.75,
        vy: Math.sin(angle) * speed * 0.42 + 0.006,
        vr: (Math.random() - 0.5) * 7,
        phase: Math.random() * Math.PI * 2,
        life: 0.85 + Math.random() * 0.55,
        maxLife: 0
      };
      item.maxLife = item.life;
      this.fragments.push(item);
      this.context.scene.add(mesh);
    }
  },

  floatText(point, text) {
    if (!this.settings.floatText || !this.context) return;
    if (this.texts.length > 8) {
      const old = this.texts.shift();
      this.context.scene.remove(old.mesh);
      old.mesh.material.map.dispose();
      old.mesh.material.dispose();
    }
    const tex = makeTextTexture(text);
    const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.031, 0.0116), mat);
    mesh.position.copy(this.toWorld(point, -0.018));
    mesh.rotation.z = (Math.random() - 0.5) * 0.12;
    this.texts.push({ mesh, life: 0.9, maxLife: 0.9, sway: Math.random() * 3 });
    this.context.scene.add(mesh);
  },

  sfx(name, pitch = 1) {
    if (!this.settings.sfx || !this.context?.audio) return;
    const randomPitch = pitch * (0.9 + Math.random() * 0.2);
    this.context.audio.sfx(name, randomPitch);
  },

  hit(obj, point, combo = 1) {
    this.time.hitStop(clamp(0.048 + combo * 0.003, 0.05, 0.08));
    this.shake.add(clamp(0.29 + combo * 0.012, 0.3, 0.4));
    this.flash(obj);
    this.spring.nudge(obj, {
      x: (Math.random() - 0.5) * 0.007,
      y: 0.006 + Math.random() * 0.004,
      rot: (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.35)
    });
    this.burst(point, 9 + Math.min(combo, 10));
    this.sfx('hit', comboPitch(combo));
    if (combo > 1) this.floatText(point, `${combo} 連鎖`);
  },

  paddle(point) {
    this.time.hitStop(0.026);
    this.shake.add(0.2);
    if (this.context?.paddle) {
      this.flash(this.context.paddle);
      this.spring.nudge(this.context.paddle, { y: 0.009, rot: (Math.random() - 0.5) * 0.22 });
    }
    this.burst(point, 4);
    this.sfx('paddle', 1);
  },

  wall(point) {
    this.time.hitStop(0.018);
    this.shake.add(0.16);
    this.burst(point, 3);
    this.sfx('wall', 1);
  },

  hurt(point = { x: 0, y: -0.65 }) {
    this.time.hitStop(0.12);
    this.shake.add(0.55);
    this.burst(point, 18);
    this.sfx('hurt', 0.9);
  },

  clear() {
    this.time.slowMo(0.3, 0.5);
    this.shake.add(0.38);
    this.sfx('clear', 1);
  },

  lose() {
    this.time.hitStop(0.14);
    this.shake.add(0.58);
    this.sfx('lose', 1);
  },

  update(realDt) {
    if (!this.context) return;
    this.elapsed += realDt;
    this.time.update(realDt);
    this.shake.update(realDt);

    const camera = this.context.camera;
    camera.position.copy(camera.userData.basePosition || camera.position);
    camera.quaternion.copy(camera.userData.baseQuaternion || camera.quaternion);
    if (this.settings.shake && this.shake.trauma > 0) {
      const amp = this.shake.trauma * this.shake.trauma * this.settings.intensity;
      const t = this.elapsed * 17;
      camera.rotateX(smoothNoise(t, 0.31) * amp * 0.018);
      camera.rotateY(smoothNoise(t, 1.77) * amp * 0.02);
      camera.rotateZ(smoothNoise(t, 2.63) * amp * 0.012);
      camera.position.x += smoothNoise(t, 4.1) * amp * 0.0015;
      camera.position.y += smoothNoise(t, 5.3) * amp * 0.0011;
    }

    this.spring.update(realDt);
    this.updateFragments(realDt);
    this.updateTexts(realDt);
  },

  updateFragments(dt) {
    for (let i = this.fragments.length - 1; i >= 0; i--) {
      const p = this.fragments[i];
      p.life -= dt;
      p.vy -= dt * 0.012;
      p.vy = Math.max(p.vy, -0.018);
      p.mesh.position.x += (p.vx + Math.sin(this.elapsed * 5 + p.phase) * 0.006) * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.rotation.z += p.vr * dt;
      p.mesh.rotation.x = Math.sin(this.elapsed * 3.4 + p.phase) * 0.45;
      p.mesh.material.opacity = clamp(p.life / p.maxLife, 0, 1) * 0.96;
      if (p.life <= 0) {
        this.context.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.fragments.splice(i, 1);
      }
    }
  },

  updateTexts(dt) {
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      t.mesh.position.y += dt * 0.012;
      t.mesh.position.x += Math.sin(this.elapsed * 4 + t.sway) * dt * 0.0015;
      t.mesh.material.opacity = clamp(t.life / t.maxLife, 0, 1);
      if (t.life <= 0) {
        this.context.scene.remove(t.mesh);
        t.mesh.material.map.dispose();
        t.mesh.material.dispose();
        this.texts.splice(i, 1);
      }
    }
  }
};
