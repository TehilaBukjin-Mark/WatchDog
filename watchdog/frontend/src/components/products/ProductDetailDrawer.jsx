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

const getDocumentTypeLabel = (type) => toSentenceCase(DOCUMENT_TYPE_LABELS[type] || type || '');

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
                    aria-label="Product Details & Documents"
                >
                    <div className="modal-header">
                        <FormDialogTitle action="Receipts &amp;" subject="details" />

                        <button
                            type="button"
                            className="modal-close"
                            onClick={onClose}
                            disabled={isMutating}
                            aria-label="Close product details"
                        >
                            <X size={18} />
                        </button>
                    </div>

                    <div className="modal-content">
                        {!product ? (
                            <div className="product-details-loading" role="status" aria-label="Loading product details">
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
                                                {toSentenceCase(warrantyMeta.label)}
                                            </span>
                                        </div>

                                        <p className="product-details-countdown">
                                            {warrantyMeta.subLabel
                                                .split(/(\d+ days?)/)
                                                .map((part, index) =>
                                                    index % 2 ? <strong key={index}>{part}</strong> : part
                                                )}
                                        </p>

                                        {product.storeName && (
                                            <p className="product-details-store">
                                                <Store size={13} aria-hidden="true" />
                                                <span>
                                                    Purchased at <bdi>{product.storeName}</bdi>
                                                </span>
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {productPhotos.length > 0 && (
                                    <section className="wd-product-photo-gallery">
                                        <h4 className="dialog-field-label">Product photos</h4>

                                        <div className="wd-product-photo-grid">
                                            {productPhotos.map(doc => (
                                                <button
                                                    key={doc._id}
                                                    type="button"
                                                    className="wd-product-photo-button"
                                                    disabled={loadingPreview}
                                                    onClick={() => handlePreviewDocument(doc)}
                                                    aria-label={`View product photo ${doc.fileName}`}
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
                                        <dt className="dialog-field-label">Purchase date</dt>
                                        <dd>{formatShortMonthDate(product.purchaseDate)}</dd>
                                    </div>

                                    <div className={`product-details-end is-${warrantyMeta.key}`}>
                                        <dt className="dialog-field-label">
                                            {warrantyMeta.key === 'expired' ? 'Warranty ended' : 'Warranty ends'}
                                        </dt>
                                        <dd>{formatShortMonthDate(product.warrantyEndDate)}</dd>
                                    </div>

                                    {product.notes && (
                                        <div className="product-details-notes">
                                            <dt className="dialog-field-label">Notes &amp; serial number</dt>
                                            <dd dir="auto">{product.notes}</dd>
                                        </div>
                                    )}
                                </dl>



                                <section className="product-details-documents" aria-label="Documents">
                                    <div className="product-details-documents-header">
                                        <h4 className="dialog-field-label">Documents</h4>
                                        <span>{documents.length} of {MAX_PRODUCT_DOCUMENTS}</span>
                                    </div>

                                    {documents.length === 0 ? (
                                        <p className="product-details-empty">
                                            No documents or receipts attached yet.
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
                value={renameValue}
                disabled={isMutating}
                maxLength={255 - getNameParts(doc.fileName).extension.length}
                aria-label="New file name"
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
            <span className="wd-document-rename-extension">
                {getNameParts(doc.fileName).extension}
            </span>
            <div className="wd-document-actions">
                <button type="submit" disabled={isMutating} aria-label="Save file name" title="Save">
                    <Check size={15} />
                </button>
                <button type="button" disabled={isMutating} onClick={cancelRename} aria-label="Cancel rename" title="Cancel">
                    <X size={15} />
                </button>
            </div>
        </div>
        {renameError && (
            <p className="dialog-field-error" role="alert">{renameError}</p>
        )}
    </form>
) : (
    <>

                                                        <p title={doc.fileName}>
                                                            <bdi>{doc.fileName}</bdi>
                                                        </p>
                                                        <small>
                                                            {getDocumentTypeLabel(doc.type)} · {formatShortMonthDate(doc.uploadedAt)}
                                                        </small>

    </>
)}
</div>

                                                    {renameDocId !== doc._id && (
<div className="wd-document-actions">
        <button
            type="button"
            disabled={isMutating}
            onClick={() => startRename(doc)}
            aria-label={`Rename ${doc.fileName}`}
            title="Rename"
        >
            <Pencil size={15} />
        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handlePreviewDocument(doc)}
                                                            disabled={loadingPreview}
                                                            title="Preview"
                                                            aria-label={`Preview ${doc.fileName}`}
                                                        >
                                                            <Eye size={15} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDownloadDocument(doc)}
                                                            title="Download"
                                                            aria-label={`Download ${doc.fileName}`}
                                                        >
                                                            <Download size={15} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="is-danger"
                                                            onClick={() => handleRemoveDocument(doc._id)}
                                                            disabled={isMutating || deletingDocId !== null}
                                                            title="Delete"
                                                            aria-label={`Delete ${doc.fileName}`}
                                                        >
                                                            <Trash2 size={15} />
                                                        </button>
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
                                                <strong>{uploadingDocs ? 'Uploading...' : 'Add document'}</strong>
                                                <span>· {remainingSlots} left, up to {MAX_FILE_SIZE_MB}MB</span>
                                            </button>

                                            {isChoosingType && (
                                                <div
                                                    className="product-details-types"
                                                    role="group"
                                                    aria-label="Document type"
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
                                                            {toSentenceCase(option.label)}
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
                                                <p className="dialog-field-error" role="alert">{uploadError}</p>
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
                    aria-label={`Preview: ${previewDoc.fileName}`}
                >
                    <div className="wd-preview-modal">
                        <div className="wd-preview-header">
                            <div>
                                <p>
                                    {previewDoc.fileName}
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
                                    Download
                                </Button>
                                <button
                                    type="button"
                                    onClick={closePreview}
                                    aria-label="Close preview"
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
