import * as THREE from 'three';

export class PixelCamera {
  constructor(aspect = 16 / 9) {
    this.viewHeight = 20;
    this.pitchDeg = 35;
    this.pitch = THREE.MathUtils.degToRad(this.pitchDeg);
    this.yaw = THREE.MathUtils.degToRad(45);
    this.distance = 58;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 120);
    this.target = new THREE.Vector3();
    this.snapError = new THREE.Vector2();
    this.resize(aspect);
    const off = this.offset();
    this.camera.position.copy(off);
    this.camera.lookAt(0, 0, 0);
    this.baseQuaternion = this.camera.quaternion.clone();
  }

  resize(aspect) {
    this.aspect = aspect;
    const h = this.viewHeight, w = h * aspect;
    this.camera.left = -w / 2;
    this.camera.right = w / 2;
    this.camera.top = h / 2;
    this.camera.bottom = -h / 2;
    this.camera.updateProjectionMatrix();
    this.texelX = w / 320;
    this.texelY = h / 180;
  }

  setFraming(pitchDeg, viewHeight, distance) {
    if (this.pitchDeg === pitchDeg && this.viewHeight === viewHeight && this.distance === distance) return;
    this.pitchDeg = pitchDeg;
    this.pitch = THREE.MathUtils.degToRad(pitchDeg);
    this.viewHeight = viewHeight;
    this.distance = distance;
    const off = this.offset();
    this.camera.position.copy(off);
    this.camera.lookAt(0, 0, 0);
    this.baseQuaternion.copy(this.camera.quaternion);
    this.resize(this.aspect);
  }

  offset() {
    const ch = Math.cos(this.pitch) * this.distance;
    return new THREE.Vector3(
      -Math.sin(this.yaw) * ch,
      Math.sin(this.pitch) * this.distance,
      -Math.cos(this.yaw) * ch
    );
  }

  update(follow, lowW = 320, lowH = 180) {
    this.texelX = (this.camera.right - this.camera.left) / lowW;
    this.texelY = (this.camera.top - this.camera.bottom) / lowH;
    const desired = new THREE.Vector3(follow.x, 0, follow.z).add(this.offset());
    const cam = this.camera;
    cam.quaternion.copy(this.baseQuaternion);
    cam.updateMatrixWorld();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion).normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion).normalize();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).normalize();
    const r = desired.dot(right), u = desired.dot(up), f = desired.dot(forward);
    const sr = Math.round(r / this.texelX) * this.texelX;
    const su = Math.round(u / this.texelY) * this.texelY;
    this.snapError.set((r - sr) / this.texelX, (u - su) / this.texelY);
    cam.position.copy(right.multiplyScalar(sr).add(up.multiplyScalar(su)).add(forward.multiplyScalar(f)));
    cam.quaternion.copy(this.baseQuaternion);
    cam.updateMatrixWorld();
    this.target.set(follow.x, 0, follow.z);
  }

  pixelAlignObject(obj) {
    // Water-level movement projected onto the fixed orthographic screen basis.
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const rx = cy, rz = -sy;
    const fx = sy, fz = cy;
    const px = obj.position.x, pz = obj.position.z;
    const r = px * rx + pz * rz;
    const f = px * fx + pz * fz;
    const cosPitch = Math.cos(this.pitch);
    const sr = Math.round(r / this.texelX) * this.texelX;
    const sf = Math.round(f / (this.texelY / cosPitch)) * (this.texelY / cosPitch);
    obj.position.x = rx * sr + fx * sf;
    obj.position.z = rz * sr + fz * sf;
  }
}
