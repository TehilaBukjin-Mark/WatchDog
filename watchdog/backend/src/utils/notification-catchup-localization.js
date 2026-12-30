function localizeCatchUpNotification({ type, title, message }) {
    let match;

    if (type === 'SubscriptionBilling') {
        if (title === 'Shared subscription payment reminder') {
            match = /^(.+) is scheduled to be billed today \((\d{2}\/\d{2}\/\d{4})\)\. Please transfer your share of (.+) to the subscription owner\.$/s.exec(message);

            if (match) return {
                title: 'תזכורת תשלום למנוי משותף',
                message: `המנוי ${match[1]} מיועד לחיוב היום (${match[2]}). יש להעביר את חלקך בתשלום, ${match[3]}, לבעל המנוי.`
            };
        }

        if (title === 'Upcoming subscription billing') {
            match = /^(.+) is scheduled to be billed today \((\d{2}\/\d{2}\/\d{4})\): total (.+), your share (.+)\.$/s.exec(message);

            if (match) return {
                title: 'חיוב מנוי קרוב',
                message: `המנוי ${match[1]} מיועד לחיוב היום (${match[2]}): סך הכול ${match[3]}, חלקך בתשלום ${match[4]}.`
            };

            match = /^(.+) is scheduled to be billed today \((\d{2}\/\d{2}\/\d{4})\): (.+)$/s.exec(message);

            if (match) return {
                title: 'חיוב מנוי קרוב',
                message: `המנוי ${match[1]} מיועד לחיוב היום (${match[2]}): ${match[3]}`
            };
        }
    }

    if (type === 'WarrantyExpiring') {
        match = /^Warranty expires (today|in ([2-9]|[12]\d) days): (.+)$/s.exec(title);

        if (!match) return null;

        const when = match[1];
        const name = match[3];
        const prefix = `The warranty for ${name} expires ${when} (`;

        if (!message.startsWith(prefix)) return null;

        const date = /^(\d{4}-\d{2}-\d{2})\)\.$/.exec(
            message.slice(prefix.length)
        );

        if (!date) return null;

        const translated = when === 'today'
            ? 'היום'
            : `בעוד ${match[2]} ימים`;

        return {
            title: `האחריות מסתיימת ${translated}: ${name}`,
            message: `האחריות עבור ${name} מסתיימת ${translated} (${date[1]}).`
        };
    }

    return null;
}

module.exports = { localizeCatchUpNotification };
