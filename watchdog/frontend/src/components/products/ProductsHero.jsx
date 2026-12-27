import useAvatarImage from '../../hooks/useAvatarImage.js';

export default function ProductsHero({ summary }) {
    const greenCapDog = useAvatarImage();
    return (
        <header className="wd-products-hero">
            <div>
                <h1>Products &amp; Warranties</h1>

                <p>
                    {summary.total}{' '}
                    {summary.total === 1 ? 'product' : 'products'}
                    {' · '}
                    <span
                        className={
                            summary.expiringSoon > 0
                                ? 'wd-products-summary-warning'
                                : undefined
                        }
                    >
                        {summary.expiringSoon}{' '}
                        {summary.expiringSoon === 1
                            ? 'warranty ending soon'
                            : 'warranties ending soon'}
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
