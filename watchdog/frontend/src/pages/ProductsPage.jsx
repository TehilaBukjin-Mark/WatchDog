import { getApiErrorMessage, shouldRefreshAfterMutationError } from '../utils/api-error.utils.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
    Search,
    ShieldCheck,
    AlertTriangle,
    XCircle,
    Package,
    FileText,
    Store,
    Calendar,
    ArrowUpDown,
    RefreshCw,
} from 'lucide-react';
import PageHeader from '../components/common/PageHeader';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import StatusBadge from '../components/common/StatusBadge';
import Toast from '../components/common/Toast';
import ConfirmationModal from '../components/common/ConfirmationModal.jsx';
import ProductThumbnail from '../components/products/ProductThumbnail';
import ProductFormModal from '../components/products/ProductFormModal';
import ProductDetailDrawer from '../components/products/ProductDetailDrawer';
import {
    listProducts,
    getProductById,
    createProduct,
    updateProduct,
    addProductDocuments,
    deleteProductDocument,
    deleteProduct,
} from '../api/products.api';
import {
    computeProductsSummary,
    filterAndSortProducts,
    formatDate,
    getWarrantyDisplayMeta,
} from '../utils/products.utils';
import { getNotificationTargetId } from '../utils/notifications.utils.js';
import useNotificationHighlight from '../hooks/useNotificationHighlight.js';

export default function ProductsPage() {
    const [searchParams, setSearchParams] = useSearchParams();
    const productsRequestRef = useRef(0);
    const detailRequestRef = useRef(0);
    const mutationLockRef = useRef(false);
    const [isMutating, setIsMutating] = useState(false);

    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    // Local filter & sort controls
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [sortBy, setSortBy] = useState('warrantyEndDate');
    const [sortOrder, setSortOrder] = useState('asc');

    // Modals & Drawers
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingProduct, setEditingProduct] = useState(null);
    const [submittingForm, setSubmittingForm] = useState(false);

    const [selectedProduct, setSelectedProduct] = useState(null);
    const [loadingDetail, setLoadingDetail] = useState(false);

    const [productToDelete, setProductToDelete] = useState(null);


    const [toast, setToast] = useState(null);

    const showToast = useCallback((message, type = 'success') => {
        setToast({ id: Date.now(), message, type });
    }, []);

    const fetchProducts = useCallback(async ({ silent = false } = {}) => {
        const requestId = ++productsRequestRef.current;

        if (!silent) {
            setLoading(true);
        }

        setError('');

        try {
            const response = await listProducts();

            if (requestId === productsRequestRef.current) {
                setProducts(response?.data?.products || []);
            }
        } catch (err) {
            if (requestId === productsRequestRef.current) {
                setError(getApiErrorMessage(err, 'Failed to load products'));
            }
        } finally {
            if (requestId === productsRequestRef.current) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        fetchProducts();

        return () => {
            productsRequestRef.current += 1;
        };
    }, [fetchProducts]);

    const closeProductDetails = useCallback(() => {
        if (mutationLockRef.current) return;
        detailRequestRef.current += 1;
        setSelectedProduct(null);
        setLoadingDetail(false);
    }, []);

    const openProductDetails = useCallback(
        async (productId) => {
            if (mutationLockRef.current) return;
            const requestId = ++detailRequestRef.current;

            setSelectedProduct(null);
            setLoadingDetail(true);

            try {
                const response = await getProductById(productId);

                if (requestId === detailRequestRef.current) {
                    setSelectedProduct(response?.data?.product || null);
                }
            } catch (err) {
                if (requestId === detailRequestRef.current) {
                    showToast(
                        getApiErrorMessage(err, 'Failed to load product details'),
                        'error'
                    );
                }
            } finally {
                if (requestId === detailRequestRef.current) {
                    setLoadingDetail(false);
                }
            }
        },
        [showToast]
    );

    useEffect(() => {
        return () => {
            detailRequestRef.current += 1;
        };
    }, []);

    const resetNotificationFilters = useCallback(() => {
        setSearch('');
        setStatusFilter('ALL');
    }, []);

    const { highlightedId, isNotificationNavigation } = useNotificationHighlight({
        entityType: 'Product',
        targetAttribute: 'data-product-id',
        isLoading: loading,
        resetFilters: resetNotificationFilters,
        detailParam: 'productId',
    });

    // Preserve direct product detail links from outside the notification flow.
    useEffect(() => {
        const deepLinkedId = searchParams.get('productId');
        if (deepLinkedId && !isNotificationNavigation && !loading && !isMutating && !mutationLockRef.current) {
            openProductDetails(deepLinkedId);
            const next = new URLSearchParams(searchParams);
            next.delete('productId');
            setSearchParams(next, { replace: true });
        }
    }, [searchParams, setSearchParams, isNotificationNavigation, loading, isMutating, openProductDetails]);

    const summary = useMemo(() => computeProductsSummary(products), [products]);

    const visibleProducts = useMemo(
        () =>
            filterAndSortProducts(products, {
                search,
                status: statusFilter,
                sortBy,
                sortOrder,
            }),
        [products, search, statusFilter, sortBy, sortOrder]
    );

    useEffect(() => {
        if (searchParams.get('add') === '1' && !isMutating && !mutationLockRef.current) {
            setEditingProduct(null);
            setIsFormOpen(true);

            const next = new URLSearchParams(searchParams);
            next.delete('add');
            setSearchParams(next, { replace: true });
        }
    }, [searchParams, setSearchParams, isMutating]);

    const handleOpenEdit = (product) => {
        if (mutationLockRef.current) return;
        setEditingProduct(product);
        setIsFormOpen(true);
    };

    const recoverAfterMutationError = async (error, productId = null) => {
        const code = error?.error?.code ?? error?.code;

        if (
            !shouldRefreshAfterMutationError(error) &&
            code !== 'MAX_FILES_EXCEEDED'
        ) {
            return;
        }

        if (productId && selectedProduct?._id === productId) {
            const requestId = ++detailRequestRef.current;

            try {
                const response = await getProductById(productId);

                if (requestId === detailRequestRef.current) {
                    setSelectedProduct(response?.data?.product || null);
                }
            } catch {
                if (requestId === detailRequestRef.current) {
                    setSelectedProduct(null);
                }
            }
        }

        await fetchProducts({ silent: true });
    };

    const handleFormSubmit = async (payload, attachments) => {
        if (mutationLockRef.current) return;

        mutationLockRef.current = true;
        setIsMutating(true);
        setSubmittingForm(true);
        try {
            if (editingProduct) {
                const res = await updateProduct(editingProduct._id, payload);
                const updated = res?.data?.product;
                showToast('Product updated successfully');
                setIsFormOpen(false);
                setEditingProduct(null);
                await fetchProducts({ silent: true });
                if (selectedProduct?._id === updated?._id) {
                    setSelectedProduct(updated);
                }
            } else {
                await createProduct(payload, attachments);
                showToast('Product added successfully');
                setIsFormOpen(false);
                await fetchProducts({ silent: true });
            }
        } catch (err) {
            showToast(getApiErrorMessage(err, 'Failed to save product'), 'error');
            await recoverAfterMutationError(err, editingProduct?._id);
        } finally {
            mutationLockRef.current = false;
            setIsMutating(false);
            setSubmittingForm(false);
        }
    };

    const handleUploadDocuments = async (productId, attachments) => {
        if (mutationLockRef.current) return;

        mutationLockRef.current = true;
        setIsMutating(true);

        try {
            const res = await addProductDocuments(productId, attachments);
            if (res?.data?.product) {
                setSelectedProduct(res.data.product);
            }
            showToast('Documents uploaded successfully');
            await fetchProducts({ silent: true });
        } catch (err) {
            showToast(getApiErrorMessage(err, 'Failed to upload documents'), 'error');
            await recoverAfterMutationError(err, productId);
        } finally {
            mutationLockRef.current = false;
            setIsMutating(false);
        }
    };

    const handleDeleteDocument = async (productId, docId) => {
        if (mutationLockRef.current) return;

        mutationLockRef.current = true;
        setIsMutating(true);

        try {
            const res = await deleteProductDocument(productId, docId);
            if (res?.data?.product) {
                setSelectedProduct(res.data.product);
            }
            showToast('Document deleted');
            await fetchProducts({ silent: true });
        } catch (err) {
            showToast(getApiErrorMessage(err, 'Failed to delete document'), 'error');
            await recoverAfterMutationError(err, productId);
        } finally {
            mutationLockRef.current = false;
            setIsMutating(false);
        }
    };

    const handleConfirmDeleteProduct = async () => {
        if (!productToDelete || mutationLockRef.current) return;

        mutationLockRef.current = true;
        setIsMutating(true);
        try {
            await deleteProduct(productToDelete._id);
            showToast(`Product "${productToDelete.name}" deleted`);
            if (selectedProduct?._id === productToDelete._id) {
                setSelectedProduct(null);
            }
            setProductToDelete(null);
            await fetchProducts({ silent: true });
        } catch (err) {
            showToast(getApiErrorMessage(err, 'Failed to delete product'), 'error');
            await recoverAfterMutationError(err, productToDelete._id);
        } finally {
            mutationLockRef.current = false;
            setIsMutating(false);
        }
    };

    return (
        <>
            {toast && (
                <Toast
                    key={toast.id}
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast(null)}
                />
            )}

            <div className="products-page">
                <PageHeader
                    title="Products & Warranties"
                    subtitle="Manage purchased products, warranty expiration dates, and receipts in one place."
                />

                {/* Summary KPI Strip */}
                <div className="kpi-grid">
                    <Card className="kpi-card products-kpi">
                        <div>
                            <p className="text-xs font-medium text-slate-500">Total Products</p>
                            <p className="mt-1 text-2xl font-bold text-slate-900">{summary.total}</p>
                        </div>
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
                            <Package className="h-5 w-5" />
                        </div>
                    </Card>

                    <Card className="kpi-card products-kpi">
                        <div>
                            <p className="text-xs font-medium text-slate-500">Active Warranties</p>
                            <p className="mt-1 text-2xl font-bold text-emerald-600">{summary.active}</p>
                        </div>
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                            <ShieldCheck className="h-5 w-5" />
                        </div>
                    </Card>

                    <Card className="kpi-card products-kpi">
                        <div>
                            <p className="text-xs font-medium text-slate-500">Expiring Soon (30 Days)</p>
                            <p className="mt-1 text-2xl font-bold text-amber-600">
                                {summary.expiringSoon}
                            </p>
                        </div>
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
                            <AlertTriangle className="h-5 w-5" />
                        </div>
                    </Card>

                    <Card className="kpi-card products-kpi">
                        <div>
                            <p className="text-xs font-medium text-slate-500">Expired Warranties</p>
                            <p className="mt-1 text-2xl font-bold text-red-600">{summary.expired}</p>
                        </div>
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-50 text-red-600">
                            <XCircle className="h-5 w-5" />
                        </div>
                    </Card>
                </div>

                {/* Filters & Sorting Bar */}
                <Card className="p-4">
                    <div className="products-filters">
                        {/* Search */}
                        <div className="products-search">
                            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search by product name, store, or notes..."
                                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pr-10 pl-3.5 py-2 text-sm text-slate-900 outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
                            />
                        </div>

                        <div className="products-filter-controls">
                            {/* Status Filter Pills */}
                            <div className="products-filter-tabs">
                                {[
                                    { key: 'ALL', label: 'All' },
                                    { key: 'ACTIVE', label: 'Active' },
                                    { key: 'EXPIRING_SOON', label: 'Expiring Soon' },
                                    { key: 'EXPIRED', label: 'Expired' },
                                ].map((tab) => (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        onClick={() => setStatusFilter(tab.key)}
                                        className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                                            statusFilter === tab.key
                                                ? 'bg-white text-blue-600 shadow-xs'
                                                : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            {/* Sort Controls */}
                            <div className="products-inline">
                                <select
                                    value={sortBy}
                                    onChange={(e) => setSortBy(e.target.value)}
                                    aria-label="Sort products by"
                                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
                                >
                                    <option value="warrantyEndDate">Warranty Expiration Date</option>
                                    <option value="purchaseDate">Purchase Date</option>
                                    <option value="name">Product Name</option>
                                </select>

                                <button
                                    type="button"
                                    onClick={() =>
                                        setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
                                    }
                                    className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
                                    title={sortOrder === 'asc' ? 'Ascending' : 'Descending'}
                                    aria-label="Reverse sort order"
                                >
                                    <ArrowUpDown className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                </Card>

                {/* Main Content Area */}
                {loading ? (
                    <div className="products-grid">
                        {[1, 2, 3].map((n) => (
                            <Card key={n} className="p-5 space-y-4 animate-pulse">
                                <div className="flex items-center gap-3.5">
                                    <div className="h-14 w-14 rounded-xl bg-slate-200" />
                                    <div className="flex-1 space-y-2">
                                        <div className="h-4 w-2/3 rounded bg-slate-200" />
                                        <div className="h-3 w-1/3 rounded bg-slate-100" />
                                    </div>
                                </div>
                                <div className="h-16 rounded-xl bg-slate-100" />
                            </Card>
                        ))}
                    </div>
                ) : error ? (
                    <Card className="p-10 text-center space-y-4">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
                            <AlertTriangle className="h-6 w-6" />
                        </div>
                        <div className="space-y-1">
                            <h3 className="text-base font-bold text-slate-900">Failed to load products</h3>
                            <p className="text-sm text-slate-500">{error}</p>
                        </div>
                        <Button variant="secondary" onClick={fetchProducts}>
                            <RefreshCw className="h-4 w-4 ml-1.5" />
                            Try Again
                        </Button>
                    </Card>
                ) : products.length === 0 ? (
                    <Card className="p-12 text-center space-y-4">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                            <ShieldCheck className="h-7 w-7" />
                        </div>
                        <div className="max-w-md mx-auto space-y-1.5">
                            <h3 className="text-lg font-bold text-slate-900">
                                No products yet
                            </h3>
                            <p className="text-sm text-slate-500">
                                Keep your receipts, warranty certificates, and expiration dates in one place
                                and receive reminders before your warranties expire.
                            </p>
                        </div>
                    </Card>
                ) : visibleProducts.length === 0 ? (
                    <Card className="p-10 text-center space-y-3">
                        <p className="text-base font-semibold text-slate-800">
                            No matching products
                        </p>
                        <p className="text-sm text-slate-500">
                            Try changing your search or resetting the filters.
                        </p>
                        <div>
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    setSearch('');
                                    setStatusFilter('ALL');
                                }}
                            >
                                Reset Filters
                            </Button>
                        </div>
                    </Card>
                ) : (
                    <div className="products-grid">
                        {visibleProducts.map((product) => {
                            const meta = getWarrantyDisplayMeta(product);
                            const productId = getNotificationTargetId(product);
                            return (
                                <Card
                                    key={productId}
                                    data-product-id={productId}
                                    onClick={() => openProductDetails(product._id ?? productId)}
                                    className={`product-card ${
                                        meta.variant === "danger" || meta.variant === "expired"
                                            ? "product-card--expired"
                                            : ""
                                    } ${
                                        highlightedId !== null && highlightedId === productId
                                            ? "product-card--notification-highlight"
                                            : ""
                                    }`}
                                >
                                    <div className="space-y-3.5">
                                        {/* Top Row: Thumbnail + Title + Badge */}
                                        <div className="product-card-header">
                                            <ProductThumbnail product={product} size="md" />
                                            <div className="product-card-info">
                                                <div className="product-card-title">
                                                    <h3 className="font-bold text-slate-900 group-hover:text-blue-600 transition-colors line-clamp-1">
                                                        {product.name}
                                                    </h3>
                                                    <StatusBadge variant={meta.variant}>
                                                        {meta.label}
                                                    </StatusBadge>
                                                </div>

                                                <p className="mt-1 text-xs font-medium text-slate-600">
                                                    {meta.subLabel}
                                                </p>

                                                {product.storeName && (
                                                    <p className="mt-1 text-xs text-slate-400 flex items-center gap-1 truncate">
                                                        <Store className="h-3.5 w-3.5 shrink-0" />
                                                        {product.storeName}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        {/* Dates Box */}
                                        <div className="product-dates">
                                            <div>
                                                <span className="text-slate-400 block">Purchase Date</span>
                                                <span className="font-semibold text-slate-700 mt-0.5 flex items-center gap-1">
                                                    <Calendar className="h-3 w-3 text-slate-400" />
                                                    {formatDate(product.purchaseDate)}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-slate-400 block">Warranty Expiration</span>
                                                <span className="font-semibold text-slate-900 mt-0.5 flex items-center gap-1">
                                                    <ShieldCheck className="h-3 w-3 text-blue-500" />
                                                    {formatDate(product.warrantyEndDate)}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Bottom Bar */}
                                    <div className="product-card-footer">
                                        <span className="products-inline">
                                            <FileText className="h-3.5 w-3.5 text-slate-400" />
                                            {product.documentsCount === 0
                                                ? 'No documents'
                                                : product.documentsCount === 1
                                                ? '1 document attached'
                                                : `${product.documentsCount} documents attached`}
                                        </span>

                                        <span className="font-medium text-blue-600 group-hover:underline">
                                            Details & Documents
                                        </span>
                                    </div>
                                </Card>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Create / Edit Modal */}
            <ProductFormModal
                isOpen={isFormOpen}
                onClose={() => {
                    if (mutationLockRef.current) return;
                    setIsFormOpen(false);
                    setEditingProduct(null);
                }}
                onSubmit={handleFormSubmit}
                initialProduct={editingProduct}
                submitting={submittingForm || isMutating}
            />

            {/* Detail & Documents Drawer */}
            <ProductDetailDrawer
                product={selectedProduct}
                loading={loadingDetail}
                isMutating={isMutating}
                onClose={closeProductDetails}
                onEdit={(prod) => handleOpenEdit(prod)}
                onDeleteProduct={(prod) => {
                    if (!mutationLockRef.current) {
                        setProductToDelete(prod);
                    }
                }}
                onUploadDocuments={handleUploadDocuments}
                onDeleteDocument={handleDeleteDocument}
                onNotify={showToast}
            />

            {/* Delete Confirmation Modal */}
            <ConfirmationModal
                isOpen={Boolean(productToDelete)}
                onClose={() => {
                    if (!mutationLockRef.current) {
                        setProductToDelete(null);
                    }
                }}
                onConfirm={handleConfirmDeleteProduct}
                title="Delete Product"
                confirmLabel="Yes, Delete Product"
                pendingLabel="Deleting..."
                confirmVariant="danger"
                isPending={isMutating}
            >
                <p className="text-sm text-slate-600">
                    Are you sure you want to delete{' '}
                    <span className="font-semibold text-slate-900">
                        "{productToDelete?.name}"
                    </span>
                    ? This will also permanently delete all attached receipts and documents.
                </p>
            </ConfirmationModal>
        </>
    );
}
