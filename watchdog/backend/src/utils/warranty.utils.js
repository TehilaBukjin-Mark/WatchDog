const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

function toUtcDate(value) {
    const date = new Date(value);

    if (value == null || Number.isNaN(date.getTime())) {
        throw new TypeError('Invalid date');
    }

    date.setUTCHours(0, 0, 0, 0);

    return date;
}

function calculateWarrantyEndDate(purchaseDate, durationValue, durationUnit) {
    if (!Number.isSafeInteger(durationValue) || durationValue <= 0) {
        throw new TypeError('Warranty duration must be a positive integer');
    }

    if (!['months', 'years'].includes(durationUnit)) {
        throw new TypeError('Unsupported warranty duration unit');
    }

    const endDate = toUtcDate(purchaseDate);
    const originalDay = endDate.getUTCDate();

    const monthsToAdd =
        durationUnit === 'years' ? durationValue * 12 : durationValue;

    endDate.setUTCDate(1);
    endDate.setUTCMonth(endDate.getUTCMonth() + monthsToAdd);

    if (Number.isNaN(endDate.getTime())) {
        throw new RangeError('Warranty end date is out of range');
    }

    const lastDayOfMonth = new Date(endDate);

    lastDayOfMonth.setUTCMonth(
        lastDayOfMonth.getUTCMonth() + 1,
        0
    );

    endDate.setUTCDate(
        Math.min(originalDay, lastDayOfMonth.getUTCDate())
    );

    if (Number.isNaN(endDate.getTime())) {
        throw new RangeError('Warranty end date is out of range');
    }

    return endDate;
}

function calculateDaysUntilExpiration(warrantyEndDate, referenceDate) {
    const endDate = toUtcDate(warrantyEndDate);
    const currentDate = toUtcDate(referenceDate);

    return (
        (endDate.getTime() - currentDate.getTime()) /
        MILLISECONDS_PER_DAY
    );
}

function isWarrantyExpired(warrantyEndDate, referenceDate) {
    return calculateDaysUntilExpiration(
        warrantyEndDate,
        referenceDate
    ) < 0;
}

module.exports = {
    calculateWarrantyEndDate,
    calculateDaysUntilExpiration,
    isWarrantyExpired,
};