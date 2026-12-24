import { formatLocalizedDate } from '../../i18n/formatters.js';
import { localizeMessage } from '../../i18n/messages.js';
import { useTranslation } from 'react-i18next';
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

export default function ProductCard(props) {
    const { t, i18n } = useTranslation();
    return <ProductCardView {...props} t={t} language={i18n.resolvedLanguage} />;
}

export function ProductCardView({
    product,
    onOpen,
    onDelete,
    disabled = false,
    t = (key, options) => options?.defaultValue ?? key,
    language = "en",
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

                {chip && <span className="wd-product-chip">{chip.modifier === "expiring" ? t("products.expiringChip", { defaultValue: "Expiring soon" }) : localizeMessage(chip.label, t)}</span>}
            </div>

            <div className="wd-product-countdown">
                {countdown ? (
                    <>
                        <strong>{countdown.days}</strong>
                        <span>{localizeMessage(countdown.label, t)}</span>
                    </>
                ) : (
                    <span>{localizeMessage(meta.subLabel, t)}</span>
                )}
            </div>

            <p className="wd-product-end-date">
                {isExpired ? t("products.ended", { defaultValue: "Ended" }) : t("products.ends", { defaultValue: "Ends" })}{' '}
                {language === "he" ? formatLocalizedDate(product.warrantyEndDate, language) : formatShortMonthDate(product.warrantyEndDate)}
            </p>

            <div className="wd-product-card-footer">
                <Button
                    variant="outline"
                    className="wd-product-details-button"
                    disabled={disabled}
                    onClick={() => onOpen(product._id)}
                    aria-label={documentsCount === 1 ? t("products.detailsForOne", { defaultValue: "Receipts & details for {{name}}, {{n}} document", name: product.name, n: documentsCount }) : t("products.detailsForMany", { defaultValue: "Receipts & details for {{name}}, {{n}} documents", name: product.name, n: documentsCount })}
                >
                    <File size={13} />
                    <span>{t("products.receiptsDetails", { defaultValue: "Receipts & details" })}</span>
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
                    aria-label={t("products.deleteName", { defaultValue: "Delete {{name}}", name: product.name })}
                    title={t("products.delete", { defaultValue: "Delete" })}
                >
                    <Trash2 size={15} strokeWidth={1.75} />
                </button>
            </div>
        </Card>
    );
}
