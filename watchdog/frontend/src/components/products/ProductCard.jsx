import { ArrowRight, File, Trash2 } from 'lucide-react';
import Card from '../common/Card.jsx';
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

    return (
        <Card
            data-product-id={productId}
            className={`wd-card wd-product-card${highlighted ? " product-card--notification-highlight" : ""}${
                chip ? ` wd-product-card--${chip.modifier}` : ''
            }`}
        >
            <div className="wd-product-card-header">
                <div className="wd-product-card-info">
                    <h3 dir="auto">{product.name}</h3>
                    {product.storeName && <p dir="auto">{product.storeName}</p>}
                </div>

                {chip && <span className="wd-product-chip">{chip.label}</span>}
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
        </Card>
    );
}
