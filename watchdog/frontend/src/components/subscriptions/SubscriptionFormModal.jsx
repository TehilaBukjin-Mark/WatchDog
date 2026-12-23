import React, { useEffect, useState } from 'react';
import Modal from '../common/Modal.jsx';
import Button from '../common/Button.jsx';
import Error from '../common/Error.jsx';
import { Input, Select } from '../common/FormControls.jsx';
import BrandAutocomplete from './BrandAutocomplete.jsx';
import BrandLogo from './BrandLogo.jsx';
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
            setValidationError('Subscription name is required.');
            return;
        }

        const numericPrice = Number(price);
        if (!isValidPrice(price)) {
            setValidationError('Price must be non-negative with up to two decimal places.');
            return;
        }

        if (!originalBillingDate) {
            setValidationError('Original billing date is required.');
            return;
        }

        const parsedInstallments = frequency === 'yearly' ? Number(installmentsCount) : 1;
        if (
            !Number.isInteger(parsedInstallments) ||
            parsedInstallments < 1 ||
            parsedInstallments > 12
        ) {
            setValidationError('Installments count must be a whole number between 1 and 12.');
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
                    setValidationError('Offer duration in days must be at least 1.');
                    return;
                }
                offerPayload.durationDays = days;
            } else {
                if (!offerEndDate) {
                    setValidationError('Offer end date is required.');
                    return;
                }
                if (offerEndDate < effectiveStart) {
                    setValidationError('Offer end date must be on or after the start date.');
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
                    setValidationError('Introductory price must be non-negative with up to two decimal places.');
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
                setValidationError(`Invalid participant email: ${invalidEmail}`);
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
            title={isEditMode ? `Edit Subscription — ${subscriptionToEdit.name}` : 'Add New Subscription'}
        >
            {(validationError || apiError) && (
                <Error message={validationError || apiError} />
            )}

            <form onSubmit={handleFormSubmit} noValidate>
                <div className="sub-form-grid">
                    <div>
                        <BrandAutocomplete
                            id="sub-name"
                            label="Service / Subscription Name"
                            type="text"
                            placeholder="e.g. Netflix, Spotify, iCloud+"
                            value={name}
                            onChange={(nextName) => {
                                setName(nextName);
                                setIcon(null);
                            }}
                            onSelect={(brand) => {
                                setName(brand.name);
                                setIcon(createBrandIcon(brand.domain));
                            }}
                            disabled={isSubmitting}
                            required
                        />

                        {icon && (
                            <div className="sub-brand-preview">
                                <BrandLogo
                                    icon={icon}
                                    category={category}
                                    size={32}
                                />
                                <span>Selected brand</span>
                                <button
                                    type="button"
                                    onClick={() => setIcon(null)}
                                    disabled={isSubmitting}
                                >
                                    Remove logo
                                </button>
                            </div>
                        )}
                    </div>

                    <Select
                        id="sub-category"
                        label="Category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        options={CATEGORY_OPTIONS}
                        disabled={isSubmitting}
                    />

                    <Input
                        id="sub-price"
                        label="Regular Price"
                        type="text" inputMode="decimal"
                        placeholder="0.00"
                        value={price}
                        onChange={(e) => isValidPriceInput(e.target.value) && setPrice(e.target.value)}
                        disabled={isSubmitting}
                        required
                    />

                    <Select
                        id="sub-currency"
                        label="Currency"
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        options={SUBSCRIPTION_CURRENCIES}
                        disabled={isSubmitting}
                    />

                    <Select
                        id="sub-frequency"
                        label="Billing Frequency"
                        value={frequency}
                        onChange={(e) => handleFrequencyChange(e.target.value)}
                        options={SUBSCRIPTION_FREQUENCIES}
                        disabled={isSubmitting}
                    />

                    <Input
                        id="sub-billing-date"
                        label="Original Billing Date"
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
                            label="Number of Installments"
                            type="number"
                            min="1"
                            max="12"
                            step="1"
                            value={installmentsCount}
                            onChange={(e) => setInstallmentsCount(e.target.value)}
                            disabled={isSubmitting}
                        />
                        <small>
                            Choose one annual payment or up to 12 monthly installments.
                        </small>
                        {isValidPrice(price) &&
                            Number.isInteger(Number(installmentsCount)) &&
                            Number(installmentsCount) >= 1 &&
                            Number(installmentsCount) <= 12 && (
                                <p>
                                    <strong>
                                        {Number(installmentsCount) === 1
                                            ? `${formatCurrency(Number(price), currency)} in one annual payment`
                                            : `${installmentsCount} monthly installments of approximately ${formatCurrency(Number(price) / Number(installmentsCount), currency)}`}
                                    </strong>
                                </p>
                            )}
                    </div>
                )}

                <div className="sub-form-section">
                    <fieldset className="form-control">
                        <legend>Special Offer</legend>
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
                                {option.label}
                            </label>
                        ))}
                    </fieldset>

                    {offerType !== 'none' && (
                        <div className="sub-form-grid">
                            <Input
                                id="sub-offer-start"
                                label="Start Date"
                                type="date"
                                value={offerStartDate}
                                onChange={(e) => setOfferStartDate(e.target.value)}
                                disabled={isSubmitting}
                            />

                            <fieldset className="form-control">
                                <legend>Offer Duration</legend>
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
                                        {option.label}
                                    </label>
                                ))}
                            </fieldset>

                            {offerDurationMode === 'durationDays' ? (
                                <Input
                                    id="sub-offer-days"
                                    label="Number of Days"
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
                                    label="Offer End Date"
                                    type="date"
                                    value={offerEndDate}
                                    onChange={(e) => setOfferEndDate(e.target.value)}
                                    disabled={isSubmitting}
                                />
                            )}

                            {offerType === 'introductoryPrice' && (
                                <Input
                                    id="sub-offer-price"
                                    label={`Introductory Price (${currency})`}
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
                        <strong>Offer Summary</strong>
                        <p>
                            Offer price: {offerType === 'freeTrial'
                                ? formatCurrency(0, currency)
                                : isValidPrice(offerPrice)
                                    ? formatCurrency(Number(offerPrice), currency)
                                    : 'Not entered'}
                        </p>
                        <p>
                            Offer ends: {formatDate(getOfferEndDate(
                                offerStartDate || originalBillingDate,
                                offerDurationMode,
                                offerDurationDays,
                                offerEndDate
                            ))}
                        </p>
                        {offerType === 'freeTrial' && (
                            <p>
                                First paid charge: {isValidPrice(price) &&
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
                                    : 'Not available yet'}
                            </p>
                        )}
                        <p>
                            Regular price after offer: {isValidPrice(price)
                                ? `${formatCurrency(Number(price), currency)} / ${getFrequencyLabel(frequency)}`
                                : 'Not entered'}
                        </p>
                    </div>
                )}

                {!isEditMode && (
                    <div className="sub-form-section">
                        <Input
                            id="sub-participants"
                            label="Invite People (Optional)"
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
                        Cancel
                    </Button>
                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting
                            ? 'Saving...'
                            : isEditMode
                            ? 'Save Changes'
                            : 'Create Subscription'}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}