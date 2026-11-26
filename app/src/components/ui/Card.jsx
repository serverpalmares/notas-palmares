export function Card({ className = '', children, ...props }) {
  return (
    <div
      className={`bg-white rounded-[var(--radius-card)] shadow-[var(--shadow-card)] ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className = '', children }) {
  return (
    <div className={`px-6 py-4 border-b border-palm-verde-escuro/10 ${className}`}>
      {children}
    </div>
  );
}

export function CardBody({ className = '', children }) {
  return <div className={`px-6 py-4 ${className}`}>{children}</div>;
}

export function CardFooter({ className = '', children }) {
  return (
    <div className={`px-6 py-3 border-t border-palm-verde-escuro/10 bg-palm-offwhite/50 rounded-b-[var(--radius-card)] ${className}`}>
      {children}
    </div>
  );
}
