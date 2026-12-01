export function noteAge(note,time){
 const total=Math.max(1,note.expiresAt-note.createdAt),progress=Math.max(0,Math.min(1,(time-note.createdAt)/total));
 return{progress,expired:time>=note.expiresAt,opacity:progress<.9?1-.16*progress:Math.max(.35,.856-(progress-.9)*5.06),fresh:time-note.createdAt<Math.min(total*.15,900000)};
}
export function visibleNotes(notes,time){return notes.filter(n=>n.expiresAt>time).sort((a,b)=>b.createdAt-a.createdAt||a.id.localeCompare(b.id))}
export function noteColors(progress,fresh){
 const mix=(a,b)=>Math.round(a+(b-a)*progress);
 const from=fresh?[209,242,200]:[255,234,143],to=[222,210,181];return `rgb(${from.map((n,i)=>mix(n,to[i])).join(',')})`;
}
export class RequestEpoch { constructor(){this.value=0} next(){return ++this.value} current(value){return value===this.value} invalidate(){this.value++} }
