import React, { useState } from 'react';

function BoneButton({ children, onClick, secondary = false, expanded }) {
    return (
        <button
            type="button"
            className={`bone-button ${secondary ? 'bone-button--secondary' : ''}`}
            onClick={onClick}
            aria-expanded={expanded}
        >
            <svg
                viewBox="0 0 300 90"
                preserveAspectRatio="none"
                aria-hidden="true"
            >
                <path d="M48 23
                    C20 0 4 32 23 45
                    C4 58 20 90 48 67
                    L252 67
                    C280 90 296 58 277 45
                    C296 32 280 0 252 23 Z"
                />
            </svg>

            <span>{children}</span>
        </button>
    );
}

export default function StickyAdd({
    onAddSubscription,
    onAddProduct
}) {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <div className="sticky-add">

            <BoneButton
                onClick={() => setIsOpen(!isOpen)}
                expanded={isOpen}
            >
                {isOpen ? 'Close' : '+ Add Item'}
            </BoneButton>

            {isOpen && (
                <div className="bone-options">

                    <BoneButton
                        secondary
                        onClick={() => {
                            setIsOpen(false);
                            onAddSubscription();
                        }}
                    >
                      
                        Subscription
                    </BoneButton>

                    <BoneButton
                        secondary
                        onClick={() => {
                            setIsOpen(false);
                            onAddProduct();
                        }}
                    >
                      
                        Product
                    </BoneButton>

                </div>
            )}
        </div>
    );
}