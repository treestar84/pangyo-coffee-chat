// Pure geometry/state helpers. Coordinates are render-only, never API payloads.
export function buildingLabel(b){return b ? `${b.name || '지도 건물 · 이름 미확인'} · ${b.id}` : '건물을 골라 주세요';}
export function tetherPath(anchor,paper,time=0,reduced=false){const bend=reduced?0:Math.sin(time/950)*8;return `M ${anchor.x} ${anchor.y} C ${anchor.x+bend} ${anchor.y-35}, ${paper.x-bend} ${paper.y+35}, ${paper.x} ${paper.y}`;}
export function eligibleMove(note,time){return !!note?.own && Number.isFinite(note.expiresAt) && note.expiresAt>time;}
export function filterBuildings(records,query){const q=query.trim().toLocaleLowerCase();return records.filter(b=>!q||`${b.name} ${b.id}`.toLocaleLowerCase().includes(q));}
export function movePayload(building,consent){if(!building?.id||!consent)throw Error('건물 선택과 동의가 필요해요.');return {buildingId:building.id,buildingShare:true,stopped:true};}
