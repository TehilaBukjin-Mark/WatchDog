import React from 'react';

export function Input({ label, id, ...props }) {
    return (
        <div className="form-control">
            <label htmlFor={id}>{label}</label>
            <input id={id} {...props} />
        </div>
    );
}

export function TextArea({ label, id, ...props }) {
    return (
        <div className="form-control">
            <label htmlFor={id}>{label}</label>
            <textarea id={id} {...props} />
        </div>
    );
}