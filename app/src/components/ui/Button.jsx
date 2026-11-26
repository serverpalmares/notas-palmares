import { forwardRef } from 'react';

const variants = {
  primary:
    'bg-palm-verde-escuro text-palm-offwhite hover:bg-palm-verde-escuro/90 focus-visible:ring-palm-verde-claro',
  secondary:
    'bg-palm-offwhite text-palm-verde-escuro border border-palm-verde-escuro/20 hover:bg-palm-verde-escuro/5',
  success:
    'bg-palm-verde-claro text-palm-verde-escuro hover:bg-palm-verde-claro/90',
  danger:
    'bg-palm-laranja-escuro text-white hover:bg-palm-laranja-escuro/90',
  ghost:
    'text-palm-verde-escuro hover:bg-palm-verde-escuro/5',
  link:
    'text-palm-azul-escuro underline-offset-2 hover:underline p-0 h-auto',
};

const sizes = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-sm',
  lg: 'px-6 py-3 text-base',
  icon: 'p-2',
};

export const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', className = '', disabled, children, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      disabled={disabled}
      className={`
        inline-flex items-center justify-center gap-2
        rounded-[var(--radius-btn)] font-medium
        transition-colors duration-150
        disabled:opacity-50 disabled:cursor-not-allowed
        ${variants[variant] || variants.primary}
        ${sizes[size] || sizes.md}
        ${className}
      `}
      {...props}
    >
      {children}
    </button>
  );
});
