import * as THREE from 'three';
import { PALETTE } from './palette.js';
import {
  SHEET_W, SHEET_H, PLAY_W, LOGICAL_SCALE,
  logicalToWorldX, logicalToWorldY,
  makeSkyTexture, makeMountainTexture, makeForestTexture, makeVillageTexture,
  makeNearTexture, makeFrameTexture, makeBrickTexture, makePaddleTexture,
  makeMoonDiscTexture, makePaperSnowflakeTexture
} from './paper.js';

const Z = Object.freeze({
  backing: -0.155,
  sky: -0.14,
  mountains: -0.12,
  forest: -0.10,
  story: -0.072,
  windows: -0.0735,
  bricks: -0.066,
  near: -0.042,
  paddle: -0.027,
  ball: -0.036,
  frame: 0
});

function colour(hex) {
  return new THREE.Color(hex);
}

function backlightMaterial(texture, transmittance, lampPoint = new THREE.Vector2(0.52, 0.36)) {
  const material = new THREE.MeshLambertMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.38,
    depthWrite: true,
    side: THREE.DoubleSide,
    color: 0xffffff,
    emissive: 0x000000
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.uLampPoint = { value: lampPoint };
    shader.uniforms.uLampColor = { value: colour(PALETTE.lamp) };
    shader.uniforms.uTransmittance = { value: transmittance };
    shader.fragmentShader = `uniform vec2 uLampPoint;
uniform vec3 uLampColor;
uniform float uTransmittance;
` + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
#ifdef USE_MAP
      vec2 lampDelta = vec2(vMapUv.x, 1.0 - vMapUv.y) - uLampPoint;
      float lampGauss = 0.68 * exp(-(lampDelta.x * lampDelta.x / 0.105 + lampDelta.y * lampDelta.y / 0.155));
      float paperMottle = 0.82 + 0.18 * sin((vMapUv.x * 71.0) + (vMapUv.y * 113.0));
      totalEmissiveRadiance += diffuseColor.rgb * uLampColor * uTransmittance * lampGauss * paperMottle;
#endif`
    );
  };
  return material;
}

function shadowed(mesh, texture) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: texture,
    alphaTest: 0.38
  });
  return mesh;
}

function makeSheet(texture, z, transmittance, name) {
  const material = backlightMaterial(texture, transmittance);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SHEET_W, SHEET_H), material);
  mesh.position.z = z;
  mesh.name = name;
  mesh.userData.baseX = 0;
  mesh.userData.baseY = 0;
  mesh.userData.depthFactor = Math.abs(z) / 0.14;
  return shadowed(mesh, texture);
}

function makeBackingMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      lamp: { value: colour(PALETTE.lamp) },
      dark: { value: colour(PALETTE.front) },
      point: { value: new THREE.Vector2(0.68, 0.25) }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 lamp;
      uniform vec3 dark;
      uniform vec2 point;
      varying vec2 vUv;
      void main() {
        vec2 d = vec2(vUv.x, 1.0 - vUv.y) - point;
        float g = exp(-(d.x * d.x / 0.18 + d.y * d.y / 0.23));
        float edge = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x))
                   * smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.92, 1.0, vUv.y));
        vec3 c = mix(dark, lamp, clamp(g * 1.65, 0.0, 1.0) * edge);
        gl_FragColor = vec4(c, 1.0);
      }`
  });
}

function disposeObject(obj) {
  obj.traverse(child => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      for (const mat of Array.isArray(child.material) ? child.material : [child.material]) {
        if (mat.map) mat.map.dispose();
        mat.dispose();
      }
    }
  });
}

export class PaperScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min((window.devicePixelRatio || 1) * 1.5, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(colour(PALETTE.front));

    this.scene = new THREE.Scene();
    this.scene.background = colour(PALETTE.front);
    this.camera = new THREE.PerspectiveCamera(26, 16 / 9, 0.01, 2);
    this.camera.position.set(0, 0, 0.5);
    this.camera.lookAt(0, 0, -0.06);
    this.camera.userData.basePosition = this.camera.position.clone();
    this.camera.userData.baseQuaternion = this.camera.quaternion.clone();

    const ambient = new THREE.AmbientLight(colour(PALETTE.sky), 0.18);
    this.scene.add(ambient);
    const spot = new THREE.SpotLight(colour(PALETTE.lamp), 3.3, 1.2, 0.62, 0.72, 1.4);
    spot.position.set(0.075, 0.16, 0.18);
    spot.target.position.set(-0.015, -0.025, -0.11);
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.00008;
    spot.shadow.radius = 4;
    this.scene.add(spot, spot.target);

    this.staticGroup = new THREE.Group();
    this.stageGroup = new THREE.Group();
    this.dynamicGroup = new THREE.Group();
    this.scene.add(this.staticGroup, this.stageGroup, this.dynamicGroup);

    this.makeBox();
    this.makeStaticLayers();
    this.makeActors();
    this.makeSnow();
    this.windows = new Map();
    this.bricks = new Map();
    this.waveStart = -1;
    this.time = 0;
    this.resize();
  }

  makeBox() {
    const backing = new THREE.Mesh(new THREE.PlaneGeometry(SHEET_W, SHEET_H), makeBackingMaterial());
    backing.position.z = Z.backing;
    backing.receiveShadow = true;
    this.staticGroup.add(backing);

    const wallMaterial = new THREE.MeshLambertMaterial({ color: colour(PALETTE.front) });
    const wallDepth = 0.15;
    const wallZ = -0.075;
    const topBottomGeometry = new THREE.BoxGeometry(SHEET_W + 0.012, 0.008, wallDepth);
    const sideGeometry = new THREE.BoxGeometry(0.008, SHEET_H + 0.012, wallDepth);
    const positions = [
      [0, SHEET_H / 2 + 0.004, wallZ, topBottomGeometry],
      [0, -SHEET_H / 2 - 0.004, wallZ, topBottomGeometry],
      [-SHEET_W / 2 - 0.004, 0, wallZ, sideGeometry],
      [SHEET_W / 2 + 0.004, 0, wallZ, sideGeometry]
    ];
    for (const [x, y, z, geo] of positions) {
      const wall = new THREE.Mesh(geo, wallMaterial);
      wall.position.set(x, y, z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.staticGroup.add(wall);
    }
  }

  makeStaticLayers() {
    this.layers = [];
    const specs = [
      ['sky', makeSkyTexture(), Z.sky, 0.9],
      ['mountains', makeMountainTexture(), Z.mountains, 0.62],
      ['forest', makeForestTexture(), Z.forest, 0.34],
      ['near', makeNearTexture(), Z.near, 0.07],
      ['frame', makeFrameTexture(), Z.frame, 0.025]
    ];
    for (const [name, tex, z, trans] of specs) {
      const sheet = makeSheet(tex, z, trans, name);
      sheet.userData.isStaticLayer = true;
      this.layers.push(sheet);
      this.staticGroup.add(sheet);
    }
  }

  makeActors() {
    this.paddle = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshLambertMaterial({
        map: makePaddleTexture(), transparent: true, alphaTest: 0.38,
        side: THREE.DoubleSide, color: 0xffffff,
        emissive: colour(PALETTE.lamp), emissiveIntensity: 0
      })
    );
    this.paddle.scale.set(0.032, 0.0068, 1);
    this.paddle.position.z = Z.paddle;
    this.paddle.castShadow = true;
    this.paddle.receiveShadow = true;
    this.paddle.userData.home = this.paddle.position.clone();
    this.paddle.userData.pulse = 0;
    this.dynamicGroup.add(this.paddle);

    const moonTex = makeMoonDiscTexture();
    this.ball = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshLambertMaterial({
        map: moonTex, transparent: true, alphaTest: 0.38,
        side: THREE.DoubleSide, color: 0xffffff,
        emissive: colour(PALETTE.sky), emissiveIntensity: 0.16
      })
    );
    this.ball.scale.set(0.007, 0.007, 1);
    this.ball.position.z = Z.ball;
    this.ball.castShadow = true;
    this.ball.receiveShadow = false;
    this.ball.customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: moonTex,
      alphaTest: 0.38
    });
    this.dynamicGroup.add(this.ball);
  }

  makeSnow() {
    this.snowflakes = [];
    const tex = makePaperSnowflakeTexture();
    const mat = new THREE.MeshLambertMaterial({
      map: tex, transparent: true, alphaTest: 0.32,
      side: THREE.DoubleSide, color: 0xffffff,
      opacity: 0.86
    });
    for (let i = 0; i < 18; i++) {
      const flake = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat.clone());
      const size = 0.0022 + (i % 5) * 0.00055;
      flake.scale.set(size, size, 1);
      flake.position.set(
        -SHEET_W * 0.39 + ((i * 37) % 100) / 100 * SHEET_W * 0.78,
        -SHEET_H * 0.35 + ((i * 53) % 100) / 100 * SHEET_H * 0.72,
        -0.112 + (i % 6) * 0.014
      );
      flake.rotation.z = i * 0.7;
      flake.castShadow = true;
      flake.userData = {
        baseX: flake.position.x,
        speed: 0.004 + (i % 4) * 0.0012,
        phase: i * 1.37,
        spin: (i % 2 ? 1 : -1) * (0.18 + (i % 5) * 0.05)
      };
      this.snowflakes.push(flake);
      this.dynamicGroup.add(flake);
    }
  }

  clearStage() {
    for (const child of [...this.stageGroup.children]) {
      this.stageGroup.remove(child);
      disposeObject(child);
    }
    this.windows.clear();
    this.bricks.clear();
  }

  buildStage(bricks, stage = 1) {
    this.clearStage();
    const storyTex = makeVillageTexture(bricks, 41 + stage * 17);
    const story = makeSheet(storyTex, Z.story, 0.15, 'village-story');
    story.userData.depthFactor = Math.abs(Z.story) / 0.14;
    this.stageGroup.add(story);
    this.storySheet = story;

    const brickTypes = new Map();
    for (const brick of bricks) {
      if (!brickTypes.has(brick.type)) brickTypes.set(brick.type, makeBrickTexture(brick.type, 120 + stage * 9 + brick.type.length));
    }

    for (const brick of bricks) {
      const width = brick.w * PLAY_W / 2;
      const height = brick.h * LOGICAL_SCALE;
      const x = logicalToWorldX(brick.x);
      const y = logicalToWorldY(brick.y);

      const winMat = new THREE.MeshBasicMaterial({
        color: colour(PALETTE.lamp),
        transparent: true,
        opacity: 0.88,
        depthWrite: false
      });
      const win = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.78, height * 0.78), winMat);
      win.position.set(x, y, Z.windows);
      win.userData = { pulse: 0, baseOpacity: 0.88, id: brick.id, waveIndex: brick.col + brick.row * 2 };
      this.windows.set(brick.id, win);
      this.stageGroup.add(win);

      const tex = brickTypes.get(brick.type);
      const mat = new THREE.MeshLambertMaterial({
        map: tex, transparent: true, alphaTest: 0.38, depthWrite: true,
        side: THREE.DoubleSide, color: 0xffffff
      });
      const piece = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
      piece.position.set(x, y, Z.bricks);
      piece.castShadow = true;
      piece.receiveShadow = true;
      piece.customDepthMaterial = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: tex,
        alphaTest: 0.38
      });
      piece.userData = { id: brick.id, type: brick.type, home: piece.position.clone(), alive: true, windowMesh: win };
      this.bricks.set(brick.id, piece);
      this.stageGroup.add(piece);
    }
  }

  breakBrick(id) {
    const piece = this.bricks.get(id);
    if (!piece) return null;
    piece.userData.alive = false;
    const win = this.windows.get(id);
    if (win) win.userData.pulse = 1;
    piece.userData.dying = 0.16;
    piece.material.opacity = 1;
    return { piece, window: win };
  }

  flashWindow(id, amount = 1) {
    const win = this.windows.get(id);
    if (win) win.userData.pulse = Math.max(win.userData.pulse, amount);
    return win;
  }

  waveLight() {
    this.waveStart = this.time;
  }

  update(state, dt, elapsed) {
    this.time = elapsed;
    const paddleNorm = state ? state.paddle.x / 0.92 : 0;

    for (const layer of this.layers.concat(this.storySheet ? [this.storySheet] : [])) {
      const depth = layer.userData.depthFactor || 0;
      layer.position.x = layer.userData.baseX + paddleNorm * depth * 0.006;
      layer.position.y = layer.userData.baseY - paddleNorm * depth * 0.0007;
    }

    if (state) {
      this.paddle.position.x = logicalToWorldX(state.paddle.x);
      this.paddle.position.y = logicalToWorldY(state.paddle.y);
      this.ball.position.x = logicalToWorldX(state.ball.x);
      this.ball.position.y = logicalToWorldY(state.ball.y);
      this.ball.rotation.z -= (state.ball.vx || 0) * dt * 1.5;
      this.paddle.userData.pulse = Math.max(0, this.paddle.userData.pulse - dt * 10);
      this.paddle.material.emissiveIntensity = this.paddle.userData.pulse * 0.34;
      for (const [id, piece] of this.bricks) {
        const coreBrick = state.bricks.find(b => b.id === id);
        if (coreBrick && !coreBrick.alive && piece.userData.alive) this.breakBrick(id);
      }
    }

    for (const flake of this.snowflakes) {
      flake.position.y -= flake.userData.speed * dt;
      flake.position.x = flake.userData.baseX + Math.sin(elapsed * 0.75 + flake.userData.phase) * 0.0025;
      flake.rotation.z += flake.userData.spin * dt;
      if (flake.position.y < -SHEET_H * 0.44) {
        flake.position.y = SHEET_H * 0.43;
        flake.userData.baseX = -SHEET_W * 0.4 + ((flake.userData.phase * 37.7) % 1) * SHEET_W * 0.8;
      }
    }

    for (const piece of this.bricks.values()) {
      if (piece.userData.dying !== undefined && piece.visible) {
        piece.userData.dying -= dt;
        piece.position.z += dt * 0.018;
        piece.rotation.z += dt * (piece.userData.id.length % 2 ? 2.4 : -2.4);
        piece.material.opacity = Math.max(0, piece.userData.dying / 0.13);
        if (piece.userData.dying <= 0) piece.visible = false;
      }
    }

    for (const win of this.windows.values()) {
      if (this.waveStart >= 0) {
        const waveT = (elapsed - this.waveStart) * 12 - win.userData.waveIndex * 0.42;
        if (waveT > 0 && waveT < 1.2) win.userData.pulse = Math.max(win.userData.pulse, Math.sin(waveT * Math.PI) * 1.2);
      }
      win.userData.pulse = Math.max(0, win.userData.pulse - dt * 10.5);
      win.material.opacity = Math.min(1, win.userData.baseOpacity + win.userData.pulse * 0.32);
    }

    const driftX = Math.sin(elapsed * 0.31) * 0.00055 + paddleNorm * 0.0012;
    const driftY = Math.sin(elapsed * 0.23 + 1.4) * 0.00042;
    this.camera.position.set(driftX, driftY, 0.5);
    this.camera.lookAt(driftX * 0.22, driftY * 0.18, -0.06);
    this.camera.userData.basePosition.copy(this.camera.position);
    this.camera.userData.baseQuaternion.copy(this.camera.quaternion);

  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  screenToLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector3(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -(((clientY - rect.top) / rect.height) * 2 - 1),
      0.5
    );
    ndc.unproject(this.camera);
    const origin = this.camera.position.clone();
    const dir = ndc.sub(origin).normalize();
    const planeZ = Z.bricks;
    const t = (planeZ - origin.z) / dir.z;
    const hit = origin.add(dir.multiplyScalar(t));
    return {
      x: hit.x / (PLAY_W / 2),
      y: hit.y / LOGICAL_SCALE
    };
  }

  samplePixels() {
    const c = document.createElement('canvas');
    const w = 96;
    const h = 54;
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(this.canvas, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const colors = new Set();
    let bright = 0;
    for (let i = 0; i < data.length; i += 16) {
      colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
      if (data[i] + data[i + 1] + data[i + 2] > 90) bright++;
    }
    return { colors: [...colors], unique: colors.size, bright };
  }
}
