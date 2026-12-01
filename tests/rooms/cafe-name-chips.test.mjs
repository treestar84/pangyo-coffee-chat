import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as scene from '../../public/city/interior/scene.js';
test('physical signs never create duplicate floating cafe name chips',()=>{
  const source=readFileSync(new URL('../../public/city/interior/scene.js',import.meta.url),'utf8');
  assert.equal(scene.projectCafeNameChips,undefined);
  assert.doesNotMatch(source,/projectCafeNameChips|cafeNameChips|cafe-name-chip/);
  assert.match(source,/cafe-avatar-label/);assert.match(source,/cafe-avatar-speech/);
});
