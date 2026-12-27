import originalDog from '../assets/watchdog/green_cap_dog_3.png';
import blueDog from '../assets/watchdog/blue_dog_1.png';
import scarfDog from '../assets/watchdog/scarf_dog_2.png';

export const DEFAULT_AVATAR_ID = 'original';

export const AVATARS = Object.freeze([
    { id: 'original', name: 'The Original', image: originalDog },
    { id: 'blue', name: 'The Blue Dog', image: blueDog },
    { id: 'scarf', name: 'The Explorer', image: scarfDog }
]);

export const getAvatar = (id) =>
    AVATARS.find((avatar) => avatar.id === id) || AVATARS[0];
