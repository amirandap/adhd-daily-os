import { cloneElement, useId } from 'react';
import type { ReactElement } from 'react';

export interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  /** Un único control (input/select/textarea); recibe id, aria-describedby y aria-invalid. */
  children: ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>;
}

/** Input con etiqueta vinculada (htmlFor/id) y texto de error asociado. */
export function Field({ label, error, hint, className = '', children }: FieldProps) {
  const id = useId();
  const noteId = error || hint ? `${id}-note` : undefined;
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-sm font-semibold text-gray-700">{label}</label>
      {cloneElement(children, { id, 'aria-describedby': noteId, 'aria-invalid': error ? true : undefined })}
      {noteId && (
        <p id={noteId} role={error ? 'alert' : undefined} className={`text-sm ${error ? 'text-red-600' : 'text-gray-500'}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
