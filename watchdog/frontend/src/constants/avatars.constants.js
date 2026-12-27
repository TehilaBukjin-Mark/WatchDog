import originalDog from '../assets/watchdog/green-cap-dog.webp';
import blueDog from '../assets/watchdog/blue_dog_1.webp';
import scarfDog from '../assets/watchdog/scarf_dog_2.webp';
import {
    DEFAULT_AVATAR_ID,
    AVATAR_IDS,
} from './avatar-ids.constants.js';

export { DEFAULT_AVATAR_ID, AVATAR_IDS };

const details = {
    original: { name: 'The Original', image: originalDog },
    blue: { name: 'The Blue Dog', image: blueDog },
    scarf: { name: 'The Explorer', image: scarfDog },
};

export const AVATARS = Object.freeze(
    AVATAR_IDS.map((id) =>
        Object.freeze({ id, ...details[id] })
    )
);

export const getAvatar = (id) =>
    AVATARS.find((avatar) => avatar.id === id) ||
    AVATARS.find((avatar) => avatar.id === DEFAULT_AVATAR_ID);
