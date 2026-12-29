import { formatLocalizedDate } from '../../i18n/formatters.js';
import { localizeMessage } from '../../i18n/messages.js';
import { useTranslation } from 'react-i18next';
import { getApiErrorMessage } from '../../utils/api-error.utils.js';
import { useEffect, useRef, useState } from 'react';
import {
    X,
    Pencil,
    Check,
    Trash2,
    Download,
    Eye,
    Upload,
    FileText,
    Image as ImageIcon,
    Store,
} from 'lucide-react';
import Button from '../common/Button';
import IconButton from '../common/IconButton.jsx';
import { FormDialogTitle } from '../common/FormDialog';
import ProductThumbnail from './ProductThumbnail';
import {
    MAX_PRODUCT_DOCUMENTS,
    MAX_FILE_SIZE_MB,
    DOCUMENT_TYPE_OPTIONS,
    DOCUMENT_TYPE_LABELS,
} from '../../constants/product.constants';
import {
    formatShortMonthDate,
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
    onUploadDocuments,
    onDeleteDocument,
    onRenameDocument,
    onNotify,
}) {
    const fileInputRef = useRef(null);
    const { t, i18n } = useTranslation();
    const isHebrew = i18n.resolvedLanguage === 'he';
    const localizedDate = (value) => isHebrew ? formatLocalizedDate(value, 'he') : formatShortMonthDate(value);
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
    const [renameDocId, setRenameDocId] = useState(null);
    const [renameValue, setRenameValue] = useState('');
    const [renameError, setRenameError] = useState('');


    // Document preview modal state
    const [previewDoc, setPreviewDoc] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [loadingPreview, setLoadingPreview] = useState(false);

    useEffect(() => {
        setRenameDocId(null);
        setRenameValue('');
        setRenameError('');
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
    const productPhotos = documents.filter(
        doc => doc.type === 'ProductImage'
    );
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


    const getNameParts = (name) => {
        const dot = name.lastIndexOf('.');
        return dot > 0 && dot < name.length - 1
            ? { base: name.slice(0, dot), extension: name.slice(dot) }
            : { base: name, extension: '' };
    };

    const cancelRename = () => {
        setRenameDocId(null);
        setRenameValue('');
        setRenameError('');
    };

    const startRename = (doc) => {
        setRenameDocId(doc._id);
        setRenameValue(getNameParts(doc.fileName).base);
        setRenameError('');
    };

    const saveRename = async (doc) => {
        if (isMutating || !product?._id || !onRenameDocument) return;

        const base = renameValue.trim();
        const extension = getNameParts(doc.fileName).extension;
        const fileName = base + extension;

        if (
            !base ||
            base === '.' ||
            base === '..' ||
            fileName.length > 255 ||
            /[<>:"\/\\|?*\u0000-\u001F\u007F]/.test(base)
        ) {
            setRenameError('Enter a valid file name.');
            return;
        }

        if (fileName === doc.fileName) {
            cancelRename();
            return;
        }

        const saved = await onRenameDocument(
            product._id,
            doc._id,
            fileName
        );

        if (saved) cancelRename();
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

                                {productPhotos.length > 0 && (
                                    <section className="wd-product-photo-gallery">
                                        <h4 className="dialog-field-label">{t("products.photos")}</h4>

                                        <div className="wd-product-photo-grid">
                                            {productPhotos.map(doc => (
                                                <button
                                                    key={doc._id}
                                                    type="button"
                                                    className="wd-product-photo-button"
                                                    disabled={loadingPreview}
                                                    onClick={() => handlePreviewDocument(doc)}
                                                    aria-label={t("products.viewPhoto", { name: doc.fileName })}
                                                >
                                                    <ProductThumbnail
                                                        product={product}
                                                        documentId={doc._id}
                                                        iconFallback
                                                    />
                                                </button>
                                            ))}
                                        </div>
                                    </section>
                                )}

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
{renameDocId === doc._id ? (
    <form
        className="wd-document-rename"
        onSubmit={event => {
            event.preventDefault();
            saveRename(doc);
        }}
    >
        <div className="wd-document-rename-line">
            <input
                autoFocus
                dir="auto"
                value={renameValue}
                disabled={isMutating}
                maxLength={255 - getNameParts(doc.fileName).extension.length}
                aria-label={t("products.newFileName")}
                onChange={event => {
                    setRenameValue(event.target.value);
                    setRenameError('');
                }}
                onKeyDown={event => {
                    if (event.key === 'Escape' && !isMutating) {
                        event.preventDefault();
                        event.stopPropagation();
                        cancelRename();
                    }
                }}
            />
            <span className="wd-document-rename-extension" dir="ltr">
                {getNameParts(doc.fileName).extension}
            </span>
            <div className="wd-document-actions">
                <IconButton type="submit" size="compact" disabled={isMutating} label={t("products.saveFileName")} title={t("common.save")}>
                    <Check />
                </IconButton>
                <IconButton size="compact" variant="muted" disabled={isMutating} onClick={cancelRename} label={t("products.cancelRename")} title={t("common.cancel")}>
                    <X />
                </IconButton>
            </div>
        </div>
        {renameError && (
            <p className="dialog-field-error" role="alert">{renameError === "Enter a valid file name." ? t("products.invalidFileName") : localizeMessage(renameError, t)}</p>
        )}
    </form>
) : (
    <>

                                                        <p title={doc.fileName}>
                                                            <bdi>{doc.fileName}</bdi>
                                                        </p>
                                                        <small>
                                                            {getDocumentTypeLabel(doc.type)} · {localizedDate(doc.uploadedAt)}
                                                        </small>

    </>
)}
</div>

                                                    {renameDocId !== doc._id && (
<div className="wd-document-actions">
        <IconButton
            size="compact"
            variant="muted"
            disabled={isMutating}
            onClick={() => startRename(doc)}
            label={t("products.renameFile", { name: doc.fileName })}
            title={t("products.rename")}
        >
            <Pencil />
        </IconButton>
                                                        <IconButton
                                                            size="compact"
                                                            variant="muted"
                                                            onClick={() => handlePreviewDocument(doc)}
                                                            disabled={loadingPreview}
                                                            title={t("products.preview")}
                                                            label={t("products.previewName", { name: doc.fileName })}
                                                        >
                                                            <Eye />
                                                        </IconButton>
                                                        <IconButton
                                                            size="compact"
                                                            variant="muted"
                                                            onClick={() => handleDownloadDocument(doc)}
                                                            title={t("products.download")}
                                                            label={t("products.downloadName", { name: doc.fileName })}
                                                        >
                                                            <Download />
                                                        </IconButton>
                                                        <IconButton
                                                            size="compact"
                                                            variant="danger"
                                                            className="is-danger"
                                                            onClick={() => handleRemoveDocument(doc._id)}
                                                            disabled={isMutating || deletingDocId !== null}
                                                            title={t("products.delete")}
                                                            label={t("products.deleteName", { name: doc.fileName })}
                                                        >
                                                            <Trash2 />
                                                        </IconButton>
                                                    </div>
)}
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
                                <IconButton
                                    size="compact"
                                    variant="muted"
                                    onClick={closePreview}
                                    label={t("products.closePreview")}
                                >
                                    <X />
                                </IconButton>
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
