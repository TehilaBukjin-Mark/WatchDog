export const DEFAULT_AVATAR_ID = 'original';

export const AVATAR_IDS = Object.freeze([
    DEFAULT_AVATAR_ID,
    'blue',
    'scarf',
    'corgi',
    'shepherd',
    'poodle',
]);

export const isValidAvatarId = (id) =>
    typeof id === 'string' && AVATAR_IDS.includes(id);
