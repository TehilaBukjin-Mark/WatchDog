import { useTranslation } from 'react-i18next';
import greenCapDog from '../../assets/watchdog/green-cap-dog.png';

export default function ProductsHero({ summary }) {
    const { t } = useTranslation();
    return (
        <header className="wd-products-hero">
            <div>
                <h1>{t("products.titleHtml", { defaultValue: "Products & Warranties" })}</h1>

                <p>
                    {summary.total === 1 ? t("products.productOne", { defaultValue: "{{n}} product", n: summary.total }) : t("products.productMany", { defaultValue: "{{n}} products", n: summary.total })}
                    {' · '}
                    <span
                        className={
                            summary.expiringSoon > 0
                                ? 'wd-products-summary-warning'
                                : undefined
                        }
                    >
                        {summary.expiringSoon === 1 ? t("products.endingOne", { defaultValue: "{{n}} warranty ending soon", n: summary.expiringSoon }) : t("products.endingMany", { defaultValue: "{{n}} warranties ending soon", n: summary.expiringSoon })}
                    </span>
                </p>
            </div>

            <img
                className="wd-products-hero-dog"
                src={greenCapDog}
                alt=""
                aria-hidden="true"
            />
        </header>
    );
}
