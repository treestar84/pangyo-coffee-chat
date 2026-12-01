import { getBuilding } from './building-catalog.mjs';
/** Shared browser/server vocabulary. No user identifiers belong in this module. */
export const AREA_IDS = Object.freeze(['station', 'avenue', 'hwarang', 'museum', 'west_park', 'naksaeng']);
export const STATUS_IDS = Object.freeze(['walk', 'rest', 'coffee', 'explore']);
export const REACTIONS = Object.freeze(['wave', 'leaf', 'coffee']);
export const REPORT_REASONS = Object.freeze(['privacy', 'harassment', 'spam', 'unsafe']);
export const TTL_HOURS = Object.freeze([24]);
export const MAX_NOTE_CHARACTERS = 80;
export const MAX_BODY_BYTES = 2048;
export const MAX_ACTIVE_NOTES = 5;
export const FILTER_NOTICE = '연락처·정확한 주소·이동 동행 요청은 올리지 마세요. 자동 필터는 완벽하지 않습니다. 신고는 내 화면에서 숨기며, 사람이 검토하거나 긴급 대응하는 서비스가 아닙니다.';
export const RETENTION_NOTICE = '새 게시물은 작성 후 24시간 뒤 보이지 않습니다. 기존 게시물은 원래 만료 시간을 유지합니다. 만료된 게시물과 반응·신고는 로그인한 사용자의 다음 정상 요청 때 정리합니다. 차단은 24시간 뒤 해제됩니다.';

export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
export function fail(status, code, message) { throw new ApiError(status, code, message); }
export function exactObject(value, allowed, required = []) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'invalid_body', 'JSON 객체가 필요합니다.');
  if (Object.keys(value).some(key => !allowed.includes(key))) fail(400, 'unknown_field', '허용되지 않은 정보가 포함되어 있습니다. 위치 좌표나 개인정보는 보내지 마세요.');
  if (required.some(key => !Object.prototype.hasOwnProperty.call(value, key))) fail(400, 'missing_field', '필수 항목을 확인해 주세요.');
  return value;
}

// Conservative best-effort screening, not a promise that all private data is detected.
const UNSAFE_TEXT = [
  /(?:https?:\/\/|www\.|\b[a-z0-9][a-z0-9-]*\.(?:[a-z]{2,63})(?:\b|\/)|[\p{L}\p{N}._%+-]+\s*@\s*[\p{L}\p{N}.-]+)/iu,
  /(?:\+?\d[\d\s().-]{6,}\d)/u,
  /(?:\d{1,4}\s*(?:동|호|번지|층|번\s*출구)|(?:로|길)\s*\d{1,5}|\b\d{1,5}\s+[\p{L}\s]{1,30}\b(?:street|st|road|rd|avenue|ave|lane|ln|unit|apt)\b|\b(?:unit|apt|apartment|suite|room)\s*#?\s*\d+)/iu,
  /(?:[-+]?\d{1,3}\.\d{3,}\s*[,/ ]\s*[-+]?\d{1,3}\.\d{3,}|위도|경도|좌표|latitude|longitude)/iu,
  /(?:연락|전화|번호|카톡|카카오톡|오픈\s*채팅|텔레그램|인스타|디엠|메[시세]지|쪽지|아이디|\b(?:dm|contact|whatsapp|telegram|signal|email|e-mail|text\s+me|call\s+me|message\s+me|snapchat|instagram)\b)/iu,
  /(?:죽여|죽일|살해|해칠|칼로\s*(?:찌|죽)|\b(?:kill\s+(?:you|him|her|them)|shoot\s+(?:you|him|her|them))\b)/iu,
  /(?:카풀|동승|합승|픽업|태워|운전|드라이브|차량|라이드|차로\s*(?:가|와|오|이동)|\b(?:carpool|car\s*pool|pickup|pick\s*up|drive|driving|ride|rideshare|lift)\b)/iu,
];
export function validateNoteText(input = '') {
  if (typeof input !== 'string') fail(400, 'invalid_note', '메모는 글자로 입력해 주세요.');
  const note = input.normalize('NFC').trim();
  if ([...note].length > MAX_NOTE_CHARACTERS) fail(400, 'note_too_long', '메모는 80자까지 쓸 수 있습니다.');
  const screeningText = note.normalize('NFKC');
  if (/[\p{Cc}\p{Cf}]/u.test(note) || UNSAFE_TEXT.some(pattern => pattern.test(screeningText))) {
    fail(400, 'unsafe_note', '연락처, 링크, 정확한 주소, 좌표, 연락·차량 동행 요청이나 위협 문구는 쓸 수 없습니다.');
  }
  return note;
}
export function validateNewNote(body) {
  exactObject(body, ['areaId', 'status', 'note', 'ttlHours', 'share', 'stopped', 'buildingId', 'buildingShare', 'visibility'], ['areaId', 'status', 'ttlHours', 'share', 'stopped', 'visibility']);
  if (body.visibility !== 'site') fail(400, 'visibility_required', '이 사이트의 접근 권한이 있는 사용자에게 공유하는 데 동의해 주세요.');
  if (body.share !== true) fail(400, 'consent_required', '익명 공유에 직접 동의해 주세요.');
  if (body.stopped !== true) fail(400, 'stop_required', '안전한 곳에 멈춘 뒤 올려 주세요.');
  if (!TTL_HOURS.includes(body.ttlHours)) fail(400, 'invalid_ttl', '새 메모는 24시간으로만 남길 수 있어요. 새로고침한 뒤 다시 시도해 주세요.');
  if (!AREA_IDS.includes(body.areaId) || !STATUS_IDS.includes(body.status)) fail(400, 'invalid_choice', '장소와 상태를 확인해 주세요.');
  const buildingId = Object.hasOwn(body, 'buildingId') ? validateBuildingConsent(body) : null;
  if (!buildingId && Object.hasOwn(body, 'buildingShare')) fail(400, 'invalid_building', '공유할 건물을 선택해 주세요.');
  return { areaId: body.areaId, buildingId, status: body.status, note: validateNoteText(body.note), ttlHours: body.ttlHours };
}
export function validateReaction(body) {
  exactObject(body, ['reaction'], ['reaction']);
  if (body.reaction !== null && !REACTIONS.includes(body.reaction)) fail(400, 'invalid_reaction', '지원하지 않는 반응입니다.');
  return body.reaction;
}
export function validateReport(body) {
  exactObject(body, ['reason'], ['reason']);
  if (!REPORT_REASONS.includes(body.reason)) fail(400, 'invalid_reason', '신고 사유를 선택해 주세요.');
  return body.reason;
}

function validateBuildingConsent(body) {
  if (!getBuilding(body.buildingId)) fail(400, 'invalid_building', '지도에서 확인된 건물을 선택해 주세요.');
  if (body.buildingShare !== true) fail(400, 'building_consent_required', '선택한 건물에 메모를 공개하는 데 직접 동의해 주세요.');
  return body.buildingId;
}
export function validateMove(body) {
  exactObject(body, ['buildingId', 'buildingShare', 'stopped'], ['buildingId', 'buildingShare', 'stopped']);
  if (body.stopped !== true) fail(400, 'stop_required', '안전한 곳에 멈춘 뒤 옮겨 주세요.');
  return validateBuildingConsent(body);
}
