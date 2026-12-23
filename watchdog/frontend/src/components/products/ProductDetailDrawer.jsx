import { formatLocalizedDate } from '../../i18n/formatters.js';
import { localizeMessage } from '../../i18n/messages.js';
import { useTranslation } from 'react-i18next';
import { getApiErrorMessage } from '../../utils/api-error.utils.js';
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
    formatDate,
    getWarrantyDisplayMeta,
    validateSingleDocumentFile,
} from '../../utils/products.utils';
import { fetchDocumentBlob } from '../../api/products.api';

export default function ProductDetailDrawer({
    product,
    loading = false,
    isMutating = false,
    onClose,
    onEdit,
    onDeleteProduct,
    onUploadDocuments,
    onDeleteDocument,
    onNotify,
}) {
    const fileInputRef = useRef(null);
    const { t, i18n } = useTranslation();
    const previewRequestRef = useRef(0);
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
        setPreviewDoc(null);
        setPreviewUrl(null);
        setLoadingPreview(false);

        return () => {
            previewRequestRef.current += 1;
        };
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
        previewRequestRef.current += 1;
        setPreviewUrl(null);
        setPreviewDoc(null);
        setLoadingPreview(false);
    };

    const handlePreviewDocument = async (doc) => {
        if (!product?._id) return;

        const requestId = ++previewRequestRef.current;
        setLoadingPreview(true);

        try {
            const blob = await fetchDocumentBlob(product._id, doc._id);

            if (requestId !== previewRequestRef.current) return;

            if (!(blob instanceof Blob)) {
                throw new Error('Invalid file blob');
            }

            const nextUrl = URL.createObjectURL(blob);
            setPreviewDoc(doc);
            setPreviewUrl(nextUrl);
        } catch (err) {
            if (requestId === previewRequestRef.current) {
                onNotify?.(
                    getApiErrorMessage(err, 'Unable to preview the document'),
                    'error'
                );
            }
        } finally {
            if (requestId === previewRequestRef.current) {
                setLoadingPreview(false);
            }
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
            onNotify?.(getApiErrorMessage(err, 'Failed to download document'), 'error');
        }
    };

    const handleFilesSelected = async (fileList) => {
        if (isMutating) return;
        setUploadError('');
        const files = Array.from(fileList || []);
        if (files.length === 0 || !product?._id) return;

        if (files.length > remainingSlots) {
            setUploadError(`You can add up to ${remainingSlots} more documents to this product`);
            return;
        }

        const attachments = [];
        for (const file of files) {
            const effectiveType = selectedUploadType;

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
        if (isMutating) return;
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
                className="wd-drawer-overlay"
                role="dialog"
                aria-modal="true"
                aria-label={t("products.drawerAria", { defaultValue: "Product Details & Documents" })}
            >
                <div className="wd-drawer">
                    {/* Top Bar */}
                    <div className="wd-drawer-header">
                        <h2 className="text-lg font-bold text-slate-900">{t("products.drawerTitle", { defaultValue: "Product Details & Warranty" })}</h2>
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isMutating}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                            aria-label={t("products.closeDetails", { defaultValue: "Close product details" })}
                        >
                            <X className="h-5 w-5" />
                        </button>
                    </div>

                    {/* Body */}
                    <div className="wd-drawer-body">
                        {loading && !product ? (
                            <div className="wd-drawer-loading">
                                <div className="h-20 rounded-2xl bg-slate-100" />
                                <div className="h-32 rounded-2xl bg-slate-100" />
                                <div className="h-44 rounded-2xl bg-slate-100" />
                            </div>
                        ) : (
                            <>
                                {/* Header Info Card */}
                                <div className="wd-drawer-product">
                                    <ProductThumbnail product={product} size="lg" />
                                    <div className="wd-drawer-product-info">
                                        <div className="wd-drawer-between">
                                            <h3 dir="auto" className="text-lg font-bold text-slate-900 truncate">
                                                {product.name}
                                            </h3>
                                            <StatusBadge variant={warrantyMeta.variant}>
                                                {localizeMessage(warrantyMeta.label, t)}
                                            </StatusBadge>
                                        </div>
                                        <p className="text-sm font-medium text-slate-600">
                                            {localizeMessage(warrantyMeta.subLabel, t)}
                                        </p>
                                        {product.storeName && (
                                            <p className="text-xs text-slate-500 wd-document-actions">
                                                <Store className="h-3.5 w-3.5 text-slate-400" />
                                                {t("products.purchasedAt", { defaultValue: "Purchased at" })}{' '}<bdi>{product.storeName}</bdi>
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {/* Dates & Notes Grid */}
                                <div className="wd-drawer-dates">
                                    <div className="wd-drawer-date">
                                        <span className="text-xs text-slate-500 wd-document-actions">
                                            <Calendar className="h-3.5 w-3.5 text-slate-400" />
                                            {t("products.purchaseDateLabel", { defaultValue: "Purchase Date" })}
                                        </span>
                                        <p className="mt-1 text-sm font-semibold text-slate-900">
                                            {i18n.language === "he" ? formatLocalizedDate(product.purchaseDate, "he") : formatDate(product.purchaseDate)}
                                        </p>
                                    </div>

                                    <div className="wd-drawer-date">
                                        <span className="text-xs text-slate-500 wd-document-actions">
                                            <ShieldCheck className="h-3.5 w-3.5 text-blue-500" />
                                            {t("products.warrantyExpiration", { defaultValue: "Warranty Expiration Date" })}
                                        </span>
                                        <p className="mt-1 text-sm font-semibold text-slate-900">
                                            {i18n.language === "he" ? formatLocalizedDate(product.warrantyEndDate, "he") : formatDate(product.warrantyEndDate)}
                                        </p>
                                    </div>
                                </div>

                                {product.notes && (
                                    <div className="wd-drawer-notes">
                                        <span className="block text-xs font-semibold text-slate-500 mb-1">
                                            {t("products.serialNotes", { defaultValue: "Notes & Serial Number" })}
                                        </span>
                                        <p className="text-sm text-slate-700 whitespace-pre-line">
                                            {product.notes}
                                        </p>
                                    </div>
                                )}

                                {/* Documents Vault Section */}
                                <div className="wd-drawer-documents">
                                    <div className="wd-drawer-between">
                                        <h4 className="text-sm font-bold text-slate-900">
                                            {t("products.docsCount", { defaultValue: "Documents & Receipts ({{n}}/{{max}})", n: documents.length, max: MAX_PRODUCT_DOCUMENTS })}
                                        </h4>
                                    </div>

                                    {documents.length === 0 ? (
                                        <div className="wd-drawer-empty">
                                            {t("products.noDocuments", { defaultValue: "No documents or receipts attached yet." })}
                                        </div>
                                    ) : (
                                        <ul className="wd-document-list">
                                            {documents.map((doc) => {
                                                const isImage = doc.mimeType?.startsWith('image/');
                                                return (
                                                    <li
                                                        key={doc._id}
                                                        className="wd-document-row"
                                                    >
                                                        <div className="wd-document-info">
                                                            <div
                                                                className={`wd-document-icon ${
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
                                                                <div className="wd-document-meta">
                                                                    <span className="font-medium text-slate-600">
                                                                        {t(`documentTypes.${doc.type}`, { defaultValue: DOCUMENT_TYPE_LABELS[doc.type] || doc.type })}
                                                                    </span>
                                                                    <span>•</span>
                                                                    <span>
                                                                        {i18n.language === "he" ? formatLocalizedDate(doc.uploadedAt, "he") : formatDate(doc.uploadedAt)}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="wd-document-actions">
                                                            <button
                                                                type="button"
                                                                onClick={() => handlePreviewDocument(doc)}
                                                                disabled={loadingPreview}
                                                                className="rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-blue-600 transition-colors"
                                                                title={t("products.preview", { defaultValue: "Preview" })}
                                                                aria-label={t("products.previewName", { defaultValue: "Preview {{name}}", name: doc.fileName })}
                                                            >
                                                                <Eye className="h-4 w-4" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDownloadDocument(doc)}
                                                                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
                                                                title={t("products.downloadFile", { defaultValue: "Download File" })}
                                                                aria-label={t("products.downloadName", { defaultValue: "Download {{name}}", name: doc.fileName })}
                                                            >
                                                                <Download className="h-4 w-4" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleRemoveDocument(doc._id)}
                                                                disabled={isMutating || deletingDocId !== null}
                                                                className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-50"
                                                                title={t("products.deleteDocument", { defaultValue: "Delete Document" })}
                                                                aria-label={t("products.deleteName", { defaultValue: "Delete {{name}}", name: doc.fileName })}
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
                                        <div className="wd-drawer-upload">
                                            <div className="wd-drawer-between">
                                                <span className="text-xs font-medium text-slate-700">
                                                    {t("products.uploadSlots", { defaultValue: "Add Document ({{n}} slots remaining, up to {{size}}MB):", n: remainingSlots, size: MAX_FILE_SIZE_MB })}
                                                </span>
                                                <div className="wd-form-inline">
                                                    <select
                                                        value={selectedUploadType}
                                                        disabled={isMutating}
                                                        onChange={(e) =>
                                                            setSelectedUploadType(e.target.value)
                                                        }
                                                        aria-label={t("products.documentType", { defaultValue: "Document Type" })}
                                                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
                                                    >
                                                        {DOCUMENT_TYPE_OPTIONS.map((opt) => (
                                                            <option key={opt.value} value={opt.value}>
                                                                {t(`documentTypes.${opt.value}`, { defaultValue: opt.label })}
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
                                                        disabled={isMutating || uploadingDocs}
                                                        onClick={() => fileInputRef.current?.click()}
                                                    >
                                                        <Upload className="h-3.5 w-3.5 ml-1.5" />
                                                        {uploadingDocs ? t("products.uploading", { defaultValue: "Uploading..." }) : t("products.uploadFile", { defaultValue: "Upload File" })}
                                                    </Button>
                                                </div>
                                            </div>

                                            {uploadError && (
                                                <div className="wd-file-error">
                                                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                                    <span>{localizeMessage(uploadError, t)}</span>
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
                        <div className="wd-drawer-footer">
                            <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                onClick={() => onDeleteProduct(product)}
                                disabled={isMutating}
                            >
                                <Trash2 className="h-4 w-4 ml-1.5" />
                                {t("products.deleteProduct", { defaultValue: "Delete Product" })}
                            </Button>

                            <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                onClick={() => onEdit(product)}
                                disabled={isMutating}
                            >
                                <Pencil className="h-4 w-4 ml-1.5" />
                                {t("products.editDetails", { defaultValue: "Edit Details" })}
                            </Button>
                        </div>
                    )}
                </div>
            </div>

            {/* Lightbox Preview Modal */}
            {previewDoc && previewUrl && (
                <div
                    className="wd-preview-overlay"
                    role="dialog"
                    aria-modal="true"
                    aria-label={t("products.previewTitle", { defaultValue: "Preview: {{name}}", name: previewDoc.fileName })}
                >
                    <div className="wd-preview-modal">
                        <div className="wd-preview-header">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-slate-900">
                                    {previewDoc.fileName}
                                </p>
                                <p className="text-xs text-slate-500">
                                    {t(`documentTypes.${previewDoc.type}`, { defaultValue: DOCUMENT_TYPE_LABELS[previewDoc.type] || previewDoc.type })}
                                </p>
                            </div>
                            <div className="wd-form-inline">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => handleDownloadDocument(previewDoc)}
                                >
                                    <Download className="h-4 w-4 ml-1.5" />
                                    {t("products.download", { defaultValue: "Download" })}
                                </Button>
                                <button
                                    type="button"
                                    onClick={closePreview}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                    aria-label={t("products.closePreview", { defaultValue: "Close preview" })}
                                >
                                    <X className="h-5 w-5" />
                                </button>
                            </div>
                        </div>

                        <div className="wd-preview-body">
                            {previewDoc.mimeType === 'application/pdf' ? (
                                <iframe
                                    src={previewUrl}
                                    title={previewDoc.fileName}
                                    className="wd-preview-pdf"
                                />
                            ) : (
                                <img
                                    src={previewUrl}
                                    alt={previewDoc.fileName}
                                    className="wd-preview-image"
                                />
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}