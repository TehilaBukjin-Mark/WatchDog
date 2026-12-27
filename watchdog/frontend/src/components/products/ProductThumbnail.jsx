import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { fetchDocumentBlob } from '../../api/products.api';

function extractDocIdFromUrl(thumbnailUrl) {
    if (!thumbnailUrl || typeof thumbnailUrl !== 'string') return null;
    const match = thumbnailUrl.match(/\/documents\/([^/]+)\/file(?:\?|$)/);
    return match ? match[1] : null;
}

export default function ProductThumbnail({ product, size = 'md', documentId, iconFallback = false }) {
    const { t } = useTranslation();
    const [objectUrl, setObjectUrl] = useState(null);
    const [hasError, setHasError] = useState(false);

    const productImage = product?.documents?.find(
        (document) => document.type === 'ProductImage'
    );

    const docId =
        documentId ??
        extractDocIdFromUrl(product?.thumbnailUrl) ??
        productImage?._id ??
        null;

    useEffect(() => {
        let active = true;
        let createdUrl = null;

        setObjectUrl(null);
        setHasError(false);

        if (!product?._id || !docId) {
            return undefined;
        }

        (async () => {
            try {
                const blob = await fetchDocumentBlob(product._id, docId);
                if (!active || !(blob instanceof Blob)) return;
                createdUrl = URL.createObjectURL(blob);
                setObjectUrl(createdUrl);
            } catch {
                if (active) {
                    setHasError(true);
                }
            }
        })();

        return () => {
            active = false;
            if (createdUrl) {
                URL.revokeObjectURL(createdUrl);
            }
        };
    }, [product?._id, docId]);

    const initial = Array.from(product?.name?.trim() || '?')[0].toUpperCase();

    const sizeClasses =
        size === 'lg'
            ? 'wd-thumbnail wd-thumbnail-lg'
            : 'wd-thumbnail wd-thumbnail-md';

    if (objectUrl && !hasError) {
        return (
            <img
                src={objectUrl}
                alt={product?.name || t("products.productImage", { defaultValue: "Product Image" })}
                onError={() => setHasError(true)}
                className={`${sizeClasses} wd-thumbnail-image`}
            />
        );
    }

    return (
        <div
            className={`${sizeClasses} wd-thumbnail-placeholder`}
            aria-hidden="true"
        >
            {iconFallback ? <Package size={20} /> : initial}
        </div>
    );
}
