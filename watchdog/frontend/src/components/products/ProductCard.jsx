import { ArrowRight, File, Pencil, Trash2 } from 'lucide-react';
import Card from '../common/Card.jsx';
import ProductThumbnail from './ProductThumbnail.jsx';
import Button from '../common/Button.jsx';

import {
    formatShortMonthDate,
    getWarrantyDisplayMeta,
} from '../../utils/products.utils.js';

// Active products intentionally have no chip.
const STATUS_CHIPS = {
    expiringSoon: { label: 'Expiring soon', modifier: 'expiring' },
    expired: { label: 'Expired', modifier: 'expired' },
};

function getCountdown(product, isExpired) {
    const rawDays = product.daysUntilExpiration;

    if (rawDays == null || rawDays === '') return null;

    const days = Math.abs(Math.round(Number(rawDays)));

    // Day zero reads as "Expired Today" / "Expires Today" instead of a number.
    if (!Number.isFinite(days) || days === 0) return null;

    const unit = days === 1 ? 'day' : 'days';

    return {
        days,
        label: isExpired ? `${unit} since it ended` : `${unit} left`,
    };
}

export default function ProductCard({
    product,
    onOpen,
    onEdit,
    onDelete,
    disabled = false,
    productId = product._id,
    highlighted = false,
}) {
    const meta = getWarrantyDisplayMeta(product);
    const chip = STATUS_CHIPS[meta.key];
    const isExpired = meta.key === 'expired';
    const countdown = getCountdown(product, isExpired);
    const documentsCount = product.documentsCount ?? 0;
    const photosCount = product.documents?.filter(
        doc => doc.type === 'ProductImage'
    ).length ?? 0;

    return (
        <Card
            data-product-id={productId}
            className={`wd-card wd-product-card${highlighted ? " product-card--notification-highlight" : ""}${
                chip ? ` wd-product-card--${chip.modifier}` : ''
            }`}
        >
            <div className="wd-product-card-header">
                <div className="wd-product-card-image">
                    <ProductThumbnail product={product} iconFallback />
                    {photosCount > 1 && (
                        <span className="wd-product-photo-count">
                            +{photosCount - 1}
                        </span>
                    )}
                </div>
                <div className="wd-product-card-info">
                    <h3 dir="auto" title={product.name}>{product.name}</h3>
                    {product.storeName && <p dir="auto" title={product.storeName}>{product.storeName}</p>}
                </div>


            </div>

            <div className="wd-product-countdown">
                {countdown ? (
                    <>
                        <strong>{countdown.days}</strong>
                        <span>{countdown.label}</span>
                    </>
                ) : (
                    <span>{meta.subLabel}</span>
                )}
                {chip && <span className="wd-product-chip">{chip.label}</span>}
            </div>

            <p className="wd-product-end-date">
                {isExpired ? 'Ended' : 'Ends'}{' '}
                {formatShortMonthDate(product.warrantyEndDate)}
            </p>

            <div className="wd-product-card-footer">
                <Button
                    variant="outline"
                    className="wd-product-details-button"
                    disabled={disabled}
                    onClick={() => onOpen(product._id)}
                    aria-label={`Receipts & details for ${product.name}, ${documentsCount} ${
                        documentsCount === 1 ? 'document' : 'documents'
                    }`}
                >
                    <File size={13} />
                    <span>Receipts &amp; details</span>
                    {documentsCount > 0 && (
                        <span className="wd-document-count">{documentsCount}</span>
                    )}
                    <span className="wd-product-details-arrow">
                        <ArrowRight size={12} strokeWidth={3} />
                    </span>
                </Button>

                <div className="wd-product-icon-actions">
                <button
                    type="button"
                    className="wd-product-edit-button"
                    disabled={disabled}
                    onClick={() => onEdit?.(product)}
                    aria-label={`Edit ${product.name}`}
                    title="Edit"
                >
                    <Pencil size={16} strokeWidth={1.75} />
                </button>

                <button
                    type="button"
                    className="wd-product-delete-button"
                    disabled={disabled}
                    onClick={() => onDelete(product)}
                    aria-label={`Delete ${product.name}`}
                    title="Delete"
                >
                    <Trash2 size={15} strokeWidth={1.75} />
                </button>
                </div>
            </div>
        </Card>
    );
}
