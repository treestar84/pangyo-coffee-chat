import test from 'node:test';
import assert from 'node:assert/strict';
import { createScenePointerInput } from '../../public/city/interior/scene-input.js';

const pointer = (pointerId, x, y = 0, pointerType = 'touch') => ({ pointerId, clientX: x, clientY: y, pointerType, button: 0 });

test('single touch/mouse/pen keeps tap, drag and hold distinct', () => {
  for (const type of ['touch', 'mouse', 'pen']) {
    const input = createScenePointerInput();
    assert(input.begin(pointer(1, 10, 20, type), 100));
    assert.equal(input.move(pointer(1, 14, 22, type)), null);
    assert(input.end(pointer(1, 14, 22, type), 300));
    input.begin(pointer(1, 10, 20, type), 400);
    assert.deepEqual(input.move(pointer(1, 20, 22, type)), { kind: 'orbit', dx: 10, dy: 2 });
    assert.deepEqual(input.move(pointer(1, 23, 26, type)), { kind: 'orbit', dx: 3, dy: 4 });
    assert.equal(input.end(pointer(1, 23, 26, type), 500), false);
    input.begin(pointer(1, 10, 20, type), 600);
    assert.equal(input.end(pointer(1, 10, 20, type), 1250), false);
  }
});

test('release displacement still suppresses taps if the browser omits the final move', () => {
  const input = createScenePointerInput();
  input.begin(pointer(1, 10), 100);
  assert.equal(input.end(pointer(1, 50), 200), false);
});

test('pinch-to-one-finger resumes from the remaining finger, never a stale drag or tap', () => {
  for (const endedId of [1, 2]) {
    const input = createScenePointerInput();
    input.begin(pointer(1, 20, 10), 100);
    input.begin(pointer(2, 120, 10), 110);
    assert.deepEqual(input.move(pointer(1, 40, 10)), { kind: 'zoom', scale: 1.25 });
    assert.deepEqual(input.move(pointer(2, 140, 10)), { kind: 'zoom', scale: .8 });
    assert.equal(input.end(pointer(endedId, endedId === 1 ? 40 : 140, 10), 150), false);
    const remainingId = endedId === 1 ? 2 : 1, x = remainingId === 1 ? 40 : 140;
    assert.deepEqual(input.move(pointer(remainingId, x + 2, 13)), { kind: 'orbit', dx: 2, dy: 3 });
    assert.equal(input.end(pointer(remainingId, x + 2, 13), 180), false);
  }
});

test('three-plus pointers suspend zoom and rebase the surviving pair without a jump', () => {
  for (const endedId of [1, 2, 3]) {
    const input = createScenePointerInput();
    input.begin(pointer(1, 0), 100);
    input.begin(pointer(2, 100), 110);
    input.begin(pointer(3, 200), 120);
    assert.equal(input.move(pointer(1, 20)), null);
    assert.equal(input.move(pointer(2, 120)), null);
    assert.equal(input.move(pointer(3, 220)), null);
    assert.equal(input.end(pointer(endedId, 0), 150), false);
    const remaining = [[1, 20], [2, 120], [3, 220]].filter(([id]) => id !== endedId);
    const [id, x] = remaining[0];
    assert.deepEqual(input.move(pointer(id, x)), { kind: 'zoom', scale: 1 });
    input.begin(pointer(4, 400), 160);
    input.begin(pointer(5, 500), 170);
    assert.equal(input.move(pointer(5, 510)), null);
    assert.equal(input.end(pointer(5, 510), 180), false);
    assert.equal(input.move(pointer(id, x + 2)), null);
  }
});

test('pointer cancellation or capture loss rebases remaining fingers and cannot click', () => {
  for (const endedId of [1, 2]) {
    const input = createScenePointerInput();
    input.begin(pointer(1, 20), 100);
    input.begin(pointer(2, 120), 110);
    input.move(pointer(1, 40));
    assert.equal(input.end({ pointerId: endedId }, 150, true), false);
    const remainingId = endedId === 1 ? 2 : 1, x = remainingId === 1 ? 40 : 120;
    assert.deepEqual(input.move(pointer(remainingId, x + 1)), { kind: 'orbit', dx: 1, dy: 0 });
    assert.equal(input.end(pointer(remainingId, x + 1), 180), false);
  }
  const input = createScenePointerInput();
  input.begin(pointer(1, 20), 100);
  assert.equal(input.end(pointer(1, 20), 150, true), false);
  assert.equal(input.end(pointer(1, 20), 170), false);
});

test('capture-loss after a normal release and unrelated pointer events cannot corrupt an active tap', () => {
  const input = createScenePointerInput();
  input.begin(pointer(1, 20), 100);
  assert.equal(input.move(pointer(2, 100)), null);
  assert.equal(input.end(pointer(2, 100), 120), false);
  assert.equal(input.begin(pointer(1, 90), 130), false, 'duplicate down cannot replace the tap origin');
  assert(input.end(pointer(1, 20), 140));
  input.begin(pointer(2, 30), 150);
  assert.equal(input.end({ pointerId: 1 }, 160, true), false);
  assert(input.end(pointer(2, 30), 170));
});

test('reset returns captured IDs, clears every gesture, and permits a fresh tap', () => {
  const input = createScenePointerInput();
  input.begin(pointer(4, 0), 100);
  input.begin(pointer(7, 100), 110);
  assert.deepEqual(input.reset(), [4, 7]);
  assert.equal(input.move(pointer(4, 10)), null);
  assert.equal(input.end(pointer(7, 100), 120), false);
  assert.deepEqual(input.reset(), []);
  input.begin(pointer(4, 20), 200);
  assert(input.end(pointer(4, 20), 250));
});

test('coincident fingers and malformed events cannot create infinite or explosive zoom', () => {
  const input = createScenePointerInput();
  assert.equal(input.begin(pointer(1, NaN), 100), false);
  assert.equal(input.begin({ ...pointer(1, 0, 0, 'mouse'), button: 2 }, 100), false);
  input.begin(pointer(1, 0), 100);
  input.begin(pointer(2, 0), 110);
  assert.equal(input.move(pointer(2, 2)), null);
  assert.equal(input.move(pointer(2, 10)), null, 'first separated position becomes the baseline');
  assert.deepEqual(input.move(pointer(2, 20)), { kind: 'zoom', scale: .5 });
  assert.equal(input.move(pointer(2, Infinity)), null);
  assert.deepEqual(input.move(pointer(2, 20)), { kind: 'zoom', scale: 1 });
  assert.equal(input.move(pointer(2, 0)), null);
  assert.equal(input.move(pointer(2, 100)), null, 'crossing through zero resets the baseline');
});
