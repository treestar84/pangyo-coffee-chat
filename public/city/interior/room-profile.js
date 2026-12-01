// A local, editable nickname. No account names, identity claims or contact data.
export const NICKNAME_STORAGE_KEY = 'pangyo-room-nickname';
const moods = ['월급루팡', '회의탈출', '출근거부', '야근하는', '칼퇴하는', '졸고있는', '춤추는', '커피수혈', '지각대장', '와이파이찾는', '말랑말랑', '비상착륙한'];
const things = ['감자대장', '식빵요정', '붕어빵박사', '양말탐정', '푸딩선장', '두부기사', '만두사장', '쿠키도둑', '젤리백작', '도토리수호자', '김밥마법사', '마시멜로'];
const PRIVATE_TEXT = [
  /(?:https?:\/\/|www\.|\b[a-z0-9][a-z0-9-]*\.(?:[a-z]{2,63})(?:\b|\/)|[\p{L}\p{N}._%+-]+\s*@\s*[\p{L}\p{N}.-]+)/iu,
  /(?:\+?\d[\d\s().-]{6,}\d)/u,
  /(?:\d{1,4}\s*(?:동|호|번지|층|번\s*출구)|(?:로|길)\s*\d{1,5}|\b\d{1,5}\s+[\p{L}\s]{1,30}\b(?:street|st|road|rd|avenue|ave|lane|ln|unit|apt)\b)/iu,
  /(?:[-+]?\d{1,3}\.\d{3,}\s*[,/ ]\s*[-+]?\d{1,3}\.\d{3,}|위도|경도|좌표|latitude|longitude)/iu,
  /(?:카톡|카카오톡|오픈\s*채팅|텔레그램|인스타|전화번호|연락처|\b(?:whatsapp|telegram|email|e-mail|text\s+me|call\s+me|snapchat|instagram)\b)/iu,
  /(?:죽여|죽일|살해|해칠|칼로\s*(?:찌|죽)|\b(?:kill\s+(?:you|him|her|them)|shoot\s+(?:you|him|her|them))\b)/iu,
];

export function normalizeNickname(value) {
  if (typeof value !== 'string' || /[\p{C}\p{Zl}\p{Zp}]/u.test(value)) return null;
  const name = value.normalize('NFKC').replace(/\p{Zs}+/gu, ' ').trim();
  if ([...name].length < 2 || [...name].length > 20 || !/^[\p{L}\p{N}\p{M} _-]+$/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) return null;
  const screened = name.replace(/[_-]/g, ' ');
  if (/(?:\p{Nd}[ _-]*){7}\p{Nd}/u.test(name) || PRIVATE_TEXT.some(pattern => pattern.test(name) || pattern.test(screened)) || /(?:연락|전화|번호|디엠|아이디|\b(?:dm|contact|signal)\b)/iu.test(screened)) return null;
  return name;
}
export function randomNickname(random = Math.random) {
  const pick = values => values[Math.min(values.length - 1, Math.max(0, Math.floor(random() * values.length)))];
  return pick(moods) + ' ' + pick(things);
}
export function saveNicknameSetting(storage, value) {
  const name = normalizeNickname(value);
  if (!name) return false;
  try { storage.setItem(NICKNAME_STORAGE_KEY, name); return true; } catch { return false; }
}
export function readNicknameSetting(storage, random = Math.random) {
  try { const saved = normalizeNickname(storage.getItem(NICKNAME_STORAGE_KEY)); if (saved) return saved; } catch { /* Keep this document usable without storage. */ }
  const name = randomNickname(random);
  saveNicknameSetting(storage, name);
  return name;
}
