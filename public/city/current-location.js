/** One-shot, device-only location. No requests, listeners or storage at import time. */
const ORIGIN_E = 330487.915042654;
const ORIGIN_N = 4140413.2150188717;

/** WGS84 → UTM 52N → model metres. Series is limited to the zone's neighbourhood. */
export function projectLocation(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 0 || lat > 84 || lon < 120 || lon > 138) {
    throw new RangeError('Location is outside the supported projection region');
  }
  const a = 6378137, e2 = 0.0066943799901413165, k = 0.9996;
  const p = lat * Math.PI / 180, l = (lon - 129) * Math.PI / 180;
  const ep2 = e2 / (1 - e2), s = Math.sin(p), c = Math.cos(p), t = Math.tan(p);
  const N = a / Math.sqrt(1 - e2 * s * s), T = t * t, C = ep2 * c * c, A = c * l;
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p
    - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p)
    - 35 * e2 ** 3 / 3072 * Math.sin(6 * p));
  const easting = 500000 + k * N * (A + (1 - T + C) * A ** 3 / 6
    + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120);
  const northing = k * (M + N * t * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24
    + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720));
  return { x: easting - ORIGIN_E, z: -(northing - ORIGIN_N) };
}
export const projectToModel = projectLocation;

const TEXT = {
  idle: '현재 위치 · 이 기기에서만',
  unavailable: '지도를 준비하고 있어요. 잠시 후 다시 눌러 주세요.',
  pending: '위치 권한을 허용해 주세요. 한 번만 확인하며 서버에 보내지 않아요.',
  denied: '위치 권한이 꺼져 있어요. 브라우저 사이트 설정에서 허용한 뒤 다시 눌러 주세요.',
  timeout: '위치 확인 시간이 지났어요. 신호가 잘 잡히는 곳에서 다시 눌러 주세요.',
  error: '위치를 확인하지 못했어요. 기기의 위치 설정을 확인한 뒤 다시 눌러 주세요.',
  invalid: '정확한 최신 위치를 받지 못했어요. 위치 설정을 확인한 뒤 다시 눌러 주세요.',
  outside: '현재 위치가 판교 지도 범위 밖이에요. 판교에서 다시 확인해 주세요.',
  canceled: '위치 확인을 취소했어요. 다시 보려면 현재 위치를 눌러 주세요.',
};

/**
 * bind on construction, request only on button activation; callbacks receive transient fixes.
 * onPosition must synchronously validate model bounds, then show/focus or return rejection.
 * Browser requests cannot be physically canceled: cancel/hidden/pagehide invalidate callbacks.
 */
export function createCurrentLocation({
  button, status, clearButton, feedback, onPosition, onClear = () => {},
  navigator: nav = globalThis.navigator, document: doc = globalThis.document,
  window: win = globalThis.window, now = () => Date.now(),
  setTimeout: schedule = globalThis.setTimeout, clearTimeout: unschedule = globalThis.clearTimeout,
} = {}) {
  if (!button || !status || typeof onPosition !== 'function') throw new TypeError('Location controls and onPosition are required');
  let ready = false, pending = false, disposed = false, generation = 0, timer = null;
  let state = 'unavailable';
  function render(next, message = TEXT[next] || TEXT.idle) {
    state = next;
    status.textContent = message;
    status.dataset.state = next;
    const feedbackHidden = next === 'idle' || (next === 'unavailable' && message === TEXT.unavailable);
    if (feedback) feedback.hidden = feedbackHidden;
    if (clearButton) {
      const label = pending ? '위치 확인 취소' : next === 'shown' ? '현재 위치 지우기' : '위치 안내 닫기';
      clearButton.setAttribute('aria-label', label);
      clearButton.setAttribute('title', label);
      clearButton.hidden = feedbackHidden;
    }
    button.disabled = !ready || pending || disposed;
    button.setAttribute('aria-busy', String(pending));
  }
  function invalidate() {
    generation += 1;
    pending = false;
    if (timer !== null) unschedule(timer);
    timer = null;
  }
  function clearMarker() { onClear(); }
  function fail(kind, message) {
    invalidate();
    clearMarker();
    render(kind, message);
  }
  function request() {
    if (disposed || !ready || pending || doc?.hidden) return;
    invalidate();
    clearMarker();
    if (!nav?.geolocation?.getCurrentPosition) {
      render('unavailable', '이 브라우저에서는 위치를 사용할 수 없어요. HTTPS로 열거나 위치 지원 브라우저를 사용해 주세요.');
      return;
    }
    pending = true;
    const token = generation;
    const active = () => !disposed && ready && pending && token === generation && !doc?.hidden;
    render('pending');
    timer = schedule(() => { if (active()) fail('timeout'); }, 15000);
    try {
      nav.geolocation.getCurrentPosition(position => {
        if (!active()) return;
        const lat = position?.coords?.latitude, lon = position?.coords?.longitude;
        const accuracy = position?.coords?.accuracy, timestamp = position?.timestamp;
        const age = now() - timestamp;
        if (![lat, lon, accuracy, timestamp].every(Number.isFinite) || lat < -90 || lat > 90
          || lon < -180 || lon > 180 || accuracy < 0 || accuracy > 20000000 || timestamp <= 0
          || age > 30000 || age < -5000) { fail('invalid'); return; }
        let projected;
        try { projected = projectLocation(lat, lon); } catch { fail('outside'); return; }
        // Stop the watchdog before synchronously passing a validated fix to the map.
        invalidate();
        const completedToken = generation;
        let result;
        try {
          result = onPosition({ lat, lon, latitude: lat, longitude: lon, ...projected, accuracy, timestamp });
        } catch { fail('error'); return; }
        if (disposed || !ready || generation !== completedToken || doc?.hidden) return;
        if (result === false || result?.ok === false || result?.status === 'outside' || result?.status === 'unavailable') {
          fail(result?.status === 'outside' ? 'outside' : 'unavailable', result?.message || TEXT.outside);
          return;
        }
        const time = new Date(timestamp).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
        render('shown', `${time} 한 번 확인 · 오차 약 ${Math.max(1, Math.ceil(accuracy)).toLocaleString('ko-KR')}m`);
      }, error => {
        if (!active()) return;
        fail(error?.code === 1 ? 'denied' : error?.code === 3 ? 'timeout' : 'error');
      }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
    } catch { if (active()) fail('error'); }
  }
  function cancel() {
    if (disposed) return;
    invalidate();
    clearMarker();
    render(ready ? 'canceled' : 'unavailable');
  }
  function restoreDismissFocus() {
    if (!button.disabled) { button.focus?.({ preventScroll: true }); return; }
    // The feedback itself is hidden after dismissal. Its always-visible controls
    // container is a safe fallback when the map/location action is unavailable.
    const target = button.parentElement;
    if (!target?.focus) return;
    const previous = target.getAttribute('tabindex');
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    if (previous === null) target.removeAttribute('tabindex');
    else target.setAttribute('tabindex', previous);
  }
  function dismiss() {
    if (disposed) return;
    if (pending) cancel();
    else {
      invalidate();
      clearMarker();
      render('idle');
    }
    restoreDismissFocus();
  }
  function visibility() { if (doc?.hidden) cancel(); }
  function setReady(value, reason) {
    if (disposed) return;
    const next = Boolean(value);
    if (!next) { invalidate(); clearMarker(); }
    const wasReady = ready;
    ready = next;
    if (!next) render('unavailable', reason || TEXT.unavailable);
    else if (!wasReady) render('idle');
  }
  button.removeAttribute?.('aria-pressed');
  button.addEventListener('click', request);
  clearButton?.addEventListener('click', dismiss);
  doc?.addEventListener('visibilitychange', visibility);
  win?.addEventListener('pagehide', cancel);
  render('unavailable');
  return {
    setReady, setMapReady: setReady, cancel,
    getState: () => ({ state, pending, ready }),
    cleanup() {
      if (disposed) return;
      cancel();
      disposed = true;
      button.removeEventListener('click', request);
      clearButton?.removeEventListener('click', dismiss);
      doc?.removeEventListener('visibilitychange', visibility);
      win?.removeEventListener('pagehide', cancel);
      button.disabled = true;
    },
  };
}
