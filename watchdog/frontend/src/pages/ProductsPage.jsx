import { localizeMessage } from '../i18n/messages.js';
import { useTranslation } from 'react-i18next';
import PageEmptyState from '../components/common/PageEmptyState.jsx';
import {
    getApiErrorMessage,
    shouldRefreshAfterMutationError,
} from '../utils/api-error.utils.js';

import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import { useSearchParams } from 'react-router-dom';

import {
    AlertTriangle,
    ShieldCheck,
    RefreshCw,
    SearchX,
} from 'lucide-react';

import Card from '../components/common/Card.jsx';
import Button from '../components/common/Button.jsx';
import Toast from '../components/common/Toast.jsx';
import ConfirmationModal from '../components/common/ConfirmationModal.jsx';

import ProductsHero from '../components/products/ProductsHero.jsx';
import ProductFilters from '../components/products/ProductFilters.jsx';
import ProductCard from '../components/products/ProductCard.jsx';

import ProductFormModal from '../components/products/ProductFormModal.jsx';
import ProductDetailDrawer from '../components/products/ProductDetailDrawer.jsx';

import {
    listProducts,
    getProductById,
    createProduct,
    updateProduct,
    addProductDocuments,
    deleteProductDocument,
    renameProductDocument,
    deleteProduct,
} from '../api/products.api.js';

import {
    computeProductsSummary,
    filterAndSortProducts,
} from '../utils/products.utils.js';

import { getNotificationTargetId } from '../utils/notifications.utils.js';
import usePageData, { toProductsData } from '../context/PageDataContext.jsx';
import useNotificationHighlight from '../hooks/useNotificationHighlight.js';
import usePagination from '../hooks/usePagination.js';
import Pagination from '../components/common/Pagination.jsx';

import '../styles/products-redesign.css';

export default function ProductsPage() {
    const { t } = useTranslation();
    const [searchParams, setSearchParams] = useSearchParams();
    const productsRequestRef = useRef(0);
    const detailRequestRef = useRef(0);
    const mutationLockRef = useRef(false);
    const [isMutating, setIsMutating] = useState(false);

    const { read: readPageData, write: savePageData, isFirstPage } = usePageData();
    const [savedProducts] = useState(() => readPageData('products'));
    const [products, setProducts] = useState(savedProducts ?? []);
    const [loading, setLoading] = useState(!savedProducts);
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
                const items = toProductsData(response);
                savePageData('products', items);
                setProducts(items);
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
    }, [savePageData]);

    useEffect(() => {
        fetchProducts({ silent: Boolean(savedProducts) });

        return () => {
            productsRequestRef.current += 1;
        };
    }, [fetchProducts, savedProducts]);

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

    const productPagination = usePagination(
        visibleProducts,
        JSON.stringify([search, statusFilter, sortBy, sortOrder]),
        highlightedId === null
            ? -1
            : visibleProducts.findIndex(
                product => getNotificationTargetId(product) === highlightedId
            ),
        9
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

    const handleOpenEdit = async (product) => {
        if (mutationLockRef.current) return;

        mutationLockRef.current = true;
        setIsMutating(true);
        const requestId = ++detailRequestRef.current;
        setLoadingDetail(false);
        setSelectedProduct(null);

        try {
            const response = await getProductById(product._id);
            if (requestId !== detailRequestRef.current) return;

            const fullProduct = response?.data?.product;
            if (!fullProduct) throw new Error('Product not found');

            setEditingProduct(fullProduct);
            setIsFormOpen(true);
        } catch (err) {
            if (requestId === detailRequestRef.current) {
                showToast(
                    getApiErrorMessage(err, 'Failed to load product details'),
                    'error'
                );
            }
        } finally {
            mutationLockRef.current = false;
            if (requestId === detailRequestRef.current) {
                setIsMutating(false);
            }
        }
    };

    const requestDeleteProduct = (product) => {
        if (mutationLockRef.current) return;
        setProductToDelete(product);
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


    const handleRenameDocument = async (productId, docId, fileName) => {
        if (mutationLockRef.current) return false;

        mutationLockRef.current = true;
        setIsMutating(true);

        try {
            const response = await renameProductDocument(
                productId, docId, fileName
            );

            const updated = response?.data?.product;
            if (!updated) throw new Error('Product not found');

            setSelectedProduct(updated);
            await fetchProducts({ silent: true });
            showToast('Document renamed successfully');

            return true;
        } catch (err) {
            showToast(
                getApiErrorMessage(err, 'Failed to rename document'),
                'error'
            );

            await recoverAfterMutationError(err, productId);

            return false;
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

            <section className="wd-products-page wd-ui">
                <ProductsHero summary={summary} />

                <ProductFilters
                    search={search}
                    onSearchChange={setSearch}
                    status={statusFilter}
                    onStatusChange={setStatusFilter}
                    sortBy={sortBy}
                    onSortByChange={setSortBy}
                    sortOrder={sortOrder}
                    onSortOrderChange={setSortOrder}
                />

                {loading ? isFirstPage && (
                    <div
                        className="wd-products-grid"
                        aria-busy="true"
                        aria-label={t("products.loading", { defaultValue: "Loading products" })}
                    >
                        {[1, 2, 3].map((item) => (
                            <Card
                                key={item}
                                className="wd-card wd-product-skeleton"
                            >
                                <div />
                                <div />
                                <div />
                            </Card>
                        ))}
                    </div>
                ) : error ? (
                    <Card className="wd-card wd-products-state">
                        <AlertTriangle
                            size={32}
                            className="wd-products-error-icon"
                        />

                        <h3>{t("products.loadFailed", { defaultValue: "Failed to load products" })}</h3>

                        <p>{localizeMessage(error, t)}</p>

                        <Button
                            variant="outline"
                            onClick={() => fetchProducts()}
                        >
                            <RefreshCw size={16} />
                            {t("products.retry", { defaultValue: "Try again" })}
                        </Button>
                    </Card>
                ) : products.length === 0 ? (
                    <PageEmptyState
                        icon={ShieldCheck}
                        title={t("products.empty")}
                        action={{
                            label: t('products.addFirst'),
                            disabled: isMutating,
                            onClick: () => {
                                if (mutationLockRef.current) return;
                                setEditingProduct(null);
                                setIsFormOpen(true);
                            },
                        }}
                    />
                ) : visibleProducts.length === 0 ? (
                    <Card className="wd-card wd-products-state">
                        <SearchX size={36} />

                        <h3>{t("products.noMatches", { defaultValue: "No matching products" })}</h3>

                        <p>
                            {t("products.filterHint", { defaultValue: "Try changing your search or resetting the filters." })}
                        </p>

                        <Button
                            variant="outline"
                            onClick={() => {
                                setSearch('');
                                setStatusFilter('ALL');
                            }}
                        >
                            {t("products.resetFilters", { defaultValue: "Reset filters" })}
                        </Button>
                    </Card>
                ) : (
                    <>
                        <div className="wd-products-grid">
                            {productPagination.paginatedItems.map((product) => (
                                <ProductCard
                                    key={getNotificationTargetId(product)}
                                    product={product}
                                    productId={getNotificationTargetId(product)}
                                    highlighted={highlightedId !== null && highlightedId === getNotificationTargetId(product)}
                                    disabled={isMutating}
                                    onOpen={openProductDetails}
                                    onEdit={handleOpenEdit}
                                    onDelete={requestDeleteProduct}
                                />
                            ))}
                        </div>
                        <Pagination
                            currentPage={productPagination.currentPage}
                            totalPages={productPagination.totalPages}
                            onPageChange={productPagination.goToPage}
                        />
                    </>
                )}
            </section>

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
                onUploadDocuments={handleUploadDocuments}
                onDeleteDocument={handleDeleteDocument}
                onRenameDocument={handleRenameDocument}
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
                title={t("products.deleteQuestion")}
                confirmLabel={t("products.deleteConfirmRedesign")}
                pendingLabel={t("products.deleting")}
                confirmVariant="danger"
                isPending={isMutating}
            >
                <p>
                    {t("products.deletePrefix")}{' '}
                    <strong><bdi>{productToDelete?.name}</bdi></strong>
                    {t("products.deleteSuffix")}
                </p>
            </ConfirmationModal>
        </>
    );
}
