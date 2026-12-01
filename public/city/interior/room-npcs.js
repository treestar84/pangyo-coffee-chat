// Local fiction only. This module intentionally has no network or chat dependency.
export function initRoomNpcs({document, getScene, frame = callback => requestAnimationFrame(callback)}) {
 const $ = id => document.getElementById(id);
 const bubble = $('npcSpeech'), title = $('npcSpeechName'), line = $('npcSpeechLine');
 const toggle = $('npcVisible'), select = $('npcSelect'), listen = $('npcListen'), note = $('npcAvailability');
 const npcLabel = name => `NPC · ${String(name || '').replace(/^(?:NPC\s*·\s*)+/i, '')}`;
 let scope = '', activeId = null;
 const clear = () => { bubble.hidden = true; title.textContent = ''; line.textContent = ''; activeId = null; };
 function refresh(nextScope = scope) {
  if (nextScope !== scope) { clear(); scope = nextScope; }
  const previous = select.value;
  const npcs = toggle.checked ? (getScene()?.getNpcs?.() || []) : [];
  select.replaceChildren();
  for (const npc of npcs) {
   const option = document.createElement('option'); option.value = npc.id;
   option.textContent = npcLabel(npc.name); select.append(option);
  }
  if (npcs.some(npc => npc.id === previous)) select.value = previous;
  select.disabled = listen.disabled = !npcs.length;
  note.textContent = !toggle.checked ? '이 화면에서 NPC를 숨겼어요.' : npcs.length ? '가상 캐릭터예요. 실제 참여자나 매장 직원이 아니에요.' : '광장의 3D 화면에서 만날 수 있어요. 스터디 실내에는 없어요.';
  if (activeId && !npcs.some(npc => npc.id === activeId)) clear();
 }
 function activate(npc) {
  if (!toggle.checked || !npc || !getScene()?.getNpcs?.().some(item => item.id === npc.id)) return;
  // A deliberate repeat click does not announce the same line again.
  if (activeId === npc.id && !bubble.hidden) return;
  activeId = npc.id; title.textContent = npcLabel(npc.name);
  line.textContent = npc.line; bubble.hidden = false;
 }
 toggle.addEventListener('change', () => { clear(); getScene()?.setNpcsVisible?.(toggle.checked); refresh(); });
 listen.addEventListener('click', () => {
  const id = select.value; if (!id || listen.disabled) return;
  // Leave the settings dialog before displaying a nonmodal, in-world line.
  const selectedScene = getScene(), selectedScope = scope;
  $('settingsDialog').close();
  frame(() => { if (selectedScope === scope && selectedScene === getScene() && !document.hidden && !document.querySelector('dialog[open]') && toggle.checked) selectedScene?.activateNpc?.(id); });
 });
 $('npcSpeechClose').addEventListener('click', () => {
  const restore = bubble.contains(document.activeElement); clear();
  if (restore) getScene()?.canvas?.focus?.({preventScroll:true});
 });
 bubble.addEventListener('keydown', event => {
  event.stopPropagation();
  if (event.key === 'Escape') { event.preventDefault(); $('npcSpeechClose').click(); }
 });
 // Canvas activation keeps canvas focus. Escape dismisses only this local line;
 // typing, modal controls and phone controls retain their own Escape behavior.
 document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || event.defaultPrevented || bubble.hidden) return;
  const canvas = getScene()?.canvas;
  if (!canvas || event.target !== canvas || document.activeElement !== canvas || document.querySelector('dialog[open]') || document.body?.classList?.contains('room-phone-open')) return;
  clear();
 });
 // Opening a different activity quietly removes local speech without moving focus.
 document.addEventListener('room-phone-open', clear);
 document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
 return {activate, clear, refresh, attach() {getScene()?.setNpcsVisible?.(toggle.checked); refresh();}};
}
