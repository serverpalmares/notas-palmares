import { forwardRef } from 'react';

export const Input = forwardRef(function Input(
  { label, error, className = '', ...props },
  ref
) {
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label className="text-sm font-medium text-palm-verde-escuro/80">
          {label}
        </label>
      )}
      <input
        ref={ref}
        className={`
          w-full px-3 py-2 text-sm
          bg-white border border-palm-verde-escuro/20
          rounded-[var(--radius-input)]
          placeholder:text-palm-verde-escuro/40
          focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro
          disabled:bg-palm-offwhite disabled:cursor-not-allowed
          ${error ? 'border-palm-laranja-escuro' : ''}
          ${className}
        `}
        {...props}
      />
      {error && (
        <span className="text-xs text-palm-laranja-escuro">{error}</span>
      )}
    </div>
  );
});

export const Select = forwardRef(function Select(
  { label, error, children, className = '', ...props },
  ref
) {
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label className="text-sm font-medium text-palm-verde-escuro/80">
          {label}
        </label>
      )}
      <select
        ref={ref}
        className={`
          w-full px-3 py-2 text-sm
          bg-white border border-palm-verde-escuro/20
          rounded-[var(--radius-input)]
          focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro
          disabled:bg-palm-offwhite disabled:cursor-not-allowed
          ${error ? 'border-palm-laranja-escuro' : ''}
          ${className}
        `}
        {...props}
      >
        {children}
      </select>
      {error && (
        <span className="text-xs text-palm-laranja-escuro">{error}</span>
      )}
    </div>
  );
});
