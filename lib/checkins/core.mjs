import { fail, exactObject } from '../status/core.mjs';
import { CAFE_IDS } from '../plans/cafe-catalog.mjs';
export const CHECKIN_TTL = 2 * 60 * 60 * 1000;
export const RECEIPT_TTL = 86400000;
export const BLOCK_TTL = 30 * 86400000;
export const PROFILE_TTL = 180 * 86400000;
export const REQUEST_WINDOW = 120000;
export const FUTURE_TOLERANCE = 30000;
export const CHECKIN_CONSENT = 'cafe-nickname-keywords:site-authenticated:2h:v1';
export const PROPOSAL_CONSENT = 'private-coffee-proposal:v1';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const KEYWORD_OPTIONS = Object.freeze([
  ['development','개발'],['design','디자인'],['startup','창업'],['product','기획'],['marketing','마케팅'],['career','커리어'],
  ['books','책'],['coffee','커피'],['games','게임'],['music','음악'],['exercise','운동'],['local','동네 이야기'],
].map(([id,label])=>Object.freeze({id,label})));
const KEYWORDS = new Set(KEYWORD_OPTIONS.map(x=>x.id));
const PRIVATE_TEXT = [
  /(?:https?:\/\/|www\.|\b[a-z0-9][a-z0-9-]*\.[a-z]{2,63}(?:\b|\/)|[\p{L}\p{N}._%+-]+\s*@\s*[\p{L}\p{N}.-]+)/iu,
  /(?:\+?\p{Nd}[\p{Nd}\s()._-]{6,}\p{Nd})/u,
  /(?:\d{1,4}\s*(?:동|호|번지|층|번\s*출구)|(?:로|길)\s*\d{1,5}|\b\d{1,5}\s+[\p{L}\s]{1,30}\b(?:street|st|road|rd|avenue|ave|lane|ln|unit|apt)\b)/iu,
  /(?:[-+]?\d{1,3}\.\d{3,}\s*[,/ ]\s*[-+]?\d{1,3}\.\d{3,}|위도|경도|좌표|latitude|longitude)/iu,
  /(?:연락|전화|번호|카톡|카카오톡|오픈\s*채팅|텔레그램|인스타|전화번호|연락처|디엠|아이디|\b(?:dm|contact|signal|whatsapp|telegram|email|e-mail|text\s+me|call\s+me|snapchat|instagram)\b)/iu,
  /(?:죽여|죽일|살해|해칠|칼로\s*(?:찌|죽)|\b(?:kill\s+(?:you|him|her|them)|shoot\s+(?:you|him|her|them))\b)/iu,
];
// Best-effort contact/privacy screening, not a guarantee of safety or anonymity.
export function nickname(input) {
  if(typeof input!=='string'||/[\p{C}\p{Zl}\p{Zp}]/u.test(input)) fail(400,'invalid_nickname','별명은 2~20자의 글자·숫자·공백·밑줄·하이픈으로 입력해 주세요.');
  const value=input.normalize('NFKC').replace(/\p{Zs}+/gu,' ').trim();
  if([...value].length<2||[...value].length>20||!/^[\p{L}\p{M}\p{N} _-]+$/u.test(value)||!/[\p{L}\p{N}]/u.test(value)) fail(400,'invalid_nickname','별명은 2~20자의 글자·숫자·공백·밑줄·하이픈으로 입력해 주세요.');
  if([value,value.replace(/[_-]/g,' ')].some(v=>PRIVATE_TEXT.some(p=>p.test(v)))) fail(400,'unsafe_nickname','연락처, 링크, 정확한 주소, 좌표와 위협 문구는 별명으로 사용할 수 없어요.');
  return value;
}
export function proposalText(input) {
  if(typeof input!=='string'||/[\p{C}\p{Zl}\p{Zp}]/u.test(input)) fail(400,'invalid_text','제안은 줄바꿈 없이 1~140자로 입력해 주세요.');
  const value=input.normalize('NFKC').trim();
  if(!value||[...value].length>140) fail(400,'invalid_text','제안은 1~140자로 입력해 주세요.');
  if(/[<>]/u.test(value)||PRIVATE_TEXT.some(p=>p.test(value))) fail(400,'unsafe_text','연락처, 링크, 정확한 주소, 좌표, HTML과 위협 문구는 보낼 수 없어요.');
  return value;
}
export function keywords(value) {
  if(!Array.isArray(value)||value.length>5||value.some(x=>typeof x!=='string'||!KEYWORDS.has(x))||new Set(value).size!==value.length) fail(400,'invalid_keywords','소개 키워드는 목록에서 서로 다른 항목을 최대 5개 선택해 주세요.');
  return [...value].sort();
}
function requestKey(body) {
  if(typeof body.requestId!=='string'||!UUID.test(body.requestId)||!Number.isSafeInteger(body.requestedAt)||body.requestedAt<0) fail(400,'invalid_request','요청 식별자와 시간을 확인해 주세요.');
  return {requestId:body.requestId,requestedAt:body.requestedAt};
}
export function validateDeleteProfile(body) {
  exactObject(body,['requestId','requestedAt'],['requestId','requestedAt']);
  return requestKey(body);
}
export function validateCreate(body,kind) {
  if(kind==='profile') {
    exactObject(body,['keywords','requestId','requestedAt'],['keywords','requestId','requestedAt']);
    return {...requestKey(body),keywords:keywords(body.keywords)};
  }
  const keys=kind==='checkin'?['cafeId','nickname','requestId','requestedAt','consent']:['checkinId','nickname','text','requestId','requestedAt','consent'];
  exactObject(body,kind==='checkin'?[...keys,'expectedOwnCheckinId','expectedProfileRevision']:keys,keys);
  if(kind==='checkin'&&Object.hasOwn(body,'expectedOwnCheckinId')&&body.expectedOwnCheckinId!==null&&
    (typeof body.expectedOwnCheckinId!=='string'||!UUID.test(body.expectedOwnCheckinId)))fail(400,'invalid_id','현재 체크인을 다시 확인해 주세요.');
  if(kind==='checkin'&&Object.hasOwn(body,'expectedProfileRevision')&&body.expectedProfileRevision!==null&&
    (!Number.isSafeInteger(body.expectedProfileRevision)||body.expectedProfileRevision<0))fail(400,'invalid_profile_revision','소개 설정을 다시 확인해 주세요.');
  if(body.consent!==(kind==='checkin'?CHECKIN_CONSENT:PROPOSAL_CONSENT)) fail(400,'consent_required',kind==='checkin'?'카페·별명·저장된 소개 키워드를 로그인한 사이트 이용자에게 최대 2시간 공유하는 데 직접 동의해 주세요.':'별명과 제안 내용이 상대방에게 전달되는 데 직접 동의해 주세요.');
  if(kind==='checkin'&&!CAFE_IDS.has(body.cafeId)) fail(400,'invalid_cafe','지도에 등록된 실제 카페를 선택해 주세요.');
  if(kind==='proposal'&&(typeof body.checkinId!=='string'||!UUID.test(body.checkinId))) fail(400,'invalid_id','받는 사람의 체크인 정보를 확인해 주세요.');
  return {...requestKey(body),nickname:nickname(body.nickname),consent:body.consent,...(kind==='checkin'?{cafeId:body.cafeId,...(Object.hasOwn(body,'expectedOwnCheckinId')?{expectedOwnCheckinId:body.expectedOwnCheckinId}:{}),...(Object.hasOwn(body,'expectedProfileRevision')?{expectedProfileRevision:body.expectedProfileRevision}:{})}:{checkinId:body.checkinId,text:proposalText(body.text)})};
}
export const fresh = (body,now)=>body.requestedAt>=now-REQUEST_WINDOW&&body.requestedAt<=now+FUTURE_TOLERANCE;
export async function fingerprint(body) {
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)));
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
