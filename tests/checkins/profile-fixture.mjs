import { CafeProfileClient, createCafeProfile } from '../../public/city/cafe-profile.js';
export const response = (keywords = [], { status = 200, binding = 'private-viewer-a', ...data } = {}) => ({
  ok: status >= 200 && status < 300, status,
  json: async () => ({ keywords, serverTime: 5000, viewerBinding: binding, ...data }),
});
export const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
export const flush = () => new Promise(resolve => setImmediate(resolve));
export function viewerSession(events) {
  let binding = null, epoch = 0;
  return {
    get: () => binding, epoch: () => epoch,
    observe(next) { const changed = !!binding && binding !== next; if (binding !== next) epoch++; binding = next; if (changed) events?.dispatchEvent(new Event('pangyo-cafe-viewer-change')); return changed; },
    invalidate() { binding = null; epoch++; events?.dispatchEvent(new Event('pangyo-cafe-viewer-change')); },
    clear() { binding = null; epoch++; },
  };
}
export function clientFixture(fetcher = async () => response()) {
  const calls = [], viewer = viewerSession(); let counter = 0;
  const client = new CafeProfileClient({ viewer, clock: () => 1000, uuid: () => '00000000-0000-4000-8000-' + String(++counter).padStart(12, '0'), fetcher: (url, options) => { calls.push({ url, ...options }); return fetcher(url, options); } });
  return { client, calls, viewer };
}
export function fakeDocument() {
  class Node extends EventTarget {
    constructor(tag) { super(); this.tagName = tag.toUpperCase(); this.children = []; this.attributes = {}; this.dataset = {}; this.hidden = false; this.disabled = false; this.open = false; this.textContent = ''; this.parentNode = null; }
    append(...nodes) { for (const node of nodes) { this.children.push(node); node.parentNode = this; } }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(node => node !== this); this.parentNode = null; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return this.attributes[name] ?? null; }
    focus() { document.activeElement = this; }
    get isConnected() { return !!this.parentNode; }
    getClientRects() { return this.hidden ? [] : [{}]; }
    showModal() { this.open = true; }
    close() { if (!this.open) return; this.open = false; this.dispatchEvent(new Event('close')); }
    click() { if (!this.disabled) return this.onclick?.(); }
  }
  const document = new EventTarget();
  document.head = new Node('head'); document.body = new Node('body'); document.activeElement = null;
  document.visibilityState = 'visible'; document.location = { pathname: '/city/' };
  document.createElement = tag => new Node(tag);
  document.nodes = () => { const nodes = []; const walk = node => { nodes.push(node); node.children.forEach(walk); }; walk(document.head); walk(document.body); return nodes; };
  document.querySelector = selector => selector === 'link[data-cafe-profile-style]' ? document.head.children.find(node => node.tagName === 'LINK' && node.getAttribute('data-cafe-profile-style') !== null) || null : null;
  document.byClass = name => document.nodes().find(node => node.className?.split(' ').includes(name));
  document.byId = id => document.nodes().find(node => node.id === id);
  return document;
}
export function uiFixture(fetcher = async () => response()) {
  const document = fakeDocument(), events = new EventTarget(), calls = [], viewer = viewerSession(events);
  let id = 0;
  const client = new CafeProfileClient({ viewer, clock: () => 1000, uuid: () => '00000000-0000-4000-8000-' + String(++id).padStart(12, '0'), fetcher: (url, options) => { calls.push({ url, ...options }); return fetcher(url, options); } });
  const trigger = document.createElement('button'); document.body.append(trigger); trigger.focus();
  const ui = createCafeProfile({ document, events, client, getNickname: () => '춤추는 감자대장' });
  const find = name => document.byClass(name);
  const tags = () => document.nodes().filter(node => node.className === 'cafe-profile-keyword');
  return { document, events, calls, client, viewer, ui, find, tags, trigger };
}
