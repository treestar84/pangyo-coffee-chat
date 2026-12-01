import { fail, exactObject } from '../status/core.mjs';
import { CAFE_IDS } from './cafe-catalog.mjs';
export const MAX_ACTIVE_PLANS = 5;
export function validatePlan(body, now) {
  const fields = ['cafeId','startsAt','minutes','share','stopped'];
  exactObject(body, fields, fields);
  if (body.share !== true) fail(400,'consent_required','이 카페와 일정 공개에 직접 동의해 주세요.');
  if (body.stopped !== true) fail(400,'stop_required','안전한 곳에 멈춘 뒤 공유해 주세요.');
  if (typeof body.cafeId !== 'string' || !CAFE_IDS.has(body.cafeId)) fail(400,'invalid_cafe','목록의 카페를 선택해 주세요.');
  if (![30,60,90].includes(body.minutes)) fail(400,'invalid_duration','30분, 60분, 90분 중 선택해 주세요.');
  const m = typeof body.startsAt === 'string' && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::00)?\+09:00$/.exec(body.startsAt);
  if (!m) fail(400,'invalid_time','한국 시간의 올바른 날짜와 시간을 입력해 주세요.');
  const [,y,mo,d,h,mi] = m.map(Number);
  const calendar = new Date(Date.UTC(y,mo-1,d,h,mi));
  if (calendar.getUTCFullYear() !== y || calendar.getUTCMonth() !== mo-1 || calendar.getUTCDate() !== d || h>23 || mi>59) fail(400,'invalid_time','실제 달력의 날짜와 시간을 선택해 주세요.');
  const startsAt = calendar.getTime() - 9*3600000;
  if (startsAt <= now || startsAt > now+366*86400000) fail(400,'invalid_time','현재 이후 366일 이내의 일정을 선택해 주세요.');
  return {cafeId:body.cafeId,startsAt,minutes:body.minutes,endsAt:startsAt+body.minutes*60000};
}
