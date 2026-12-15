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
import AppLayout from '../components/layout/AppLayout';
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
    formatHebrewDate,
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
            setError(err?.error?.message || 'אירעה שגיאה בטעינת רשימת המוצרים');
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
                showToast(err?.error?.message || 'לא ניתן לטעון את פרטי המוצר', 'error');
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
                showToast('פרטי המוצר עודכנו בהצלחה');
                setIsFormOpen(false);
                setEditingProduct(null);
                await fetchProducts();
                if (selectedProduct?._id === updated?._id) {
                    setSelectedProduct(updated);
                }
            } else {
                await createProduct(payload, attachments);
                showToast('המוצר נוסף בהצלחה למעקב אחריות');
                setIsFormOpen(false);
                await fetchProducts();
            }
        } catch (err) {
            showToast(err?.error?.message || 'שמירת המוצר נכשלה', 'error');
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
            showToast('המסמכים הועלו בהצלחה');
            await fetchProducts();
        } catch (err) {
            showToast(err?.error?.message || 'העלאת המסמכים נכשלה', 'error');
        }
    };

    const handleDeleteDocument = async (productId, docId) => {
        try {
            const res = await deleteProductDocument(productId, docId);
            if (res?.data?.product) {
                setSelectedProduct(res.data.product);
            }
            showToast('המסמך נמחק');
            await fetchProducts();
        } catch (err) {
            showToast(err?.error?.message || 'מחיקת המסמך נכשלה', 'error');
        }
    };

    const handleConfirmDeleteProduct = async () => {
        if (!productToDelete) return;
        setDeletingProduct(true);
        try {
            await deleteProduct(productToDelete._id);
            showToast(`המוצר "${productToDelete.name}" נמחק`);
            if (selectedProduct?._id === productToDelete._id) {
                setSelectedProduct(null);
            }
            setProductToDelete(null);
            await fetchProducts();
        } catch (err) {
            showToast(err?.error?.message || 'מחיקת המוצר נכשלה', 'error');
        } finally {
            setDeletingProduct(false);
        }
    };

    return (
        <AppLayout>
            {toast && (
                <Toast
                    key={toast.id}
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast(null)}
                />
            )}

            <div className="space-y-6">
                <PageHeader
                    title="מוצרים ואחריות"
                    subtitle="ניהול מרוכז של מוצרים שנרכשו, תאריכי תפוגת אחריות וכספת קבלות דיגיטלית"
                    actions={
                        <Button onClick={handleOpenCreate}>
                            <Plus className="h-4 w-4 ml-1.5" />
                            הוספת מוצר חדש
                        </Button>
                    }
                />

                {/* Summary KPI Strip */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Card className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-slate-500">סה״כ מוצרים</p>
                            <p className="mt-1 text-2xl font-bold text-slate-900">{summary.total}</p>
                        </div>
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
                            <Package className="h-5 w-5" />
                        </div>
                    </Card>

                    <Card className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-slate-500">אחריות בתוקף</p>
                            <p className="mt-1 text-2xl font-bold text-emerald-600">{summary.active}</p>
                        </div>
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                            <ShieldCheck className="h-5 w-5" />
                        </div>
                    </Card>

                    <Card className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-slate-500">פג תוקף בקרוב (30 יום)</p>
                            <p className="mt-1 text-2xl font-bold text-amber-600">
                                {summary.expiringSoon}
                            </p>
                        </div>
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
                            <AlertTriangle className="h-5 w-5" />
                        </div>
                    </Card>

                    <Card className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-slate-500">אחריות שפגה</p>
                            <p className="mt-1 text-2xl font-bold text-red-600">{summary.expired}</p>
                        </div>
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-50 text-red-600">
                            <XCircle className="h-5 w-5" />
                        </div>
                    </Card>
                </div>

                {/* Filters & Sorting Bar */}
                <Card className="p-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        {/* Search */}
                        <div className="relative flex-1 max-w-md">
                            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="חיפוש לפי שם מוצר, חנות או הערות..."
                                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pr-10 pl-3.5 py-2 text-sm text-slate-900 outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
                            />
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            {/* Status Filter Pills */}
                            <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
                                {[
                                    { key: 'ALL', label: 'הכל' },
                                    { key: 'ACTIVE', label: 'בתוקף' },
                                    { key: 'EXPIRING_SOON', label: 'פג בקרוב' },
                                    { key: 'EXPIRED', label: 'פג תוקף' },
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
                            <div className="flex items-center gap-1.5">
                                <select
                                    value={sortBy}
                                    onChange={(e) => setSortBy(e.target.value)}
                                    aria-label="מיון מוצרים לפי"
                                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
                                >
                                    <option value="warrantyEndDate">תאריך תום אחריות</option>
                                    <option value="purchaseDate">תאריך רכישה</option>
                                    <option value="name">שם מוצר</option>
                                </select>

                                <button
                                    type="button"
                                    onClick={() =>
                                        setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
                                    }
                                    className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
                                    title={sortOrder === 'asc' ? 'סדר עולה' : 'סדר יורד'}
                                    aria-label="היפוך כיוון מיון"
                                >
                                    <ArrowUpDown className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                </Card>

                {/* Main Content Area */}
                {loading ? (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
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
                            <h3 className="text-base font-bold text-slate-900">שגיאה בטעינת המוצרים</h3>
                            <p className="text-sm text-slate-500">{error}</p>
                        </div>
                        <Button variant="secondary" onClick={fetchProducts}>
                            <RefreshCw className="h-4 w-4 ml-1.5" />
                            ניסיון חוזר
                        </Button>
                    </Card>
                ) : products.length === 0 ? (
                    <Card className="p-12 text-center space-y-4">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                            <ShieldCheck className="h-7 w-7" />
                        </div>
                        <div className="max-w-md mx-auto space-y-1.5">
                            <h3 className="text-lg font-bold text-slate-900">
                                עדיין לא הוספת מוצרים למעקב
                            </h3>
                            <p className="text-sm text-slate-500">
                                שמרי קבלות, תעודות אחריות ותאריכי תפוגה של מוצרי החשמל והאלקטרוניקה שלך
                                כדי לקבל התראה לפני שהאחריות פגה.
                            </p>
                        </div>
                        <Button onClick={handleOpenCreate}>
                            <Plus className="h-4 w-4 ml-1.5" />
                            הוספת מוצר ראשון
                        </Button>
                    </Card>
                ) : visibleProducts.length === 0 ? (
                    <Card className="p-10 text-center space-y-3">
                        <p className="text-base font-semibold text-slate-800">
                            לא נמצאו מוצרים התואמים לסינון הנוכחי
                        </p>
                        <p className="text-sm text-slate-500">
                            נסי לשנות את מילות החיפוש או לאפס את מסנן הסטטוס.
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
                                איפוס סינון
                            </Button>
                        </div>
                    </Card>
                ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {visibleProducts.map((product) => {
                            const meta = getWarrantyDisplayMeta(product);
                            return (
                                <Card
                                    key={product._id}
                                    onClick={() => openProductDetails(product._id)}
                                    className="group cursor-pointer p-5 flex flex-col justify-between gap-4 hover:border-blue-300 hover:shadow-md transition-all"
                                >
                                    <div className="space-y-3.5">
                                        {/* Top Row: Thumbnail + Title + Badge */}
                                        <div className="flex items-start gap-3.5">
                                            <ProductThumbnail product={product} size="md" />
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-start justify-between gap-2">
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
                                        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                                            <div>
                                                <span className="text-slate-400 block">תאריך רכישה</span>
                                                <span className="font-semibold text-slate-700 mt-0.5 flex items-center gap-1">
                                                    <Calendar className="h-3 w-3 text-slate-400" />
                                                    {formatHebrewDate(product.purchaseDate)}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-slate-400 block">תום אחריות</span>
                                                <span className="font-semibold text-slate-900 mt-0.5 flex items-center gap-1">
                                                    <ShieldCheck className="h-3 w-3 text-blue-500" />
                                                    {formatHebrewDate(product.warrantyEndDate)}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Bottom Bar */}
                                    <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                                        <span className="flex items-center gap-1.5">
                                            <FileText className="h-3.5 w-3.5 text-slate-400" />
                                            {product.documentsCount === 0
                                                ? 'ללא מסמכים'
                                                : product.documentsCount === 1
                                                ? 'מסמך אחד מצורף'
                                                : `${product.documentsCount} מסמכים מצורפים`}
                                        </span>

                                        <span className="font-medium text-blue-600 group-hover:underline">
                                            פרטים ומסמכים ←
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
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
                    role="dialog"
                    aria-modal="true"
                >
                    <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
                        <h3 className="text-lg font-bold text-slate-900">מחיקת מוצר</h3>
                        <p className="text-sm text-slate-600">
                            האם את בטוחה שברצונך למחוק את{' '}
                            <span className="font-semibold text-slate-900">
                                "{productToDelete.name}"
                            </span>
                            ? פעולה זו תמחק לצמיתות גם את כל הקבלות והמסמכים המצורפים אליו.
                        </p>
                        <div className="flex items-center justify-end gap-3 pt-2">
                            <Button
                                variant="secondary"
                                onClick={() => setProductToDelete(null)}
                                disabled={deletingProduct}
                            >
                                ביטול
                            </Button>
                            <Button
                                variant="danger"
                                onClick={handleConfirmDeleteProduct}
                                disabled={deletingProduct}
                            >
                                {deletingProduct ? 'מוחק...' : 'כן, מחיקת מוצר'}
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </AppLayout>
    );
}