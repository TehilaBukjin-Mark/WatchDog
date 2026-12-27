export const DEFAULT_AVATAR_ID = 'original';

export const AVATAR_IDS = Object.freeze([
    DEFAULT_AVATAR_ID,
    'blue',
    'scarf',
]);

export const isValidAvatarId = (id) =>
    typeof id === 'string' && AVATAR_IDS.includes(id);
