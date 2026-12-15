import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { fetchDocumentBlob } from '../../api/products.api';

function extractDocIdFromUrl(thumbnailUrl) {
    if (!thumbnailUrl || typeof thumbnailUrl !== 'string') return null;
    const match = thumbnailUrl.match(/\/documents\/([^/]+)\/file$/);
    return match ? match[1] : null;
}

export default function ProductThumbnail({ product, size = 'md' }) {
    const [objectUrl, setObjectUrl] = useState(null);
    const [hasError, setHasError] = useState(false);

    const docId = extractDocIdFromUrl(product?.thumbnailUrl);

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

    const sizeClasses =
        size === 'lg'
            ? 'h-20 w-20 rounded-2xl'
            : 'h-14 w-14 rounded-xl';

    if (objectUrl && !hasError) {
        return (
            <img
                src={objectUrl}
                alt={product?.name || 'תמונת מוצר'}
                onError={() => setHasError(true)}
                className={`${sizeClasses} shrink-0 border border-slate-200 object-cover bg-slate-50`}
            />
        );
    }

    return (
        <div
            className={`${sizeClasses} shrink-0 flex items-center justify-center border border-slate-200/80 bg-gradient-to-br from-slate-50 to-slate-100 text-slate-400`}
            aria-hidden="true"
        >
            <Package className={size === 'lg' ? 'h-8 w-8' : 'h-6 w-6'} />
        </div>
    );
}