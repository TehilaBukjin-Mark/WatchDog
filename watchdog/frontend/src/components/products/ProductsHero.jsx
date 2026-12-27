import React from 'react';
import { useTranslation } from 'react-i18next';
import WatchDogPageHeader from '../common/WatchDogPageHeader.jsx';

export default function ProductsHero({ summary }) {
    const { t } = useTranslation();
    return (
        <WatchDogPageHeader
            as="header"
            headingAs="h1"
            className="wd-products-hero"
            title={t("products.titleHtml")}
            subtitle={
                <>
                    {summary.total === 1 ? t("products.productOne", { n: summary.total }) : t("products.productMany", { n: summary.total })}
                    {' · '}
                    <span className={summary.expiringSoon > 0
                        ? 'wd-products-summary-warning'
                        : undefined}
                    >
                        {summary.expiringSoon === 1 ? t("products.endingOne", { defaultValue: "{{n}} warranty ending soon", n: summary.expiringSoon }) : t("products.endingMany", { defaultValue: "{{n}} warranties ending soon", n: summary.expiringSoon })}
                    </span>
                </>
            }
        />
    );
}
