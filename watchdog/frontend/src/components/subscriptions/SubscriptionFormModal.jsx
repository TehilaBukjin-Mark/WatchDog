import React, { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from '../common/Modal.jsx';
import Button from '../common/Button.jsx';
import Error from '../common/Error.jsx';
import {
    ChoiceField,
    DateField,
    Field,
    FormDialogTitle,
    SelectField
} from '../common/FormDialog.jsx';
import BrandAutocomplete from './BrandAutocomplete.jsx';
import { createBrandIcon } from '../../api/brandfetch.api.js';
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
    isNameReplaced,
    toDateInputValue
} from '../../utils/subscriptions.utils.js';

const OFFER_TYPE_OPTIONS = [
    { value: 'none', label: 'No offer' },
    { value: 'freeTrial', label: 'Free trial' },
    { value: 'introductoryPrice', label: 'Intro price' }
];

const OFFER_DURATION_MODE_OPTIONS = [
    { value: 'durationDays', label: 'Days' },
    { value: 'endDate', label: 'End date' }
];

const CATEGORY_OPTIONS = SUBSCRIPTION_CATEGORIES.map((category) => ({
    value: category,
    label: category
}));

const CURRENCY_SYMBOLS = { ILS: '₪', USD: '$' };

export default function SubscriptionFormModal({
    isOpen,
    onClose,
    onSubmit,
    subscriptionToEdit = null,
    isSubmitting = false,
    apiError = ''
}) {
    const { t, i18n } = useTranslation();
    const isEditMode = Boolean(subscriptionToEdit);

    const [name, setName] = useState('');
    const [icon, setIcon] = useState(null);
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
    const participantsRef = useRef(null);
    const [validationError, setValidationError] = useState('');

    useEffect(() => {
        if (!isOpen) {
            return;
        }

        setValidationError('');

        if (subscriptionToEdit) {
            setName(subscriptionToEdit.name || '');
            setIcon(subscriptionToEdit.icon ?? null);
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
            setIcon(null);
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

    // Several emails share one field, separated by commas.
    const handleAddParticipant = () => {
        const emails = participantEmailsInput.trim().replace(/[\s,;]+$/, '');
        setParticipantEmailsInput(emails ? `${emails}, ` : '');
        participantsRef.current?.focus();
    };

    const handleOfferTypeChange = (nextType) => {
        setOfferType(nextType);

        if (nextType !== 'none' && !offerStartDate) {
            const today = new Date();
            const localToday = new Date(
                today.getTime() - today.getTimezoneOffset() * 60000
            ).toISOString().slice(0, 10);

            setOfferStartDate(localToday);
        }
    };

    // Small edits keep the logo ("Netflix" -> "Netflix Family"); a new name drops it.
    const handleNameChange = (nextName) => {
        if (isNameReplaced(name, nextName)) {
            setIcon(null);
        }

        setName(nextName);
    };

    const handleBrandSelect = (brand) => {
        setName(brand.name);
        setIcon(createBrandIcon(brand.domain));
    };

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
            icon,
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

    const formError = validationError ? t(validationError.key, validationError.params) : apiError;

    return (
        <Modal
            size="lg"
            className="form-dialog"
            isOpen={isOpen}
            onClose={onClose}
            title={isEditMode ? t("subscriptions.editTitle", { name: subscriptionToEdit.name }) : t("subscriptions.addNew")}
            closeLabel={t("common.close")}
            header={(
                <FormDialogTitle
                    action={t(isEditMode ? "subscriptionForm.edit" : "subscriptionForm.new")}
                    subject={t("subscriptionForm.subject")}
                />
            )}
        >
            <form className="form-dialog-form" onSubmit={handleFormSubmit} noValidate>
                <BrandAutocomplete
                    id="sub-name"
                    label={t("subscriptionForm.service")}
                    placeholder={t("subscriptionForm.servicePlaceholder")}
                    value={name}
                    icon={icon}
                    category={category}
                    onChange={handleNameChange}
                    onSelect={handleBrandSelect}
                    onRemoveLogo={() => setIcon(null)}
                    disabled={isSubmitting}
                    required
                />

                <SelectField
                    id="sub-category"
                    label={t("subscriptions.category")}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    options={CATEGORY_OPTIONS.map(option => ({ ...option, label: t(`categories.${option.value}`, { defaultValue: option.label }) }))}
                    disabled={isSubmitting}
                />

                <Field id="sub-price" label={t("subscriptionForm.price")}>
                    <span className="dialog-field-symbol" aria-hidden="true">
                        {CURRENCY_SYMBOLS[currency] || currency}
                    </span>
                    <input
                        id="sub-price"
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={price}
                        onChange={(e) => isValidPriceInput(e.target.value) && setPrice(e.target.value)}
                        disabled={isSubmitting}
                        required
                    />
                    <select
                        id="sub-currency"
                        className="dialog-inline-select"
                        aria-label={t("subscriptions.currency")}
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        disabled={isSubmitting}
                    >
                        {SUBSCRIPTION_CURRENCIES.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.value}
                            </option>
                        ))}
                    </select>
                </Field>

                <SelectField
                    id="sub-frequency"
                    label={t("subscriptionForm.frequency")}
                    value={frequency}
                    onChange={(e) => handleFrequencyChange(e.target.value)}
                    options={SUBSCRIPTION_FREQUENCIES.map(option => ({ ...option, label: t(`frequencies.${option.value}`, { defaultValue: option.label }) }))}
                    disabled={isSubmitting}
                />

                <DateField
                    formatValue={i18n.language === "he" ? formatDate : undefined}
                    id="sub-billing-date"
                    className={isEditMode ? 'form-dialog-wide' : ''}
                    label={t("subscriptionForm.firstBilling")}
                    value={originalBillingDate}
                    onChange={(e) => setOriginalBillingDate(e.target.value)}
                    disabled={isSubmitting}
                    required
                />

                {!isEditMode && (
                    <Field id="sub-participants" label={t("subscriptionForm.invite")}>
                        <input
                            ref={participantsRef}
                            id="sub-participants"
                            type="text"
                            dir="ltr"
                            placeholder="friend@email.com"
                            value={participantEmailsInput}
                            onChange={(e) => setParticipantEmailsInput(e.target.value)}
                            disabled={isSubmitting}
                        />
                        <button
                            type="button"
                            className="dialog-field-add"
                            aria-label={t("subscriptionForm.addEmail")}
                            onClick={handleAddParticipant}
                            disabled={isSubmitting}
                        >
                            <Plus size={15} aria-hidden="true" />
                        </button>
                    </Field>
                )}

                {frequency === 'yearly' && (
                    <>
                        <Field id="sub-installments" label={t("subscriptionForm.installments")}>
                            <input
                                id="sub-installments"
                                type="number"
                                min="1"
                                max="12"
                                step="1"
                                value={installmentsCount}
                                onChange={(e) => setInstallmentsCount(e.target.value)}
                                disabled={isSubmitting}
                            />
                        </Field>
                        <div className="form-dialog-note">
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
                    </>
                )}

                <ChoiceField
                    label={t("subscriptionForm.specialOffer")}
                    name="sub-offer-type"
                    options={OFFER_TYPE_OPTIONS.map(option => ({ ...option, label: t(`subscriptionForm.${option.value}`) }))}
                    value={offerType}
                    onChange={handleOfferTypeChange}
                    disabled={isSubmitting}
                />

                {offerType !== 'none' && (
                    <>
                        <DateField
                            formatValue={i18n.language === "he" ? formatDate : undefined}
                            id="sub-offer-start"
                            label={t("subscriptionForm.offerStarts")}
                            value={offerStartDate}
                            onChange={(e) => setOfferStartDate(e.target.value)}
                            disabled={isSubmitting}
                        />

                        <ChoiceField
                            className="dialog-choices--compact"
                            label={t("subscriptionForm.offerLength")}
                            name="sub-offer-duration-mode"
                            options={OFFER_DURATION_MODE_OPTIONS.map(option => ({ ...option, label: t(`subscriptionForm.${option.value}`) }))}
                            value={offerDurationMode}
                            onChange={setOfferDurationMode}
                            disabled={isSubmitting}
                        />

                        {offerDurationMode === 'durationDays' ? (
                            <Field id="sub-offer-days" label={t("subscriptionForm.numberOfDays")}>
                                <input
                                    id="sub-offer-days"
                                    type="number"
                                    min="1"
                                    step="1"
                                    placeholder={t("subscriptionForm.daysPlaceholder")}
                                    value={offerDurationDays}
                                    onChange={(e) => setOfferDurationDays(e.target.value)}
                                    disabled={isSubmitting}
                                />
                            </Field>
                        ) : (
                            <DateField
                                formatValue={i18n.language === "he" ? formatDate : undefined}
                                id="sub-offer-end"
                                label={t("subscriptionForm.offerEnds")}
                                value={offerEndDate}
                                onChange={(e) => setOfferEndDate(e.target.value)}
                                disabled={isSubmitting}
                            />
                        )}

                        {offerType === 'introductoryPrice' && (
                            <Field
                                id="sub-offer-price"
                                label={t("subscriptionForm.introPriceCurrency", { currency })}
                            >
                                <span className="dialog-field-symbol" aria-hidden="true">
                                    {CURRENCY_SYMBOLS[currency] || currency}
                                </span>
                                <input
                                    id="sub-offer-price"
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="0.00"
                                    value={offerPrice}
                                    onChange={(e) => isValidPriceInput(e.target.value) && setOfferPrice(e.target.value)}
                                    disabled={isSubmitting}
                                />
                            </Field>
                        )}
                    </>
                )}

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
                    <div className="form-dialog-note form-dialog-wide">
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
                                    ? t("subscriptions.amountOnDate", { amount: formatCurrency(
                                        Number(price) / (frequency === 'yearly'
                                            ? Number(installmentsCount)
                                            : 1),
                                        currency
                                    ), date: formatDate(getOfferEndDate(
                                        offerStartDate || originalBillingDate,
                                        offerDurationMode,
                                        offerDurationDays,
                                        offerEndDate
                                    )) })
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

                {formError && <Error message={formError} />}

                <div className="form-dialog-actions">
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={onClose}
                        disabled={isSubmitting}
                    >
                        {t("common.cancel")}
                    </Button>
                    <Button
                        type="submit"
                        className="form-dialog-submit"
                        disabled={isSubmitting}
                        aria-label={isSubmitting
                            ? undefined
                            : isEditMode ? t("subscriptions.saveChanges") : t("subscriptions.createSubscription")}
                    >
                        {isSubmitting
                            ? t("subscriptions.saving")
                            : isEditMode
                            ? t("subscriptionForm.saveChanges")
                            : t("subscriptionForm.createSubscription")}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
