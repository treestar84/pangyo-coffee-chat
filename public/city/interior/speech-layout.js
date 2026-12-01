/** Actual browser layout, cached per live bubble (no text-width guesses or slicing).
 * At most 10 visible candidates are measured per scene label update, only when
 * content, available width or font revision changes. Removed elements are GC'd.
 */
const layouts = new WeakMap();
export const speechMaxWidth = viewportWidth => Math.max(1, Math.min(204, Math.floor(viewportWidth - 16)));
export function createSpeechElement(document) {
  const el = document.createElement('div');
  el.className = 'cafe-avatar-speech';
  el.style.cssText = 'position:absolute;left:0;top:0;box-sizing:border-box;width:max-content;min-width:0;padding:9px 11px;border-radius:15px 15px 15px 4px;background:rgba(255,253,247,.98);border:1px solid #becbb9;box-shadow:0 4px 13px #31423124;color:#304a3c;font:600 12px/18px system-ui,sans-serif;pointer-events:none;overflow:hidden;';
  const text = document.createElement('span');
  text.className = 'cafe-avatar-speech-text';
  // Clamp the content, not the padded box: padding otherwise exposes a fourth line.
  // Keep complete Unicode in the DOM; the browser shapes and clips whole glyphs.
  text.style.cssText = 'display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;line-clamp:3;max-height:54px;overflow:hidden;overflow-wrap:anywhere;white-space:pre-wrap;';
  el.append(text);
  el.setAttribute('aria-description', '전체 내용은 대화 버튼으로 대화 기록을 열어 확인할 수 있어요.');
  return el;
}
export function layoutSpeechElement(el, { text, name, viewportWidth, fontRevision = 0 }) {
  const maxWidth = speechMaxWidth(viewportWidth), previous = layouts.get(el);
  const label = `${name || '방문자'}: ${text}`;
  if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
  if (previous && previous.text === text && previous.maxWidth === maxWidth && previous.fontRevision === fontRevision) return previous;
  el.firstElementChild.textContent = text;
  el.style.maxWidth = `${maxWidth}px`;
  el.style.display = 'block';
  // Measurement includes real shaping, line wrapping, padding and border. The
  // outer element has no scale transform, only scene translation.
  const rect = el.getBoundingClientRect();
  const result = { text, maxWidth, fontRevision, w: rect.width, h: rect.height };
  layouts.set(el, result);
  return result;
}
