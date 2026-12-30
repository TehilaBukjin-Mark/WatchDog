const { localizeCatchUpNotification } = require('./notification-catchup-localization');

// Notification records retain their canonical English text so switching
// languages never rewrites existing data or changes deduplication.
// Match only known system templates, keeping the captured user data intact.
function localizeNotification({ type, title, message }, language) {
    const original = { title, message };
    if (language !== 'he' || typeof title !== 'string' ||
        typeof message !== 'string') return original;

    const catchUp = localizeCatchUpNotification({ type, title, message });
    if (catchUp) return catchUp;

    let match;
    if (type === 'SubscriptionBilling' && title === 'Shared subscription payment reminder') {
        match = /^(.+) will be billed tomorrow \((\d{2}\/\d{2}\/\d{4})\)\. Please transfer your share of (.+) to the subscription owner\.$/s.exec(message);
        if (match) return {
            title: 'תזכורת תשלום למנוי משותף',
            message: `המנוי ${match[1]} יחויב מחר (${match[2]}). יש להעביר את חלקך בתשלום, ${match[3]}, לבעל המנוי.`,
        };
    }

    if (type === 'SubscriptionBilling' && title === 'Upcoming subscription billing') {
        match = /^(.+) will be billed tomorrow \((\d{2}\/\d{2}\/\d{4})\): total (.+), your share (.+)\.$/s.exec(message);
        if (match) return {
            title: 'חיוב מנוי קרוב',
            message: `המנוי ${match[1]} יחויב מחר (${match[2]}): סך הכול ${match[3]}, חלקך בתשלום ${match[4]}.`,
        };
        match = /^(.+) will be billed tomorrow \((\d{2}\/\d{2}\/\d{4})\): (.+)$/s.exec(message);
        if (match) return {
            title: 'חיוב מנוי קרוב',
            message: `המנוי ${match[1]} יחויב מחר (${match[2]}): ${match[3]}`,
        };
    }

    if (type === 'OfferEnding' && title.startsWith('Offer ends tomorrow: ')) {
        const name = title.slice('Offer ends tomorrow: '.length);
        const prefix = `The offer for ${name} ends tomorrow (`;
        if (message.startsWith(prefix)) {
            match = /^(\d{4}-\d{2}-\d{2})\)\. The subscription will then be billed at the regular rate \((.+)\)\.$/s.exec(message.slice(prefix.length));
            if (match) return {
                title: `המבצע מסתיים מחר: ${name}`,
                message: `המבצע עבור ${name} מסתיים מחר (${match[1]}). לאחר מכן המנוי יחויב במחיר הרגיל (${match[2]}).`,
            };
        }
    }

    if (type === 'WarrantyExpiring') {
        for (const [when, translated] of [['tomorrow', 'מחר'], ['in 30 days', 'בעוד 30 ימים']]) {
            const titlePrefix = `Warranty expires ${when}: `;
            if (!title.startsWith(titlePrefix)) continue;
            const name = title.slice(titlePrefix.length);
            const prefix = `The warranty for ${name} expires ${when} (`;
            if (!message.startsWith(prefix)) continue;
            match = /^(\d{4}-\d{2}-\d{2})\)\.$/.exec(message.slice(prefix.length));
            if (match) return {
                title: `האחריות מסתיימת ${translated}: ${name}`,
                message: `האחריות עבור ${name} מסתיימת ${translated} (${match[1]}).`,
            };
        }
    }

    if (type === 'SharedInvite' && title === 'Shared subscription invitation') {
        match = /^You have been invited to join the shared subscription (.+) \(total (.+), split equally among participants\)\.$/s.exec(message);
        if (match) return {
            title: 'הזמנה למנוי משותף',
            message: `קיבלת הזמנה להצטרף למנוי המשותף ${match[1]} (סה"כ ${match[2]}, מתחלק שווה בשווה בין המשתתפים).`,
        };

        match = /^You have been invited to join the shared subscription (.+)\.$/s.exec(message);
        if (match) return {
            title: 'הזמנה למנוי משותף',
            message: `קיבלת הזמנה להצטרף למנוי המשותף ${match[1]}.`,
        };
    }

    if (type === 'SharedUpdate') {
        const templates = [
            ['Invitation accepted', 'הזמנה אושרה', /^(.+?) has accepted your invitation to (.+)\.$/s, (person, name) => `${person} אישר/ה את ההזמנה שלך למנוי ${name}.`],
            ['Invitation declined', 'הזמנה נדחתה', /^(.+?) has declined your invitation to (.+)\.$/s, (person, name) => `${person} דחה/תה את ההזמנה שלך למנוי ${name}.`],
            ['Removed from shared subscription', 'הסרה ממנוי משותף', /^You have been removed from the shared subscription (.+)\.$/s, (name) => `הוסרת מהמנוי המשותף ${name}.`],
            ['Participant left subscription', 'משתתף עזב מנוי', /^(.+?) has left the shared subscription (.+)\. Your share has been recalculated\.$/s, (person, name) => `${person} עזב/ה את המנוי המשותף ${name}. חלקך בתשלום חושב מחדש.`],
            ['Payment status updated', 'סטטוס תשלום עודכן', /^(.+?) marked their share as paid for (.+)\.$/s, (person, name) => `${person} סימן/ה את חלקו/ה בתשלום עבור ${name} כשולם.`],
            ['Payment status updated', 'סטטוס תשלום עודכן', /^(.+?) marked their share as unpaid for (.+)\.$/s, (person, name) => `${person} סימן/ה את חלקו/ה בתשלום עבור ${name} כלא שולם.`],
            ['Shared subscription updated', 'מנוי משותף עודכן', /^The details of the shared subscription (.+) have been updated\.$/s, (name) => `פרטי המנוי המשותף ${name} עודכנו.`],
            ['Shared subscription canceled', 'מנוי משותף בוטל', /^The shared subscription (.+) has been canceled by its owner\.$/s, (name) => `המנוי המשותף ${name} בוטל על ידי בעל המנוי.`],
        ];
        for (const [englishTitle, translatedTitle, pattern, format] of templates) {
            if (title !== englishTitle) continue;
            match = pattern.exec(message);
            if (match) return { title: translatedTitle, message: format(...match.slice(1)) };
        }
    }
    // Unknown or legacy free-text notices must not be guessed at or corrupted.
    return original;
}

module.exports = { localizeNotification };
