import { NavLink } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import {
  LayoutDashboard,
  BookOpen,
  ClipboardList,
  Map,
  Users,
  UserCog,
  Settings,
  Calendar,
  GraduationCap,
  ClipboardCheck,
  AlertTriangle,
  Shield,
  X,
} from 'lucide-react';

const navLinkClass = ({ isActive }) =>
  `flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors ${
    isActive
      ? 'bg-palm-verde-escuro text-palm-offwhite'
      : 'text-palm-verde-escuro/70 hover:text-palm-verde-escuro hover:bg-palm-verde-escuro/5'
  }`;

function NavSection({ title, children }) {
  return (
    <div className="mb-4">
      <p className="px-4 mb-1 text-[11px] font-semibold tracking-wider text-palm-verde-escuro/40 uppercase">
        {title}
      </p>
      <nav className="flex flex-col gap-0.5">{children}</nav>
    </div>
  );
}

export function Sidebar({ open, onClose }) {
  const { isAdmin, isRealAdmin, isSecretaria, isCoordSerie, isCoordArea, canManage } = useAuth();

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 bg-black/30 z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`
          fixed top-16 left-0 bottom-0 z-40 w-64 bg-white border-r border-palm-verde-escuro/10
          overflow-y-auto transition-transform duration-200
          lg:translate-x-0 lg:static lg:z-0
          ${open ? 'translate-x-0' : '-translate-x-full'}
        `}
      >
        <div className="flex items-center justify-between p-4 lg:hidden">
          <span className="font-semibold text-palm-verde-escuro">Menu</span>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-palm-verde-escuro/5">
            <X size={20} />
          </button>
        </div>

        <div className="p-3">
          <NavSection title="Principal">
            <NavLink to="/painel" className={navLinkClass} onClick={onClose}>
              <LayoutDashboard size={18} /> Painel
            </NavLink>
            <NavLink to="/diarios" className={navLinkClass} onClick={onClose}>
              <BookOpen size={18} /> Meus Diários
            </NavLink>
            <NavLink to="/mapa" className={navLinkClass} onClick={onClose}>
              <Map size={18} /> Mapa da Turma
            </NavLink>
          </NavSection>

          <NavSection title="Diário de Classe">
            <NavLink to="/aulas" className={navLinkClass} onClick={onClose}>
              <ClipboardCheck size={18} /> Chamada / Aulas
            </NavLink>
          </NavSection>

          {(isCoordSerie || isCoordArea || isAdmin) && (
            <NavSection title="Coordenação">
              <NavLink to="/alertas" className={navLinkClass} onClick={onClose}>
                <AlertTriangle size={18} /> Alertas
              </NavLink>
            </NavSection>
          )}

          {canManage && (
            <NavSection title="Secretaria">
              <NavLink to="/alunos" className={navLinkClass} onClick={onClose}>
                <GraduationCap size={18} /> Alunos
              </NavLink>
              <NavLink to="/turmas" className={navLinkClass} onClick={onClose}>
                <Users size={18} /> Turmas
              </NavLink>
              <NavLink to="/grade" className={navLinkClass} onClick={onClose}>
                <ClipboardList size={18} /> Grade Curricular
              </NavLink>
              <NavLink to="/calendario" className={navLinkClass} onClick={onClose}>
                <Calendar size={18} /> Calendário
              </NavLink>
            </NavSection>
          )}

          {(isAdmin || isRealAdmin) && (
            <NavSection title="Administração">
              {isAdmin && (
                <>
                  <NavLink to="/usuarios" className={navLinkClass} onClick={onClose}>
                    <UserCog size={18} /> Usuários
                  </NavLink>
                  <NavLink to="/periodos" className={navLinkClass} onClick={onClose}>
                    <Settings size={18} /> Períodos
                  </NavLink>
                </>
              )}
              {isRealAdmin && (
                <NavLink to="/seguranca" className={navLinkClass} onClick={onClose}>
                  <Shield size={18} /> Segurança
                </NavLink>
              )}
            </NavSection>
          )}
        </div>
      </aside>
    </>
  );
}
