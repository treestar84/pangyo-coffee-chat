/** Pointer gesture state only: no DOM, renderer, world or participant state. */
export function createScenePointerInput({ tapSlop = 6, tapDuration = 650, minPinchDistance = 8 } = {}) {
  const pointers = new Map();
  let drag = null;
  let pinchDistance = null;
  const position = event => ({ x: event.clientX, y: event.clientY });
  const valid = event => event?.pointerId != null && Number.isFinite(event.clientX) && Number.isFinite(event.clientY);
  const distanceBetween = () => {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  // Every finger-count change starts from the remaining fingers' current positions.
  // A gesture that has used multiple fingers can never turn back into a tap.
  function rebase() {
    drag = null;
    pinchDistance = null;
    if (pointers.size === 1) {
      const [id, point] = pointers.entries().next().value;
      drag = { id, ...point, startX: point.x, startY: point.y, moved: true, time: 0 };
    } else if (pointers.size === 2) {
      const distance = distanceBetween();
      if (distance >= minPinchDistance) pinchDistance = distance;
    }
  }
  return {
    begin(event, now = 0) {
      if (!valid(event) || pointers.has(event.pointerId)) return false;
      if (event.pointerType !== 'touch' && Number.isFinite(event.button) && event.button !== 0) return false;
      const point = position(event);
      pointers.set(event.pointerId, point);
      if (pointers.size === 1) {
        drag = { id: event.pointerId, ...point, startX: point.x, startY: point.y, moved: false, time: now };
      } else rebase();
      return true;
    },
    move(event) {
      if (!valid(event) || !pointers.has(event.pointerId)) return null;
      pointers.set(event.pointerId, position(event));
      // Ignore extra fingers instead of accidentally swapping the active pinch pair.
      if (pointers.size > 2) return null;
      if (pointers.size === 2) {
        const distance = distanceBetween();
        const scale = pinchDistance !== null && distance >= minPinchDistance ? pinchDistance / distance : null;
        pinchDistance = distance >= minPinchDistance ? distance : null;
        return scale === null ? null : { kind: 'zoom', scale };
      }
      if (!drag || drag.id !== event.pointerId) return null;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > tapSlop) drag.moved = true;
      drag.x = event.clientX;
      drag.y = event.clientY;
      return drag.moved ? { kind: 'orbit', dx, dy } : null;
    },
    end(event, now = 0, cancelled = false) {
      if (!pointers.has(event.pointerId)) return false;
      const tap = !cancelled && valid(event) && pointers.size === 1 && drag?.id === event.pointerId &&
        !drag.moved && now >= drag.time && now - drag.time < tapDuration &&
        Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= tapSlop;
      pointers.delete(event.pointerId);
      rebase();
      return Boolean(tap);
    },
    reset() {
      const ids = [...pointers.keys()];
      pointers.clear();
      rebase();
      return ids;
    },
  };
}
