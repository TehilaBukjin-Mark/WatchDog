import React from 'react';
import Button from './Button';

export default function Error({
    message = 'Something went wrong.',
    onRetry
}) {
    return (
        <div className="error" role="alert">
            <p>{message}</p>

            {onRetry && (
                <Button onClick={onRetry}>
                    Try again
                </Button>
            )}
        </div>
    );
}