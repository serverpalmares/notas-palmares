import { useAuth } from '../hooks/useAuth';
import { Button } from '../components/ui/Button';
import { Spinner } from '../components/ui/Spinner';

export function LoginPage() {
  const { loginGoogle, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-palm-offwhite">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-palm-offwhite relative overflow-hidden">
      {/* Palmeira background decorativa */}
      <div className="absolute inset-0 flex items-center justify-center opacity-[0.03] pointer-events-none">
        <img
          src="/notas-palmares/assets/icon-palmeira.svg"
          alt=""
          className="w-[600px] h-[600px]"
        />
      </div>

      <div className="relative z-10 w-full max-w-sm mx-auto px-6">
        <div className="flex flex-col items-center mb-10">
          <img
            src="/notas-palmares/assets/logo-horizontal.svg"
            alt="Colégio Palmares"
            className="h-12 mb-6"
          />
          <h1 className="text-2xl font-bold text-palm-verde-escuro">Notas Palmares</h1>
          <p className="text-sm text-palm-verde-escuro/60 mt-1">
            Sistema de gestão de notas
          </p>
        </div>

        <div className="bg-white rounded-[var(--radius-card)] shadow-[var(--shadow-card)] p-8">
          <p className="text-sm text-palm-verde-escuro/70 text-center mb-6">
            Acesse com sua conta institucional
          </p>

          <Button
            onClick={loginGoogle}
            variant="primary"
            size="lg"
            className="w-full"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
            </svg>
            Entrar com Google
          </Button>

          <p className="text-xs text-palm-verde-escuro/40 text-center mt-4">
            Restrito a contas @colegiopalmares.com.br
          </p>
        </div>
      </div>

      <p className="relative z-10 mt-12 text-xs text-palm-verde-escuro/30">
        Colégio Palmares © {new Date().getFullYear()}
      </p>
    </div>
  );
}
