import { useEffect, useMemo, useRef, useState } from 'react';
import {
    X,
    Upload,
    Trash2,
    FileText,
    Image as ImageIcon,
    ShieldCheck,
    Calendar,
    AlertCircle,
} from 'lucide-react';
import Button from '../common/Button';
import {
    MAX_PRODUCT_DOCUMENTS,
    MAX_FILE_SIZE_MB,
    DOCUMENT_TYPE_OPTIONS,
    WARRANTY_DURATION_UNITS,
} from '../../constants/product.constants';
import {
    calculateWarrantyEndDateFromDuration,
    formatDate,
    toDateInputValue,
    validateSingleDocumentFile,
    formatFileSize,
} from '../../utils/products.utils';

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
    const fileInputRef = useRef(null);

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
        return end ? formatDate(end.toISOString()) : null;
    }, [form.warrantyMode, form.purchaseDate, form.warrantyDurationValue, form.warrantyDurationUnit]);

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
        <div
            className="wd-form-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-modal-title"
        >
            <div className="wd-form-modal">
                {/* Header */}
                <div className="wd-form-header">
                    <div className="wd-form-inline">
                        <div className="wd-form-icon">
                            <ShieldCheck className="h-5 w-5" />
                        </div>
                        <div>
                            <h2 id="product-modal-title" className="text-lg font-bold text-slate-900">
                                {isEditMode ? 'Edit Product & Warranty' : 'Add Product & Warranty'}
                            </h2>
                            <p className="text-xs text-slate-500">
                                {isEditMode
                                    ? 'Update product details and warranty dates. Manage documents from the product details screen.'
                                    : 'Keep purchase details, warranties, and receipts in one secure place.'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                        aria-label="Close"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Form */}
                <form noValidate onSubmit={handleSubmit} className="wd-form-body">
                    <div className="wd-form-grid">
                        {/* Name */}
                        <div className="wd-form-full">
                            <label className="block text-sm font-medium text-slate-700 mb-1">
                                Product Name <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="text"
                                value={form.name}
                                onChange={(e) => handleChange('name', e.target.value)}
                                placeholder='e.g. MacBook Pro 14", Bosch washing machine'
                                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-all ${
                                    fieldErrors.name
                                        ? 'border-red-300 bg-red-50/30 focus:border-red-500'
                                        : 'border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15'
                                }`}
                            />
                            {fieldErrors.name && (
                                <p className="mt-1 text-xs text-red-600">{fieldErrors.name}</p>
                            )}
                        </div>

                        {/* Purchase Date */}
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">
                                Purchase Date <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="date"
                                value={form.purchaseDate}
                                max={new Date().toISOString().slice(0, 10)}
                                onChange={(e) => handleChange('purchaseDate', e.target.value)}
                                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-all ${
                                    fieldErrors.purchaseDate
                                        ? 'border-red-300 bg-red-50/30 focus:border-red-500'
                                        : 'border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15'
                                }`}
                            />
                            {fieldErrors.purchaseDate && (
                                <p className="mt-1 text-xs text-red-600">{fieldErrors.purchaseDate}</p>
                            )}
                        </div>

                        {/* Store Name */}
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">
                                Store / Supplier (Optional)
                            </label>
                            <input
                                type="text"
                                value={form.storeName}
                                onChange={(e) => handleChange('storeName', e.target.value)}
                                placeholder="e.g. KSP, iDigital, Bug"
                                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
                            />
                        </div>
                    </div>

                    {/* Warranty Section */}
                    <div className="wd-warranty-section">
                        <div className="wd-form-between">
                            <span className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                                <Calendar className="h-4 w-4 text-blue-600" />
                                Warranty Period <span className="text-red-500">*</span>
                            </span>

                            <div className="wd-warranty-tabs">
                                <button
                                    type="button"
                                    onClick={() => handleChange('warrantyMode', 'duration')}
                                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                                        form.warrantyMode === 'duration'
                                            ? 'bg-blue-600 text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    By Duration
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleChange('warrantyMode', 'endDate')}
                                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                                        form.warrantyMode === 'endDate'
                                            ? 'bg-blue-600 text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    Exact Expiration Date
                                </button>
                            </div>
                        </div>

                        {form.warrantyMode === 'duration' ? (
                            <div className="space-y-2">
                                <div className="wd-form-grid">
                                    <div>
                                        <label className="block text-xs font-medium text-slate-600 mb-1">
                                            Warranty Duration
                                        </label>
                                        <input
                                            type="number"
                                            min="1"
                                            step="1"
                                            value={form.warrantyDurationValue}
                                            onChange={(e) =>
                                                handleChange('warrantyDurationValue', e.target.value)
                                            }
                                            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-600 mb-1">
                                            Time Unit
                                        </label>
                                        <select
                                            value={form.warrantyDurationUnit}
                                            onChange={(e) =>
                                                handleChange('warrantyDurationUnit', e.target.value)
                                            }
                                            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-500"
                                        >
                                            {WARRANTY_DURATION_UNITS.map((u) => (
                                                <option key={u.value} value={u.value}>
                                                    {u.label}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                {fieldErrors.warrantyDurationValue && (
                                    <p className="text-xs text-red-600">
                                        {fieldErrors.warrantyDurationValue}
                                    </p>
                                )}
                                {calculatedPreviewDate && (
                                    <p className="text-xs text-slate-600">
                                        Calculated Expiration Date:{' '}
                                        <span className="font-semibold text-slate-900">
                                            {calculatedPreviewDate}
                                        </span>
                                    </p>
                                )}
                            </div>
                        ) : (
                            <div>
                                <label className="block text-xs font-medium text-slate-600 mb-1">
                                    Warranty Expiration Date
                                </label>
                                <input
                                    type="date"
                                    value={form.warrantyEndDate}
                                    min={form.purchaseDate || undefined}
                                    onChange={(e) => handleChange('warrantyEndDate', e.target.value)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-500"
                                />
                                {fieldErrors.warrantyEndDate && (
                                    <p className="mt-1 text-xs text-red-600">
                                        {fieldErrors.warrantyEndDate}
                                    </p>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Notes */}
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">
                            Notes / Serial Number (Optional)
                        </label>
                        <textarea
                            rows={2}
                            value={form.notes}
                            onChange={(e) => handleChange('notes', e.target.value)}
                            placeholder="e.g. serial number, importer details, warranty conditions..."
                            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
                        />
                    </div>

                    {/* Attachments (Create Mode) */}
                    {!isEditMode && (
                        <div className="space-y-3">
                            <div className="wd-form-between">
                                <label className="block text-sm font-medium text-slate-700">
                                    Documents & Images (up to {MAX_PRODUCT_DOCUMENTS} files, {MAX_FILE_SIZE_MB}MB each)
                                </label>
                                <span className="text-xs text-slate-400">
                                    {attachments.length}/{MAX_PRODUCT_DOCUMENTS}
                                </span>
                            </div>

                            <div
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
                                onClick={() => fileInputRef.current?.click()}
                                className={`wd-upload-zone ${
                                    isDragging
                                        ? 'border-blue-500 bg-blue-50/60'
                                        : 'border-slate-200 hover:border-blue-400 hover:bg-slate-50/70'
                                }`}
                            >
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    multiple
                                    accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                                    onChange={(e) => {
                                        handleAddFiles(e.target.files);
                                        e.target.value = '';
                                    }}
                                    className="hidden"
                                />
                                <Upload className="mx-auto h-7 w-7 text-blue-500 mb-2" />
                                <p className="text-sm font-medium text-slate-700">
                                    Click to select files or drag them here
                                </p>
                                <p className="mt-1 text-xs text-slate-400">
                                    Receipts, warranty certificates, or product images (PDF, JPG, PNG, WEBP)
                                </p>
                            </div>

                            {fileError && (
                                <div className="wd-file-error">
                                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                                    <span>{fileError}</span>
                                </div>
                            )}

                            {attachments.length > 0 && (
                                <ul className="space-y-2">
                                    {attachments.map((item) => {
                                        const isImage = item.file.type.startsWith('image/');
                                        return (
                                            <li
                                                key={item.id}
                                                className="wd-attachment-row"
                                            >
                                                <div className="wd-attachment-info">
                                                    {isImage ? (
                                                        <ImageIcon className="h-4 w-4 shrink-0 text-blue-600" />
                                                    ) : (
                                                        <FileText className="h-4 w-4 shrink-0 text-amber-600" />
                                                    )}
                                                    <div className="min-w-0">
                                                        <p className="truncate text-sm font-medium text-slate-800">
                                                            {item.file.name}
                                                        </p>
                                                        <p className="text-xs text-slate-400">
                                                            {formatFileSize(item.file.size)}
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="wd-form-inline">
                                                    <select
                                                        value={item.type}
                                                        onChange={(e) =>
                                                            handleAttachmentTypeChange(
                                                                item.id,
                                                                e.target.value
                                                            )
                                                        }
                                                        aria-label={`File type for ${item.file.name}`}
                                                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
                                                    >
                                                        {DOCUMENT_TYPE_OPTIONS.map((opt) => (
                                                            <option
                                                                key={opt.value}
                                                                value={opt.value}
                                                                disabled={
                                                                    opt.value === 'ProductImage' &&
                                                                    !isImage
                                                                }
                                                            >
                                                                {opt.label}
                                                            </option>
                                                        ))}
                                                    </select>

                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveAttachment(item.id)}
                                                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                                                        aria-label={`Remove ${item.file.name}`}
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </button>
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    )}

                    {/* Footer Actions */}
                    <div className="wd-form-footer">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={onClose}
                            disabled={submitting}
                        >
                            Cancel
                        </Button>
                        <Button type="submit" disabled={submitting}>
                            {submitting
                                ? 'Saving...'
                                : isEditMode
                                ? 'Save Changes'
                                : 'Add Product'}
                        </Button>
                    </div>
                </form>
            </div>
        </div>
    );
}