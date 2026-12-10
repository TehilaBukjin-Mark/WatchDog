import React from 'react';

export function Input({ label, id, ...props }) {
    return (
        <div className="form-control">
            <label htmlFor={id}>{label}</label>
            <input id={id} {...props} />
        </div>
    );
}

export function Select({ label, id, options, ...props }) {
    return (
        <div className="form-control">
            <label htmlFor={id}>{label}</label>

            <select id={id} {...props}>
                {options.map((option) => (
                    <option
                        key={option.value}
                        value={option.value}
                    >
                        {option.label}
                    </option>
                ))}
            </select>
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