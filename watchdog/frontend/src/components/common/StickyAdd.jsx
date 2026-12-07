import React, { useState } from 'react';
import Button from './Button';

export default function StickyAdd({
    onAddSubscription,
    onAddProduct
}) {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <div className="sticky-add">
            {isOpen && (
                <div className="sticky-add-options">
                    <Button onClick={() => {
                        setIsOpen(false);
                        onAddSubscription();
                    }}>
                        Add Subscription
                    </Button>

                    <Button onClick={() => {
                        setIsOpen(false);
                        onAddProduct();
                    }}>
                        Add Product
                    </Button>
                </div>
            )}

            <Button onClick={() => setIsOpen(!isOpen)}>
                {isOpen ? 'Close' : '+ Add Item'}
            </Button>
        </div>
    );
}