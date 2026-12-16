import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
    Plus,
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

export default function ProductsPage() {
    const [searchParams, setSearchParams] = useSearchParams();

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
    const [deletingProduct, setDeletingProduct] = useState(false);

    const [toast, setToast] = useState(null);

    const showToast = useCallback((message, type = 'success') => {
        setToast({ id: Date.now(), message, type });
    }, []);

    const fetchProducts = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const response = await listProducts();
            setProducts(response?.data?.products || []);
        } catch (err) {
            setError(err?.error?.message || 'Failed to load products');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchProducts();
    }, [fetchProducts]);

    const openProductDetails = useCallback(
        async (productId) => {
            setLoadingDetail(true);
            try {
                const response = await getProductById(productId);
                setSelectedProduct(response?.data?.product || null);
            } catch (err) {
                showToast(err?.error?.message || 'Failed to load product details', 'error');
            } finally {
                setLoadingDetail(false);
            }
        },
        [showToast]
    );

    // Support deep link from notifications: /products?productId=...
    useEffect(() => {
        const deepLinkedId = searchParams.get('productId');
        if (deepLinkedId && !loading && products.length > 0) {
            openProductDetails(deepLinkedId);
            const next = new URLSearchParams(searchParams);
            next.delete('productId');
            setSearchParams(next, { replace: true });
        }
    }, [searchParams, setSearchParams, loading, products.length, openProductDetails]);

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

    const handleOpenCreate = () => {
        setEditingProduct(null);
        setIsFormOpen(true);
    };

    useEffect(() => {
        if (searchParams.get('add') === '1') {
            setEditingProduct(null);
            setIsFormOpen(true);

            const next = new URLSearchParams(searchParams);
            next.delete('add');
            setSearchParams(next, { replace: true });
        }
    }, [searchParams, setSearchParams]);

    const handleOpenEdit = (product) => {
        setEditingProduct(product);
        setIsFormOpen(true);
    };

    const handleFormSubmit = async (payload, attachments) => {
        setSubmittingForm(true);
        try {
            if (editingProduct) {
                const res = await updateProduct(editingProduct._id, payload);
                const updated = res?.data?.product;
                showToast('Product updated successfully');
                setIsFormOpen(false);
                setEditingProduct(null);
                await fetchProducts();
                if (selectedProduct?._id === updated?._id) {
                    setSelectedProduct(updated);
                }
            } else {
                await createProduct(payload, attachments);
                showToast('Product added successfully');
                setIsFormOpen(false);
                await fetchProducts();
            }
        } catch (err) {
            showToast(err?.error?.message || 'Failed to save product', 'error');
        } finally {
            setSubmittingForm(false);
        }
    };

    const handleUploadDocuments = async (productId, attachments) => {
        try {
            const res = await addProductDocuments(productId, attachments);
            if (res?.data?.product) {
                setSelectedProduct(res.data.product);
            }
            showToast('Documents uploaded successfully');
            await fetchProducts();
        } catch (err) {
            showToast(err?.error?.message || 'Failed to upload documents', 'error');
        }
    };

    const handleDeleteDocument = async (productId, docId) => {
        try {
            const res = await deleteProductDocument(productId, docId);
            if (res?.data?.product) {
                setSelectedProduct(res.data.product);
            }
            showToast('Document deleted');
            await fetchProducts();
        } catch (err) {
            showToast(err?.error?.message || 'Failed to delete document', 'error');
        }
    };

    const handleConfirmDeleteProduct = async () => {
        if (!productToDelete) return;
        setDeletingProduct(true);
        try {
            await deleteProduct(productToDelete._id);
            showToast(`Product "${productToDelete.name}" deleted`);
            if (selectedProduct?._id === productToDelete._id) {
                setSelectedProduct(null);
            }
            setProductToDelete(null);
            await fetchProducts();
        } catch (err) {
            showToast(err?.error?.message || 'Failed to delete product', 'error');
        } finally {
            setDeletingProduct(false);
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
                        <Button onClick={handleOpenCreate}>
                            <Plus className="h-4 w-4 ml-1.5" />
                            Add First Product
                        </Button>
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
                            return (
                                <Card
                                    key={product._id}
                                    onClick={() => openProductDetails(product._id)}
                                    className={`product-card ${meta.variant === "danger" || meta.variant === "expired" ? "product-card--expired" : ""}`}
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
                    setIsFormOpen(false);
                    setEditingProduct(null);
                }}
                onSubmit={handleFormSubmit}
                initialProduct={editingProduct}
                submitting={submittingForm}
            />

            {/* Detail & Documents Drawer */}
            <ProductDetailDrawer
                product={selectedProduct}
                loading={loadingDetail}
                onClose={() => setSelectedProduct(null)}
                onEdit={(prod) => handleOpenEdit(prod)}
                onDeleteProduct={(prod) => setProductToDelete(prod)}
                onUploadDocuments={handleUploadDocuments}
                onDeleteDocument={handleDeleteDocument}
                onNotify={showToast}
            />

            {/* Delete Confirmation Modal */}
            {productToDelete && (
                <div
                    className="modal-backdrop"
                    role="dialog"
                    aria-modal="true"
                >
                    <div className="modal-panel">
                        <h3 className="text-lg font-bold text-slate-900">Delete Product</h3>
                        <p className="text-sm text-slate-600">
                            Are you sure you want to delete{' '}
                            <span className="font-semibold text-slate-900">
                                "{productToDelete.name}"
                            </span>
                            ? This will also permanently delete all attached receipts and documents.
                        </p>
                        <div className="product-actions">
                            <Button
                                variant="secondary"
                                onClick={() => setProductToDelete(null)}
                                disabled={deletingProduct}
                            >
                                Cancel
                            </Button>
                            <Button
                                variant="danger"
                                onClick={handleConfirmDeleteProduct}
                                disabled={deletingProduct}
                            >
                                {deletingProduct ? 'Deleting...' : 'Yes, Delete Product'}
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
