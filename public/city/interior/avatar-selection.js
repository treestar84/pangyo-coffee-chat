import { getAvatarPreset, AVATAR_OUTFIT_IDS } from './avatar-presets.js';

// Local settings are data, never markup or a renderer dependency. The wire
// representation remains either the original three fields or a preset ID with an optional allowlisted outfit.
export const DEFAULT_AVATAR = Object.freeze({ color: 'mint', hair: 'short', accessory: 'none' });
export const AVATAR_STORAGE_KEY = 'pangyo-room-avatar';
const colors = new Set(['mint', 'cream', 'coral', 'sky', 'violet', 'charcoal']);
const hair = new Set(['short', 'bob', 'curly']);
const accessories = new Set(['none', 'cap', 'beanie', 'headphones']);
export function normalizeLocalAvatar(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (Object.hasOwn(value, 'preset')) {
      if (getAvatarPreset(value.preset) && Object.keys(value).every(key => key === 'preset' || key === 'outfit') && (!Object.hasOwn(value, 'outfit') || AVATAR_OUTFIT_IDS.includes(value.outfit))) return { preset: value.preset, ...(value.outfit ? { outfit: value.outfit } : {}) };
    } else if (colors.has(value.color) && hair.has(value.hair) && accessories.has(value.accessory)) {
      return { color: value.color, hair: value.hair, accessory: value.accessory };
    }
  }
  return { ...DEFAULT_AVATAR };
}
export function readAvatarSetting(storage) {
  try { return normalizeLocalAvatar(JSON.parse(storage.getItem(AVATAR_STORAGE_KEY) || 'null')); }
  catch { return { ...DEFAULT_AVATAR }; }
}
export function saveAvatarSetting(storage, avatar) {
  try { storage.setItem(AVATAR_STORAGE_KEY, JSON.stringify(normalizeLocalAvatar(avatar))); return true; }
  catch { return false; }
}
