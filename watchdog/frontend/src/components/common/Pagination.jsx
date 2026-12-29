import React from 'react';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import '../../styles/pagination.css';

export default function Pagination({
    currentPage,
    totalPages,
    onPageChange,
}) {
    const { t } = useTranslation();

    if (totalPages <= 1) return null;

    const startPage = Math.max(
        1,
        Math.min(currentPage - 2, totalPages - 4)
    );

    const endPage = Math.min(totalPages, startPage + 4);

    const pages = Array.from(
        { length: endPage - startPage + 1 },
        (_, index) => startPage + index
    );

    return (
        <nav
            className="pagination"
            aria-label={t('pagination.navigation')}
        >
            <Button
                variant="outline"
                disabled={currentPage === 1}
                onClick={() => onPageChange(currentPage - 1)}
            >
                {t('pagination.previous')}
            </Button>

            {pages.map(page => (
                <Button
                    key={page}
                    variant={
                        page === currentPage
                            ? 'primary'
                            : 'outline'
                    }
                    aria-current={
                        page === currentPage ? 'page' : undefined
                    }
                    aria-label={t('pagination.page', { page })}
                    onClick={() => onPageChange(page)}
                >
                    {page}
                </Button>
            ))}

            <Button
                variant="outline"
                disabled={currentPage === totalPages}
                onClick={() => onPageChange(currentPage + 1)}
            >
                {t('pagination.next')}
            </Button>
        </nav>
    );
}