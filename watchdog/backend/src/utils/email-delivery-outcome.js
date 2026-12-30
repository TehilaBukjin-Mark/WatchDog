function markEmailOutcome(error, outcome) {
    const failure = error instanceof Error
        ? error
        : new Error('Email delivery failed');

    failure.deliveryOutcome = outcome;

    return failure;
}

module.exports = { markEmailOutcome };
