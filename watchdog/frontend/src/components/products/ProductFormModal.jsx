import { formatLocalizedDate } from '../../i18n/formatters.js';
import { localizeMessage } from '../../i18n/messages.js';
import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import Button from '../common/Button';
import {
    ChoiceField,
    DateField,
    Field,
    FormDialogTitle,
} from '../common/FormDialog.jsx';
import {
    MAX_PRODUCT_DOCUMENTS,
    MAX_FILE_SIZE_MB,
    DOCUMENT_TYPE_OPTIONS,
    WARRANTY_DURATION_UNITS,
} from '../../constants/product.constants';
import {
    calculateWarrantyEndDateFromDuration,
    formatShortMonthDate,
    toDateInputValue,
    validateSingleDocumentFile,
    formatFileSize,
} from '../../utils/products.utils';

const WARRANTY_MODE_OPTIONS = [
    { value: 'duration', label: 'By length' },
    { value: 'endDate', label: 'By end date' },
];

function buildInitialForm(product) {
    if (!product) {
        const today = new Date().toISOString().slice(0, 10);
        return {
            name: '',
            purchaseDate: today,
            warrantyMode: 'duration', // 'duration' | 'endDate'
            warrantyDurationValue: '12',
            warrantyDurationUnit: 'months',
            warrantyEndDate: '',
            storeName: '',
            notes: '',
        };
    }

    return {
        name: product.name || '',
        purchaseDate: toDateInputValue(product.purchaseDate),
        warrantyMode: 'endDate',
        warrantyDurationValue: '12',
        warrantyDurationUnit: 'months',
        warrantyEndDate: toDateInputValue(product.warrantyEndDate),
        storeName: product.storeName || '',
        notes: product.notes || '',
    };
}

export default function ProductFormModal({
    isOpen,
    onClose,
    onSubmit,
    initialProduct = null,
    submitting = false,
}) {
    const isEditMode = Boolean(initialProduct);
    const { t, i18n } = useTranslation();

    const [form, setForm] = useState(() => buildInitialForm(initialProduct));
    const [attachments, setAttachments] = useState([]);
    const [fieldErrors, setFieldErrors] = useState({});
    const [fileError, setFileError] = useState('');
    const [isDragging, setIsDragging] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        setForm(buildInitialForm(initialProduct));
        setAttachments([]);
        setFieldErrors({});
        setFileError('');
        setIsDragging(false);
    }, [isOpen, initialProduct]);

    const calculatedPreviewDate = useMemo(() => {
        if (form.warrantyMode !== 'duration') return null;
        const end = calculateWarrantyEndDateFromDuration(
            form.purchaseDate,
            form.warrantyDurationValue,
            form.warrantyDurationUnit
        );
        return end ? (i18n.language === "he" ? formatLocalizedDate(end.toISOString(), "he") : formatShortMonthDate(end.toISOString())) : null;
    }, [form.warrantyMode, form.purchaseDate, form.warrantyDurationValue, form.warrantyDurationUnit, i18n.language]);

    if (!isOpen) return null;

    const handleChange = (field, value) => {
        setForm((prev) => ({ ...prev, [field]: value }));
        if (fieldErrors[field]) {
            setFieldErrors((prev) => ({ ...prev, [field]: '' }));
        }
    };

    const handleAddFiles = (incomingList) => {
        setFileError('');
        const files = Array.from(incomingList || []);
        if (files.length === 0) return;

        const remainingSlots = MAX_PRODUCT_DOCUMENTS - attachments.length;
        if (remainingSlots <= 0) {
            setFileError(`You can attach up to ${MAX_PRODUCT_DOCUMENTS} documents per product`);
            return;
        }

        const nextAttachments = [...attachments];
        const errors = [];

        for (const file of files.slice(0, remainingSlots)) {
            const defaultType = 'Receipt';
            const validationMsg = validateSingleDocumentFile(file, defaultType);
            if (validationMsg) {
                errors.push(validationMsg);
                continue;
            }
            nextAttachments.push({
                id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
                file,
                type: defaultType,
            });
        }

        if (files.length > remainingSlots) {
            errors.push(`Some files were not added. The limit is ${MAX_PRODUCT_DOCUMENTS} files per product`);
        }

        setAttachments(nextAttachments);
        if (errors.length > 0) {
            setFileError(errors.join(' • '));
        }
    };

    const handleAttachmentTypeChange = (id, nextType) => {
        setFileError('');
        setAttachments((prev) =>
            prev.map((item) => {
                if (item.id !== id) return item;
                const validationMsg = validateSingleDocumentFile(item.file, nextType);
                if (validationMsg) {
                    setFileError(validationMsg);
                    return item;
                }
                return { ...item, type: nextType };
            })
        );
    };

    const handleRemoveAttachment = (id) => {
        setFileError('');
        setAttachments((prev) => prev.filter((item) => item.id !== id));
    };

    const validateForm = () => {
        const errors = {};

        if (!form.name.trim()) {
            errors.name = 'Please enter a product name';
        }

        if (!form.purchaseDate) {
            errors.purchaseDate = 'Please select a purchase date';
        } else if (form.purchaseDate > new Date().toISOString().slice(0, 10)) {
            errors.purchaseDate = 'Purchase date cannot be in the future';
        }

        if (form.warrantyMode === 'endDate') {
            if (!form.warrantyEndDate) {
                errors.warrantyEndDate = 'Please select a warranty expiration date';
            } else if (form.purchaseDate && form.warrantyEndDate < form.purchaseDate) {
                errors.warrantyEndDate = 'Warranty expiration cannot be before the purchase date';
            }
        } else {
            const durationNum = Number(form.warrantyDurationValue);
            if (!Number.isSafeInteger(durationNum) || durationNum <= 0) {
                errors.warrantyDurationValue = 'Warranty duration must be a positive integer';
            } else if (
                form.purchaseDate &&
                !calculateWarrantyEndDateFromDuration(
                    form.purchaseDate,
                    durationNum,
                    form.warrantyDurationUnit
                )
            ) {
                errors.warrantyDurationValue = 'Warranty duration must produce a valid expiration date';
            }
        }

        setFieldErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!validateForm()) return;

        const payload = {
            name: form.name.trim(),
            purchaseDate: form.purchaseDate,
            storeName: form.storeName.trim() || null,
            notes: form.notes.trim() || null,
        };

        if (form.warrantyMode === 'endDate') {
            payload.warrantyEndDate = form.warrantyEndDate;
        } else {
            payload.warrantyDurationValue = Number(form.warrantyDurationValue);
            payload.warrantyDurationUnit = form.warrantyDurationUnit;
        }

        await onSubmit(payload, isEditMode ? [] : attachments);
    };

    return (
        <div className="modal-overlay">
            <div
                className="modal form-dialog"
                role="dialog"
                aria-modal="true"
                aria-label={isEditMode ? t("products.editDialog", { defaultValue: "Edit Product & Warranty" }) : t("products.addDialog", { defaultValue: "Add Product & Warranty" })}
            >
                <div className="modal-header">
                    <FormDialogTitle
                        action={isEditMode ? t("products.editAction", { defaultValue: "Edit" }) : t("products.newAction", { defaultValue: "New" })}
                        subject={t("products.subject", { defaultValue: "product" })}
                    />
                    <button
                        type="button"
                        className="modal-close"
                        onClick={onClose}
                        disabled={submitting}
                        aria-label={t("products.close", { defaultValue: "Close" })}
                    >
                        <X size={18} />
                    </button>
                </div>

                <div className="modal-content">
                    <form noValidate onSubmit={handleSubmit} className="form-dialog-form">
                        <Field id="product-name" label={t("products.product", { defaultValue: "Product" })} error={fieldErrors.name}>
                            <input
                                id="product-name"
                                type="text"
                                dir="auto"
                                value={form.name}
                                onChange={(e) => handleChange('name', e.target.value)}
                                placeholder={t("products.nameExample", { defaultValue: "e.g. MacBook Pro" })}
                                aria-invalid={fieldErrors.name ? true : undefined}
                                aria-describedby={fieldErrors.name ? 'product-name-error' : undefined}
                                required
                            />
                        </Field>

                        <Field id="product-store" label={t("products.store", { defaultValue: "Store" })}>
                            <input
                                id="product-store"
                                type="text"
                                dir="auto"
                                value={form.storeName}
                                onChange={(e) => handleChange('storeName', e.target.value)}
                                placeholder={t("products.optional", { defaultValue: "Optional" })}
                            />
                        </Field>

                        <DateField
                            formatValue={i18n.language === "he" ? (value) => formatLocalizedDate(value, "he") : undefined}
                            id="product-purchase-date"
                            label={t("products.purchased", { defaultValue: "Purchased" })}
                            value={form.purchaseDate}
                            max={new Date().toISOString().slice(0, 10)}
                            onChange={(e) => handleChange('purchaseDate', e.target.value)}
                            error={fieldErrors.purchaseDate}
                            required
                        />

                        {form.warrantyMode === 'duration' ? (
                            <Field
                                id="product-warranty-duration"
                                label={t("products.warrantyLength", { defaultValue: "Warranty length" })}
                                error={fieldErrors.warrantyDurationValue}
                            >
                                <input
                                    id="product-warranty-duration"
                                    type="number"
                                    min="1"
                                    step="1"
                                    value={form.warrantyDurationValue}
                                    onChange={(e) =>
                                        handleChange('warrantyDurationValue', e.target.value)
                                    }
                                    aria-invalid={fieldErrors.warrantyDurationValue ? true : undefined}
                                    aria-describedby={
                                        fieldErrors.warrantyDurationValue
                                            ? 'product-warranty-duration-error'
                                            : undefined
                                    }
                                    required
                                />
                                <select
                                    className="dialog-inline-select dialog-inline-select--unit"
                                    aria-label={t("products.unit", { defaultValue: "Warranty length unit" })}
                                    value={form.warrantyDurationUnit}
                                    onChange={(e) =>
                                        handleChange('warrantyDurationUnit', e.target.value)
                                    }
                                >
                                    {WARRANTY_DURATION_UNITS.map((u) => (
                                        <option key={u.value} value={u.value}>
                                            {t(`warrantyUnits.${u.value}`, { defaultValue: u.label })}
                                        </option>
                                    ))}
                                </select>
                            </Field>
                        ) : (
                            <DateField
                                formatValue={i18n.language === "he" ? (value) => formatLocalizedDate(value, "he") : undefined}
                                id="product-warranty-end"
                                label={t("products.warrantyEnds", { defaultValue: "Warranty ends" })}
                                value={form.warrantyEndDate}
                                min={form.purchaseDate || undefined}
                                onChange={(e) => handleChange('warrantyEndDate', e.target.value)}
                                error={fieldErrors.warrantyEndDate}
                                required
                            />
                        )}

                        <Field
                            id="product-notes"
                            label={t("products.notes", { defaultValue: "Notes" })}
                            className={isEditMode ? 'form-dialog-wide' : ''}
                        >
                            <textarea
                                id="product-notes"
                                rows={1}
                                dir="auto"
                                value={form.notes}
                                onChange={(e) => handleChange('notes', e.target.value)}
                                placeholder={t("products.notesExample", { defaultValue: "e.g. serial number" })}
                            />
                        </Field>

                        {!isEditMode && (
                            <label
                                className={`dialog-field form-dialog-upload ${isDragging ? 'is-dragging' : ''}`.trim()}
                                title={t("products.uploadHint", { defaultValue: "PDF, JPG, PNG or WEBP. Up to {{max}} files, {{size}}MB each.", max: MAX_PRODUCT_DOCUMENTS, size: MAX_FILE_SIZE_MB })}
                                onDragOver={(e) => {
                                    e.preventDefault();
                                    setIsDragging(true);
                                }}
                                onDragLeave={() => setIsDragging(false)}
                                onDrop={(e) => {
                                    e.preventDefault();
                                    setIsDragging(false);
                                    handleAddFiles(e.dataTransfer.files);
                                }}
                            >
                                <span className="dialog-field-label">{t("products.receipts", { defaultValue: "Receipts" })}</span>
                                <span className="dialog-field-box">
                                    <input
                                        type="file"
                                        multiple
                                        accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                                        onChange={(e) => {
                                            handleAddFiles(e.target.files);
                                            e.target.value = '';
                                        }}
                                    />
                                    <span className="form-dialog-upload-text">
                                        {attachments.length > 0
                                            ? t("products.filesAdded", { defaultValue: "{{n}} of {{max}} added", n: attachments.length, max: MAX_PRODUCT_DOCUMENTS })
                                            : t("products.pdfOrImage", { defaultValue: "PDF or image" })}
                                    </span>
                                    <span className="dialog-field-add" aria-hidden="true">
                                        <Plus size={15} />
                                    </span>
                                </span>
                            </label>
                        )}

                        {fileError && (
                            <p className="dialog-field-error form-dialog-wide" role="alert">{localizeMessage(fileError, t)}</p>
                        )}

                        {attachments.length > 0 && (
                            <ul className="form-dialog-files form-dialog-wide">
                                {attachments.map((item) => {
                                    const isImage = item.file.type.startsWith('image/');
                                    return (
                                        <li key={item.id} className="form-dialog-file">
                                            <span className="form-dialog-file-name" dir="auto">
                                                {item.file.name}
                                            </span>
                                            <small>{formatFileSize(item.file.size)}</small>
                                            <select
                                                value={item.type}
                                                onChange={(e) =>
                                                    handleAttachmentTypeChange(item.id, e.target.value)
                                                }
                                                aria-label={t("products.fileTypeFor", { defaultValue: "File type for {{name}}", name: item.file.name })}
                                            >
                                                {DOCUMENT_TYPE_OPTIONS.map((opt) => (
                                                    <option
                                                        key={opt.value}
                                                        value={opt.value}
                                                        disabled={opt.value === 'ProductImage' && !isImage}
                                                    >
                                                        {t(`documentTypes.${opt.value}`, { defaultValue: opt.label })}
                                                    </option>
                                                ))}
                                            </select>
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveAttachment(item.id)}
                                                aria-label={t("products.removeFile", { defaultValue: "Remove {{name}}", name: item.file.name })}
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}

                        <ChoiceField
                            label={calculatedPreviewDate
                                ? t("products.until", { defaultValue: "Warranty · until {{date}}", date: calculatedPreviewDate })
                                : t("products.warranty", { defaultValue: "Warranty" })}
                            name="product-warranty-mode"
                            options={WARRANTY_MODE_OPTIONS.map(option => ({ ...option, label: t(`warrantyModes.${option.value}`, { defaultValue: option.label }) }))}
                            value={form.warrantyMode}
                            onChange={(value) => handleChange('warrantyMode', value)}
                        />

                        <div className="form-dialog-actions">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={onClose}
                                disabled={submitting}
                            >
                                {t("products.cancel", { defaultValue: "Cancel" })}
                            </Button>
                            <Button type="submit" className="form-dialog-submit" disabled={submitting}>
                                {submitting
                                    ? t("products.saving", { defaultValue: "Saving..." })
                                    : isEditMode
                                    ? t("products.saveChanges", { defaultValue: "Save changes" })
                                    : t("products.create", { defaultValue: "Create product" })}
                            </Button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}
