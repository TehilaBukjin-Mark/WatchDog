import en from './locales/en.json' with { type: 'json' };

// Match only known UI/API messages. Unknown server content is not rewritten.
const exact = new Map();
const templates = [];
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

for (const [key, message] of Object.entries(en.messages)) {
    const parts = message.split(/({{\w+}})/g);
    const names = [];
    const pattern = parts.map((part) => {
        const match = part.match(/^{{(\w+)}}$/);
        if (!match) return escapeRegex(part);
        names.push(match[1]);
        return '(.+?)';
    }).join('');
    if (names.length) templates.push({ key, names, regex: new RegExp('^' + pattern + '$') });
    else exact.set(message, key);
}

export function localizeMessage(message, t) {
    if (typeof message !== 'string' || !message || typeof t !== 'function') return message;
    const key = exact.get(message);
    if (key) return t('messages.' + key, { defaultValue: message });
    // File validation combines several independent messages with a bullet.
    if (message.includes(' • ')) {
        return message.split(' • ').map((part) => localizeMessage(part, t)).join(' • ');
    }
    for (const item of templates) {
        const match = item.regex.exec(message);
        if (match) {
            const params = Object.fromEntries(item.names.map((name, i) => [name, match[i + 1]]));
            return t('messages.' + item.key, { ...params, defaultValue: message });
        }
    }
    return message;
}
