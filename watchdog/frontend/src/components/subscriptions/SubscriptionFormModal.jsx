import { useTranslation } from 'react-i18next';
import React, { useEffect, useState } from 'react';
import Modal from '../common/Modal.jsx';
import Button from '../common/Button.jsx';
import Error from '../common/Error.jsx';
import { Input, Select } from '../common/FormControls.jsx';
import { isValidEmail } from '../../utils/auth.utils.js';
import {
    SUBSCRIPTION_CATEGORIES,
    SUBSCRIPTION_CURRENCIES,
    SUBSCRIPTION_FREQUENCIES,
    formatCurrency,
    formatDate,
    getFrequencyLabel,
    isValidPriceInput,
    isValidPrice,
    getOfferEndDate,
    toDateInputValue
} from '../../utils/subscriptions.utils.js';

const OFFER_TYPE_OPTIONS = [
    { value: 'none', label: 'No Offer' },
    { value: 'freeTrial', label: 'Free Trial' },
    { value: 'introductoryPrice', label: 'Introductory Price' }
];

const OFFER_DURATION_MODE_OPTIONS = [
    { value: 'durationDays', label: 'Number of Days' },
    { value: 'endDate', label: 'End Date' }
];

const CATEGORY_OPTIONS = SUBSCRIPTION_CATEGORIES.map((category) => ({
    value: category,
    label: category
}));

export default function SubscriptionFormModal({
    isOpen,
    onClose,
    onSubmit,
    subscriptionToEdit = null,
    isSubmitting = false,
    apiError = ''
}) {
    const { t } = useTranslation();
    const isEditMode = Boolean(subscriptionToEdit);

    const [name, setName] = useState('');
    const [category, setCategory] = useState('Other');
    const [price, setPrice] = useState('');
    const [currency, setCurrency] = useState('ILS');
    const [frequency, setFrequency] = useState('monthly');
    const [installmentsCount, setInstallmentsCount] = useState('1');
    const [originalBillingDate, setOriginalBillingDate] = useState('');

    // Offer fields
    const [offerType, setOfferType] = useState('none');
    const [offerStartDate, setOfferStartDate] = useState('');
    const [offerDurationMode, setOfferDurationMode] = useState('durationDays');
    const [offerDurationDays, setOfferDurationDays] = useState('');
    const [offerEndDate, setOfferEndDate] = useState('');
    const [offerPrice, setOfferPrice] = useState('');

    // Shared invite emails (Create mode only)
    const [participantEmailsInput, setParticipantEmailsInput] = useState('');
    const [validationError, setValidationError] = useState('');

    useEffect(() => {
        if (!isOpen) {
            return;
        }

        setValidationError('');

        if (subscriptionToEdit) {
            setName(subscriptionToEdit.name || '');
            setCategory(subscriptionToEdit.category || 'Other');
            setPrice(
                subscriptionToEdit.price !== undefined ? String(subscriptionToEdit.price) : ''
            );
            setCurrency(subscriptionToEdit.currency || 'ILS');
            setFrequency(subscriptionToEdit.frequency || 'monthly');
            setInstallmentsCount(String(subscriptionToEdit.installmentsCount || 1));
            setOriginalBillingDate(toDateInputValue(subscriptionToEdit.originalBillingDate));
            setParticipantEmailsInput('');

            if (subscriptionToEdit.offer) {
                setOfferType(subscriptionToEdit.offer.type || 'freeTrial');
                setOfferStartDate(toDateInputValue(subscriptionToEdit.offer.startDate));
                setOfferDurationMode('endDate');
                setOfferEndDate(toDateInputValue(subscriptionToEdit.offer.endDate));
                setOfferDurationDays('');
                setOfferPrice(
                    subscriptionToEdit.offer.price !== undefined
                        ? String(subscriptionToEdit.offer.price)
                        : ''
                );
            } else {
                setOfferType('none');
                setOfferStartDate('');
                setOfferDurationMode('durationDays');
                setOfferDurationDays('');
                setOfferEndDate('');
                setOfferPrice('');
            }
        } else {
            const today = new Date();
            const todayIso = new Date(
                today.getTime() - today.getTimezoneOffset() * 60000
            ).toISOString().slice(0, 10);
            setName('');
            setCategory('Other');
            setPrice('');
            setCurrency('ILS');
            setFrequency('monthly');
            setInstallmentsCount('1');
            setOriginalBillingDate(todayIso);
            setOfferType('none');
            setOfferStartDate(todayIso);
            setOfferDurationMode('durationDays');
            setOfferDurationDays('');
            setOfferEndDate('');
            setOfferPrice('');
            setParticipantEmailsInput('');
        }
    }, [isOpen, subscriptionToEdit]);

    const handleFrequencyChange = (nextFrequency) => {
        setFrequency(nextFrequency);
        if (nextFrequency !== 'yearly') {
            setInstallmentsCount('1');
        }
    };

    const handleFormSubmit = async (event) => {
        event.preventDefault();
        setValidationError('');

        if (!name.trim()) {
            setValidationError({ key: "subscriptions.nameRequired" });
            return;
        }

        const numericPrice = Number(price);
        if (!isValidPrice(price)) {
            setValidationError({ key: "subscriptions.invalidPrice" });
            return;
        }

        if (!originalBillingDate) {
            setValidationError({ key: "subscriptions.billingDateRequired" });
            return;
        }

        const parsedInstallments = frequency === 'yearly' ? Number(installmentsCount) : 1;
        if (
            !Number.isInteger(parsedInstallments) ||
            parsedInstallments < 1 ||
            parsedInstallments > 12
        ) {
            setValidationError({ key: "subscriptions.invalidInstallments" });
            return;
        }

        let offerPayload = null;
        if (offerType !== 'none') {
            const effectiveStart = offerStartDate || originalBillingDate;
            offerPayload = {
                type: offerType,
                startDate: new Date(`${effectiveStart}T00:00:00.000Z`).toISOString(),
                currency,
                frequency
            };

            if (offerDurationMode === 'durationDays') {
                const days = Number(offerDurationDays);
                if (!Number.isInteger(days) || days < 1) {
                    setValidationError({ key: "subscriptions.invalidDuration" });
                    return;
                }
                offerPayload.durationDays = days;
            } else {
                if (!offerEndDate) {
                    setValidationError({ key: "subscriptions.endDateRequired" });
                    return;
                }
                if (offerEndDate < effectiveStart) {
                    setValidationError({ key: "subscriptions.invalidEndDate" });
                    return;
                }
                offerPayload.endDate = new Date(`${offerEndDate}T00:00:00.000Z`).toISOString();
            }

            if (offerType === 'freeTrial') {
                offerPayload.price = 0;
            } else {
                const introNumericPrice = Number(offerPrice);
                if (
                    !isValidPrice(offerPrice)
                ) {
                    setValidationError({ key: "subscriptions.invalidIntroPrice" });
                    return;
                }
                offerPayload.price = introNumericPrice;
            }
        }

        const payload = {
            name: name.trim(),
            category,
            price: numericPrice,
            currency,
            frequency,
            installmentsCount: parsedInstallments,
            originalBillingDate: new Date(`${originalBillingDate}T00:00:00.000Z`).toISOString(),
            offer: offerPayload
        };

        if (!isEditMode && participantEmailsInput.trim()) {
            const parsedEmails = participantEmailsInput
                .split(/[\s,;]+/)
                .map((item) => item.trim().toLowerCase())
                .filter(Boolean);

            const invalidEmail = parsedEmails.find((email) => !isValidEmail(email));
            if (invalidEmail) {
                setValidationError({ key: "subscriptions.invalidParticipantEmail", params: { email: invalidEmail } });
                return;
            }

            if (parsedEmails.length > 0) {
                payload.participantEmails = [...new Set(parsedEmails)];
            }
        }

        await onSubmit(payload);
    };

    return (
        <Modal size="lg" showPaw
            isOpen={isOpen}
            onClose={onClose}
            title={isEditMode ? t("subscriptions.editTitle", { name: subscriptionToEdit.name }) : t("subscriptions.addNew")}
        >
            {(validationError || apiError) && (
                <Error message={validationError ? t(validationError.key, validationError.params) : apiError} />
            )}

            <form onSubmit={handleFormSubmit} noValidate>
                <div className="sub-form-grid">
                    <Input
                        id="sub-name"
                        label={t("subscriptions.serviceName")}
                        type="text"
                        placeholder={t("subscriptions.namePlaceholder")}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        disabled={isSubmitting}
                        required
                    />

                    <Select
                        id="sub-category"
                        label={t("subscriptions.category")}
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        options={CATEGORY_OPTIONS.map(option => ({ ...option, label: t(`categories.${option.value}`, { defaultValue: option.label }) }))}
                        disabled={isSubmitting}
                    />

                    <Input
                        id="sub-price"
                        label={t("subscriptions.regularPrice")}
                        type="text" inputMode="decimal"
                        placeholder="0.00"
                        value={price}
                        onChange={(e) => isValidPriceInput(e.target.value) && setPrice(e.target.value)}
                        disabled={isSubmitting}
                        required
                    />

                    <Select
                        id="sub-currency"
                        label={t("subscriptions.currency")}
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        options={SUBSCRIPTION_CURRENCIES}
                        disabled={isSubmitting}
                    />

                    <Select
                        id="sub-frequency"
                        label={t("subscriptions.frequency")}
                        value={frequency}
                        onChange={(e) => handleFrequencyChange(e.target.value)}
                        options={SUBSCRIPTION_FREQUENCIES.map(option => ({ ...option, label: t(`frequencies.${option.value}`, { defaultValue: option.label }) }))}
                        disabled={isSubmitting}
                    />

                    <Input
                        id="sub-billing-date"
                        label={t("subscriptions.originalBillingDate")}
                        type="date"
                        value={originalBillingDate}
                        onChange={(e) => setOriginalBillingDate(e.target.value)}
                        disabled={isSubmitting}
                        required
                    />
                </div>

                {frequency === 'yearly' && (
                    <div className="sub-form-callout">
                        <Input
                            id="sub-installments"
                            label={t("subscriptions.numberOfInstallments")}
                            type="number"
                            min="1"
                            max="12"
                            step="1"
                            value={installmentsCount}
                            onChange={(e) => setInstallmentsCount(e.target.value)}
                            disabled={isSubmitting}
                        />
                        <small>
                            {t("subscriptions.installmentHelp")}
                        </small>
                        {isValidPrice(price) &&
                            Number.isInteger(Number(installmentsCount)) &&
                            Number(installmentsCount) >= 1 &&
                            Number(installmentsCount) <= 12 && (
                                <p>
                                    <strong>
                                        {Number(installmentsCount) === 1
                                            ? t("subscriptions.annualPayment", { amount: formatCurrency(Number(price), currency) })
                                            : t("subscriptions.monthlyInstallments", { count: Number(installmentsCount), amount: formatCurrency(Number(price) / Number(installmentsCount), currency) })}
                                    </strong>
                                </p>
                            )}
                    </div>
                )}

                <div className="sub-form-section">
                    <fieldset className="form-control">
                        <legend>{t("subscriptions.specialOffer")}</legend>
                        {OFFER_TYPE_OPTIONS.map((option) => (
                            <label key={option.value} className="sub-radio-option">
                                <input
                                    type="radio"
                                    name="sub-offer-type"
                                    value={option.value}
                                    checked={offerType === option.value}
                                    onChange={(e) => {
                                        const nextType = e.target.value;
                                        setOfferType(nextType);

                                        if (nextType !== 'none' && !offerStartDate) {
                                            const today = new Date();
                                            const localToday = new Date(
                                                today.getTime() - today.getTimezoneOffset() * 60000
                                            ).toISOString().slice(0, 10);

                                            setOfferStartDate(localToday);
                                        }
                                    }}
                                    disabled={isSubmitting}
                                />
                                {t(({ none: "subscriptions.offerNone", freeTrial: "subscriptions.offerTrial", introductoryPrice: "subscriptions.offerIntro", durationDays: "subscriptions.numberOfDays", endDate: "subscriptions.endDate" })[option.value], { defaultValue: option.label })}
                            </label>
                        ))}
                    </fieldset>

                    {offerType !== 'none' && (
                        <div className="sub-form-grid">
                            <Input
                                id="sub-offer-start"
                                label={t("subscriptions.startDate")}
                                type="date"
                                value={offerStartDate}
                                onChange={(e) => setOfferStartDate(e.target.value)}
                                disabled={isSubmitting}
                            />

                            <fieldset className="form-control">
                                <legend>{t("subscriptions.offerDuration")}</legend>
                                {OFFER_DURATION_MODE_OPTIONS.map((option) => (
                                    <label key={option.value} className="sub-radio-option">
                                        <input
                                            type="radio"
                                            name="sub-offer-duration-mode"
                                            value={option.value}
                                            checked={offerDurationMode === option.value}
                                            onChange={(e) => setOfferDurationMode(e.target.value)}
                                            disabled={isSubmitting}
                                        />
                                        {t(({ none: "subscriptions.offerNone", freeTrial: "subscriptions.offerTrial", introductoryPrice: "subscriptions.offerIntro", durationDays: "subscriptions.numberOfDays", endDate: "subscriptions.endDate" })[option.value], { defaultValue: option.label })}
                                    </label>
                                ))}
                            </fieldset>

                            {offerDurationMode === 'durationDays' ? (
                                <Input
                                    id="sub-offer-days"
                                    label={t("subscriptions.numberOfDays")}
                                    type="number"
                                    min="1"
                                    step="1"
                                    value={offerDurationDays}
                                    onChange={(e) => setOfferDurationDays(e.target.value)}
                                    disabled={isSubmitting}
                                />
                            ) : (
                                <Input
                                    id="sub-offer-end"
                                    label={t("subscriptions.offerEndDate")}
                                    type="date"
                                    value={offerEndDate}
                                    onChange={(e) => setOfferEndDate(e.target.value)}
                                    disabled={isSubmitting}
                                />
                            )}

                            {offerType === 'introductoryPrice' && (
                                <Input
                                    id="sub-offer-price"
                                    label={t("subscriptions.introPriceCurrency", { currency })}
                                    type="text" inputMode="decimal"
                                    placeholder="0.00"
                                    value={offerPrice}
                                    onChange={(e) => isValidPriceInput(e.target.value) && setOfferPrice(e.target.value)}
                                    disabled={isSubmitting}
                                />
                            )}
                        </div>
                    )}
                </div>

                {offerType !== 'none' &&
                    isValidPrice(price) &&
                    (offerStartDate || originalBillingDate) &&
                    (offerDurationMode === 'durationDays'
                        ? Number.isInteger(Number(offerDurationDays)) &&
                          Number(offerDurationDays) >= 1
                        : Boolean(offerEndDate) &&
                          offerEndDate >= (offerStartDate || originalBillingDate)) &&
                    (offerType === 'freeTrial' || isValidPrice(offerPrice)) &&
                    (frequency !== 'yearly' ||
                        (Number.isInteger(Number(installmentsCount)) &&
                         Number(installmentsCount) >= 1 &&
                         Number(installmentsCount) <= 12)) && (
                    <div className="sub-form-callout">
                        <strong>{t("subscriptions.offerSummary")}</strong>
                        <p>
                            {t("subscriptions.offerPrice")} {offerType === 'freeTrial'
                                ? formatCurrency(0, currency)
                                : isValidPrice(offerPrice)
                                    ? formatCurrency(Number(offerPrice), currency)
                                    : t("subscriptions.notEntered")}
                        </p>
                        <p>
                            {t("subscriptions.offerEnds")} {formatDate(getOfferEndDate(
                                offerStartDate || originalBillingDate,
                                offerDurationMode,
                                offerDurationDays,
                                offerEndDate
                            ))}
                        </p>
                        {offerType === 'freeTrial' && (
                            <p>
                                {t("subscriptions.firstPaidCharge")} {isValidPrice(price) &&
                                    getOfferEndDate(
                                        offerStartDate || originalBillingDate,
                                        offerDurationMode,
                                        offerDurationDays,
                                        offerEndDate
                                    ) &&
                                    (frequency !== 'yearly' ||
                                        (Number.isInteger(Number(installmentsCount)) &&
                                            Number(installmentsCount) >= 1 &&
                                            Number(installmentsCount) <= 12))
                                    ? `${formatCurrency(
                                        Number(price) / (frequency === 'yearly'
                                            ? Number(installmentsCount)
                                            : 1),
                                        currency
                                    )} on ${formatDate(getOfferEndDate(
                                        offerStartDate || originalBillingDate,
                                        offerDurationMode,
                                        offerDurationDays,
                                        offerEndDate
                                    ))}`
                                    : t("subscriptions.notAvailable")}
                            </p>
                        )}
                        <p>
                            {t("subscriptions.regularAfterOffer")} {isValidPrice(price)
                                ? `${formatCurrency(Number(price), currency)} / ${t(`frequencies.${frequency}`, { defaultValue: getFrequencyLabel(frequency) })}`
                                : t("subscriptions.notEntered")}
                        </p>
                    </div>
                )}

                {!isEditMode && (
                    <div className="sub-form-section">
                        <Input
                            id="sub-participants"
                            label={t("subscriptions.invitePeople")}
                            type="text"
                            placeholder="friend@example.com, another@example.com"
                            value={participantEmailsInput}
                            onChange={(e) => setParticipantEmailsInput(e.target.value)}
                            disabled={isSubmitting}
                        />
                    </div>
                )}

                <div className="sub-form-actions">
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={onClose}
                        disabled={isSubmitting}
                    >
                        {t("common.cancel")}
                    </Button>
                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting
                            ? t("subscriptions.saving")
                            : isEditMode
                            ? t("subscriptions.saveChanges")
                            : t("subscriptions.createSubscription")}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}