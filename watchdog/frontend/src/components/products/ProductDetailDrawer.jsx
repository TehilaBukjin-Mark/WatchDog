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
} from 'lucide-react';
import Button from '../common/Button';
import { FormDialogTitle } from '../common/FormDialog';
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

const toSentenceCase = (text) => text.charAt(0) + text.slice(1).toLowerCase();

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
    const isHebrew = i18n.resolvedLanguage === 'he';
    const localizedDate = (value) => isHebrew ? formatLocalizedDate(value, 'he') : formatDate(value);
    const getDocumentTypeLabel = (type) => {
        const label = DOCUMENT_TYPE_LABELS[type] || type || '';
        return isHebrew ? t(`documentTypes.${type}`, { defaultValue: label }) : toSentenceCase(label);
    };
    const previewRequestRef = useRef(0);
    const [selectedUploadType, setSelectedUploadType] = useState('Receipt');
    const [isChoosingType, setIsChoosingType] = useState(false);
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
        setIsChoosingType(false);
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

        setIsChoosingType(false);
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
            <div className="modal-overlay product-details-overlay">
                <div
                    className="modal form-dialog product-details"
                    role="dialog"
                    aria-modal="true"
                    aria-label={t("products.drawerAria")}
                >
                    <div className="modal-header">
                        <FormDialogTitle action={t("products.detailsAction")} subject={t("products.detailsSubject")} />

                        <button
                            type="button"
                            className="modal-close"
                            onClick={onClose}
                            disabled={isMutating}
                            aria-label={t("products.closeDetails")}
                        >
                            <X size={18} />
                        </button>
                    </div>

                    <div className="modal-content">
                        {!product ? (
                            <div className="product-details-loading" role="status" aria-label={t("products.loadingDetails")}>
                                <div />
                                <div />
                                <div />
                            </div>
                        ) : (
                            <>
                                <div className={`product-details-summary is-${warrantyMeta.key}`}>
                                    <ProductThumbnail product={product} size="lg" />

                                    <div className="product-details-info">
                                        <div className="product-details-name">
                                            <h3 dir="auto">{product.name}</h3>
                                            <span className="product-details-chip">
                                                {isHebrew ? localizeMessage(warrantyMeta.label, t) : toSentenceCase(warrantyMeta.label)}
                                            </span>
                                        </div>

                                        <p className="product-details-countdown">
                                            {(isHebrew ? localizeMessage(warrantyMeta.subLabel, t) : warrantyMeta.subLabel)
                                                .split(/(\d+ days?|\d+ ימים)/)
                                                .map((part, index) =>
                                                    index % 2 ? <strong key={index}>{part}</strong> : part
                                                )}
                                        </p>

                                        {product.storeName && (
                                            <p className="product-details-store">
                                                <Store size={13} aria-hidden="true" />
                                                <span>
                                                    {t("products.purchasedAt")}{' '}<bdi>{product.storeName}</bdi>
                                                </span>
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <dl className="product-details-facts">
                                    <div>
                                        <dt className="dialog-field-label">{t("products.purchaseDateRedesign")}</dt>
                                        <dd>{localizedDate(product.purchaseDate)}</dd>
                                    </div>

                                    <div className={`product-details-end is-${warrantyMeta.key}`}>
                                        <dt className="dialog-field-label">
                                            {warrantyMeta.key === 'expired' ? t("products.warrantyEnded") : t("products.warrantyEnds")}
                                        </dt>
                                        <dd>{localizedDate(product.warrantyEndDate)}</dd>
                                    </div>

                                    {product.notes && (
                                        <div className="product-details-notes">
                                            <dt className="dialog-field-label">{t("products.serialNotesRedesign")}</dt>
                                            <dd dir="auto">{product.notes}</dd>
                                        </div>
                                    )}
                                </dl>

                                <section className="product-details-documents" aria-label={t("products.documentsHeading")}>
                                    <div className="product-details-documents-header">
                                        <h4 className="dialog-field-label">{t("products.documentsHeading")}</h4>
                                        <span>{t("products.documentsCapacity", { n: documents.length, max: MAX_PRODUCT_DOCUMENTS })}</span>
                                    </div>

                                    {documents.length === 0 ? (
                                        <p className="product-details-empty">
                                            {t("products.noDocuments")}
                                        </p>
                                    ) : (
                                        <ul className="wd-document-list">
                                            {documents.map((doc) => (
                                                <li key={doc._id} className="wd-document-row">
                                                    <span className="wd-document-icon" aria-hidden="true">
                                                        {doc.mimeType?.startsWith('image/') ? (
                                                            <ImageIcon size={14} />
                                                        ) : (
                                                            <FileText size={14} />
                                                        )}
                                                    </span>

                                                    <div className="wd-document-info">
                                                        <p title={doc.fileName}>
                                                            <bdi>{doc.fileName}</bdi>
                                                        </p>
                                                        <small>
                                                            {getDocumentTypeLabel(doc.type)} · {localizedDate(doc.uploadedAt)}
                                                        </small>
                                                    </div>

                                                    <div className="wd-document-actions">
                                                        <button
                                                            type="button"
                                                            onClick={() => handlePreviewDocument(doc)}
                                                            disabled={loadingPreview}
                                                            title={t("products.preview")}
                                                            aria-label={t("products.previewName", { name: doc.fileName })}
                                                        >
                                                            <Eye size={15} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDownloadDocument(doc)}
                                                            title={t("products.download")}
                                                            aria-label={t("products.downloadName", { name: doc.fileName })}
                                                        >
                                                            <Download size={15} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="is-danger"
                                                            onClick={() => handleRemoveDocument(doc._id)}
                                                            disabled={isMutating || deletingDocId !== null}
                                                            title={t("products.delete")}
                                                            aria-label={t("products.deleteName", { name: doc.fileName })}
                                                        >
                                                            <Trash2 size={15} />
                                                        </button>
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>
                                    )}

                                    {remainingSlots > 0 && (
                                        <>
                                            <button
                                                type="button"
                                                className="product-details-add"
                                                aria-expanded={isChoosingType}
                                                disabled={isMutating || uploadingDocs}
                                                onClick={() => setIsChoosingType((open) => !open)}
                                            >
                                                <Upload size={14} aria-hidden="true" />
                                                <strong>{uploadingDocs ? t("products.uploading") : t("products.addDocument")}</strong>
                                                <span>· {t("products.remainingDocuments", { n: remainingSlots, size: MAX_FILE_SIZE_MB })}</span>
                                            </button>

                                            {isChoosingType && (
                                                <div
                                                    className="product-details-types"
                                                    role="group"
                                                    aria-label={t("products.documentTypeRedesign")}
                                                >
                                                    {DOCUMENT_TYPE_OPTIONS.map((option) => (
                                                        <button
                                                            key={option.value}
                                                            type="button"
                                                            disabled={isMutating || uploadingDocs}
                                                            onClick={() => {
                                                                setSelectedUploadType(option.value);
                                                                fileInputRef.current?.click();
                                                            }}
                                                        >
                                                            {getDocumentTypeLabel(option.value)}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}

                                            <input
                                                ref={fileInputRef}
                                                type="file"
                                                hidden
                                                multiple
                                                accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                                                onChange={(e) => {
                                                    handleFilesSelected(e.target.files);
                                                    e.target.value = '';
                                                }}
                                            />

                                            {uploadError && (
                                                <p className="dialog-field-error" role="alert">{localizeMessage(uploadError, t)}</p>
                                            )}
                                        </>
                                    )}
                                </section>

                                <div className="form-dialog-actions">
                                    <Button
                                        variant="secondary"
                                        className="product-details-delete"
                                        onClick={() => onDeleteProduct(product)}
                                        disabled={isMutating}
                                        aria-label={t("products.deleteProductRedesign")}
                                    >
                                        <Trash2 size={14} aria-hidden="true" />
                                        {t("products.delete")}
                                    </Button>

                                    <Button
                                        className="form-dialog-submit"
                                        onClick={() => onEdit(product)}
                                        disabled={isMutating}
                                    >
                                        <Pencil size={14} aria-hidden="true" />
                                        {t("products.editDetailsRedesign")}
                                    </Button>
                                </div>
                            </>
                        )}
                    </div>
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
                            <div>
                                <p>
                                    <bdi>{previewDoc.fileName}</bdi>
                                </p>
                                <p>
                                    {getDocumentTypeLabel(previewDoc.type)}
                                </p>
                            </div>
                            <div className="wd-form-inline">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => handleDownloadDocument(previewDoc)}
                                >
                                    <Download size={16} />
                                    {t("products.download")}
                                </Button>
                                <button
                                    type="button"
                                    onClick={closePreview}
                                    aria-label={t("products.closePreview")}
                                >
                                    <X size={20} />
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
