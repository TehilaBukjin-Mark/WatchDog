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
    toDateInputValue
} from '../../utils/subscriptions.utils.js';

const OFFER_TYPE_OPTIONS = [
    { value: 'none', label: 'No Special Offer (Regular)' },
    { value: 'freeTrial', label: 'Free Trial' },
    { value: 'introductoryPrice', label: 'Introductory Price' }
];

const OFFER_DURATION_MODE_OPTIONS = [
    { value: 'durationDays', label: 'Duration in Days' },
    { value: 'endDate', label: 'Specific End Date' }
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
    const [offerDurationDays, setOfferDurationDays] = useState('14');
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
                setOfferDurationDays('14');
                setOfferPrice(
                    subscriptionToEdit.offer.price !== undefined
                        ? String(subscriptionToEdit.offer.price)
                        : ''
                );
            } else {
                setOfferType('none');
                setOfferStartDate('');
                setOfferDurationMode('durationDays');
                setOfferDurationDays('14');
                setOfferEndDate('');
                setOfferPrice('');
            }
        } else {
            const todayIso = new Date().toISOString().slice(0, 10);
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
            setOfferDurationDays('14');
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
        if (price === '' || !Number.isFinite(numericPrice) || numericPrice < 0) {
            setValidationError('Price must be a valid non-negative number.');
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
                    offerPrice === '' ||
                    !Number.isFinite(introNumericPrice) ||
                    introNumericPrice < 0
                ) {
                    setValidationError('Introductory price must be a non-negative number.');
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
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={isEditMode ? `Edit Subscription — ${subscriptionToEdit.name}` : 'Add New Subscription'}
        >
            {(validationError || apiError) && (
                <Error message={validationError || apiError} />
            )}

            <form onSubmit={handleFormSubmit} noValidate>
                <div className="sub-form-grid">
                    <Input
                        id="sub-name"
                        label="Service / Subscription Name"
                        type="text"
                        placeholder="e.g. Netflix, Spotify, iCloud+"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        disabled={isSubmitting}
                        required
                    />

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
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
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
                            label="Monthly Installments Count (1 = Single Annual Charge, 12 = Monthly Split)"
                            type="number"
                            min="1"
                            max="12"
                            step="1"
                            value={installmentsCount}
                            onChange={(e) => setInstallmentsCount(e.target.value)}
                            disabled={isSubmitting}
                        />
                    </div>
                )}

                <div className="sub-form-section">
                    <Select
                        id="sub-offer-type"
                        label="Promotional Offer (Trial / Introductory)"
                        value={offerType}
                        onChange={(e) => setOfferType(e.target.value)}
                        options={OFFER_TYPE_OPTIONS}
                        disabled={isSubmitting}
                    />

                    {offerType !== 'none' && (
                        <div className="sub-form-grid">
                            <Input
                                id="sub-offer-start"
                                label="Offer Start Date"
                                type="date"
                                value={offerStartDate}
                                onChange={(e) => setOfferStartDate(e.target.value)}
                                disabled={isSubmitting}
                            />

                            <Select
                                id="sub-offer-duration-mode"
                                label="Offer End Calculation"
                                value={offerDurationMode}
                                onChange={(e) => setOfferDurationMode(e.target.value)}
                                options={OFFER_DURATION_MODE_OPTIONS}
                                disabled={isSubmitting}
                            />

                            {offerDurationMode === 'durationDays' ? (
                                <Input
                                    id="sub-offer-days"
                                    label="Duration (Days)"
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
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    placeholder="0.00"
                                    value={offerPrice}
                                    onChange={(e) => setOfferPrice(e.target.value)}
                                    disabled={isSubmitting}
                                />
                            )}
                        </div>
                    )}
                </div>

                {!isEditMode && (
                    <div className="sub-form-section">
                        <Input
                            id="sub-participants"
                            label="Share Subscription With (Optional Emails, comma-separated)"
                            type="text"
                            placeholder="friend1@example.com, friend2@example.com"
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