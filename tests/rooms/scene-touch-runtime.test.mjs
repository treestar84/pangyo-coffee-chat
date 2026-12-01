import test from 'node:test';
import assert from 'node:assert/strict';
import { createCafeScene } from '../../public/city/interior/scene.js';
import { isWalkableInZone } from '../../public/city/interior/world.js';
import * as THREE from '../../public/city/vendor/three.module.js';

// CPU-only DOM/event integration. This intentionally does not create or certify a GPU render.
class Element extends EventTarget {
  constructor(tag = 'div') {
    super(); this.tagName = tag.toUpperCase(); this.style = { cssText: '' }; this.children = [];
    this.clientWidth = window.innerWidth; this.clientHeight = window.innerHeight; this.captured = new Set(); this.attributes = {};
  }
  append(child) { this.children.push(child); child.parentElement = this; }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this); }
  setAttribute(key, value) { this.attributes[key] = value; }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
  focus() { document.activeElement = this; document.dispatchEvent(new Event('focusin')); }
  setPointerCapture(id) { this.captured.add(id); }
  releasePointerCapture(id) {
    if (this.captured.delete(id)) this.dispatchEvent(event('lostpointercapture', { pointerId: id }));
  }
  getContext() {
    // Canvas2D surface used by label, radial, and original café sign artwork.
    // Width follows the current font so production text-fit logic remains exercised.
    return {
      font: '10px sans-serif',
      save() {}, restore() {}, beginPath() {}, closePath() {},
      moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {},
      fillRect() {}, strokeRect() {}, fillText() {},
      measureText(text) {
        const size = Number(this.font.match(/([\d.]+)px/)?.[1] || 10);
        return { width: Array.from(text).reduce((width, char) => width + (char.charCodeAt(0) > 255 ? size : size * 0.6), 0) };
      },
      createRadialGradient() { return { addColorStop() {} }; },
    };
  }
}
class CpuRendererStub {
  constructor() { this.shadowMap = {}; this.info = { render: { calls: 0, triangles: 0 } }; }
  setSize(width, height) { this.size = { width, height }; }
  setPixelRatio(value) { this.pixelRatio = value; }
  render(scene, camera) { scene.updateMatrixWorld(); camera.updateMatrixWorld(); this.scene = scene; this.camera = camera; }
  dispose() {} forceContextLoss() {}
}
function event(type, props = {}) { return Object.assign(new Event(type, { cancelable: true }), props); }
function environment({ coarse = true, dpr = 3, width = 390, height = 680 } = {}) {
  const original = Object.fromEntries(['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver'].map(key => [key, globalThis[key]]));
  const window = new EventTarget(), document = new EventTarget(), frames = new Map();
  let next = 0, time = performance.now();
  window.devicePixelRatio = dpr; window.innerWidth = width; window.innerHeight = height;
  window.matchMedia = query => Object.assign(new EventTarget(), { matches: query === '(pointer: coarse)' && coarse });
  document.createElement = tag => new Element(tag); document.querySelector = () => null; document.hidden = false; document.activeElement = null;
  Object.assign(globalThis, { window, document, requestAnimationFrame: fn => { frames.set(++next, fn); return next; }, cancelAnimationFrame: id => frames.delete(id), ResizeObserver: class { observe() {} disconnect() {} } });
  return {
    window, document,
    step(count = 1) { for (let i = 0; i < count; i++) { time += 16; const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn(time)); } },
    restore() { Object.assign(globalThis, original); },
  };
}
function pointer(canvas, type, id, x, y = 100) {
  canvas.dispatchEvent(event(type, { pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y }));
  if (type === 'pointerup' || type === 'pointercancel') canvas.releasePointerCapture(id);
}
function yaw(renderer) { return Math.atan2(renderer.camera.position.x, renderer.camera.position.z + .7); }
function pointOnCanvas(renderer, canvas, x, z) {
  const point = new THREE.Vector3(x, 0, z).project(renderer.camera);
  return { x: (point.x * .5 + .5) * canvas.clientWidth, y: (-point.y * .5 + .5) * canvas.clientHeight };
}

test('portrait canvas runs touch orbit and pinch through scene event listeners without transition snaps', async () => {
  const dom = environment(), renderer = new CpuRendererStub(); let room;
  try {
    const pending = createCafeScene({ mount: new Element(), zoneId: 'plaza', rendererFactory: () => renderer }); dom.step(); room = await pending;
    assert.equal(renderer.camera.aspect, 390 / 680); assert(renderer.camera.isPerspectiveCamera);
    pointer(room.canvas, 'pointerdown', 1, 100); pointer(room.canvas, 'pointerdown', 2, 200);
    pointer(room.canvas, 'pointermove', 1, 120); dom.step();
    pointer(room.canvas, 'pointerup', 1, 120);
    const before = yaw(renderer);
    pointer(room.canvas, 'pointermove', 2, 202); dom.step();
    assert(Math.abs(yaw(renderer) - (before - .012)) < 1e-9, 'remaining finger moves camera by 2px, not its distance from the old finger');
    pointer(room.canvas, 'pointerdown', 3, 300); pointer(room.canvas, 'pointerdown', 4, 350);
    const cameraBeforeExtra = renderer.camera.position.clone();
    pointer(room.canvas, 'pointermove', 4, 370); dom.step();
    assert(renderer.camera.position.distanceTo(cameraBeforeExtra) < 1e-9);
    pointer(room.canvas, 'pointercancel', 2, 202); pointer(room.canvas, 'pointermove', 3, 300); dom.step();
    assert(renderer.camera.position.distanceTo(cameraBeforeExtra) < 1e-9, 'new pinch pair is rebased after cancellation');
    pointer(room.canvas, 'pointerup', 3, 300); pointer(room.canvas, 'pointerup', 4, 370);
    assert.equal(room.canvas.captured.size, 0);
  } finally { room?.dispose(); dom.restore(); }
});

test('mobile floor taps and virtual movement use the same raycast, walkable world and camera-relative input', async () => {
  const dom = environment(), renderer = new CpuRendererStub(); let room;
  try {
    const pending = createCafeScene({ mount: new Element(), zoneId: 'plaza', rendererFactory: () => renderer }); dom.step(); room = await pending;
    room.setSelf({ id: 'me', pose: { x: 0, z: 17, zoneId: 'plaza' } }); dom.step();
    const target = { x: 2, z: 15 }, tap = pointOnCanvas(renderer, room.canvas, target.x, target.z);
    assert(tap.x > 0 && tap.x < 390 && tap.y > 0 && tap.y < 680);
    pointer(room.canvas, 'pointerdown', 1, tap.x, tap.y); pointer(room.canvas, 'pointerup', 1, tap.x, tap.y); dom.step(100);
    const arrived = room.getState().self;
    assert(Math.hypot(arrived.x - target.x, arrived.z - target.z) < .08);
    assert(isWalkableInZone(arrived, 'plaza'));
    room.recenter(); dom.step(60);
    const feet = new THREE.Vector3(arrived.x, 0, arrived.z).project(renderer.camera), head = new THREE.Vector3(arrived.x, 2.15, arrived.z).project(renderer.camera);
    const avatarHeight = Math.abs(head.y - feet.y) * room.canvas.clientHeight / 2;
    assert(avatarHeight > 28 && avatarHeight < 100, 'recenter keeps a useful portrait avatar scale without fitting the whole 66m plaza');
    assert(Math.abs(feet.x) < .8 && Math.abs(feet.y) < .9, 'local avatar remains within portrait view');
    const initial = { ...room.getState().self };
    room.setMoveInput({ x: 1, z: 0 }); dom.step(12); room.setMoveInput({ x: 0, z: 0 });
    const afterStick = { ...room.getState().self };
    assert(afterStick.x > initial.x); assert(afterStick.z < initial.z);
    assert(isWalkableInZone(afterStick, 'plaza')); dom.step(12);
    assert.equal(room.getState().self.x, afterStick.x); assert.equal(room.getState().self.z, afterStick.z);
    assert.equal(room.getState().zoneId, 'plaza');
  } finally { room?.dispose(); dom.restore(); }
});

test('pause, visibility, blur, UI focus, world changes and logout release captures and ignore stale pointers', async () => {
  const dom = environment(), renderer = new CpuRendererStub(); let room;
  try {
    const pending = createCafeScene({ mount: new Element(), zoneId: 'plaza', rendererFactory: () => renderer }); dom.step(); room = await pending;
    const interruptions = [
      () => { room.pause(); room.setMoveInput({ x: 1, z: 0 }); room.resume(); },
      () => dom.window.dispatchEvent(new Event('blur')),
      () => { dom.document.hidden = true; dom.document.dispatchEvent(new Event('visibilitychange')); room.setMoveInput({ x: 1, z: 0 }); dom.document.hidden = false; },
      () => { dom.document.activeElement = { tagName: 'INPUT' }; dom.document.dispatchEvent(new Event('focusin')); dom.document.activeElement = null; },
      () => room.setZone('study'),
      () => room.setRegion('pangyo-west'),
      () => room.setCafes([{ key: 'test-cafe', name: '카페' }]),
      () => room.setSelf(null),
    ];
    for (const interrupt of interruptions) {
      room.setZone('plaza'); room.setRegion('pangyo-east'); room.resetView();
      room.setSelf({ id: 'me', pose: { x: 0, z: 17, zoneId: 'plaza' }, teleport: true }); dom.step(80);
      pointer(room.canvas, 'pointerdown', 1, 100); pointer(room.canvas, 'pointerdown', 2, 200);
      assert.equal(room.canvas.captured.size, 2); room.setMoveInput({ x: 1, z: 0 }); interrupt(); dom.step(80);
      assert.equal(room.canvas.captured.size, 0);
      const before = renderer.camera.position.clone(), pose = room.getState().self;
      pointer(room.canvas, 'pointermove', 1, 150); pointer(room.canvas, 'pointerup', 1, 150);
      pointer(room.canvas, 'pointermove', 2, 220); pointer(room.canvas, 'pointerup', 2, 220); dom.step(20);
      assert(renderer.camera.position.distanceTo(before) < 1e-6, 'cancelled touches cannot resume orbit');
      assert.deepEqual(room.getState().self, pose, 'cancelled touches cannot create a route or interaction');
    }
  } finally { room?.dispose(); dom.restore(); }
});

test('release outside the canvas cleans up even when browser pointer capture fails', async () => {
  const dom = environment(), renderer = new CpuRendererStub(); let room;
  try {
    const pending = createCafeScene({ mount: new Element(), zoneId: 'plaza', rendererFactory: () => renderer }); dom.step(); room = await pending;
    room.canvas.setPointerCapture = () => { throw new Error('Capture unavailable'); };
    for (const type of ['pointerup', 'pointercancel']) {
      pointer(room.canvas, 'pointerdown', 1, 100);
      dom.window.dispatchEvent(event(type, { pointerId: 1, pointerType: 'touch', clientX: 800, clientY: 100 }));
      const before = renderer.camera.position.clone();
      pointer(room.canvas, 'pointermove', 1, 150); dom.step();
      assert(renderer.camera.position.distanceTo(before) < 1e-9);
    }
  } finally { room?.dispose(); dom.restore(); }
});

test('initial coarse and high-DPR quality budgets apply before first frame while geometry stays identical', async () => {
  for (const regionId of ['pangyo-east', 'pangyo-west']) {
  let baseline;
  for (const { coarse, dpr, quality, ratio, shadowSize, width, height } of [
    { coarse: false, dpr: 1, quality: 'high', ratio: 1, shadowSize: 2048, width: 1000, height: 700 },
    { coarse: false, dpr: 3, quality: 'medium', ratio: 1.35, shadowSize: 1024 },
    { coarse: true, dpr: 2, quality: 'medium', ratio: 1.35, shadowSize: 1024 },
  ]) {
    const dom = environment({ coarse, dpr, width, height }), renderer = new CpuRendererStub(); let room;
    try {
      const pending = createCafeScene({ mount: new Element(), zoneId: 'plaza', regionId, rendererFactory: () => renderer }); dom.step(); room = await pending;
      assert.equal(room.getState().quality, quality); assert.equal(renderer.pixelRatio, ratio);
      const sun = renderer.scene.children.find(child => child.isDirectionalLight && child.castShadow);
      assert.equal(sun.shadow.mapSize.x, shadowSize); assert.equal(sun.shadow.mapSize.y, shadowSize);
      const signature = renderer.scene.children.filter(child => child.isInstancedMesh).map(child => [child.name, child.geometry.type, child.count, [...child.instanceMatrix.array]]);
      if (baseline) assert.deepEqual(signature, baseline); else baseline = signature;
      room.setQuality('low'); dom.step();
      assert.deepEqual(renderer.scene.children.filter(child => child.isInstancedMesh).map(child => [child.name, child.geometry.type, child.count, [...child.instanceMatrix.array]]), baseline, 'low quality preserves every static mesh and placement');
      assert.equal(room.getState().stats.openCafeCount, 4); assert.equal(room.getState().participants, 0);
      room.setQuality('high'); assert.equal(sun.shadow.mapSize.x, 2048, 'explicit quality selection still works');
    } finally { room?.dispose(); dom.restore(); }
  }
  }
});
