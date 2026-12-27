import WatchDogPageHeader from '../common/WatchDogPageHeader.jsx';

export default function ProductsHero({ summary }) {
    return (
        <WatchDogPageHeader
            as="header"
            headingAs="h1"
            className="wd-products-hero"
            title="Products & Warranties"
            subtitle={
                <>
                    {summary.total}{' '}
                    {summary.total === 1 ? 'product' : 'products'}
                    {' · '}
                    <span className={summary.expiringSoon > 0
                        ? 'wd-products-summary-warning'
                        : undefined}
                    >
                        {summary.expiringSoon}{' '}
                        {summary.expiringSoon === 1
                            ? 'warranty ending soon'
                            : 'warranties ending soon'}
                    </span>
                </>
            }
        />
    );
}
