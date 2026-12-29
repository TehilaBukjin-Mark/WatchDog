import React from 'react';
import DogFace from './DogFace.jsx';
import { FormDialogTitle } from './FormDialog.jsx';

export default function FormDialogHeading({ title, tone = 'success', as = 'h2', id, showDog = true }) {
    const [firstWord, ...otherWords] = (title ?? '').split(' ');

    return (
        <div className="confirm-dialog-heading">
            {showDog && <DogFace tone={tone} />}
            <FormDialogTitle as={as} id={id} action={firstWord} subject={otherWords.join(' ')} />
        </div>
    );
}
