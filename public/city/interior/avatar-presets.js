/** Original character choices shared by UI, renderer and server validation.
 * This module deliberately has no DOM, rendering, network or Node dependencies.
 * Preset wire shape is { preset: id, outfit?: allowlistedColorId }.
 * Omitting outfit preserves the character's original authored colors.
 */
export const AVATAR_PRESETS = Object.freeze([
  { id: 'bold-city', name: '시티 볼드', subtitle: '대머리 · 블랙 봄버 · 하이톱', color: '#26384a', accent: '#e6b964', skin: '#805039', hairColor: '#2d2623' },
  { id: 'twin-beat', name: '트윈 비트', subtitle: '양갈래 · 오버사이즈 재킷 · 헤드폰', color: '#914c88', accent: '#75d7ca', skin: '#edbf9e', hairColor: '#372a50' },
  { id: 'school-day', name: '스쿨 데이', subtitle: '단정한 교복 · 카디건 · 책가방', color: '#e5cda0', accent: '#8f354c', skin: '#eac2a6', hairColor: '#453631' },
  { id: 'power-fit', name: '파워 핏', subtitle: '넓은 어깨 · 민소매 · 운동화', color: '#247875', accent: '#f3ae54', skin: '#b67a56', hairColor: '#302a28' },
  { id: 'tech-worker', name: '테크 워커', subtitle: '안경 · 후드 집업 · 노트북 가방', color: '#4e6984', accent: '#93d3c8', skin: '#dba985', hairColor: '#302d32' },
  { id: 'campus-professor', name: '캠퍼스 교수', subtitle: '올림머리 · 롱 재킷 · 스카프', color: '#a56548', accent: '#48796e', skin: '#c38f70', hairColor: '#69615b' },
  { id: 'classic-gentleman', name: '클래식 젠틀', subtitle: '중년 안경 · 더블 재킷 · 포켓 스퀘어', color: '#34424a', accent: '#bd9761', skin: '#d8ab8a', hairColor: '#655c54' },
].map(preset => Object.freeze({ ...preset, thumbnail: `/city/interior/portraits/${preset.id}.svg` })));
export const AVATAR_PRESET_IDS = Object.freeze(AVATAR_PRESETS.map(preset => preset.id));
const presetsById = new Map(AVATAR_PRESETS.map(preset => [preset.id, preset]));
export function getAvatarPreset(id) { return typeof id === 'string' ? presetsById.get(id) || null : null; }

// These are primary garment colors only. Skin, hair, accent colors and props
// stay authored per character; a client must never send an arbitrary hex value.
export const AVATAR_OUTFIT_COLORS = Object.freeze([
  { id: 'sage', label: '세이지', hex: '#788c79' },
  { id: 'oat', label: '오트', hex: '#c9b892' },
  { id: 'clay', label: '클레이', hex: '#b47b68' },
  { id: 'navy', label: '네이비', hex: '#3e526c' },
  { id: 'plum', label: '플럼', hex: '#7b5a73' },
  { id: 'charcoal', label: '차콜', hex: '#50595d' },
].map(color => Object.freeze(color)));
export const AVATAR_OUTFIT_IDS = Object.freeze(AVATAR_OUTFIT_COLORS.map(color => color.id));
const outfitColorsById = new Map(AVATAR_OUTFIT_COLORS.map(color => [color.id, color]));
export function getAvatarOutfitColor(id) { return typeof id === 'string' ? outfitColorsById.get(id) || null : null; }
