const colorMap = {
  green: 'bg-palm-verde-claro/20 text-palm-verde-escuro',
  yellow: 'bg-palm-amarelo text-palm-verde-escuro',
  blue: 'bg-palm-azul-claro text-palm-azul-escuro',
  orange: 'bg-palm-laranja-claro/40 text-palm-verde-escuro',
  red: 'bg-palm-laranja-escuro/15 text-palm-laranja-escuro',
  gray: 'bg-palm-verde-escuro/10 text-palm-verde-escuro/70',
};

export function Badge({ color = 'gray', children, className = '' }) {
  return (
    <span
      className={`
        inline-flex items-center px-2.5 py-0.5
        text-xs font-medium
        rounded-[var(--radius-badge)]
        ${colorMap[color] || colorMap.gray}
        ${className}
      `}
    >
      {children}
    </span>
  );
}
