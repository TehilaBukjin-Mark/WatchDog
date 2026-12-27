export default function PageEmptyState({ icon: Icon, title, children }) {
    return (
        <section className="wd-page-empty-state">
            {Icon && <Icon size={32} aria-hidden="true" />}
            <h3>{title}</h3>
            {children}
        </section>
    );
}
