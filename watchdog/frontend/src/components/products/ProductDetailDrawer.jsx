import { useEffect, useRef, useState } from 'react';
import {
    X,
    Pencil,
    Trash2,
    Download,
    Eye,
    Upload,
    FileText,
    Image as ImageIcon,
    Store,
    Calendar,
    ShieldCheck,
    AlertCircle,
} from 'lucide-react';
import Button from '../common/Button';
import StatusBadge from '../common/StatusBadge';
import ProductThumbnail from './ProductThumbnail';
import {
    MAX_PRODUCT_DOCUMENTS,
    MAX_FILE_SIZE_MB,
    DOCUMENT_TYPE_OPTIONS,
    DOCUMENT_TYPE_LABELS,
} from '../../constants/product.constants';
import {
    formatHebrewDate,
    getWarrantyDisplayMeta,
    validateSingleDocumentFile,
} from '../../utils/products.utils';
import { fetchDocumentBlob } from '../../api/products.api';

export default function ProductDetailDrawer({
    product,
    loading = false,
    onClose,
    onEdit,
    onDeleteProduct,
    onUploadDocuments,
    onDeleteDocument,
    onNotify,
}) {
    const fileInputRef = useRef(null);
    const [selectedUploadType, setSelectedUploadType] = useState('Receipt');
    const [uploadingDocs, setUploadingDocs] = useState(false);
    const [deletingDocId, setDeletingDocId] = useState(null);
    const [uploadError, setUploadError] = useState('');

    // Document preview modal state
    const [previewDoc, setPreviewDoc] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [loadingPreview, setLoadingPreview] = useState(false);

    useEffect(() => {
        setUploadError('');
        setSelectedUploadType('Receipt');
    }, [product?._id]);

    useEffect(() => {
        return () => {
            if (previewUrl) {
                URL.revokeObjectURL(previewUrl);
            }
        };
    }, [previewUrl]);

    if (!product && !loading) return null;

    const warrantyMeta = product ? getWarrantyDisplayMeta(product) : null;
    const documents = product?.documents || [];
    const remainingSlots = MAX_PRODUCT_DOCUMENTS - documents.length;

    const closePreview = () => {
        if (previewUrl) {
            URL.revokeObjectURL(previewUrl);
        }
        setPreviewUrl(null);
        setPreviewDoc(null);
    };

    const handlePreviewDocument = async (doc) => {
        if (!product?._id) return;
        setLoadingPreview(true);
        try {
            const blob = await fetchDocumentBlob(product._id, doc._id);
            if (!(blob instanceof Blob)) {
                throw new Error('Invalid file blob');
            }
            if (previewUrl) {
                URL.revokeObjectURL(previewUrl);
            }
            const nextUrl = URL.createObjectURL(blob);
            setPreviewDoc(doc);
            setPreviewUrl(nextUrl);
        } catch (err) {
            onNotify?.(err?.error?.message || 'לא ניתן לפתוח תצוגה מקדימה של המסמך', 'error');
        } finally {
            setLoadingPreview(false);
        }
    };

    const handleDownloadDocument = async (doc) => {
        if (!product?._id) return;
        try {
            const blob = await fetchDocumentBlob(product._id, doc._id);
            if (!(blob instanceof Blob)) {
                throw new Error('Invalid file blob');
            }
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = doc.fileName || 'document';
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (err) {
            onNotify?.(err?.error?.message || 'הורדת המסמך נכשלה', 'error');
        }
    };

    const handleFilesSelected = async (fileList) => {
        setUploadError('');
        const files = Array.from(fileList || []);
        if (files.length === 0 || !product?._id) return;

        if (files.length > remainingSlots) {
            setUploadError(`ניתן להוסיף לכל היותר עוד ${remainingSlots} מסמכים למוצר זה`);
            return;
        }

        const attachments = [];
        for (const file of files) {
            const effectiveType =
                selectedUploadType === 'ProductImage' && !file.type.startsWith('image/')
                    ? 'Receipt'
                    : selectedUploadType;

            const validationMsg = validateSingleDocumentFile(file, effectiveType);
            if (validationMsg) {
                setUploadError(validationMsg);
                return;
            }
            attachments.push({ file, type: effectiveType });
        }

        setUploadingDocs(true);
        try {
            await onUploadDocuments(product._id, attachments);
        } finally {
            setUploadingDocs(false);
        }
    };

    const handleRemoveDocument = async (docId) => {
        if (!product?._id) return;
        setDeletingDocId(docId);
        try {
            await onDeleteDocument(product._id, docId);
        } finally {
            setDeletingDocId(null);
        }
    };

    return (
        <>
            <div
                className="fixed inset-0 z-40 flex justify-end bg-slate-900/45 backdrop-blur-xs"
                role="dialog"
                aria-modal="true"
                aria-label="פרטי מוצר ומסמכים"
            >
                <div className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl border-r border-slate-200">
                    {/* Top Bar */}
                    <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                        <h2 className="text-lg font-bold text-slate-900">פרטי מוצר ואחריות</h2>
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                            aria-label="סגירת מגירה"
                        >
                            <X className="h-5 w-5" />
                        </button>
                    </div>

                    {/* Body */}
                    <div className="flex-1 overflow-y-auto p-6 space-y-6">
                        {loading && !product ? (
                            <div className="space-y-4 animate-pulse">
                                <div className="h-20 rounded-2xl bg-slate-100" />
                                <div className="h-32 rounded-2xl bg-slate-100" />
                                <div className="h-44 rounded-2xl bg-slate-100" />
                            </div>
                        ) : (
                            <>
                                {/* Header Info Card */}
                                <div className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                                    <ProductThumbnail product={product} size="lg" />
                                    <div className="min-w-0 flex-1 space-y-1.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <h3 className="text-lg font-bold text-slate-900 truncate">
                                                {product.name}
                                            </h3>
                                            <StatusBadge variant={warrantyMeta.variant}>
                                                {warrantyMeta.label}
                                            </StatusBadge>
                                        </div>
                                        <p className="text-sm font-medium text-slate-600">
                                            {warrantyMeta.subLabel}
                                        </p>
                                        {product.storeName && (
                                            <p className="text-xs text-slate-500 flex items-center gap-1.5">
                                                <Store className="h-3.5 w-3.5 text-slate-400" />
                                                נרכש ב-{product.storeName}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {/* Dates & Notes Grid */}
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <div className="rounded-xl border border-slate-200 p-3.5">
                                        <span className="text-xs text-slate-500 flex items-center gap-1.5">
                                            <Calendar className="h-3.5 w-3.5 text-slate-400" />
                                            תאריך רכישה
                                        </span>
                                        <p className="mt-1 text-sm font-semibold text-slate-900">
                                            {formatHebrewDate(product.purchaseDate)}
                                        </p>
                                    </div>

                                    <div className="rounded-xl border border-slate-200 p-3.5">
                                        <span className="text-xs text-slate-500 flex items-center gap-1.5">
                                            <ShieldCheck className="h-3.5 w-3.5 text-blue-500" />
                                            תאריך תום אחריות
                                        </span>
                                        <p className="mt-1 text-sm font-semibold text-slate-900">
                                            {formatHebrewDate(product.warrantyEndDate)}
                                        </p>
                                    </div>
                                </div>

                                {product.notes && (
                                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                                        <span className="block text-xs font-semibold text-slate-500 mb-1">
                                            הערות ומספר סידורי
                                        </span>
                                        <p className="text-sm text-slate-700 whitespace-pre-line">
                                            {product.notes}
                                        </p>
                                    </div>
                                )}

                                {/* Documents Vault Section */}
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                        <h4 className="text-sm font-bold text-slate-900">
                                            כספת מסמכים וקבלות ({documents.length}/{MAX_PRODUCT_DOCUMENTS})
                                        </h4>
                                    </div>

                                    {documents.length === 0 ? (
                                        <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                                            עדיין לא צורפו מסמכים או קבלות למוצר זה.
                                        </div>
                                    ) : (
                                        <ul className="space-y-2.5">
                                            {documents.map((doc) => {
                                                const isImage = doc.mimeType?.startsWith('image/');
                                                return (
                                                    <li
                                                        key={doc._id}
                                                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 hover:border-slate-300 transition-colors"
                                                    >
                                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                                            <div
                                                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                                                                    isImage
                                                                        ? 'bg-blue-50 text-blue-600'
                                                                        : 'bg-amber-50 text-amber-600'
                                                                }`}
                                                            >
                                                                {isImage ? (
                                                                    <ImageIcon className="h-4 w-4" />
                                                                ) : (
                                                                    <FileText className="h-4 w-4" />
                                                                )}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <p className="truncate text-sm font-medium text-slate-900">
                                                                    {doc.fileName}
                                                                </p>
                                                                <div className="flex items-center gap-2 text-xs text-slate-500">
                                                                    <span className="font-medium text-slate-600">
                                                                        {DOCUMENT_TYPE_LABELS[doc.type] ||
                                                                            doc.type}
                                                                    </span>
                                                                    <span>•</span>
                                                                    <span>
                                                                        {formatHebrewDate(doc.uploadedAt)}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => handlePreviewDocument(doc)}
                                                                disabled={loadingPreview}
                                                                className="rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-blue-600 transition-colors"
                                                                title="תצוגה מקדימה"
                                                                aria-label={`תצוגה מקדימה של ${doc.fileName}`}
                                                            >
                                                                <Eye className="h-4 w-4" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDownloadDocument(doc)}
                                                                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
                                                                title="הורדת קובץ"
                                                                aria-label={`הורדת ${doc.fileName}`}
                                                            >
                                                                <Download className="h-4 w-4" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleRemoveDocument(doc._id)}
                                                                disabled={deletingDocId === doc._id}
                                                                className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-50"
                                                                title="מחיקת מסמך"
                                                                aria-label={`מחיקת ${doc.fileName}`}
                                                            >
                                                                <Trash2 className="h-4 w-4" />
                                                            </button>
                                                        </div>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}

                                    {/* Add Document Strip */}
                                    {remainingSlots > 0 && (
                                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="text-xs font-medium text-slate-700">
                                                    הוספת מסמך חדש (נותרו {remainingSlots} מקומות, עד {MAX_FILE_SIZE_MB}MB):
                                                </span>
                                                <div className="flex items-center gap-2">
                                                    <select
                                                        value={selectedUploadType}
                                                        onChange={(e) =>
                                                            setSelectedUploadType(e.target.value)
                                                        }
                                                        aria-label="סוג מסמך להעלאה"
                                                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
                                                    >
                                                        {DOCUMENT_TYPE_OPTIONS.map((opt) => (
                                                            <option key={opt.value} value={opt.value}>
                                                                {opt.label}
                                                            </option>
                                                        ))}
                                                    </select>

                                                    <input
                                                        ref={fileInputRef}
                                                        type="file"
                                                        multiple
                                                        accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                                                        onChange={(e) => {
                                                            handleFilesSelected(e.target.files);
                                                            e.target.value = '';
                                                        }}
                                                        className="hidden"
                                                    />

                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="secondary"
                                                        disabled={uploadingDocs}
                                                        onClick={() => fileInputRef.current?.click()}
                                                    >
                                                        <Upload className="h-3.5 w-3.5 ml-1.5" />
                                                        {uploadingDocs ? 'מעלה...' : 'העלאת קובץ'}
                                                    </Button>
                                                </div>
                                            </div>

                                            {uploadError && (
                                                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                                                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                                    <span>{uploadError}</span>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </>
                        )}
                    </div>

                    {/* Footer Actions */}
                    {product && (
                        <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-6 py-4">
                            <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                onClick={() => onDeleteProduct(product)}
                            >
                                <Trash2 className="h-4 w-4 ml-1.5" />
                                מחיקת מוצר
                            </Button>

                            <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                onClick={() => onEdit(product)}
                            >
                                <Pencil className="h-4 w-4 ml-1.5" />
                                עריכת פרטים
                            </Button>
                        </div>
                    )}
                </div>
            </div>

            {/* Lightbox Preview Modal */}
            {previewDoc && previewUrl && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
                    role="dialog"
                    aria-modal="true"
                    aria-label={`תצוגה מקדימה: ${previewDoc.fileName}`}
                >
                    <div className="flex h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
                        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-slate-900">
                                    {previewDoc.fileName}
                                </p>
                                <p className="text-xs text-slate-500">
                                    {DOCUMENT_TYPE_LABELS[previewDoc.type] || previewDoc.type}
                                </p>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => handleDownloadDocument(previewDoc)}
                                >
                                    <Download className="h-4 w-4 ml-1.5" />
                                    הורדה
                                </Button>
                                <button
                                    type="button"
                                    onClick={closePreview}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                    aria-label="סגירת תצוגה מקדימה"
                                >
                                    <X className="h-5 w-5" />
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 overflow-auto bg-slate-100 flex items-center justify-center p-4">
                            {previewDoc.mimeType === 'application/pdf' ? (
                                <iframe
                                    src={previewUrl}
                                    title={previewDoc.fileName}
                                    className="h-full w-full rounded-xl border border-slate-200 bg-white"
                                />
                            ) : (
                                <img
                                    src={previewUrl}
                                    alt={previewDoc.fileName}
                                    className="max-h-full max-w-full rounded-xl object-contain shadow-md"
                                />
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}