const mongoose = require('mongoose');
const subscriptionRepository = require('../../repositories/subscription.repository');
const userRepository = require('../../repositories/user.repository');
const { AppError } = require('../../utils/AppError');
const {
  roundAmount,
  getUsdToIlsRate,
  convertToILS,
} = require('../../utils/currency');
const {
  calculateCostSplit,
  buildNormalizedParticipantsWithSplit,
} = require('../shared-subscriptions/shared-subscription.service');
const { notifyParticipantsSafely } = require(
  '../../services-shared/shared-notification.service'
);
const VALID_CATEGORIES = [
  'Streaming',
  'Music',
  'Cloud',
  'Software',
  'Fitness',
  'Gaming',
  'News',
  'Other',
];

const VALID_FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly', 'biennial'];
const VALID_CURRENCIES = ['ILS', 'USD'];
const MAX_YEARLY_INSTALLMENTS = 12;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const ALLOWED_UPDATE_FIELDS = [
  'name',
  'category',
  'icon',
  'price',
  'currency',
  'frequency',
  'installmentsCount',
  'originalBillingDate',
  'offer',
];

const toValidDate = (value, fieldName = 'date') => {
  const parsed = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid date for ${fieldName}`);
  }
  return parsed;
};

const getUtcDayStart = (date) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

/**
 * Calculates the next billing date from referenceDate while preserving
 * originalBillingDate's day-of-month anchor (clamping to month end, e.g. Jan 31 -> Feb 28/29).
 */
const calculateNextBillingDate = (
  originalBillingDate,
  frequency,
  referenceDate = new Date()
) => {
  if (!VALID_FREQUENCIES.includes(frequency)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid billing frequency: ${frequency}`);
  }

  const anchor = toValidDate(originalBillingDate, 'originalBillingDate');
  const target = toValidDate(referenceDate, 'referenceDate');
  const anchorDay = anchor.getUTCDate();

  if (frequency === 'daily') {
    return new Date(
      Date.UTC(
        target.getUTCFullYear(),
        target.getUTCMonth(),
        target.getUTCDate() + 1
      )
    );
  }

  if (frequency === 'weekly') {
    return new Date(
      Date.UTC(
        target.getUTCFullYear(),
        target.getUTCMonth(),
        target.getUTCDate() + 7
      )
    );
  }

  if (frequency === 'monthly') {
    const nextMonth = target.getUTCMonth() + 1;
    const year = target.getUTCFullYear() + Math.floor(nextMonth / 12);
    const month = nextMonth % 12;
    const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(anchorDay, lastDayOfTargetMonth)));
  }

  if (frequency === 'yearly') {
    const year = target.getUTCFullYear() + 1;
    const month = anchor.getUTCMonth();
    const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(anchorDay, lastDayOfTargetMonth)));
  }

  // biennial (every 2 years)
  const year = target.getUTCFullYear() + 2;
  const month = anchor.getUTCMonth();
  const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(anchorDay, lastDayOfTargetMonth)));
};

/**
 * Computes the first upcoming billing date relative to now.
 * If originalBillingDate is in the future (UTC day > today), returns its UTC day start;
 * otherwise advances cycle-by-cycle until strictly after today.
 */
const computeInitialNextBillingDate = (
  originalBillingDate,
  frequency,
  now = new Date()
) => {
  const anchorDayStart = getUtcDayStart(
    toValidDate(originalBillingDate, 'originalBillingDate')
  );
  const todayDayStart = getUtcDayStart(toValidDate(now, 'now'));

  if (anchorDayStart.getTime() > todayDayStart.getTime()) {
    return anchorDayStart;
  }

  let candidate = anchorDayStart;
  while (candidate.getTime() <= todayDayStart.getTime()) {
    candidate = calculateNextBillingDate(anchorDayStart, frequency, candidate);
  }
  return candidate;
};

const getRegularBillingAnchor = (subscription) => {
  const offer = subscription.offer || subscription.lastCompletedOffer;

  return offer?.type === 'freeTrial' && offer.endDate
    ? offer.endDate
    : subscription.originalBillingDate;
};

/**
 * Returns the next installment date for a regular yearly subscription.
 * Preserves the original billing day and annual installment cycle.
 */
const calculateNextInstallmentDate = (subscription, now = new Date()) => {
  const count = subscription.installmentsCount || 1;

  if (
    subscription.status === 'Canceled' ||
    subscription.frequency !== 'yearly' ||
    subscription.offer ||
    !Number.isInteger(count) ||
    count < 2 ||
    count > MAX_YEARLY_INSTALLMENTS
  ) {
    return null;
  }

  const anchor = getUtcDayStart(
    toValidDate(getRegularBillingAnchor(subscription), 'billingAnchor')
  );
  const today = getUtcDayStart(toValidDate(now, 'now'));

  if (anchor > today) {
    return anchor;
  }

  const monthsDiff =
    (today.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
    (today.getUTCMonth() - anchor.getUTCMonth());

  const cycleYear = anchor.getUTCFullYear() + Math.floor(monthsDiff / 12);
  const cycleMonth = anchor.getUTCMonth();
  const lastDay = new Date(Date.UTC(cycleYear, cycleMonth + 1, 0)).getUTCDate();

  let candidate = new Date(Date.UTC(
    cycleYear,
    cycleMonth,
    Math.min(anchor.getUTCDate(), lastDay)
  ));

  for (let index = 0; index < count; index += 1) {
    if (candidate > today) {
      return candidate;
    }

    candidate = calculateNextBillingDate(anchor, 'monthly', candidate);
  }

  return calculateNextBillingDate(
    anchor,
    'yearly',
    new Date(Date.UTC(cycleYear, cycleMonth, 1))
  );
};


/**
 * Returns active { price, currency, frequency } for a subscription at targetDate,
 * accounting for offer start/end boundaries, Trial (price 0), Introductory terms, or regular terms.
 */
const getActiveBillingTerms = (subscription, targetDate = new Date()) => {
  const target = toValidDate(targetDate, 'targetDate');
  const regularTerms = {
    price: subscription.price,
    currency: subscription.currency,
    frequency: subscription.frequency,
  };

  const offer = subscription.offer;
  if (!offer) {
    return regularTerms;
  }

  const offerStart = offer.startDate
    ? toValidDate(offer.startDate, 'offer.startDate')
    : null;
  if (offerStart && target.getTime() < offerStart.getTime()) {
    return regularTerms;
  }

  const offerEnd = offer.endDate
    ? toValidDate(offer.endDate, 'offer.endDate')
    : null;
  const isOfferExpired = offerEnd && target.getTime() >= offerEnd.getTime();
  if (isOfferExpired) {
    return regularTerms;
  }

  if (subscription.status === 'Trial' || offer.type === 'freeTrial') {
    return {
      price: 0,
      currency: offer.currency || subscription.currency,
      frequency: offer.frequency || subscription.frequency,
    };
  }

  if (subscription.status === 'Introductory' || offer.type === 'introductoryPrice') {
    return {
      price: offer.price != null ? offer.price : subscription.price,
      currency: offer.currency || subscription.currency,
      frequency: offer.frequency || subscription.frequency,
    };
  }

  return regularTerms;
};

const normalizeAndValidateOffer = (
  rawOffer,
  { originalBillingDate, currency, frequency }
) => {
  if (rawOffer === null || rawOffer === undefined) {
    return { normalizedOffer: null, status: 'Active' };
  }

  if (typeof rawOffer !== 'object' || Array.isArray(rawOffer)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'offer must be an object or null');
  }

  const { type } = rawOffer;
  if (!['freeTrial', 'introductoryPrice'].includes(type)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Offer type must be freeTrial or introductoryPrice');
  }

  const startDate = rawOffer.startDate
    ? toValidDate(rawOffer.startDate, 'offer.startDate')
    : toValidDate(originalBillingDate, 'originalBillingDate');

  let endDate;
  if (rawOffer.endDate != null) {
    endDate = toValidDate(rawOffer.endDate, 'offer.endDate');
  } else if (rawOffer.durationDays != null) {
    const durationDays = Number(rawOffer.durationDays);
    if (!Number.isInteger(durationDays) || durationDays < 1) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'offer.durationDays must be a positive integer'
      );
    }
    endDate = new Date(startDate.getTime() + durationDays * MS_PER_DAY);
  } else {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Provide either offer.endDate or offer.durationDays'
    );
  }

  if (endDate.getTime() < startDate.getTime()) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'offer.endDate must be on or after offer.startDate'
    );
  }

  const offerCurrency = rawOffer.currency || currency;
  if (!VALID_CURRENCIES.includes(offerCurrency)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'offer.currency must be ILS or USD');
  }

  const offerFrequency = rawOffer.frequency || frequency;
  if (!VALID_FREQUENCIES.includes(offerFrequency)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid offer.frequency');
  }

  if (type === 'freeTrial') {
    return {
      status: 'Trial',
      normalizedOffer: {
        type: 'freeTrial',
        startDate,
        endDate,
        price: 0,
        currency: offerCurrency,
        frequency: offerFrequency,
      },
    };
  }

  const introPrice = Number(rawOffer.price);
  if (rawOffer.price == null || !Number.isFinite(introPrice) || introPrice < 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'offer.price must be greater than or equal to 0'
    );
  }

  return {
    status: 'Introductory',
    normalizedOffer: {
      type: 'introductoryPrice',
      startDate,
      endDate,
      price: introPrice,
      currency: offerCurrency,
      frequency: offerFrequency,
    },
  };
};

const validateInstallmentsRule = (frequency, installmentsCount) => {
  if (!Number.isInteger(installmentsCount) || installmentsCount < 1) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'installmentsCount must be an integer greater than or equal to 1'
    );
  }

  if (installmentsCount > 1 && frequency !== 'yearly') {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Monthly installments are only supported for yearly subscriptions'
    );
  }

  if (frequency === 'yearly' && installmentsCount > MAX_YEARLY_INSTALLMENTS) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Yearly subscriptions can have up to ${MAX_YEARLY_INSTALLMENTS} monthly installments`
    );
  }
};

const countOccurrencesInCurrentMonth = (subscription, frequency, now) => {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const monthStart = new Date(Date.UTC(year, month, 1));
  const monthEnd = new Date(Date.UTC(year, month + 1, 0, 23, 59, 59, 999));

  if (frequency === 'daily') {
    const start = getUtcDayStart(
      new Date(
        Math.max(
          monthStart.getTime(),
          getUtcDayStart(new Date(subscription.originalBillingDate)).getTime()
        )
      )
    );
    if (start.getTime() > monthEnd.getTime()) {
      return 0;
    }
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return daysInMonth - start.getUTCDate() + 1;
  }

  if (frequency === 'weekly') {
    let cursor = getUtcDayStart(new Date(subscription.nextBillingDate));
    while (cursor.getTime() - 7 * MS_PER_DAY >= monthStart.getTime()) {
      const prev = new Date(cursor.getTime() - 7 * MS_PER_DAY);
      if (
        prev.getTime() <
        getUtcDayStart(new Date(subscription.originalBillingDate)).getTime()
      ) {
        break;
      }
      cursor = prev;
    }

    let count = 0;
    while (cursor.getTime() <= monthEnd.getTime()) {
      if (cursor.getTime() >= monthStart.getTime()) {
        count += 1;
      }
      cursor = new Date(cursor.getTime() + 7 * MS_PER_DAY);
    }
    return count;
  }

  return 0;
};

const calculateCurrentMonthExpectedILS = (
  subscription,
  activeTerms,
  personalShareILS,
  now = new Date()
) => {
  if (subscription.status === 'Canceled' || personalShareILS <= 0) {
    return 0;
  }

  const anchor = toValidDate(subscription.originalBillingDate, 'originalBillingDate');
  const monthsDiff =
    (now.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - anchor.getUTCMonth());

  if (monthsDiff < 0) {
    return 0;
  }

  const frequency = activeTerms.frequency;
  const installmentsCount = subscription.installmentsCount || 1;

  if (frequency === 'monthly') {
    return roundAmount(personalShareILS);
  }

  if (frequency === 'yearly' && installmentsCount > 1) {
    const monthInBillingYear = monthsDiff % 12;
    if (monthInBillingYear >= installmentsCount) {
      return 0;
    }

    return roundAmount(personalShareILS / installmentsCount);
  }

  if (frequency === 'yearly' || frequency === 'biennial') {
    const nextBilling = new Date(subscription.nextBillingDate);
    const cycleMonths = frequency === 'yearly' ? 12 : 24;
    const monthsUntilNextBilling =
      (nextBilling.getUTCFullYear() - now.getUTCFullYear()) * 12 +
      (nextBilling.getUTCMonth() - now.getUTCMonth());

    // Include the billing month even after the scheduler has advanced the next date.
    const isDueThisMonth =
      monthsUntilNextBilling === 0 ||
      monthsUntilNextBilling === cycleMonths;

    return isDueThisMonth ? roundAmount(personalShareILS) : 0;
  }

  if (frequency === 'daily' || frequency === 'weekly') {
    const occurrences = countOccurrencesInCurrentMonth(subscription, frequency, now);
    return roundAmount(personalShareILS * occurrences);
  }

  return 0;
};

// An introductory offer can contain different price/currency/frequency terms.
// Count actual scheduled charges in each part of the billing month, not a
// whole month at whichever price happens to be active today.
const isScheduledChargeDay = (anchor, day, frequency, installmentsCount = 1) => {
  if (day < anchor) return false;

  const dayDifference = (day.getTime() - anchor.getTime()) / MS_PER_DAY;
  if (frequency === 'daily') return true;
  if (frequency === 'weekly') return dayDifference % 7 === 0;

  const monthDifference =
    (day.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
    (day.getUTCMonth() - anchor.getUTCMonth());
  const lastDay = new Date(Date.UTC(
    day.getUTCFullYear(), day.getUTCMonth() + 1, 0
  )).getUTCDate();

  if (day.getUTCDate() !== Math.min(anchor.getUTCDate(), lastDay)) return false;
  if (frequency === 'monthly') return true;
  if (frequency === 'yearly') return monthDifference % 12 < installmentsCount;
  if (frequency === 'biennial') return monthDifference % 24 === 0;
  return false;
};

const getIntroductoryOffer = (subscription) => {
  const offer = subscription.offer || subscription.lastCompletedOffer;
  return offer?.type === 'introductoryPrice' ? offer : null;
};

const getIntroductoryChargeOnDate = (subscription, offer, day) => {
  const anchor = getUtcDayStart(toValidDate(
    subscription.originalBillingDate, 'originalBillingDate'
  ));
  const start = toValidDate(offer.startDate || anchor, 'offer.startDate');
  const end = toValidDate(offer.endDate, 'offer.endDate');
  const isIntroductory = day >= start && day < end;
  const terms = isIntroductory
    ? {
        price: offer.price ?? subscription.price,
        currency: offer.currency || subscription.currency,
        frequency: offer.frequency || subscription.frequency,
      }
    : {
        price: subscription.price,
        currency: subscription.currency,
        frequency: subscription.frequency,
      };

  // Installment count describes the regular yearly plan, not the offer.
  const installmentsCount = !isIntroductory && terms.frequency === 'yearly'
    ? subscription.installmentsCount || 1
    : 1;

  return isScheduledChargeDay(anchor, day, terms.frequency, installmentsCount)
    ? { ...terms, installmentsCount }
    : null;
};

// Find the first occurrence at or after a UTC calendar day without iterating
// through past billing cycles. Month-based schedules need at most 24 months.
const getFirstScheduledChargeOnOrAfter = (anchor, earliest, frequency, installmentsCount) => {
  const lower = new Date(Math.max(anchor.getTime(), earliest.getTime()));
  if (frequency === 'daily') return lower;
  if (frequency === 'weekly') {
    const weeks = Math.ceil((lower.getTime() - anchor.getTime()) / (7 * MS_PER_DAY));
    return new Date(anchor.getTime() + weeks * 7 * MS_PER_DAY);
  }

  for (let offset = 0; offset <= 24; offset += 1) {
    const year = lower.getUTCFullYear();
    const month = lower.getUTCMonth() + offset;
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const candidate = new Date(Date.UTC(
      year, month, Math.min(anchor.getUTCDate(), lastDay)
    ));
    if (candidate >= lower &&
        isScheduledChargeDay(anchor, candidate, frequency, installmentsCount)) {
      return candidate;
    }
  }

  return null;
};

const firstUtcDayOnOrAfter = (date) => {
  const day = getUtcDayStart(date);
  return day < date ? new Date(day.getTime() + MS_PER_DAY) : day;
};

// The persisted nextBillingDate describes the regular renewal cycle. Offers
// and annual installments may have a different actual charge schedule.
const usesDerivedChargeSchedule = (subscription) =>
  Boolean(getIntroductoryOffer(subscription)) ||
  (subscription.frequency === 'yearly' && subscription.installmentsCount > 1);

const getSubscriptionChargeOnDate = (subscription, targetDate) => {
  if (subscription.status === 'Canceled') return null;

  const day = getUtcDayStart(toValidDate(targetDate, 'chargeDate'));
  const introductoryOffer = getIntroductoryOffer(subscription);
  if (introductoryOffer) {
    return getIntroductoryChargeOnDate(subscription, introductoryOffer, day);
  }

  const installmentsCount = subscription.frequency === 'yearly'
    ? subscription.installmentsCount || 1
    : 1;
  const terms = {
    price: subscription.price,
    currency: subscription.currency,
    frequency: subscription.frequency,
    installmentsCount,
  };

  // Preserve the existing persisted date for ordinary renewal reminders.
  if (subscription.status !== 'Trial' && !usesDerivedChargeSchedule(subscription) &&
      subscription.nextBillingDate &&
      getUtcDayStart(new Date(subscription.nextBillingDate)).getTime() === day.getTime()) {
    return terms;
  }

  const anchor = getUtcDayStart(toValidDate(
    getRegularBillingAnchor(subscription), 'billingAnchor'
  ));
  return isScheduledChargeDay(anchor, day, subscription.frequency, installmentsCount)
    ? terms
    : null;
};

// The next charge is a scheduled debit, not today's active price. An offer
// start/end is a boundary between schedules and is not itself an extra debit.
const getNextScheduledCharge = (subscription, now = new Date()) => {
  if (subscription.status === 'Canceled') return null;

  const earliest = new Date(getUtcDayStart(toValidDate(now, 'now')).getTime() + MS_PER_DAY);
  if (subscription.status !== 'Trial' && !usesDerivedChargeSchedule(subscription) &&
      subscription.nextBillingDate) {
    const cachedDate = getUtcDayStart(new Date(subscription.nextBillingDate));
    if (cachedDate >= earliest) {
      return { date: cachedDate, ...getSubscriptionChargeOnDate(subscription, cachedDate) };
    }
  }

  const regularAnchor = getUtcDayStart(toValidDate(
    getRegularBillingAnchor(subscription), 'billingAnchor'
  ));
  const regularInstallments = subscription.frequency === 'yearly'
    ? subscription.installmentsCount || 1
    : 1;
  const firstRegular = (day) => getFirstScheduledChargeOnOrAfter(
    regularAnchor, day, subscription.frequency, regularInstallments
  );
  const offer = getIntroductoryOffer(subscription);
  let date;

  if (!offer) {
    date = firstRegular(earliest);
  } else {
    const start = toValidDate(offer.startDate || regularAnchor, 'offer.startDate');
    const end = toValidDate(offer.endDate, 'offer.endDate');
    const beforeOffer = firstRegular(earliest);
    const withinOffer = getFirstScheduledChargeOnOrAfter(
      regularAnchor,
      new Date(Math.max(earliest.getTime(), firstUtcDayOnOrAfter(start).getTime())),
      offer.frequency || subscription.frequency,
      1
    );
    const afterOffer = firstRegular(new Date(Math.max(
      earliest.getTime(), firstUtcDayOnOrAfter(end).getTime()
    )));

    date = [
      beforeOffer && beforeOffer < start ? beforeOffer : null,
      withinOffer && withinOffer < end ? withinOffer : null,
      afterOffer,
    ].filter(Boolean).sort((a, b) => a - b)[0];
  }

  const terms = date && getSubscriptionChargeOnDate(subscription, date);
  return terms ? { date, ...terms } : null;
};

const calculateIntroductoryMonthExpectedILS = (
  subscription, offer, getPersonalShareILS, now
) => {
  if (subscription.status === 'Canceled') return 0;

  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const nextMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  let total = 0;

  for (let time = monthStart; time < nextMonth; time += MS_PER_DAY) {
    const charge = getIntroductoryChargeOnDate(subscription, offer, new Date(time));
    if (charge) {
      total += roundAmount(getPersonalShareILS(charge) / charge.installmentsCount);
    }
  }

  return roundAmount(total);
};

const extractIdString = (value) => {
  if (!value) {
    return null;
  }
  if (typeof value === 'object' && value._id) {
    return String(value._id);
  }
  return String(value);
};

// Use the same rounded installment and participant amounts in API responses
// and billing reminders. Preserve the current split/rounding policy.
const getScheduledChargeAmounts = (subscription, terms, userId) => {
  const ownerId = extractIdString(subscription.ownerUserId);
  const participants = Array.isArray(subscription.participants) ? subscription.participants : [];
  const isShared = participants.some((p) => extractIdString(p.userId) !== ownerId);
  const totalPrice = roundAmount(terms.price);
  const share = isShared
    ? buildNormalizedParticipantsWithSplit(subscription, totalPrice)
        .find((p) => p.userId === String(userId))?.shareAmount ?? 0
    : totalPrice;

  return {
    isShared,
    amount: roundAmount(share / terms.installmentsCount),
    totalAmount: roundAmount(totalPrice / terms.installmentsCount),
  };
};

const formatSubscriptionResponse = (
  subscriptionDoc,
  currentUserId,
  now = new Date()
) => {
  const sub =
    typeof subscriptionDoc.toObject === 'function'
      ? subscriptionDoc.toObject()
      : { ...subscriptionDoc };

  const ownerIdStr = extractIdString(sub.ownerUserId);
  const currentUserIdStr = String(currentUserId);
  const isOwner = ownerIdStr === currentUserIdStr;

  const rawParticipants = Array.isArray(sub.participants) ? sub.participants : [];
  const isShared = rawParticipants.some(
    (participant) => extractIdString(participant.userId) !== ownerIdStr
  );

  const activeTerms = getActiveBillingTerms(sub, now);
  const totalActivePrice = roundAmount(activeTerms.price);

  const normalizedParticipants = rawParticipants.map((p) => {
    const participantUserId = extractIdString(p.userId);
    const participantName =
      p.userId && typeof p.userId === 'object' && p.userId.name
        ? p.userId.name
        : null;

    return {
      userId: participantUserId,
      name: participantName,
      email: p.email,
      isOwner: participantUserId !== null && participantUserId === ownerIdStr,
      invitationStatus: p.invitationStatus,
      paymentStatus: p.paymentStatus,
      paidAt: p.paidAt || null,
    };
  });

  const splitParticipants = isShared
    ? calculateCostSplit(totalActivePrice, normalizedParticipants)
    : [];

  const acceptedParticipantsCount = isShared
    ? splitParticipants.filter(
        (p) => p.userId !== null && p.invitationStatus === 'Accepted'
      ).length
    : 0;

  let personalShare = totalActivePrice;
  if (isShared) {
    const currentParticipant = splitParticipants.find(
      (p) => p.userId !== null && p.userId === currentUserIdStr
    );
    personalShare = currentParticipant ? roundAmount(currentParticipant.shareAmount) : 0;
  }

  const personalShareILS = convertToILS(personalShare, activeTerms.currency);
  const trial = sub.offer?.type === 'freeTrial'
    ? sub.offer
    : !sub.offer && sub.lastCompletedOffer?.type === 'freeTrial'
      ? sub.lastCompletedOffer
      : null;

  let expenseSubscription = sub;
  let expenseTerms = activeTerms;
  let expenseShareILS = personalShareILS;

  if (trial?.endDate) {
    const billingAnchor = getUtcDayStart(
      toValidDate(trial.endDate, 'offer.endDate')
    );

    const regularPrice = roundAmount(sub.price);
    const regularShare = isShared
      ? calculateCostSplit(regularPrice, normalizedParticipants)
          .find((p) => p.userId === currentUserIdStr)?.shareAmount ?? 0
      : regularPrice;

    expenseTerms = {
      price: regularPrice,
      currency: sub.currency,
      frequency: sub.frequency,
    };

    expenseShareILS = convertToILS(regularShare, sub.currency);

    expenseSubscription = {
      ...sub,
      originalBillingDate: billingAnchor,
      nextBillingDate: computeInitialNextBillingDate(
        billingAnchor,
        sub.frequency,
        now
      ),
    };
  }

  const introductoryOffer = getIntroductoryOffer(sub);
  const currentMonthExpectedILS = introductoryOffer
    ? calculateIntroductoryMonthExpectedILS(
        sub,
        introductoryOffer,
        (terms) => {
          const totalPrice = roundAmount(terms.price);
          const share = isShared
            ? calculateCostSplit(totalPrice, normalizedParticipants)
                .find((p) => p.userId === currentUserIdStr)?.shareAmount ?? 0
            : totalPrice;
          return convertToILS(share, terms.currency);
        },
        now
      )
    : calculateCurrentMonthExpectedILS(
        expenseSubscription,
        expenseTerms,
        expenseShareILS,
        now
      );

  const scheduledCharge = getNextScheduledCharge(sub, now);
  let nextCharge = null;

  if (scheduledCharge) {
    const { amount, totalAmount } = getScheduledChargeAmounts(
      sub, scheduledCharge, currentUserIdStr
    );
    nextCharge = {
      date: scheduledCharge.date,
      amount,
      totalAmount,
      currency: scheduledCharge.currency,
      frequency: scheduledCharge.frequency,
      installmentsCount: scheduledCharge.installmentsCount,
    };
  }

  return {
    _id: extractIdString(sub._id),
    ownerUserId: ownerIdStr,
    name: sub.name,
    category: sub.category,
    icon: sub.icon ?? null,
    price: sub.price,
    currency: sub.currency,
    frequency: sub.frequency,
    installmentsCount: sub.installmentsCount ?? 1,
    originalBillingDate: sub.originalBillingDate,
    nextBillingDate: sub.nextBillingDate,
    nextInstallmentDate: calculateNextInstallmentDate(sub, now),
    nextCharge,
    status: sub.status,
    offer: sub.offer || null,
    participants: splitParticipants,
    isShared,
    isOwner,
    acceptedParticipantsCount,
    totalActivePrice,
    personalShare,
    personalShareILS,
    currentMonthExpectedILS,
    canceledAt: sub.canceledAt || null,
    createdAt: sub.createdAt,
    updatedAt: sub.updatedAt,
  };
};

const buildMonthlySummary = (formattedSubscriptions, now = new Date()) => {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');

  const counts = {
    active: 0,
    trial: 0,
    introductory: 0,
    canceled: 0,
  };

  let totalExpectedILS = 0;

  for (const sub of formattedSubscriptions) {
    totalExpectedILS += sub.currentMonthExpectedILS || 0;

    if (sub.status === 'Active') counts.active += 1;
    else if (sub.status === 'Trial') counts.trial += 1;
    else if (sub.status === 'Introductory') counts.introductory += 1;
    else if (sub.status === 'Canceled') counts.canceled += 1;
  }

  return {
    month: `${year}-${month}`,
    totalExpectedILS: roundAmount(totalExpectedILS),
    exchangeRateUsdToIls: getUsdToIlsRate(),
    counts,
  };
};

const ensureValidObjectId = (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subscription ID');
  }
};

const notifySubscriptionParticipantsSafely = async (
  subscription,
  { type, title, message, invitationStatuses }
) => {
  await notifyParticipantsSafely({
    subscriptionId: extractIdString(subscription._id),
    participants: subscription.participants || [],
    excludedUserIds: [subscription.ownerUserId],
    invitationStatuses,
    type,
    title,
    message,
  });
};

const createSubscription = async (ownerUserId, payload, now = new Date()) => {
  const {
    name,
    category = 'Other',
    icon = null,
    price,
    currency,
    frequency = 'monthly',
    installmentsCount = 1,
    originalBillingDate,
    offer = null,
    participantEmails = [],
  } = payload;

  if (!VALID_CATEGORIES.includes(category)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subscription category');
  }
  if (!VALID_CURRENCIES.includes(currency)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Currency must be ILS or USD');
  }
  if (!VALID_FREQUENCIES.includes(frequency)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid billing frequency');
  }

  const numericPrice = Number(price);
  if (!Number.isFinite(numericPrice) || numericPrice < 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Price must be greater than or equal to 0');
  }

  const parsedInstallments = Number(installmentsCount);
  validateInstallmentsRule(frequency, parsedInstallments);

  const parsedOriginalDate = toValidDate(originalBillingDate, 'originalBillingDate');
  const { normalizedOffer, status } = normalizeAndValidateOffer(offer, {
    originalBillingDate: parsedOriginalDate,
    currency,
    frequency,
  });

  let nextBillingDate;
  if (status === 'Trial' && normalizedOffer?.endDate) {
    const trialEndDay = getUtcDayStart(new Date(normalizedOffer.endDate));
    const todayDay = getUtcDayStart(now);
    nextBillingDate =
      trialEndDay.getTime() > todayDay.getTime()
        ? trialEndDay
        : computeInitialNextBillingDate(
            getRegularBillingAnchor({
              originalBillingDate: parsedOriginalDate,
              offer: normalizedOffer,
            }),
            frequency,
            now
          );
  } else if (status === 'Introductory' && normalizedOffer) {
    nextBillingDate = computeInitialNextBillingDate(
      parsedOriginalDate,
      normalizedOffer.frequency || frequency,
      now
    );
  } else {
    nextBillingDate = computeInitialNextBillingDate(
      parsedOriginalDate,
      frequency,
      now
    );
  }

  let participants = [];
  if (Array.isArray(participantEmails) && participantEmails.length > 0) {
    const ownerUser = await userRepository.findUserById(ownerUserId);
    if (!ownerUser) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Subscription owner not found');
    }

    const ownerEmailNormalized = ownerUser.email.trim().toLowerCase();
    const uniqueOtherEmails = [
      ...new Set(
        participantEmails
          .filter((email) => typeof email === 'string' && email.trim().length > 0)
          .map((email) => email.trim().toLowerCase())
          .filter((email) => email !== ownerEmailNormalized)
      ),
    ];

    if (uniqueOtherEmails.length > 0) {
      participants.push({
        userId: ownerUser._id,
        email: ownerEmailNormalized,
        invitationStatus: 'Accepted',
        paymentStatus: 'Unpaid',
        paidAt: null,
      });

      for (const email of uniqueOtherEmails) {
        const invitedUser = await userRepository.findUserByEmail(email);
        participants.push({
          userId: invitedUser ? invitedUser._id : null,
          email,
          invitationStatus: 'Pending',
          paymentStatus: 'Unpaid',
          paidAt: null,
        });
      }
    }
  }

  const created = await subscriptionRepository.createSubscription({
    ownerUserId,
    name: String(name).trim(),
    category,
    icon,
    price: numericPrice,
    currency,
    frequency,
    installmentsCount: parsedInstallments,
    originalBillingDate: parsedOriginalDate,
    nextBillingDate,
    status,
    offer: normalizedOffer,
    participants,
    canceledAt: null,
  });

  const populated =
    (await subscriptionRepository.findSubscriptionById(created._id)) || created;

  if (participants.length > 0) {
    await notifySubscriptionParticipantsSafely(populated, {
      type: 'SharedInvite',
      title: 'Shared subscription invitation',
      message: `You have been invited to join the shared subscription ${populated.name}.`,
      invitationStatuses: ['Pending'],
    });
  }

  return formatSubscriptionResponse(populated, ownerUserId, now);
};

const listSubscriptions = async (userId, filters = {}, now = new Date()) => {
  const subscriptions = await subscriptionRepository.findUserSubscriptions(userId);

  let filtered = subscriptions;
  if (filters.status) {
    filtered = filtered.filter((sub) => sub.status === filters.status);
  }
  if (filters.category) {
    filtered = filtered.filter((sub) => sub.category === filters.category);
  }
  if (filters.search && typeof filters.search === 'string') {
    const query = filters.search.trim().toLowerCase();
    if (query) {
      filtered = filtered.filter((sub) => sub.name.toLowerCase().includes(query));
    }
  }

  const formatted = filtered.map((sub) =>
    formatSubscriptionResponse(sub, userId, now)
  );

  const summary = buildMonthlySummary(formatted, now);

  return {
    subscriptions: formatted,
    summary,
  };
};

const getSubscriptionById = async (subscriptionId, userId, now = new Date()) => {
  ensureValidObjectId(subscriptionId);

  const subscription = await subscriptionRepository.findSubscriptionById(
    subscriptionId
  );
  if (!subscription) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
  }

  const userIdStr = String(userId);

  const isHidden = (subscription.hiddenForUserIds || []).some(
    (id) => extractIdString(id) === userIdStr
  );

  if (isHidden) {
    throw new AppError(
      404,
      'RESOURCE_NOT_FOUND',
      'Subscription not found'
    );
  }
  const isOwner = extractIdString(subscription.ownerUserId) === userIdStr;
  const isParticipant =
    Array.isArray(subscription.participants) &&
    subscription.participants.some(
      (p) => extractIdString(p.userId) === userIdStr
    );

  if (!isOwner && !isParticipant) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to view this subscription');
  }

  return formatSubscriptionResponse(subscription, userId, now);
};

const handleSubscriptionUpdateConflict = async (subscriptionId) => {
    const current =
        await subscriptionRepository.findSubscriptionById(subscriptionId);

    if (!current) {
        throw new AppError(
            404,
            'RESOURCE_NOT_FOUND',
            'Subscription not found'
        );
    }

    if (current.status === 'Canceled') {
        throw new AppError(
            400,
            'BUSINESS_RULE_VIOLATION',
            'Subscription is already canceled'
        );
    }

    throw new AppError(
        409,
        'CONFLICT',
        'Subscription changed during the operation'
    );
};

const updateSubscription = async (
  subscriptionId,
  userId,
  payload,
  now = new Date()
) => {
  ensureValidObjectId(subscriptionId);

  const existing = await subscriptionRepository.findSubscriptionById(subscriptionId);
  if (!existing) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
  }

  if (extractIdString(existing.ownerUserId) !== String(userId)) {
    throw new AppError(
      403,
      'NOT_SUBSCRIPTION_OWNER',
      'Only the subscription owner can update this subscription'
    );
  }

  if (existing.status === 'Canceled') {
    throw new AppError(
      400,
      'BUSINESS_RULE_VIOLATION',
      'Cannot update a canceled subscription'
    );
  }

  // Strictly whitelist mutable subscription fields; NEVER touch ownerUserId or participants
  const sanitizedInput = {};
  for (const field of ALLOWED_UPDATE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      sanitizedInput[field] = payload[field];
    }
  }

  const effectiveFrequency =
    sanitizedInput.frequency !== undefined
      ? sanitizedInput.frequency
      : existing.frequency;

  const effectiveInstallments =
    sanitizedInput.installmentsCount !== undefined
      ? Number(sanitizedInput.installmentsCount)
      : existing.installmentsCount || 1;

  if (!VALID_FREQUENCIES.includes(effectiveFrequency)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid billing frequency');
  }
  validateInstallmentsRule(effectiveFrequency, effectiveInstallments);

  const effectiveCurrency =
    sanitizedInput.currency !== undefined
      ? sanitizedInput.currency
      : existing.currency;
  if (!VALID_CURRENCIES.includes(effectiveCurrency)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Currency must be ILS or USD');
  }

  if (sanitizedInput.category !== undefined) {
    if (!VALID_CATEGORIES.includes(sanitizedInput.category)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subscription category');
    }
  }

  if (sanitizedInput.price !== undefined) {
    const numericPrice = Number(sanitizedInput.price);
    if (!Number.isFinite(numericPrice) || numericPrice < 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Price must be greater than or equal to 0');
    }
    sanitizedInput.price = numericPrice;
  }

  if (sanitizedInput.name !== undefined) {
    const trimmedName = String(sanitizedInput.name).trim();
    if (!trimmedName) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Subscription name is required');
    }
    sanitizedInput.name = trimmedName;
  }

  const effectiveOriginalDate =
    sanitizedInput.originalBillingDate !== undefined
      ? toValidDate(sanitizedInput.originalBillingDate, 'originalBillingDate')
      : new Date(existing.originalBillingDate);

  const updateData = {
    ...sanitizedInput,
    frequency: effectiveFrequency,
    installmentsCount: effectiveInstallments,
    currency: effectiveCurrency,
    originalBillingDate: effectiveOriginalDate,
  };

  const originalDateChanged =
    getUtcDayStart(effectiveOriginalDate).getTime() !==
    getUtcDayStart(new Date(existing.originalBillingDate)).getTime();

  const offerProvided =
    Object.prototype.hasOwnProperty.call(sanitizedInput, 'offer');

  const resetCompletedOffer =
    originalDateChanged ||
    (offerProvided && (
      sanitizedInput.offer != null ||
      existing.offer != null
    ));

  const effectiveCompletedOffer = resetCompletedOffer
    ? null
    : existing.lastCompletedOffer || null;

  if (resetCompletedOffer) {
    updateData.lastCompletedOffer = null;
  }

  let effectiveStatus = existing.status;
  let effectiveOffer = existing.offer || null;

  if (Object.prototype.hasOwnProperty.call(sanitizedInput, 'offer')) {
    const offerResult = normalizeAndValidateOffer(sanitizedInput.offer, {
      originalBillingDate: effectiveOriginalDate,
      currency: effectiveCurrency,
      frequency: effectiveFrequency,
    });
    effectiveOffer = offerResult.normalizedOffer;
    effectiveStatus = offerResult.status;
    updateData.offer = effectiveOffer;
    updateData.status = effectiveStatus;
  }

  if (
    sanitizedInput.originalBillingDate !== undefined ||
    sanitizedInput.frequency !== undefined ||
    Object.prototype.hasOwnProperty.call(sanitizedInput, 'offer')
  ) {
    if (effectiveStatus === 'Trial' && effectiveOffer?.endDate) {
      const trialEndDay = getUtcDayStart(
        new Date(effectiveOffer.endDate)
      );

      updateData.nextBillingDate =
        trialEndDay >= getUtcDayStart(now)
          ? trialEndDay
          : computeInitialNextBillingDate(
              trialEndDay,
              effectiveFrequency,
              now
            );
    } else if (effectiveStatus === 'Introductory' && effectiveOffer) {
      updateData.nextBillingDate = computeInitialNextBillingDate(
        effectiveOriginalDate,
        effectiveOffer.frequency || effectiveFrequency,
        now
      );
    } else {
      updateData.nextBillingDate = computeInitialNextBillingDate(
        getRegularBillingAnchor({
          originalBillingDate: effectiveOriginalDate,
          offer: effectiveOffer,
          lastCompletedOffer: effectiveCompletedOffer,
        }),
        effectiveFrequency,
        now
      );
    }
  }

  // await subscriptionRepository.updateSubscriptionById(subscriptionId, updateData);
  // const updatedPopulated = await subscriptionRepository.findSubscriptionById(
  //   subscriptionId
  // );
  const updated = await subscriptionRepository.updateSubscriptionById(
    subscriptionId,
    updateData,
    {
        status: { $ne: 'Canceled' },
        updatedAt: existing.updatedAt,
    }
);

if (!updated) {
    await handleSubscriptionUpdateConflict(subscriptionId);
}

const updatedPopulated =
    await subscriptionRepository.findSubscriptionById(subscriptionId);

if (!updatedPopulated) {
    throw new AppError(
        404,
        'RESOURCE_NOT_FOUND',
        'Subscription not found'
    );
}

  if (
    Array.isArray(updatedPopulated.participants) &&
    updatedPopulated.participants.length > 0
  ) {
    await notifySubscriptionParticipantsSafely(updatedPopulated, {
      type: 'SharedUpdate',
      title: 'Shared subscription updated',
      message: `The details of the shared subscription ${updatedPopulated.name} have been updated.`,
      invitationStatuses: ['Accepted', 'Pending'],
    });
  }

  return formatSubscriptionResponse(updatedPopulated, userId, now);
};

const cancelSubscription = async (
  subscriptionId,
  userId,
  now = new Date(),
  { hideForOwner = false } = {}
) => {
  ensureValidObjectId(subscriptionId);

  const existing = await subscriptionRepository.findSubscriptionById(subscriptionId);
  if (!existing) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
  }

  if (extractIdString(existing.ownerUserId) !== String(userId)) {
    throw new AppError(
      403,
      'NOT_SUBSCRIPTION_OWNER',
      'Only the subscription owner can cancel this subscription'
    );
  }

  if (existing.status === 'Canceled') {
    if (hideForOwner) {
      const hidden =
        await subscriptionRepository.hideCanceledSubscriptionForUser(
          subscriptionId,
          userId
        );

      if (!hidden) {
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
      }

      return { deleted: true };
    }

    throw new AppError(
      400,
      'BUSINESS_RULE_VIOLATION',
      'Subscription is already canceled'
    );
  }

  const canceled = await subscriptionRepository.updateSubscriptionById(
    subscriptionId,
    {
      status: 'Canceled',
      canceledAt: now,
    },
    { status: { $ne: 'Canceled' } },
    {
      $pull: { participants: { invitationStatus: 'Pending' } },
      ...(hideForOwner
        ? { $addToSet: { hiddenForUserIds: userId } }
        : {}),
    }
  );

  if (!canceled) {
    if (hideForOwner) {
      const hidden =
        await subscriptionRepository.hideCanceledSubscriptionForUser(
          subscriptionId,
          userId
        );

      if (hidden) {
        return { deleted: true };
      }
    }

    await handleSubscriptionUpdateConflict(subscriptionId);
  }

  const canceledPopulated = await subscriptionRepository.findSubscriptionById(
    subscriptionId
  );

  if (!canceledPopulated) {
    throw new AppError(
      404,
      'RESOURCE_NOT_FOUND',
      'Subscription not found'
    );
  }

  // include pre-cancel participants so removed pending invitees are still notified
  const participantsToNotify = [
    ...(Array.isArray(existing.participants) ? existing.participants : []),
    ...(Array.isArray(canceledPopulated.participants)
      ? canceledPopulated.participants
      : []),
  ];

  if (participantsToNotify.length > 0) {
    await notifySubscriptionParticipantsSafely(
      {
        _id: canceledPopulated._id,
        ownerUserId: canceledPopulated.ownerUserId,
        participants: participantsToNotify,
      },
      {
        type: 'SharedUpdate',
        title: 'Shared subscription canceled',
        message: `The shared subscription ${canceledPopulated.name} has been canceled by its owner.`,
        invitationStatuses: ['Accepted', 'Pending'],
      }
    );
  }

  return formatSubscriptionResponse(canceledPopulated, userId, now);
};

const deleteSubscription = async (subscriptionId, userId) => {
  ensureValidObjectId(subscriptionId);

  const existing = await subscriptionRepository.findSubscriptionById(subscriptionId);
  if (!existing) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
  }

  if (existing.status === 'Canceled') {
    const hidden =
      await subscriptionRepository.hideCanceledSubscriptionForUser(
        subscriptionId,
        userId
      );

    if (!hidden) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You do not have permission to delete this subscription'
      );
    }

    return { deleted: true };
  }

  if (extractIdString(existing.ownerUserId) !== String(userId)) {
    throw new AppError(
      403,
      'NOT_SUBSCRIPTION_OWNER',
      'Only the subscription owner can delete this subscription'
    );
  }

  await cancelSubscription(
    subscriptionId,
    userId,
    new Date(),
    { hideForOwner: true }
  );
  return { deleted: true };
};

const subscriptionService = {
  calculateNextBillingDate,
  getActiveBillingTerms,
  createSubscription,
  listSubscriptions,
  getSubscriptionById,
  updateSubscription,
  cancelSubscription,
  deleteSubscription,
};

module.exports = {
  getRegularBillingAnchor,
  formatSubscriptionResponse,
  subscriptionService,
  calculateNextBillingDate,
  computeInitialNextBillingDate,
  getActiveBillingTerms,
  calculateCurrentMonthExpectedILS,
  calculateNextInstallmentDate,
  validateInstallmentsRule,
  getSubscriptionChargeOnDate,
  getNextScheduledCharge,
  usesDerivedChargeSchedule,
  getScheduledChargeAmounts,
};

