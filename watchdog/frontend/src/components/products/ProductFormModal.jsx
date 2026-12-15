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
    formatHebrewDate,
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
        return end ? formatHebrewDate(end.toISOString()) : null;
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
            setFileError(`ניתן לצרף עד ${MAX_PRODUCT_DOCUMENTS} מסמכים למוצר`);
            return;
        }

        const nextAttachments = [...attachments];
        const errors = [];

        for (const file of files.slice(0, remainingSlots)) {
            const defaultType = file.type.startsWith('image/') ? 'Receipt' : 'Receipt';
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
            errors.push(`חלק מהקבצים לא נוספו — המגבלה היא ${MAX_PRODUCT_DOCUMENTS} קבצים למוצר`);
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
            errors.name = 'נא להזין שם מוצר';
        }

        if (!form.purchaseDate) {
            errors.purchaseDate = 'נא לבחור תאריך רכישה';
        }

        if (form.warrantyMode === 'endDate') {
            if (!form.warrantyEndDate) {
                errors.warrantyEndDate = 'נא לבחור תאריך תום אחריות';
            } else if (form.purchaseDate && form.warrantyEndDate < form.purchaseDate) {
                errors.warrantyEndDate = 'תאריך תום האחריות אינו יכול להיות מוקדם מתאריך הרכישה';
            }
        } else {
            const durationNum = Number(form.warrantyDurationValue);
            if (!Number.isSafeInteger(durationNum) || durationNum <= 0) {
                errors.warrantyDurationValue = 'משך האחריות חייב להיות מספר שלם חיובי';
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-modal-title"
        >
            <div className="relative w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-slate-200 my-8">
                {/* Header */}
                <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                            <ShieldCheck className="h-5 w-5" />
                        </div>
                        <div>
                            <h2 id="product-modal-title" className="text-lg font-bold text-slate-900">
                                {isEditMode ? 'עריכת פרטי מוצר ואחריות' : 'הוספת מוצר חדש למעקב אחריות'}
                            </h2>
                            <p className="text-xs text-slate-500">
                                {isEditMode
                                    ? 'ניתן לעדכן פרטי מוצר ותאריכי אחריות. ניהול מסמכים מתבצע במסך פרטי המוצר.'
                                    : 'שמרי פרטי רכישה, תקופת אחריות וקבלות במקום אחד מאובטח'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                        aria-label="סגירה"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        {/* Name */}
                        <div className="sm:col-span-2">
                            <label className="block text-sm font-medium text-slate-700 mb-1">
                                שם המוצר <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="text"
                                value={form.name}
                                onChange={(e) => handleChange('name', e.target.value)}
                                placeholder='לדוגמה: MacBook Pro 14", מכונת כביסה Bosch'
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
                                תאריך רכישה <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="date"
                                value={form.purchaseDate}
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
                                חנות / ספק (אופציונלי)
                            </label>
                            <input
                                type="text"
                                value={form.storeName}
                                onChange={(e) => handleChange('storeName', e.target.value)}
                                placeholder="לדוגמה: KSP, iDigital, Bug"
                                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
                            />
                        </div>
                    </div>

                    {/* Warranty Section */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                                <Calendar className="h-4 w-4 text-blue-600" />
                                הגדרת תקופת אחריות <span className="text-red-500">*</span>
                            </span>

                            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
                                <button
                                    type="button"
                                    onClick={() => handleChange('warrantyMode', 'duration')}
                                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                                        form.warrantyMode === 'duration'
                                            ? 'bg-blue-600 text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    לפי משך זמן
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
                                    תאריך סיום מדויק
                                </button>
                            </div>
                        </div>

                        {form.warrantyMode === 'duration' ? (
                            <div className="space-y-2">
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-medium text-slate-600 mb-1">
                                            משך האחריות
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
                                            יחידת זמן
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
                                        תאריך תום אחריות מחושב:{' '}
                                        <span className="font-semibold text-slate-900">
                                            {calculatedPreviewDate}
                                        </span>
                                    </p>
                                )}
                            </div>
                        ) : (
                            <div>
                                <label className="block text-xs font-medium text-slate-600 mb-1">
                                    תאריך תום אחריות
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
                            הערות / מספר סידורי (אופציונלי)
                        </label>
                        <textarea
                            rows={2}
                            value={form.notes}
                            onChange={(e) => handleChange('notes', e.target.value)}
                            placeholder="לדוגמה: מספר סידורי, פרטי יבואן, תנאי אחריות מיוחדים..."
                            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
                        />
                    </div>

                    {/* Attachments (Create Mode) */}
                    {!isEditMode && (
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <label className="block text-sm font-medium text-slate-700">
                                    מסמכים ותמונות (עד {MAX_PRODUCT_DOCUMENTS} קבצים, עד {MAX_FILE_SIZE_MB}MB לקובץ)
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
                                className={`cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition-all ${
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
                                    לחצי לבחירת קבצים או גררי לכאן
                                </p>
                                <p className="mt-1 text-xs text-slate-400">
                                    קבלות, תעודות אחריות או תמונת מוצר (PDF, JPG, PNG, WEBP)
                                </p>
                            </div>

                            {fileError && (
                                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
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
                                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5"
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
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

                                                <div className="flex items-center gap-2">
                                                    <select
                                                        value={item.type}
                                                        onChange={(e) =>
                                                            handleAttachmentTypeChange(
                                                                item.id,
                                                                e.target.value
                                                            )
                                                        }
                                                        aria-label={`סיווג קובץ ${item.file.name}`}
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
                                                        aria-label={`הסרת ${item.file.name}`}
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
                    <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={onClose}
                            disabled={submitting}
                        >
                            ביטול
                        </Button>
                        <Button type="submit" disabled={submitting}>
                            {submitting
                                ? 'שומר...'
                                : isEditMode
                                ? 'שמירת שינויים'
                                : 'הוספת מוצר'}
                        </Button>
                    </div>
                </form>
            </div>
        </div>
    );
}