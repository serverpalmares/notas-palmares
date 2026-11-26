import { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { Menu, LogOut, ChevronDown, Eye, EyeOff } from 'lucide-react';
import { desativarVerComo } from '../../lib/api';

export function Header({ onToggleSidebar }) {
  const { perfil, logout, isAdmin, recarregarPerfil } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const verComo = perfil?.ver_como;

  const handleDesativarVerComo = async () => {
    await desativarVerComo();
    await recarregarPerfil();
    setMenuOpen(false);
  };

  return (
    <header className="h-16 bg-palm-verde-escuro flex items-center px-4 gap-4 no-print shrink-0">
      <button
        onClick={onToggleSidebar}
        className="lg:hidden p-2 text-palm-offwhite/80 hover:text-palm-offwhite rounded-lg hover:bg-white/10"
        aria-label="Menu"
      >
        <Menu size={22} />
      </button>

      <img
        src="/notas-palmares/assets/logo-horizontal-negativo.svg"
        alt="Colégio Palmares"
        className="h-8"
      />

      <div className="flex-1" />

      {verComo && (
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-palm-laranja-claro/20 rounded-lg">
          <Eye size={16} className="text-palm-offwhite" />
          <span className="text-sm text-palm-offwhite">
            Vendo como: <strong>{verComo.nome}</strong>
          </span>
          <button
            onClick={handleDesativarVerComo}
            className="ml-1 p-1 rounded hover:bg-white/10 text-palm-offwhite"
            title="Desativar ver como"
          >
            <EyeOff size={14} />
          </button>
        </div>
      )}

      <div className="relative">
        <button
          onClick={() => setMenuOpen(!menuOpen)}
          className="flex items-center gap-2 px-3 py-2 text-palm-offwhite/90 hover:text-palm-offwhite rounded-lg hover:bg-white/10 transition-colors"
        >
          <div className="w-8 h-8 rounded-full bg-palm-verde-claro/30 flex items-center justify-center text-sm font-semibold text-palm-offwhite">
            {perfil?.nome?.charAt(0)?.toUpperCase() || '?'}
          </div>
          <span className="hidden sm:inline text-sm font-medium max-w-[140px] truncate">
            {perfil?.nome || 'Usuário'}
          </span>
          <ChevronDown size={16} className={`transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
        </button>

        {menuOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
            <div className="absolute right-0 top-full mt-1 z-50 w-56 bg-white rounded-lg shadow-[var(--shadow-dropdown)] border border-palm-verde-escuro/10 py-1">
              <div className="px-4 py-2 border-b border-palm-verde-escuro/10">
                <p className="text-sm font-medium text-palm-verde-escuro truncate">
                  {perfil?.nome}
                </p>
                <p className="text-xs text-palm-verde-escuro/50 truncate">
                  {perfil?.email}
                </p>
                <p className="text-xs text-palm-verde-claro font-medium mt-0.5 capitalize">
                  {perfil?.perfil?.replace('_', ' ')}
                </p>
              </div>
              <button
                onClick={() => {
                  logout();
                  setMenuOpen(false);
                }}
                className="w-full px-4 py-2 text-left text-sm text-palm-laranja-escuro hover:bg-palm-offwhite flex items-center gap-2 transition-colors"
              >
                <LogOut size={16} />
                Sair
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
