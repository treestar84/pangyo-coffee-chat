import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../public/city/interior/index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../public/city/interior/room.css', import.meta.url), 'utf8');
test('all action controls use icons only with meaningful accessible names and titles', () => {
  const actions = html.slice(html.indexOf('<nav id="roomToolbar"'), html.indexOf('<section id="chatDock"'));
  const buttons = [...actions.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)];
  assert.equal(buttons.length, 9);
  for (const [, attrs, content] of buttons) {
    const name = attrs.match(/aria-label="([^"]+)"/)?.[1];
    assert.ok(name, attrs);
    assert.ok(attrs.includes(`title="${name}"`), attrs);
    assert.doesNotMatch(content.replace(/<[^>]*>/g, ''), /[가-힣A-Za-z0-9]/);
    assert.match(content, /aria-hidden="true"/);
  }
  assert.match(actions, /id="gestureToggle"[^>]*aria-expanded="false"[^>]*aria-controls="gestureTray"/);
  assert.match(html, /참여하면 닉네임·아바타·가상 이동이 이 지역에 보여요/);
  assert.match(html, /<span>대화 보기<\/span>/);
});
test('icon controls retain touch target and keyboard focus, and stand has mobile slots', () => {
  assert.match(css, /\.room-toolbar \.tool-button,\.gesture-tray \.gesture-button\{min-width:44px;min-height:44px/);
  assert.match(css, /\.tool-button:focus-visible,\.gesture-tray \.gesture-button:focus-visible\{outline:3px solid/);
  assert.match(css, /#standButton\{left:calc\(var\(--mobile-left\) \+ 62px\)/);
  assert.match(css, /#roomToolbar\.room-toolbar #standButton\{left:calc\(var\(--mobile-left\) \+ 174px\)/);
});
