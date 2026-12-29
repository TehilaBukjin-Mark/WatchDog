
const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
const utc = value => {
    const d = new Date(value);
    return new Date(Date.UTC(
        d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()
    ));
};

export function calculateMockMonthlyBreakdown(
    sub, userId, referenceDate, exchangeRate
) {
    const today = utc(referenceDate);
    const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1);
    const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1);
    const charges = [];
    const offer = sub.offer || sub.lastCompletedOffer;
    const participants = sub.participants || [];
    const accepted = participants.filter(
        p => p.userId != null && p.invitationStatus === 'Accepted'
    );

    for (let time = start; time < end; time += 86400000) {
        if (sub.status === 'Canceled') break;

        const date = new Date(time);
        const offerEnd = offer?.endDate ? utc(offer.endDate) : null;
        const inOffer = offer &&
            date >= utc(offer.startDate || sub.originalBillingDate) &&
            (!offerEnd || date < offerEnd);

        if (inOffer && offer.type === 'freeTrial') continue;

        const introductory = inOffer && offer.type === 'introductoryPrice';
        const terms = introductory ? offer : sub;
        const frequency = terms.frequency || sub.frequency;
        const currency = terms.currency || sub.currency;

        const anchor = utc(
            offer?.type === 'freeTrial' && offerEnd
                ? offerEnd : sub.originalBillingDate
        );

        if (date < anchor) continue;

        const days = (date - anchor) / 86400000;
        const months =
            (date.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
            date.getUTCMonth() - anchor.getUTCMonth();

        const installments = frequency === 'yearly' && !introductory
            ? sub.installmentsCount || 1 : 1;

        const lastDay = new Date(Date.UTC(
            date.getUTCFullYear(), date.getUTCMonth() + 1, 0
        )).getUTCDate();

        const matchingDay = date.getUTCDate() ===
            Math.min(anchor.getUTCDate(), lastDay);

        const scheduled =
            frequency === 'daily' ||
            (frequency === 'weekly' && days % 7 === 0) ||
            (frequency === 'monthly' && matchingDay) ||
            (frequency === 'yearly' && matchingDay &&
                months % 12 < installments) ||
            (frequency === 'biennial' && matchingDay &&
                months % 24 === 0);

        if (!scheduled) continue;

        let amount = Number(terms.price ?? sub.price);

        if (participants.length) {
            if (!accepted.some(p => p.userId === userId)) continue;

            const cents = Math.round(amount * 100);
            const share = Math.floor(cents / accepted.length);
            const owner = accepted.find(p => p.isOwner) ||
                accepted.find(p => p.userId === sub.ownerUserId) ||
                accepted[0];

            amount = (share + (owner.userId === userId
                ? cents % accepted.length : 0)) / 100;
        }

        amount = round(amount / installments);
        const amountILS = round(
            amount * (currency === 'USD' ? exchangeRate : 1)
        );

        if (!(amountILS > 0)) continue;

        charges.push({
            date: date.toISOString().slice(0, 10),
            amount, currency, amountILS,
            throughToday: date <= today
        });
    }

    const paidThroughTodayILS = round(charges
        .filter(c => c.throughToday)
        .reduce((s, c) => s + c.amountILS, 0));

    const remainingThisMonthILS = round(charges
        .filter(c => !c.throughToday)
        .reduce((s, c) => s + c.amountILS, 0));

    return {
        charges,
        paidThroughTodayILS,
        remainingThisMonthILS,
        totalExpectedILS: round(
            paidThroughTodayILS + remainingThisMonthILS
        )
    };
}
