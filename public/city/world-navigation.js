// Only fixed public viewpoints may survive a document switch. Never persist GPS,
// free-camera coordinates, selected cafes, draft text or participant information.
export const PUBLIC_VIEWS=Object.freeze(['overview','sanun','station','hyundai','avenue','alpharium']);
const KEY='pangyo-public-map-view';
export function rememberPublicView(id,storage){try{storage??=globalThis.sessionStorage;storage.setItem(KEY,PUBLIC_VIEWS.includes(id)?id:'overview');}catch{}}
export function readPublicView(storage){try{storage??=globalThis.sessionStorage;const id=storage.getItem(KEY);return PUBLIC_VIEWS.includes(id)?id:'overview';}catch{return 'overview';}}
