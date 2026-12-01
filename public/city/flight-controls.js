import {flightDirection} from './terrain-guard.js';
export const FLIGHT_KEYS=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','Space','ShiftLeft','ShiftRight','ControlLeft','ControlRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
// Constant world speed makes motion independent of altitude and frame cadence.
export const FLIGHT_SPEED=200;
export function isFlightInputTarget(target){
 return Boolean(target?.closest?.('input,textarea,select,button,a,[contenteditable]:not([contenteditable=false]),[role=textbox],#coffeePhone'));
}
export function acceptsFlightKey(e){
 if(e.metaKey||e.altKey||e.isComposing||isFlightInputTarget(e.target))return false;
 // Both elevation modifiers are accepted in either order so Shift + Ctrl cancel.
 // Other Ctrl chords retain their browser shortcut and never become flight input.
 if(e.ctrlKey&&!['ControlLeft','ControlRight','ShiftLeft','ShiftRight'].includes(e.code))return false;
 return FLIGHT_KEYS.has(e.code);
}
export function flightMotion(keys,forward){
 const has=(...codes)=>codes.some(c=>keys.has(c));let x=0,y=0,z=0;
 const add=(v,scale=1)=>{x+=v.x*scale;y+=v.y*scale;z+=v.z*scale;};
 if(has('KeyW','ArrowUp'))add(flightDirection(forward));
 if(has('KeyS','ArrowDown'))add(flightDirection(forward,true));
 const h=Math.hypot(forward.x,forward.z),right=h>1e-9?{x:-forward.z/h,y:0,z:forward.x/h}:{x:1,y:0,z:0};
 if(has('KeyD','ArrowRight'))add(right);if(has('KeyA','ArrowLeft'))add(right,-1);
 const down=has('ControlLeft','ControlRight','KeyQ'),up=has('ShiftLeft','ShiftRight','Space','KeyE');
 // Explicit elevation overrides gaze-based descent, so opposing keys cancel.
 if(down||up)y=Number(up)-Number(down);
 const length=Math.hypot(x,y,z);return length?{x:x/length,y:y/length,z:z/length}:{x:0,y:0,z:0};
}
