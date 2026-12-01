import { CAFE_IDS } from '../plans/cafe-catalog.mjs';
import { fail, exactObject } from '../status/core.mjs';
import { SEATS, boundsForZone, entryForZone, seatsForZone } from '../../public/city/interior/world.js';
import { getRegion, isZoneInRegion, REGIONAL_SCOPE } from '../../public/city/interior/regions.js';
import { AVATAR_PRESET_IDS, AVATAR_OUTFIT_IDS } from '../../public/city/interior/avatar-presets.js';
export const CAPACITY = 200;
export const PRESENCE_TTL = 45000;
export const MESSAGE_TTL = 86400000;
export const RECEIPT_TTL = 2 * MESSAGE_TTL;
export const ACCOUNT_DAILY_MESSAGES = 200;
export const ACCOUNT_DAILY_JOINS = 120;
export const ROOM_DAILY_MESSAGES = 4000;
export const ROOM_DAILY_JOINS = 500;
export const ROOM_RECEIPT_CAP = 12000;
export const ROOM_MODERATION_PER_MINUTE = 120;
export const MESSAGE_LIMIT = 80;
export const ROOM_MESSAGE_CAP = 200;
export const POLL_AFTER = 2000;
export const MOVE_INTERVAL = 750;
export const COLORS = Object.freeze(['mint','cream','coral','sky','violet','charcoal']);
export const ACCESSORIES = Object.freeze(['none','cap','beanie','headphones']);
export const HAIR = Object.freeze(['short','bob','curly']);
export const ACTIONS = Object.freeze(['idle','sit','wave','jump','nod','clap','dance','coffee']);
export const REPORT_REASONS = Object.freeze(['privacy','harassment','spam','unsafe']);
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const ENTRY = Object.freeze({x:0,z:6.8,rotation:0,action:'idle'});
export const NOTICE = '같은 지점에 입장한 사람에게 별명, 가상 캐릭터와 대화가 공유됩니다. 실제 위치는 전송하지 않습니다. 대화는 24시간 또는 최근 200개 범위에서만 표시됩니다. 만료 데이터는 이후 입장·대화·변경 요청 때 순차 삭제되며, 내용 없는 재시도 기록은 최대 48시간 보관 후 같은 방식으로 정리됩니다. 신고는 내 화면에서 숨기고 기록하며, 사람의 검토나 긴급 대응을 약속하지 않습니다.';
export const REGIONAL_NOTICE = '선택한 지역 광장과 그 안의 카페에 입장한 모든 사람에게 별명, 가상 캐릭터, 가상 구역과 대화가 공유됩니다. 카페를 옮겨도 같은 지역 대화가 이어집니다. 실제 위치는 전송하지 않습니다. 기존 카페별 채널의 기록은 지역 광장에 합치거나 공개하지 않습니다. 대화는 24시간 또는 최근 200개 범위에서 표시됩니다. 만료 데이터는 이후 입장·대화·변경 요청 때 순차 삭제되며, 내용 없는 재시도 기록은 최대 48시간 보관 후 정리됩니다. 신고는 내 화면에서 숨기고 기록하며 사람의 검토나 긴급 대응을 약속하지 않습니다.';
export function uuid(value) {
  if(typeof value!=='string'||!UUID.test(value)) fail(400,'invalid_id','요청 식별자를 확인해 주세요.');
  return value;
}
export function cafe(value) {
  if(!CAFE_IDS.has(value)) fail(404,'cafe_not_found','등록된 카페 채널을 찾을 수 없습니다.');
  return value;
}
export function room(value) {
  return getRegion(value) ? value : cafe(value);
}
export function zone(regionId,value) {
  if(typeof value!=='string'||!isZoneInRegion(regionId,value)) fail(400,'invalid_zone','선택한 지역의 광장이나 카페만 이동할 수 있습니다.');
  return value;
}
export function zoneEpoch(value) {
  if(!Number.isSafeInteger(value)||value<0||value>2147483647) fail(400,'invalid_zone_epoch','가상 구역의 이동 순서를 확인해 주세요.');
  return value;
}
export function entryPose(roomId,zoneId='plaza',epoch=0) {
  return getRegion(roomId) ? {zoneId,zoneEpoch:epoch,...entryForZone(zoneId),rotation:0,action:'idle'} : {...ENTRY};
}
export function avatar(value) {
  // Only JSON-shaped data reaches storage: one fictional preset ID or the exact legacy options.
  // Preset appearance is resolved locally, never supplied as anatomy or personal attributes.
  if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype) fail(400,'invalid_avatar','캐릭터 옵션을 확인해 주세요.');
  const preset=Object.hasOwn(value,'preset'),keys=preset?['preset','outfit']:['color','accessory','hair'];
  exactObject(value,keys,preset?['preset']:keys);
  if(Reflect.ownKeys(value).some(key=>typeof key!=='string'||!keys.includes(key)||!Object.hasOwn(Object.getOwnPropertyDescriptor(value,key),'value'))) fail(400,'invalid_avatar','캐릭터 옵션을 확인해 주세요.');
  if(preset) {
    if(typeof value.preset!=='string'||!AVATAR_PRESET_IDS.includes(value.preset)) fail(400,'invalid_avatar','캐릭터 옵션을 확인해 주세요.');
    if(Object.hasOwn(value,'outfit')&&(typeof value.outfit!=='string'||!AVATAR_OUTFIT_IDS.includes(value.outfit))) fail(400,'invalid_avatar','의상 색상을 확인해 주세요.');
    return {preset:value.preset,...(Object.hasOwn(value,'outfit')?{outfit:value.outfit}:{})};
  }
  if(!COLORS.includes(value.color)||!ACCESSORIES.includes(value.accessory)||!HAIR.includes(value.hair)) fail(400,'invalid_avatar','캐릭터 옵션을 확인해 주세요.');
  return {color:value.color,accessory:value.accessory,hair:value.hair};
}
export function pose(value,roomId) {
  const regional=Boolean(getRegion(roomId)),keys=['x','z','rotation','action',...(regional?['zoneId','zoneEpoch']:[])];
  exactObject(value,keys,keys);
  const zoneData=regional?{zoneId:zone(roomId,value.zoneId),zoneEpoch:zoneEpoch(value.zoneEpoch)}:{};
  const bounds=regional?boundsForZone(zoneData.zoneId):{minX:-11,maxX:11,minZ:-8,maxZ:8};
  if(![value.x,value.z,value.rotation].every(x=>typeof x==='number'&&Number.isFinite(x))||value.x<bounds.minX||value.x>bounds.maxX||value.z<bounds.minZ||value.z>bounds.maxZ||Math.abs(value.rotation)>Math.PI||!ACTIONS.includes(value.action)) fail(400,'invalid_pose','가상 공간 안의 위치를 선택해 주세요.');
  if(value.action==='sit') {
    const seat=(regional?seatsForZone(zoneData.zoneId):SEATS).find(s=>Math.hypot(s.x-value.x,s.z-value.z)<=0.05);
    if(!seat) fail(400,'invalid_seat','이 구역의 빈 좌석을 선택해 주세요.');
    // A seat is a single canonical location, not a client-chosen offset. Keep the
    // coordinate wire format so existing leases and clients remain compatible.
    return {...zoneData,x:seat.x,z:seat.z,rotation:seat.rotation,action:'sit'};
  }
  return {...zoneData,x:value.x,z:value.z,rotation:value.rotation,action:value.action};
}
// Best-effort public-chat screening. This does not guarantee all private data or abuse is detected.
const PRIVATE_TEXT = [
  /(?:https?:\/\/|www\.|\b[a-z0-9][a-z0-9-]*\.(?:[a-z]{2,63})(?:\b|\/)|[\p{L}\p{N}._%+-]+\s*@\s*[\p{L}\p{N}.-]+)/iu,
  /(?:\+?\d[\d\s().-]{6,}\d)/u,
  /(?:\d{1,4}\s*(?:동|호|번지|층|번\s*출구)|(?:로|길)\s*\d{1,5}|\b\d{1,5}\s+[\p{L}\s]{1,30}\b(?:street|st|road|rd|avenue|ave|lane|ln|unit|apt)\b)/iu,
  /(?:[-+]?\d{1,3}\.\d{3,}\s*[,/ ]\s*[-+]?\d{1,3}\.\d{3,}|위도|경도|좌표|latitude|longitude)/iu,
  /(?:카톡|카카오톡|오픈\s*채팅|텔레그램|인스타|전화번호|연락처|\b(?:whatsapp|telegram|email|e-mail|text\s+me|call\s+me|snapchat|instagram)\b)/iu,
  /(?:죽여|죽일|살해|해칠|칼로\s*(?:찌|죽)|\b(?:kill\s+(?:you|him|her|them)|shoot\s+(?:you|him|her|them))\b)/iu,
];
/** A small display name, never an open-ended profile or contact field. Screening is best effort. */
export function nickname(input) {
  if(typeof input!=='string') fail(400,'invalid_nickname','별명은 2~20자로 입력해 주세요.');
  // Reject invisible/control characters before normalization or trimming can hide them.
  if(/[\p{C}\p{Zl}\p{Zp}]/u.test(input)) fail(400,'unsafe_nickname','별명에는 글자, 숫자, 공백, 밑줄과 하이픈만 사용할 수 있어요.');
  const value=input.normalize('NFKC').replace(/\p{Zs}+/gu,' ').trim();
  if([...value].length<2||[...value].length>20) fail(400,'invalid_nickname','별명은 2~20자로 입력해 주세요.');
  const screeningViews=[value,value.replace(/[_-]/g,' ')];
  if(!/^[\p{L}\p{M}\p{N} _-]+$/u.test(value)||!/[\p{L}\p{N}]/u.test(value)||/(?:\p{Nd}[ _-]*){7}\p{Nd}/u.test(value)||screeningViews.some(view=>PRIVATE_TEXT.some(pattern=>pattern.test(view))||/(?:연락|전화|번호|디엠|아이디|\b(?:dm|contact|signal)\b)/iu.test(view))) fail(400,'unsafe_nickname','연락처, 링크, 정확한 주소, 위치 좌표와 위협 문구는 별명으로 사용할 수 없어요.');
  return value;
}
export function text(input) {
  if(typeof input!=='string') fail(400,'invalid_text','대화를 입력해 주세요.');
  const value=input.normalize('NFC').trim();
  if(!value||[...value].length>280) fail(400,'invalid_text','대화는 1~280자로 입력해 주세요.');
  if(/[\p{Cc}\p{Cf}]/u.test(value)||PRIVATE_TEXT.some(p=>p.test(value.normalize('NFKC')))) fail(400,'unsafe_text','연락처, 링크, 정확한 주소, 위치 좌표와 위협 문구는 보낼 수 없습니다.');
  return value;
}
export function validate(body,action,roomId) {
  const regional=Boolean(getRegion(roomId));
  if(action==='join') {
    const keys=['requestId','share','avatar',...(regional?['scope']:[])];
    exactObject(body,[...keys,'nickname'],keys);
    if(body.share!==true) fail(400,'consent_required','캐릭터와 대화의 채널 공유에 동의해 주세요.');
    if(regional&&body.scope!==REGIONAL_SCOPE) fail(400,'consent_required','선택한 지역의 광장과 모든 카페에서 캐릭터와 대화가 공유됨에 동의해 주세요.');
    return {requestId:uuid(body.requestId),avatar:avatar(body.avatar),...(regional?{scope:REGIONAL_SCOPE}:{}),...(Object.hasOwn(body,'nickname')?{nickname:nickname(body.nickname)}:{})};
  }
  if(action==='presence') {
    exactObject(body,['sessionId','seq','pose','avatar','nickname'],['sessionId','seq','pose','avatar']);
    if(!Number.isSafeInteger(body.seq)||body.seq<1||body.seq>2147483647) fail(400,'invalid_sequence','이동 순서를 확인해 주세요.');
    return {sessionId:uuid(body.sessionId),seq:body.seq,pose:pose(body.pose,roomId),avatar:avatar(body.avatar),...(Object.hasOwn(body,'nickname')?{nickname:nickname(body.nickname)}:{})};
  }
  if(action==='transition') {
    exactObject(body,['sessionId','seq','zoneEpoch','zoneId'],['sessionId','seq','zoneEpoch','zoneId']);
    if(!regional) fail(404,'not_found','기존 카페 채널은 가상 구역 이동을 지원하지 않습니다.');
    if(!Number.isSafeInteger(body.seq)||body.seq<1||body.seq>2147483647) fail(400,'invalid_sequence','이동 순서를 확인해 주세요.');
    if(body.zoneEpoch===2147483647) fail(400,'invalid_zone_epoch','구역 이동 순서가 끝났습니다. 다시 입장해 주세요.');
    return {sessionId:uuid(body.sessionId),seq:body.seq,zoneEpoch:zoneEpoch(body.zoneEpoch),zoneId:zone(roomId,body.zoneId)};
  }
  if(action==='message') {
    exactObject(body,['sessionId','requestId','text'],['sessionId','requestId','text']);
    return {sessionId:uuid(body.sessionId),requestId:uuid(body.requestId),text:text(body.text)};
  }
  if(action==='delete_all') {
    exactObject(body,['sessionId']);
    return Object.hasOwn(body,'sessionId')?{sessionId:uuid(body.sessionId)}:{};
  }
  if(action==='report') {
    exactObject(body,['sessionId','reason'],['sessionId','reason']);
    if(!REPORT_REASONS.includes(body.reason)) fail(400,'invalid_reason','신고 사유를 확인해 주세요.');
    return {sessionId:uuid(body.sessionId),reason:body.reason};
  }
  exactObject(body,['sessionId'],['sessionId']);
  return {sessionId:uuid(body.sessionId)};
}
export function label(id) {
  const words=['라떼','모카','크림','민트','보리','구름','시나몬','코코아'];
  return `${words[parseInt(id.slice(0,2),16)%words.length]} ${id.slice(-4).toUpperCase()}`;
}
