import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from '../../public/city/vendor/three.module.js';
import { AVATAR_COLORS, AVATAR_PRESETS, AVATAR_PRESET_IDS, AVATAR_OUTFIT_COLORS, AVATAR_OUTFIT_IDS, AVATAR_ACTIONS, getAvatarOutfitColor, normalizeAvatar, getAvatarRig, sampleAvatarPose, createAvatarSystem } from '../../public/city/interior/avatar.js';

const camera = new THREE.PerspectiveCamera(65, 1.6, .1, 150);
camera.position.set(0, 16, 23);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();
const legacyAvatars = Object.keys(AVATAR_COLORS).flatMap(color => ['short', 'bob', 'curly'].flatMap(hair => ['none', 'cap', 'beanie', 'headphones'].map(accessory => ({ color, hair, accessory }))));
const rgb = hex => new Float32Array(new THREE.Color(hex).toArray());
const matchesColor = (actual, index, expected) => expected.every((value, channel) => actual[index * 3 + channel] === value);
const assertOpaque = system => {
  assert.equal(new Set(system.group.children.map(mesh => mesh.material)).size, 1);
  for (const mesh of system.group.children) {
    assert.equal(mesh.material.opacity, 1);
    assert.equal(mesh.material.transparent, false);
    assert.equal(mesh.material.depthWrite, true);
  }
};

test('six restrained immutable outfit IDs share a pure catalog and canonical preset wire shape', () => {
  assert.deepEqual(AVATAR_OUTFIT_IDS, ['sage', 'oat', 'clay', 'navy', 'plum', 'charcoal']);
  assert.deepEqual(AVATAR_OUTFIT_COLORS.map(color => color.id), AVATAR_OUTFIT_IDS);
  assert(Object.isFrozen(AVATAR_OUTFIT_COLORS));
  assert(Object.isFrozen(AVATAR_OUTFIT_IDS));
  assert.equal(new Set(AVATAR_OUTFIT_COLORS.map(color => color.hex)).size, 6);
  for (const color of AVATAR_OUTFIT_COLORS) {
    assert(Object.isFrozen(color));
    assert.deepEqual(Object.keys(color), ['id', 'label', 'hex']);
    assert(color.label.length > 0);
    assert.match(color.hex, /^#[0-9a-f]{6}$/);
    assert.equal(getAvatarOutfitColor(color.id), color);
    for (const preset of AVATAR_PRESET_IDS) {
      const expected = { preset, outfit: color.id };
      assert.deepEqual(normalizeAvatar({ ...expected, color: 'coral', skin: '#fff', height: 99, label: 'ignored' }), expected);
      assert.deepEqual(normalizeAvatar(normalizeAvatar(expected)), expected);
    }
  }
  for (const outfit of [undefined, null, '', 'original', 'SAGE', 'sage ', '#788c79', '#fff', 'red', '__proto__', 'constructor', [], {}, { id: 'sage' }, 0, true]) {
    assert.equal(getAvatarOutfitColor(outfit), null);
    for (const preset of AVATAR_PRESET_IDS) assert.deepEqual(normalizeAvatar({ preset, outfit }), { preset });
  }
  for (const avatar of legacyAvatars) {
    assert.deepEqual(normalizeAvatar({ ...avatar, outfit: 'sage' }), avatar);
    assert.deepEqual(normalizeAvatar({ ...avatar, preset: 'unknown', outfit: 'navy' }), avatar);
  }
});

// Seven-preset snapshots refreshed for the intentional lightweight geometry polish.
// The legacy snapshot stays byte-exact to pre-palette geometry. Hashes include every active
// instance matrix/color through all actions in both LODs, including transitions.
const originalHashes = {
  'bold-city': '44203ae230f3a17fb0e9548e725aea2c7b43ce9f9f493fceb98a1b998ea5f684',
  'twin-beat': '29e8e6ac5d9caa23a4ba6c62176c23f62c12ac7e3f2d0f897b791dd4ed9aa4df',
  'school-day': 'f6af81d57f17029412ad388e9cfedb5c217e2a9b7f297f338a05a44e6dfaede4',
  'power-fit': 'f0092dcaaf7b42f6e5fc0d9a83d36c6ce138e08d50f26c1cf0b572d4ca64e08d',
  'tech-worker': 'f1d47a4b6a2af89efe0f1be49383c1d96f3e0984c3eb28c53c397b1601b2c2eb',
  'campus-professor': 'c16313e132f097cf23d349f409b806bd95bda03302d3ac023c6ae431d0aae850',
  'classic-gentleman': '4d4fdf90f25420e8a4cac18a1c32472321d6baeda9719c0df2160cacf60125e7',
};
function geometryAndColorHash(avatars) {
  const hash = createHash('sha256');
  for (const detailedLimit of [0, 1]) for (const avatar of avatars) {
    const system = createAvatarSystem(new THREE.Scene(), { capacity: 1, detailedLimit });
    try {
      for (const [i, action] of AVATAR_ACTIONS.entries()) {
        const person = { id: 'baseline', x: .2, z: -.4, rotation: .3, avatar, action, seed: 2, moving: i % 2 === 0 };
        for (const t of [0, .08, .8]) {
          system.update([person], camera, i * 2 + t, false);
          for (const mesh of system.group.children) {
            hash.update(mesh.name);
            hash.update(String(mesh.count));
            hash.update(Buffer.from(mesh.instanceMatrix.array.slice(0, mesh.count * 16).buffer));
            hash.update(Buffer.from(mesh.instanceColor?.array.slice(0, mesh.count * 3).buffer || new ArrayBuffer(0)));
          }
        }
      }
    } finally { system.dispose(); }
  }
  return hash.digest('hex');
}

test('original seven presets and all 72 legacy combinations retain reviewed geometry and original colors', () => {
  for (const [preset, hash] of Object.entries(originalHashes)) {
    assert.equal(geometryAndColorHash([{ preset }]), hash, preset);
    assert.equal(geometryAndColorHash([{ preset, outfit: 'original' }]), hash, `${preset}: explicit original fallback`);
    assert.equal(geometryAndColorHash([{ preset, outfit: '#ff00ff' }]), hash, `${preset}: arbitrary hex fallback`);
  }
  const legacyHash = 'f81ac4243032a90fa318d5b63ff0af3511cf0581d7a646760da21f02cbe131f2';
  assert.equal(geometryAndColorHash(legacyAvatars), legacyHash);
  assert.equal(geometryAndColorHash(legacyAvatars.map(avatar => ({ ...avatar, outfit: 'plum' }))), legacyHash);
});

test('all seven presets × original/six colors × both LODs × all actions change only primary garment colors', () => {
  for (const preset of AVATAR_PRESETS) for (const detailedLimit of [0, 1]) for (const reducedMotion of [false, true]) {
    const systems = [undefined, ...AVATAR_OUTFIT_IDS].map(outfit => ({
      outfit,
      system: createAvatarSystem(new THREE.Scene(), { capacity: 1, detailedLimit }),
    }));
    try {
      const originalColor = rgb(preset.color);
      for (const [actionIndex, action] of AVATAR_ACTIONS.entries()) for (const frameTime of [0, .09, .7]) {
        const person = { id: 'palette', x: .2, z: -.4, rotation: .3, action, seed: 3, moving: actionIndex % 2 === 0 };
        let baseline, baselineLabels;
        for (const { outfit, system } of systems) {
          const avatar = outfit ? { preset: preset.id, outfit } : { preset: preset.id };
          const rendered = system.update([{ ...person, avatar }], camera, actionIndex * 2 + frameTime, reducedMotion);
          assertOpaque(system);
          assert.equal(system.stats().drawCalls, 6);
          assert.equal(system.stats().poolOverflows, 0);
          if (!outfit) { baseline = system; baselineLabels = rendered.map(p => p.labelHeight); continue; }
          const context = `${preset.id}/${outfit}/${detailedLimit}/${action}/${reducedMotion}`;
          const selectedColor = rgb(getAvatarOutfitColor(outfit).hex);
          assert.deepEqual(system.stats(), baseline.stats(), context);
          assert.deepEqual(rendered.map(p => p.labelHeight), baselineLabels, context);
          let garmentInstances = 0;
          for (const [index, mesh] of system.group.children.entries()) {
            const original = baseline.group.children[index];
            assert.deepEqual(mesh.instanceMatrix.array.slice(0, mesh.count * 16), original.instanceMatrix.array.slice(0, original.count * 16), context);
            assert.equal(mesh.geometry.attributes.position.count, original.geometry.attributes.position.count);
            for (let instance = 0; instance < mesh.count; instance++) {
              const mainGarment = matchesColor(original.instanceColor.array, instance, originalColor);
              if (mainGarment) garmentInstances++;
              const expected = mainGarment ? selectedColor : original.instanceColor.array.slice(instance * 3, instance * 3 + 3);
              assert(matchesColor(mesh.instanceColor.array, instance, expected), `${context}: ${mesh.name} instance ${instance}`);
            }
          }
          assert(garmentInstances > 0, `${context}: main garment color changed`);
        }
      }
    } finally { systems.forEach(({ system }) => system.dispose()); }
  }
});

test('outfits do not change rigs, poses, hand/cup anchors or reduced-motion behavior', () => {
  for (const preset of AVATAR_PRESET_IDS) for (const outfit of AVATAR_OUTFIT_IDS) {
    assert.equal(getAvatarRig({ preset, outfit }), getAvatarRig({ preset }));
    for (const action of AVATAR_ACTIONS) for (const reducedMotion of [false, true]) for (const elapsed of [0, .1, .5, .9, 1.2, 2.5, 4, 8]) {
      const participant = { action, moving: true, seed: 11 };
      assert.deepEqual(sampleAvatarPose({ ...participant, avatar: { preset, outfit } }, elapsed, reducedMotion), sampleAvatarPose({ ...participant, avatar: { preset } }, elapsed, reducedMotion));
    }
  }
});

test('school skirt and opaque tights keep modest coverage and original colors in every palette and LOD', () => {
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), scale = new THREE.Vector3(), rotation = new THREE.Quaternion();
  for (const outfit of [undefined, ...AVATAR_OUTFIT_IDS]) for (const detailedLimit of [0, 1]) for (const action of AVATAR_ACTIONS) {
    const system = createAvatarSystem(new THREE.Scene(), { capacity: 1, detailedLimit });
    try {
      const avatar = outfit ? { preset: 'school-day', outfit } : { preset: 'school-day' };
      const person = { id: 'coverage', x: 0, z: 0, avatar, action };
      const pose = sampleAvatarPose(person, 0, true), seated = pose.sit;
      system.update([person], camera, 0, true);
      assertOpaque(system);
      const mesh = system.group.children[detailedLimit ? 0 : 1];
      let skirts = 0, tights = 0;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        matrix.decompose(position, rotation, scale);
        const skirtScale = [.277, .25 - seated * .11, .206 + seated * .125];
        if (skirtScale.every((value, axis) => Math.abs(scale.getComponent(axis) - value) < 1e-6)) {
          assert(Math.abs(position.y - (pose.hips[0][1] - .105 + seated * .09)) < 1e-6);
          assert(Math.abs(position.z - seated * .13) < 1e-6);
          assert(matchesColor(mesh.instanceColor.array, i, rgb('#29303e')));
          assert(position.y - scale.y <= pose.hips[0][1] - .335 + seated * .18 + 1e-6, 'hem never rises above original coverage');
          skirts++;
        }
        if (matchesColor(mesh.instanceColor.array, i, rgb('#424652'))) tights++;
      }
      assert.equal(skirts, 1);
      assert.equal(tights, 2);
    } finally { system.dispose(); }
  }
});

test('mixed outfit crowds retain six batches, LOD limits, capacity and geometry budgets', () => {
  for (const quality of ['low', 'medium', 'high']) for (const reducedMotion of [false, true]) {
    const original = createAvatarSystem(new THREE.Scene()), colored = createAvatarSystem(new THREE.Scene());
    try {
      const guests = Array.from({ length: 200 }, (_, i) => ({ id: String(i), x: (i % 20 - 10) * .55, z: (Math.floor(i / 20) - 5) * .5, avatar: { preset: AVATAR_PRESET_IDS[i % 7] }, action: AVATAR_ACTIONS[i % AVATAR_ACTIONS.length], moving: i % 2 === 0 }));
      const paletteGuests = guests.map((person, index) => ({ ...person, avatar: { ...person.avatar, outfit: AVATAR_OUTFIT_IDS[index % 6] } }));
      for (let frame = 0; frame < 4; frame++) {
        original.update(guests, camera, frame / 60, reducedMotion, quality);
        colored.update(paletteGuests, camera, frame / 60, reducedMotion, quality);
      }
      const stats = colored.stats();
      assert.deepEqual(stats, original.stats());
      assert.equal(stats.visible, 200);
      assert.equal(stats.drawCalls, 6);
      assert.equal(stats.poolOverflows, 0);
      assert(stats.detailed <= ({ low: 8, medium: 20, high: 32 }[quality]));
      let triangles = 0;
      for (const [index, mesh] of colored.group.children.entries()) {
        assert.deepEqual(mesh.instanceMatrix.array, original.group.children[index].instanceMatrix.array);
        assert(mesh.count <= mesh.instanceMatrix.count);
        triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * mesh.count;
      }
      assert(triangles < 750000);
    } finally { original.dispose(); colored.dispose(); }
  }
});
