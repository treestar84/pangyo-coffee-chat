import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { response, deferred, flush, uiFixture } from './profile-fixture.mjs';
const read = path => fs.readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const selected = fixture => fixture.tags().filter(tag => tag.getAttribute('aria-pressed') === 'true').map(tag => tag.dataset.keyword);

test('initialization only adds an optional accessible dialog and stylesheet; opening performs GET only', async () => {
  const f = uiFixture();
  assert.equal(f.calls.length, 0); assert.equal(f.ui.dialog.open, false); assert.equal(f.document.head.children[0].href, '/city/cafe-profile.css');
  assert.equal(f.ui.dialog.getAttribute('aria-labelledby'), 'cafeProfileTitle');
  assert.match(f.find('cafe-profile-note').textContent, /선택 사항 · 최대 5개/);
  f.ui.open(); await flush(); assert.equal(f.calls.length, 1); assert.equal(f.calls[0].method, 'GET'); assert.equal(f.document.activeElement.id, 'cafeProfileTitle');
  assert.equal(f.tags().length, 12); assert.equal(f.find('cafe-profile-save').disabled, true);
  assert.equal(f.document.nodes().some(node => node.tagName === 'TEXTAREA' || node.tagName === 'INPUT'), false, 'no free text or composer');
  assert.match(f.find('cafe-profile-nickname').textContent, /춤추는 감자대장/);
  f.ui.destroy();
});
test('native keyword buttons have a strict five-choice bound but selected choices can always be removed', async () => {
  const f = uiFixture(); f.ui.open(); await flush();
  f.tags().slice(0, 5).forEach(tag => tag.click()); assert.equal(selected(f).length, 5);
  assert.equal(f.tags()[5].disabled, true); f.tags()[5].click(); assert.equal(selected(f).length, 5);
  assert.equal(f.tags()[0].disabled, false); f.tags()[0].click(); assert.equal(selected(f).length, 4); assert.equal(f.tags()[5].disabled, false);
  f.tags()[5].click(); assert.equal(selected(f).length, 5); assert.equal(f.calls.length, 1, 'choosing tags never auto saves');
  assert.match(f.find('cafe-profile-count').textContent, /5 \/ 5/); f.ui.destroy();
});
test('save and clear are separate explicit actions and broadcast only successful account-setting changes', async () => {
  const f = uiFixture((_url, req) => response(req.method === 'POST' ? JSON.parse(req.body).keywords : []));
  let changes = 0; f.events.addEventListener('pangyo-checkin-profile-change', () => changes++);
  f.ui.open(); await flush(); f.tags().find(tag => tag.dataset.keyword === 'books').click(); assert.equal(changes, 0);
  await f.find('cafe-profile-save').click(); assert.equal(changes, 1); assert.deepEqual(selected(f), ['books']); assert.match(f.find('cafe-profile-status').textContent, /다음 새 체크인/);
  await f.find('cafe-profile-clear').click(); assert.equal(changes, 2); assert.deepEqual(selected(f), []); assert.match(f.find('cafe-profile-status').textContent, /현재 체크인의 소개를 지웠어요/);
  assert.deepEqual(f.calls.map(request => request.method), ['GET', 'POST', 'DELETE']);
  assert.equal(f.ui.dialog.open, true, 'success stays reviewable'); f.ui.destroy();
});
test('reverse click order and server-canonical sorting still announce a successful save', async () => {
  const f = uiFixture((_url, req) => response(req.method === 'POST' ? JSON.parse(req.body).keywords.slice().sort() : []));
  f.ui.open(); await flush();
  for (const id of ['music', 'coffee', 'books']) f.tags().find(tag => tag.dataset.keyword === id).click();
  await f.find('cafe-profile-save').click();
  assert.deepEqual(JSON.parse(f.calls[1].body).keywords, ['books', 'coffee', 'music']);
  assert.deepEqual(f.client.keywords, ['books', 'coffee', 'music']);
  assert.equal(f.find('cafe-profile-status').textContent, '저장했어요. 다음 새 체크인부터 함께 보여요.');
  f.ui.destroy();
});
test('disclosure distinguishes saving the next snapshot from clearing the currently published one', () => {
  const f = uiFixture(); const text = f.document.nodes().map(node => node.textContent).join(' ');
  assert.match(text, /직접 새로 체크인할 때만/); assert.match(text, /변경은 다음 새 체크인부터/); assert.match(text, /모두 지우면 저장한 소개와 현재 체크인의 소개도 지워요/);
  assert.doesNotMatch(text, /전체 공개|자동 체크인|성별|종교|건강|전화번호/); f.ui.destroy();
});
test('ordinary validation errors retain unsaved choices and let the user edit them', async () => {
  const f = uiFixture((_url, req) => req.method === 'GET' ? response(['coffee']) : response([], { status: 400, error: '잠시 후 다시 골라 주세요.' }));
  f.ui.open(); await flush(); f.tags().find(tag => tag.dataset.keyword === 'books').click(); await f.find('cafe-profile-save').click();
  assert.deepEqual(selected(f), ['books', 'coffee']); assert.match(f.find('cafe-profile-status').textContent, /다시 골라/); assert.equal(f.find('cafe-profile-save').disabled, false);
  f.tags().find(tag => tag.dataset.keyword === 'games').click(); assert.deepEqual(selected(f), ['books', 'coffee', 'games']); f.ui.destroy();
});
test('uncertain network write retains draft and retries exactly the original receipt without new selection', async () => {
  let failed = false; const f = uiFixture((_url, req) => { if (req.method === 'GET') return response(); if (!failed) { failed = true; throw Error('offline'); } return response(['books']); });
  f.ui.open(); await flush(); f.tags().find(tag => tag.dataset.keyword === 'books').click(); await f.find('cafe-profile-save').click();
  assert.deepEqual(selected(f), ['books']); assert.match(f.find('cafe-profile-save').textContent, /결과 다시 확인/); assert.equal(f.find('cafe-profile-clear').disabled, true); assert.ok(f.tags().every(tag => tag.disabled));
  await f.find('cafe-profile-save').click(); assert.equal(f.calls[1].body, f.calls[2].body); assert.deepEqual(selected(f), ['books']); f.ui.destroy();
});
test('close and reopen keep ordinary unsaved edits without publishing, and Escape restores keyboard focus', async () => {
  const f = uiFixture(); f.ui.open(); await flush(); f.tags().find(tag => tag.dataset.keyword === 'games').click();
  const cancel = new Event('cancel', { cancelable: true }); f.ui.dialog.dispatchEvent(cancel);
  assert.equal(cancel.defaultPrevented, true); assert.equal(f.ui.dialog.open, false); assert.equal(f.document.activeElement, f.trigger);
  f.ui.open(); await flush(); assert.deepEqual(selected(f), ['games']); assert.deepEqual(f.calls.map(request => request.method), ['GET', 'GET']); f.ui.destroy();
});
test('closing during a read rejects its late result and reopening uses a new generation', async () => {
  const old = deferred(); let reads = 0; const f = uiFixture(() => ++reads === 1 ? old.promise : response(['coffee']));
  f.ui.open(); f.ui.close(); f.ui.open(); await flush(); old.resolve(response(['books'])); await flush();
  assert.deepEqual(selected(f), ['coffee']); assert.equal(f.find('cafe-profile-save').disabled, true); f.ui.destroy();
});
test('closing during a save does not auto resend or swallow a confirmed change', async () => {
  const saving = deferred(); const f = uiFixture((_url, req) => req.method === 'POST' ? saving.promise : response()); let changed = 0;
  f.events.addEventListener('pangyo-checkin-profile-change', () => changed++);
  f.ui.open(); await flush(); f.tags()[0].click(); const pending = f.find('cafe-profile-save').click(); f.ui.close();
  saving.resolve(response(['development'])); await pending; assert.equal(changed, 1); assert.equal(f.ui.dialog.open, false); assert.deepEqual(f.client.keywords, ['development']); assert.equal(f.calls.length, 2); f.ui.destroy();
});
test('auth-required clears all private profile and pending draft state without submitting again', async () => {
  const f = uiFixture(() => response(['books'])); f.ui.open(); await flush(); f.tags().find(tag => tag.dataset.keyword === 'coffee').click();
  f.events.dispatchEvent(new Event('pangyo-auth-required'));
  assert.deepEqual(selected(f), []); assert.deepEqual(f.client.keywords, []); assert.equal(f.client.pending, null); assert.equal(f.find('cafe-profile-signin').hidden, false); assert.equal(f.find('cafe-profile-save').disabled, true); assert.equal(f.calls.length, 1); f.ui.destroy();
});
test('authenticated viewer change closes old private UI and drops the prior account draft', async () => {
  let binding = 'private-viewer-a'; const f = uiFixture(() => response(binding === 'private-viewer-a' ? ['books'] : ['games'], { binding }));
  f.ui.open(); await flush(); f.tags().find(tag => tag.dataset.keyword === 'coffee').click(); binding = 'private-viewer-b'; f.viewer.observe(binding);
  assert.equal(f.ui.dialog.open, false); assert.deepEqual(selected(f), []); assert.equal(f.client.loaded, false);
  f.ui.open(); await flush(); assert.deepEqual(selected(f), ['games']); assert.deepEqual(f.calls.map(request => request.method), ['GET', 'GET']); f.ui.destroy();
});
test('silent account-change 409 resets and closes old private UI; no automatic retry under the new account', async () => {
  let binding = 'private-viewer-a'; const f = uiFixture((_url, req) => req.method === 'GET' ? response(binding === 'private-viewer-a' ? ['books'] : ['games'], { binding }) : response([], { status: 409, code: 'viewer_changed' }));
  f.ui.open(); await flush(); f.tags().find(tag => tag.dataset.keyword === 'coffee').click(); binding = 'private-viewer-b'; await f.find('cafe-profile-save').click();
  assert.equal(f.ui.dialog.open, false); assert.deepEqual(selected(f), []); assert.equal(f.calls.length, 2);
  f.ui.open(); await flush(); assert.deepEqual(selected(f), ['games']); assert.equal(f.calls.length, 3); f.ui.destroy();
});
test('visibility and back-forward cache boundaries cannot retain another account’s draft', async () => {
  let binding = 'private-viewer-a'; const f = uiFixture(() => response(binding === 'private-viewer-a' ? ['books'] : ['games'], { binding }));
  f.ui.open(); await flush(); f.tags().find(tag => tag.dataset.keyword === 'coffee').click();
  f.document.visibilityState = 'hidden'; f.document.dispatchEvent(new Event('visibilitychange')); assert.deepEqual(selected(f), []);
  binding = 'private-viewer-b'; f.document.visibilityState = 'visible'; f.document.dispatchEvent(new Event('visibilitychange')); await flush(); assert.equal(f.ui.dialog.open, false, 'new authenticated viewer closes old dialog');
  f.ui.open(); await flush(); assert.deepEqual(selected(f), ['games']);
  f.events.dispatchEvent(new Event('pagehide')); assert.equal(f.ui.dialog.open, false); assert.deepEqual(selected(f), []); assert.deepEqual(f.client.keywords, []); f.ui.destroy();
});
test('late mutation from previous account cannot announce success or reinsert keywords', async () => {
  const old = deferred(); let binding = 'private-viewer-a'; const f = uiFixture((_url, req) => req.method === 'GET' ? response([], { binding }) : old.promise); let changes = 0;
  f.events.addEventListener('pangyo-checkin-profile-change', () => changes++);
  f.ui.open(); await flush(); f.tags()[0].click(); const pending = f.find('cafe-profile-save').click(); binding = 'private-viewer-b'; f.viewer.observe(binding);
  f.ui.open(); await flush(); old.resolve(response(['development'])); await pending;
  assert.deepEqual(selected(f), []); assert.equal(changes, 0); assert.doesNotMatch(f.find('cafe-profile-status').textContent, /저장했어요/); f.ui.destroy();
});
test('replayed or superseded clear does not claim it cleared an active snapshot', async () => {
  for (const current of [[], ['books']]) {
    const f = uiFixture((_url, req) => req.method === 'GET' ? response(['coffee']) : response(current, { applied: false }));
    f.ui.open(); await flush(); await f.find('cafe-profile-clear').click(); assert.deepEqual(selected(f), current); assert.match(f.find('cafe-profile-status').textContent, /최신 소개/); assert.doesNotMatch(f.find('cafe-profile-status').textContent, /지웠어요/); f.ui.destroy();
  }
});
test('CSS bounds the dialog on small phones and keeps native controls at least 44px', () => {
  const css = read('public/city/cafe-profile.css');
  assert.match(css, /width: min\(460px, calc\(100vw - 24px\)\)/); assert.match(css, /max-height: min\(760px, calc\(100dvh - 32px\)\)/); assert.match(css, /overflow: auto/);
  assert.match(css, /min-height: 44px/); assert.match(css, /focus-visible/); assert.match(css, /forced-colors/); assert.match(css, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
});
test('entry is injected into avatar settings without changing nickname storage or chat submission', () => {
  const source = read('public/city/interior/room-client.js'), profile = read('public/city/cafe-profile.js');
  assert.match(source, /import \{ initCafeProfile \} from '\.\.\/cafe-profile.js'/);
  assert.match(source, /\$\('#avatarCustomizeDialog'\)\.insertBefore\(cafeProfileEntry/); assert.match(source, /getNickname:\(\)=>nickname/);
  const chat = source.slice(source.indexOf('async function sendChat('), source.indexOf("$('#chatForm').addEventListener", source.indexOf('async function sendChat(')));
  assert.doesNotMatch(chat, /cafeProfile|keyword/i);
  assert.doesNotMatch(profile, /localStorage\.(?:setItem|removeItem)|geolocation|sessionStorage|readNicknameSetting\(/);
});
test('room phone proposal entry leaves via existing map guard before navigating to an allowlisted same-origin inbox', () => {
  const source = read('public/city/interior/room-phone.js');
  const start=source.indexOf(' function openMapDestination('),end=source.indexOf(' const actions=',start);
  assert.ok(start>=0&&end>start); assert.match(source, /proposals:\(\)=>openMapDestination\('proposals'\)/);
  assert.match(source, /\['proposals','cup','커피챗 제안함','광장을 나가 상대와 나만 보는 제안 확인'\]/);
  const calls=[],ctx={phone:{querySelector:()=>({textContent:''})},navigator:{onLine:true},onMap:()=>calls.push('leave'),location:{assign:path=>calls.push(path)}};
  vm.runInNewContext(source.slice(start,end),ctx);
  assert.equal(ctx.openMapDestination('https://outside.invalid'),false);
  assert.deepEqual(calls,[]);
  ctx.openMapDestination('proposals'); assert.deepEqual(calls,['leave','/city/?phone=proposals']);
  assert.match(source,/close\(\);actions\[b.dataset.rp\]\?\.\(\)/);
});
