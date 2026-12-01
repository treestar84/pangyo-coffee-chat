/** The city calls complete() only after its first successful render. */
export function createLoadingScreen(root = document.getElementById('load')) {
  if (!root) return {stage() {}, progress() {}, fail() {}, offerCafeEntry:()=>false, releaseForPhoneEntry:()=>false, complete: () => Promise.resolve(false)};

  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const find = id => root.querySelector(`#${id}`);
  const status = find('loadText');
  const meter = find('loadProgress');
  const bar = find('loadBar');
  const count = find('loadCount');
  const hint = find('loadHint');
  const errorTitle = find('loadErrorTitle');
  const actions = find('loadActions');
  const retry = find('loadRetry');
  const fallback = find('loadFallback');
  const failureActionLabel = fallback.textContent;
  const previousFocus = doc.activeElement;
  const previousInert = new Map();
  let state = 'loading';
  let onFallback = null;
  let onEarlyCafe = null;
  let handingOff = false;
  let phoneEntryReleased = false;
  let finishTimer = null;
  let finishPromise = null;
  let resolveFinish = null;
  let slowTimer = win.setTimeout(() => {
    slowTimer = null;
    if (state === 'loading') hint.textContent = '조금 더 걸릴 수 있어요.';
  }, 12000);

  function lockBackground() {
    for (const element of doc.body.children) {
      if (element === root || ['SCRIPT', 'STYLE', 'LINK'].includes(element.tagName)) continue;
      if (!previousInert.has(element)) previousInert.set(element, element.inert);
      element.inert = true;
    }
  }
  function restoreBackground() {
    for (const [element, inert] of previousInert) element.inert = inert;
    previousInert.clear();
  }
  const observer = new win.MutationObserver(() => {
    if (state !== 'destroyed' && !handingOff) lockBackground();
  });
  function observeBackground() {
    // Existing inert roots cover descendants, including late community/phone UI.
    observer.observe(doc.body, {childList: true, subtree: true});
    lockBackground();
  }
  function focusRoot() { root.focus({preventScroll: true}); }
  function visibleFocusables() {
    return [...root.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')]
      .filter(element => !element.disabled && element.tabIndex >= 0 && !element.closest('[hidden], [inert]') && element.getClientRects().length);
  }
  function onFocus(event) {
    if (state !== 'destroyed' && !handingOff && !root.contains(event.target)) focusRoot();
  }
  function onKey(event) {
    if (state === 'destroyed') return;
    // Keep browser shortcuts intact. Stop city flight handlers, not native scrolling.
    event.stopPropagation();
    // Tab moves focus on keydown only; keyup must not wrap it a second time.
    if (event.type === 'keyup') return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Tab') {
      const items = visibleFocusables();
      const first = items[0], last = items.at(-1);
      if (!first) { event.preventDefault(); focusRoot(); return; }
      if (!root.contains(doc.activeElement) || doc.activeElement === root || (event.shiftKey && doc.activeElement === first) || (!event.shiftKey && doc.activeElement === last)) {
        event.preventDefault(); (event.shiftKey ? last : first).focus();
      }
    } else if (!root.contains(event.target)) {
      event.preventDefault(); focusRoot();
    }
  }
  function clearTimers() {
    if (slowTimer !== null) win.clearTimeout(slowTimer);
    if (finishTimer !== null) win.clearTimeout(finishTimer);
    slowTimer = finishTimer = null;
  }
  function canFocus(element) {
    return element?.isConnected && element !== doc.body && !element.disabled && !element.closest('[hidden], [inert]') && element.getClientRects().length;
  }
  function focusedPlazaShortcut() {
    const link = doc.activeElement?.closest('.load-world-links a[href]');
    return link && root.contains(link) && canFocus(link) ? link : null;
  }
  function restoreFocus(plazaHref) {
    // A fallback callback may have intentionally focused the information screen.
    if (canFocus(doc.activeElement) && !root.contains(doc.activeElement)) return;
    if (plazaHref) {
      const link = [...doc.querySelectorAll('.world-switch a[href]')]
        .find(item => item.getAttribute('href') === plazaHref && canFocus(item));
      if (link) { link.focus({preventScroll: true}); return; }
    }
    const target = canFocus(previousFocus) ? previousFocus : doc.querySelector('#coffeePhone.open #phoneTitle, #viewer canvas[tabindex], #pocketDock, header .brand');
    if (canFocus(target)) target.focus({preventScroll: true});
  }
  function destroy({preservePlazaShortcut = false} = {}) {
    if (state === 'destroyed') return;
    // Read the actual focus at teardown, not at the start of the fade.
    const plazaHref = preservePlazaShortcut ? focusedPlazaShortcut()?.getAttribute('href') : null;
    state = 'destroyed';
    clearTimers();
    observer.disconnect();
    doc.removeEventListener('focusin', onFocus, true);
    win.removeEventListener('keydown', onKey, true);
    win.removeEventListener('keyup', onKey, true);
    retry.removeEventListener('click', retryPage);
    fallback.removeEventListener('click', openFallback);
    restoreBackground();
    root.remove();
    restoreFocus(plazaHref);
  }
  function indeterminate(text) {
    root.dataset.mode = 'indeterminate';
    meter.removeAttribute('aria-valuenow');
    meter.removeAttribute('aria-valuemin');
    meter.removeAttribute('aria-valuemax');
    meter.setAttribute('aria-valuetext', text);
    bar.style.removeProperty('width');
    count.textContent = '';
    count.hidden = true;
  }
  function retryPage() { win.location.reload(); }
  async function openFallback() {
    const earlyCafe = (state === 'loading' || state === 'completing') && typeof onEarlyCafe === 'function';
    if (handingOff || (!earlyCafe && (state !== 'failed' || typeof onFallback !== 'function'))) return;
    const alreadyRendered = state === 'completing';
    handingOff = true;
    retry.disabled = fallback.disabled = true;
    // Restore the app's own inert states before its callback changes them, and
    // allow its intended focus target. Keyboard guard remains until removal.
    observer.disconnect();
    restoreBackground();
    try {
      if (earlyCafe) {
        onEarlyCafe();
        phoneEntryReleased = !alreadyRendered;
      } else await onFallback();
      destroy();
      if (alreadyRendered) { resolveFinish?.(true); resolveFinish = null; }
    } catch (error) {
      console.error('Could not open city information', error);
      handingOff = false;
      retry.disabled = fallback.disabled = false;
      status.textContent = '정보를 열지 못했어요. 새로고침해 주세요.';
      observeBackground();
      focusRoot();
    }
  }

  retry.addEventListener('click', retryPage);
  fallback.addEventListener('click', openFallback);
  doc.addEventListener('focusin', onFocus, true);
  win.addEventListener('keydown', onKey, true);
  win.addEventListener('keyup', onKey, true);
  observeBackground();
  focusRoot();

  return {
    stage(text) {
      if (state !== 'loading') return;
      status.textContent = text;
      indeterminate(text);
    },
    progress(done, total) {
      if (state !== 'loading' || !Number.isInteger(done) || !Number.isInteger(total) || total <= 0 || done < 0 || done > total) return;
      root.dataset.mode = 'determinate';
      const label = `모델 ${done} / ${total}개 준비`;
      meter.setAttribute('aria-valuemin', '0');
      meter.setAttribute('aria-valuemax', String(total));
      meter.setAttribute('aria-valuenow', String(done));
      meter.setAttribute('aria-valuetext', label);
      bar.style.width = `${done / total * 100}%`;
      // The live region announces stages, not every rapidly completed model.
      count.textContent = label;
      count.hidden = false;
    },
    offerCafeEntry(openCafe) {
      if(state!=='loading'||typeof openCafe!=='function')return false;
      onEarlyCafe=openCafe;
      retry.hidden=true;
      fallback.textContent='카페 목록 먼저 보기';
      fallback.hidden=false;
      actions.hidden=false;
      return true;
    },
    releaseForPhoneEntry(view) {
      if(!['cafes','proposals'].includes(view)||state!=='loading'||handingOff)return false;
      phoneEntryReleased=true;
      destroy();
      return true;
    },
    fail(message, fallbackCallback) {
      if(state==='destroyed'){
        if(phoneEntryReleased&&typeof fallbackCallback==='function'){
          phoneEntryReleased=false;
          try { fallbackCallback({preservePhone:true}); }
          catch(error) { console.error('Could not open city information',error); }
        }
        return;
      }
      if(state==='failed')return;
      state = 'failed';
      clearTimers();
      if (resolveFinish) { resolveFinish(false); resolveFinish = null; }
      root.classList.remove('is-complete');
      root.dataset.state = 'failed';
      root.setAttribute('aria-busy', 'false');
      indeterminate('불러오기가 중단되었어요.');
      meter.hidden = true;
      errorTitle.hidden = false;
      status.setAttribute('role', 'alert');
      status.setAttribute('aria-live', 'assertive');
      status.textContent = message || '도시를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.';
      hint.textContent = '카페 정보는 바로 볼 수 있어요.';
      onFallback = fallbackCallback;
      retry.hidden = false;
      fallback.textContent = failureActionLabel;
      fallback.hidden = typeof fallbackCallback !== 'function';
      if (fallback.hidden) hint.textContent = '연결을 확인하고 새로고침해 주세요.';
      actions.hidden = false;
      // The already visible shortcuts are also valid in the failed state.
      if (!focusedPlazaShortcut() && (doc.activeElement !== fallback || fallback.hidden)) focusRoot();
    },
    complete() {
      if (state === 'failed' || state === 'destroyed') return Promise.resolve(false);
      if (finishPromise) return finishPromise;
      state = 'completing';
      clearTimers();
      root.setAttribute('aria-busy', 'false');
      finishPromise = new Promise(resolve => { resolveFinish = resolve; });
      const finish = () => {
        destroy({preservePlazaShortcut: true});
        resolveFinish?.(true);
        resolveFinish = null;
      };
      if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
      else {
        root.classList.add('is-complete');
        finishTimer = win.setTimeout(finish, 320);
      }
      return finishPromise;
    },
  };
}

export const loadingScreen = createLoadingScreen();
