import originalDog from '../assets/watchdog/green-cap-dog.webp';
import blueDog from '../assets/watchdog/blue_dog_1.webp';
import scarfDog from '../assets/watchdog/scarf_dog_2.webp';
import corgiDog from '../assets/watchdog/corgi-pink-bow.webp';
import shepherdDog from '../assets/watchdog/german-shepherd.webp';
import poodleDog from '../assets/watchdog/poodle-dog.webp';
import {
    DEFAULT_AVATAR_ID,
    AVATAR_IDS,
} from './avatar-ids.constants.js';

export { DEFAULT_AVATAR_ID, AVATAR_IDS };

const details = {
    corgi: { name: 'The Corgi', image: corgiDog },
    shepherd: { name: 'The Guardian', image: shepherdDog },
    poodle: { name: 'The Scholar', image: poodleDog },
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
