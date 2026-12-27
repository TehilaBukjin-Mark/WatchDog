import { useContext } from 'react';
import { AuthContext } from '../context/AuthContext.jsx';
import { getAvatar } from '../constants/avatars.constants.js';

export default function useAvatarImage() {
    const auth = useContext(AuthContext);
    return getAvatar(auth?.user?.avatarId).image;
}