import * as THREE from 'three';
import { cloneAsset } from './assets.js';
import { materialFor } from './level.js';
import { makeOutlineMaterial, addSmoothOutlineNormals } from './toon.js';

function blobTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(0.55, 'rgba(0,0,0,0.20)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function outlined(scene, assets, name, material, width) {
  addSmoothOutlineNormals(assets.geometries[name]);
  const mesh = cloneAsset(assets, name, material);
  const outline = new THREE.Mesh(mesh.geometry, makeOutlineMaterial(material.uniforms.map.value, width));
  outline.castShadow = false; outline.receiveShadow = false;
  mesh.add(outline);
  scene.add(mesh);
  return mesh;
}
function makeBlob(tex, scale) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(scale, scale),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.86 })
  );
  m.rotation.x = -Math.PI / 2; m.position.y = 0.018; m.renderOrder = 1;
  return m;
}

const EMIT_ON = new THREE.Color('#FFF3B8'), EMIT_IDLE = new THREE.Color('#FF7B25');

export class RenderSync {
  constructor(scene, assets, staticHandles) {
    this.scene = scene; this.assets = assets; this.static = staticHandles;
    this.blobTex = blobTexture();
    this.cells = new Map();
    this.time = 0;

    this.robotMaterial = materialFor(assets, 'robot', { emissive: '#FFE27A', emissiveStrength: 1.0, outlineWidth: 0.018 });
    this.robot = outlined(scene, assets, 'robot', this.robotMaterial, 0.018);
    this.robot.scale.setScalar(1.6);
    this.robotBlob = makeBlob(this.blobTex, 1.15 * 1.6); scene.add(this.robotBlob);

    this.cellMaterial = materialFor(assets, 'cell', { emissive: '#FFD86A', emissiveStrength: 1.0, outlineWidth: 0.018 });
    this.sweeperMaterial = materialFor(assets, 'sweeper', { emissive: '#FF4A28', emissiveStrength: 1.25, outlineWidth: 0.018 });
    this.sweepers = [];
    for (let i = 0; i < 3; i++) {
      const mesh = outlined(scene, assets, 'sweeper', this.sweeperMaterial, 0.018);
      const brushes = [];
      const brushMat = new THREE.MeshBasicMaterial({ color: '#17191D' });
      for (const x of [-0.38, 0.38]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.07, 12), brushMat);
        b.position.set(x, 0.07, -0.43); mesh.add(b); brushes.push(b);
      }
      const blob = makeBlob(this.blobTex, 1.65); scene.add(blob);
      this.sweepers.push({ mesh, brushes, blob });
    }
  }
  ensureCell(id) {
    if (this.cells.has(id)) return this.cells.get(id);
    const mesh = outlined(this.scene, this.assets, 'cell', this.cellMaterial, 0.018);
    const blob = makeBlob(this.blobTex, 0.52); this.scene.add(blob);
    const rec = { mesh, blob };
    this.cells.set(id, rec);
    return rec;
  }
  sync(state, dt) {
    this.time += dt;
    const r = state.robot;
    const bob = Math.sin(this.time * 9.0) * 0.01 * Math.min(1, Math.hypot(r.moveX, r.moveZ) / 4.5);
    this.robot.position.set(r.x, bob, r.z);
    this.robot.rotation.y = r.angle;
    this.robot.visible = true;
    this.robotBlob.position.set(r.x, 0.019, r.z);
    const stunPulse = r.stun > 0 ? 0.45 + 0.35 * Math.sin(this.time * 32) : 1;
    this.robotMaterial.uniforms.uEmissiveStrength.value = stunPulse;

    for (const s of state.sweepers) {
      const rec = this.sweepers[s.id];
      rec.mesh.position.set(s.x, 0, s.z); rec.mesh.rotation.y = s.angle;
      for (const b of rec.brushes) b.rotation.y += dt * 13;
      rec.blob.position.set(s.x, 0.019, s.z);
    }
    this.sweeperMaterial.uniforms.uEmissiveStrength.value = 1.0 + 0.45 * (Math.sin(this.time * 7) > 0 ? 1 : 0);

    const seen = this._seen || (this._seen = new Set());
    seen.clear();
    for (const c of state.cells) {
      seen.add(c.id);
      const rec = this.ensureCell(c.id);
      if (c.carried) {
        const idx = state.carried.indexOf(c.id);
        const side = (idx % 2 ? 0.18 : -0.18) * 1.6;
        const lx = side * Math.cos(r.angle), lz = -side * Math.sin(r.angle);
        rec.mesh.position.set(r.x + lx, (0.84 + idx * 0.49) * 1.6, r.z + lz);
        rec.mesh.rotation.y = r.angle + this.time * 1.1;
        rec.mesh.scale.setScalar(1.6);
      } else if (c.respawn > 0 || c.x > 100) {
        rec.mesh.visible = false; rec.blob.visible = false;
        continue;
      } else {
        rec.mesh.position.set(c.x, 0.12 + Math.sin(this.time * 2.2 + c.spin) * 0.045, c.z);
        rec.mesh.rotation.y = c.spin + this.time * 0.85;
        rec.mesh.scale.setScalar(1);
      }
      rec.mesh.visible = true; rec.blob.visible = true;
      rec.blob.position.set(rec.mesh.position.x, 0.02, rec.mesh.position.z);
      const s = c.carried ? 0.42 * 1.6 : 1;
      rec.blob.scale.setScalar(s);
    }
    for (const [id, rec] of this.cells) {
      if (!seen.has(id)) { this.scene.remove(rec.mesh, rec.blob); this.cells.delete(id); }
    }
    this.cellMaterial.uniforms.uEmissiveStrength.value = 1.0 + Math.sin(this.time * 4.0) * 0.18;

    for (const t of state.terminals) {
      const h = this.static.terminals[t.id];
      if (!h) continue;
      if (t.restored) {
        h.material.uniforms.uEmissive.value.copy(EMIT_ON);
        h.material.uniforms.uEmissiveStrength.value = 1.65 + t.flash * 0.8;
      } else {
        h.material.uniforms.uEmissive.value.copy(EMIT_IDLE);
        h.material.uniforms.uEmissiveStrength.value = 0.92 + 0.18 * Math.sin(this.time * 3 + t.id);
      }
      const zone = this.static.zones[t.id];
      if (zone) {
        const wave = Math.sin(this.time * 3.2 + t.id) * 0.08;
        for (let i = 0; i < zone.children.length; i++) zone.children[i].material.opacity = (i ? 0.10 : 0.40) + wave;
      }
    }
    for (const c of this.static.conveyors) {
      const line = state.terminals[c.line];
      if (line?.restored) {
        c.material.uniforms.uEmissive.value.copy(EMIT_ON);
        c.material.uniforms.uEmissiveStrength.value = 1.55;
      }
    }
    for (let i = 0; i < this.static.conveyorSlats.length; i++) {
      const s = this.static.conveyorSlats[i];
      const on = state.terminals[s.line]?.restored;
      s.material.opacity = on ? 0.52 : 0.10;
      const phase = on ? ((this.time * 1.55 + i * 0.31) % 1.5) - 0.75 : 0;
      const dx = Math.cos(s.yaw), dz = -Math.sin(s.yaw);
      s.mesh.position.set(s.baseX + dx * phase, 0.64, s.baseZ + dz * phase);
    }
    for (let i = 0; i < this.static.pads.length; i++) {
      const pad = this.static.pads[i];
      const ring = pad.children[0];
      ring.material.opacity = 0.35 + 0.12 * Math.sin(this.time * 2.5 + i);
    }
  }
}
