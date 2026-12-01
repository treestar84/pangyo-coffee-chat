import { observeCafeViewer, getCafeViewer, getCafeViewerEpoch, invalidateCafeViewer } from './cafe-session.js';
import { NICKNAME_STORAGE_KEY, normalizeNickname } from './interior/room-profile.js';

// This optional account setting is never read from or migrated to local storage.
// Only a deliberate new check-in publishes its snapshot. Proposals carry no keywords.
export const CAFE_KEYWORD_LIMIT = 5;
export const CAFE_KEYWORD_OPTIONS = Object.freeze([
  ['development', '개발'], ['design', '디자인'], ['startup', '창업'],
  ['product', '기획'], ['marketing', '마케팅'], ['career', '커리어'],
  ['books', '책'], ['coffee', '커피'], ['games', '게임'],
  ['music', '음악'], ['exercise', '운동'], ['local', '동네 이야기'],
].map(([id, label]) => Object.freeze({ id, label })));
const keywordIds = new Set(CAFE_KEYWORD_OPTIONS.map(option => option.id));
const authError = error => error?.status === 401 || error?.status === 403;
const staleError = () => Object.assign(new Error('로그인 상태가 바뀌었어요. 소개를 다시 확인해 주세요.'), { stale: true });
const copy = value => [...value];

export function validateCafeKeywords(value) {
  if (!Array.isArray(value) || value.length > CAFE_KEYWORD_LIMIT ||
      value.some(id => typeof id !== 'string' || !keywordIds.has(id)) ||
      new Set(value).size !== value.length) {
    throw new Error('목록에서 소개 키워드를 최대 5개 골라 주세요.');
  }
  return copy(value).sort();
}

export class CafeProfileClient {
  constructor({ fetcher = (...args) => fetch(...args), clock = () => Date.now(), uuid = () => crypto.randomUUID(),
    viewer = { observe: observeCafeViewer, get: getCafeViewer, epoch: getCafeViewerEpoch, invalidate: invalidateCafeViewer },
  } = {}) {
    this.fetcher = fetcher;
    this.viewer = viewer;
    this.viewerBinding = null;
    this.clock = clock;
    this.uuid = uuid;
    this.generation = 0;
    this.sessionGeneration = 0;
    this.offset = 0;
    this.lastRequestedAt = 0;
    this.keywords = [];
    this.loaded = false;
    this.authRequired = false;
    this.busy = false;
    this.pending = null;
    this.lastApplied = null;
    this.onAuthLoss = null;
  }
  invalidateSession(required = false) {
    this.viewerBinding = null;
    this.generation++;
    this.sessionGeneration++;
    this.keywords = [];
    this.loaded = false;
    this.lastRequestedAt = 0;
    this.offset = 0;
    this.authRequired = required;
    this.busy = false;
    this.pending = null;
    this.lastApplied = null;
  }
  invalidateRead() { this.generation++; }
  loseAuth() {
    this.invalidateSession(true);
    this.onAuthLoss?.();
  }
  now() { return this.clock() + this.offset; }
  nextRequestedAt() { this.lastRequestedAt = Math.max(this.now(), this.lastRequestedAt + 1); return this.lastRequestedAt; }
  async request(method = 'GET', body, binding = null) {
    let response;
    try {
      response = await this.fetcher('/api/checkins/profile', {
        method, credentials: 'same-origin', cache: 'no-store',
        signal: AbortSignal.timeout(12000),
        headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Checkin-Viewer-Binding': binding },
        ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      throw Object.assign(new Error('연결을 확인해 주세요. 입력은 유지했어요. 같은 버튼으로 결과를 다시 확인할 수 있어요.'), { uncertain: method !== 'GET' });
    }
    let data;
    try { data = await response.json(); } catch {
      throw Object.assign(new Error([401, 403].includes(response.status) ? '소개 설정은 로그인 후 이용할 수 있어요.' : '서버 응답을 확인하지 못했어요. 다시 확인해 주세요.'),
        { status: response.status, uncertain: method !== 'GET' && (response.ok || response.status >= 500) });
    }
    if (!response.ok) {
      throw Object.assign(new Error([401, 403].includes(response.status) ? '소개 설정은 로그인 후 이용할 수 있어요.' : typeof data?.error === 'string' ? data.error : '저장하지 못했어요. 잠시 후 다시 시도해 주세요.'),
        { status: response.status, code: data?.code, uncertain: method !== 'GET' && response.status >= 500 });
    }
    return data;
  }
  observeViewer(data, initialBinding, initialEpoch) {
    const binding = data?.viewerBinding;
    if (typeof binding !== 'string' || !binding || binding.length > 256) throw new Error('로그인한 계정을 확인하지 못했어요. 소개를 다시 불러와 주세요.');
    const current = this.viewer.get();
    if ((initialEpoch !== (this.viewer.epoch?.() ?? 0) && current !== binding) || (initialBinding && current !== initialBinding) || (!initialBinding && current && current !== binding)) {
      this.invalidateSession(); return false;
    }
    const previous = this.viewerBinding;
    if (this.viewer.observe(binding) || (previous && previous !== binding)) {
      this.invalidateSession(); return false;
    }
    this.viewerBinding = binding;
    return true;
  }
  apply(data) {
    const keywords = validateCafeKeywords(data?.keywords);
    this.keywords = keywords;
    this.loaded = true;
    this.authRequired = false;
    if (Number.isFinite(data.serverTime)) this.offset = data.serverTime - this.clock();
  }
  async load() {
    if (this.busy) return false;
    const version = ++this.generation, session = this.sessionGeneration, binding = this.viewer.get(), viewerEpoch = this.viewer.epoch?.() ?? 0;
    try {
      const data = await this.request();
      if (version !== this.generation || session !== this.sessionGeneration) return false;
      if (!this.observeViewer(data, binding, viewerEpoch) || session !== this.sessionGeneration) return false;
      this.apply(data);
      return true;
    } catch (error) {
      if (version !== this.generation || session !== this.sessionGeneration) return false;
      if (authError(error)) this.loseAuth();
      throw error;
    }
  }
  async save(keywords) {
    const next = validateCafeKeywords(keywords);
    return this.mutate('POST', next);
  }
  async clear() { return this.mutate('DELETE', []); }
  async mutate(method, keywords) {
    if (this.busy) return false;
    if (!this.loaded || this.authRequired) throw new Error('로그인한 소개 설정을 먼저 불러와 주세요.');
    if (!this.viewerBinding || this.viewer.get() !== this.viewerBinding) { this.invalidateSession(); throw staleError(); }
    if (this.pending && (this.pending.method !== method || JSON.stringify(this.pending.keywords) !== JSON.stringify(keywords))) {
      throw new Error('앞선 요청의 결과를 먼저 확인해 주세요. 입력한 소개는 유지했어요.');
    }
    const operation = this.pending || {
      method, keywords: copy(keywords), binding: this.viewerBinding,
      body: { ...(method === 'POST' ? { keywords: copy(keywords) } : {}), requestId: this.uuid(), requestedAt: this.nextRequestedAt() },
    };
    this.pending = operation;
    this.busy = true;
    // All older reads are now obsolete; a later refresh cannot replace this write.
    const version = ++this.generation, session = this.sessionGeneration, viewerEpoch = this.viewer.epoch?.() ?? 0;
    try {
      const data = await this.request(operation.method, operation.body, operation.binding);
      if (session !== this.sessionGeneration) throw staleError();
      if (!this.observeViewer(data, operation.binding, viewerEpoch) || session !== this.sessionGeneration) throw staleError();
      try { this.apply(data); } catch (error) { error.uncertain = true; throw error; }
      this.generation++;
      this.lastApplied = data.applied !== false;
      this.pending = null;
      return true;
    } catch (error) {
      if (session !== this.sessionGeneration) throw staleError();
      if (error.code === 'viewer_changed') { this.viewer.invalidate(); this.invalidateSession(); throw staleError(); }
      if (authError(error)) this.loseAuth();
      else if (!error.uncertain) this.pending = null;
      throw error;
    } finally {
      if (session === this.sessionGeneration && version <= this.generation) this.busy = false;
    }
  }
}

function readExistingNickname() {
  try { return normalizeNickname(localStorage.getItem(NICKNAME_STORAGE_KEY)) || ''; }
  catch { return ''; }
}
function addStyles(document) {
  if (document.querySelector('link[data-cafe-profile-style]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/city/cafe-profile.css';
  link.setAttribute('data-cafe-profile-style', '');
  document.head.append(link);
}

export function createCafeProfile({
  document = globalThis.document, events = globalThis,
  client = new CafeProfileClient(), getNickname = readExistingNickname,
  onOpen = () => {}, onClose = () => {},
} = {}) {
  addStyles(document);
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (text, className, action) => {
    const node = element('button', className, text);
    node.type = 'button'; node.onclick = action; return node;
  };
  const dialog = element('dialog', 'cafe-profile-dialog');
  dialog.id = 'cafeProfileDialog';
  dialog.setAttribute('aria-labelledby', 'cafeProfileTitle');
  dialog.setAttribute('aria-describedby', 'cafeProfileSharing');
  const header = element('div', 'cafe-profile-heading');
  const title = element('h2', '', '내 소개 설정');
  title.id = 'cafeProfileTitle'; title.tabIndex = -1;
  const closeButton = button('닫기', 'cafe-profile-close', () => close());
  header.append(title, closeButton);
  const nickname = element('p', 'cafe-profile-nickname');
  const optional = element('p', 'cafe-profile-note', '선택 사항 · 최대 5개');
  const sharing = element('p', 'cafe-profile-note', '계정에 저장하고, 직접 새로 체크인할 때만 닉네임과 함께 보여요. 변경은 다음 새 체크인부터 적용돼요.');
  sharing.id = 'cafeProfileSharing';
  const form = element('form', 'cafe-profile-form');
  const field = element('fieldset', 'cafe-profile-field');
  const legend = element('legend', '', '소개 키워드');
  const choices = element('div', 'cafe-profile-choices');
  field.append(legend, choices);
  const count = element('p', 'cafe-profile-count');
  count.setAttribute('aria-live', 'polite');
  const status = element('p', 'cafe-profile-status');
  status.id = 'cafeProfileStatus'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const signin = element('a', 'cafe-profile-signin', 'ChatGPT로 로그인');
  const path = document.location?.pathname?.startsWith('/city/interior') ? '/city/interior/' : '/city/';
  signin.href = '/signin-with-chatgpt?return_to=' + encodeURIComponent(path); signin.target = '_top'; signin.hidden = true;
  const actions = element('div', 'cafe-profile-actions');
  const saveButton = button('저장', 'cafe-profile-save', () => mutate('POST'));
  const clearButton = button('소개 모두 지우기', 'cafe-profile-clear', () => mutate('DELETE'));
  const retryButton = button('다시 불러오기', 'cafe-profile-retry', () => load());
  retryButton.hidden = true;
  const clearing = element('p', 'cafe-profile-note cafe-profile-clear-note', '모두 지우면 저장한 소개와 현재 체크인의 소개도 지워요.');
  actions.append(saveButton, clearButton);
  form.append(field, count, status, signin, retryButton, actions, clearing);
  dialog.append(header, nickname, optional, sharing, form);
  document.body.append(dialog);
  let draft = [], dirty = false, loading = false, epoch = 0, destroyed = false, trigger = null;
  const keywordButtons = CAFE_KEYWORD_OPTIONS.map(option => {
    const node = button(option.label, 'cafe-profile-keyword', () => {
      if (loading || !client.loaded || client.busy || client.pending) return;
      if (draft.includes(option.id)) draft = draft.filter(id => id !== option.id);
      else if (draft.length < CAFE_KEYWORD_LIMIT) draft = [...draft, option.id];
      dirty = true; status.textContent = ''; render();
    });
    node.dataset.keyword = option.id;
    choices.append(node);
    return node;
  });
  function render() {
    const unavailable = loading || !client.loaded || client.authRequired;
    dialog.setAttribute('aria-busy', String(loading || client.busy));
    for (const node of keywordButtons) {
      const selected = draft.includes(node.dataset.keyword);
      node.setAttribute('aria-pressed', String(selected));
      node.disabled = unavailable || client.busy || !!client.pending || (!selected && draft.length >= CAFE_KEYWORD_LIMIT);
    }
    count.textContent = draft.length + ' / ' + CAFE_KEYWORD_LIMIT + (draft.length === CAFE_KEYWORD_LIMIT ? ' · 5개를 모두 골랐어요' : '');
    saveButton.disabled = unavailable || client.busy || client.pending?.method === 'DELETE' || (!dirty && !client.pending);
    clearButton.disabled = unavailable || client.busy || client.pending?.method === 'POST';
    saveButton.textContent = client.busy && client.pending?.method === 'POST' ? '저장 확인 중…' : client.pending?.method === 'POST' ? '저장 결과 다시 확인' : '저장';
    clearButton.textContent = client.busy && client.pending?.method === 'DELETE' ? '삭제 확인 중…' : client.pending?.method === 'DELETE' ? '삭제 결과 다시 확인' : '소개 모두 지우기';
    retryButton.disabled = loading || client.busy;
    signin.hidden = !client.authRequired;
  }
  async function load() {
    if (destroyed || client.busy) { render(); return false; }
    const current = ++epoch;
    loading = true; retryButton.hidden = true; status.textContent = '소개 설정을 불러오는 중…'; render();
    try {
      const applied = await client.load();
      if (current !== epoch || destroyed || !applied) return false;
      if (!dirty && !client.pending) draft = copy(client.keywords);
      status.textContent = client.pending ? '앞선 요청의 결과를 같은 버튼으로 다시 확인해 주세요.' : '';
      return true;
    } catch (error) {
      if (current !== epoch || destroyed) return false;
      status.textContent = error.message;
      retryButton.hidden = client.authRequired;
      return false;
    } finally {
      if (current === epoch && !destroyed) { loading = false; render(); }
    }
  }
  async function mutate(method) {
    if (destroyed || loading || client.busy || !client.loaded) return false;
    const session = client.sessionGeneration;
    const request = method === 'POST' ? client.save(draft) : client.clear();
    render();
    try {
      const applied = await request;
      if (destroyed || session !== client.sessionGeneration || !applied) return false;
      const superseded = client.lastApplied === false || JSON.stringify(client.keywords) !== JSON.stringify(method === 'POST' ? validateCafeKeywords(draft) : []);
      draft = copy(client.keywords); dirty = false;
      status.textContent = superseded ? '최신 소개를 확인했어요. 새로 변경하려면 다시 눌러 주세요.' : method === 'POST' ? '저장했어요. 다음 새 체크인부터 함께 보여요.' : '저장한 소개와 현재 체크인의 소개를 지웠어요.';
      events.dispatchEvent(new Event('pangyo-checkin-profile-change'));
      return true;
    } catch (error) {
      if (destroyed || session !== client.sessionGeneration || error.stale) return false;
      status.textContent = error.message;
      return false;
    } finally { if (!destroyed && session === client.sessionGeneration) render(); }
  }
  function resetSession(required = false) {
    epoch++; client.invalidateSession(required); draft = []; dirty = false; loading = false;
    status.textContent = required ? '소개 설정은 로그인 후 이용할 수 있어요.' : '로그인한 소개 설정을 다시 확인해 주세요.';
    retryButton.hidden = required; render();
  }
  function lostAuth() {
    // The client has already invalidated its session. Other features receive only an event.
    epoch++; draft = []; dirty = false; loading = false;
    status.textContent = '소개 설정은 로그인 후 이용할 수 있어요.'; retryButton.hidden = true; render();
    events.dispatchEvent(new Event('pangyo-auth-required'));
  }
  client.onAuthLoss = lostAuth;
  function open() {
    if (destroyed) return false;
    if (dialog.open) return true;
    trigger = document.activeElement;
    const name = getNickname();
    nickname.textContent = name ? '현재 별명 · ' + name : '';
    nickname.hidden = !name;
    onOpen(dialog);
    dialog.showModal(); title.focus({ preventScroll: true });
    if (!client.busy) void load(); else render();
    return true;
  }
  function close() { if (dialog.open) dialog.close(); }
  function didClose() {
    epoch++; loading = false; client.invalidateRead();
    onClose(dialog);
    if (trigger?.isConnected && trigger.getClientRects().length) trigger.focus({ preventScroll: true });
  }
  const onAuthRequired = () => { if (!client.authRequired) resetSession(true); };
  const onAccountChanged = () => { resetSession(); close(); };
  const onViewerChanged = () => { resetSession(); close(); };
  const onPageHide = () => { resetSession(); close(); };
  const onPageShow = event => { if (event.persisted) resetSession(); };
  const onVisibility = () => {
    resetSession();
    if (document.visibilityState === 'visible' && dialog.open) void load();
  };
  form.addEventListener('submit', event => { event.preventDefault(); if (!saveButton.disabled) void mutate('POST'); });
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('close', didClose);
  // Keep key events from moving an avatar underneath the optional setting.
  dialog.addEventListener('keydown', event => event.stopPropagation());
  events.addEventListener('pangyo-auth-required', onAuthRequired);
  events.addEventListener('pangyo-auth-changed', onAccountChanged);
  events.addEventListener('pangyo-account-changed', onAccountChanged);
  events.addEventListener('pangyo-cafe-viewer-change', onViewerChanged);
  events.addEventListener('pagehide', onPageHide);
  events.addEventListener('pageshow', onPageShow);
  document.addEventListener('visibilitychange', onVisibility);
  render();
  return {
    open, close, client, dialog,
    destroy() {
      destroyed = true; resetSession(); close(); client.onAuthLoss = null;
      events.removeEventListener('pangyo-auth-required', onAuthRequired);
      events.removeEventListener('pangyo-auth-changed', onAccountChanged);
      events.removeEventListener('pangyo-account-changed', onAccountChanged);
      events.removeEventListener('pangyo-cafe-viewer-change', onViewerChanged);
      events.removeEventListener('pagehide', onPageHide);
      events.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibility);
      dialog.remove();
    },
  };
}

let profile = null;
export function initCafeProfile(options = {}) {
  if (!profile) profile = createCafeProfile(options);
  return profile;
}
export function openCafeProfile() { return initCafeProfile().open(); }
