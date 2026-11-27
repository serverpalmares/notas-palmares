import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { useAuth } from './hooks/useAuth';
import { useAluno } from './hooks/useAluno';
import { PageLoading } from './components/ui/Spinner';
import { AppShell } from './components/layout/AppShell';

// Pages
import { LoginPage } from './pages/LoginPage';
import { LoginAlunoPage } from './pages/LoginAlunoPage';
import { PainelPage } from './pages/PainelPage';
import { DiarioListPage } from './pages/DiarioListPage';
import { DiarioPage } from './pages/DiarioPage';
import { MapaTurmaPage } from './pages/MapaTurmaPage';
import { AulasPage } from './pages/AulasPage';
import { AlertasPage } from './pages/AlertasPage';
import { AlunosPage } from './pages/AlunosPage';
import { TurmasPage } from './pages/TurmasPage';
import { GradePage } from './pages/GradePage';
import { CalendarioPage } from './pages/CalendarioPage';
import { UsuariosPage } from './pages/UsuariosPage';
import { PeriodosPage } from './pages/PeriodosPage';
import { SegurancaPage } from './pages/SegurancaPage';
import { BoletimPage } from './pages/BoletimPage';

/* ------------------------------------------------------------------ */
/*  Route guards                                                       */
/* ------------------------------------------------------------------ */

function RequireAuth() {
  const { session, loading } = useAuth();
  if (loading) return <PageLoading message="Verificando sessão..." />;
  if (!session) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function RequireRole({ allow, allowRealAdmin }) {
  const { perfil, isAdmin, isRealAdmin } = useAuth();
  if (!perfil) return <Navigate to="/login" replace />;
  // allowRealAdmin: permite admin real mesmo emulando outro perfil
  if (allowRealAdmin && isRealAdmin) return <Outlet />;
  // usa isAdmin etc. do useAuth (já respeita ver_como)
  const perfilEfetivo = perfil.ver_como ? perfil.ver_como.perfil : perfil.perfil;
  if (!allow.includes(perfilEfetivo)) return <Navigate to="/" replace />;
  return <Outlet />;
}

function RequireAluno() {
  const { aluno } = useAluno();
  if (!aluno) return <Navigate to="/aluno" replace />;
  return <Outlet />;
}

function RedirectIfAuth() {
  const { session, loading } = useAuth();
  if (loading) return <PageLoading message="Verificando sessão..." />;
  if (session) return <Navigate to="/" replace />;
  return <Outlet />;
}

/* ------------------------------------------------------------------ */
/*  App                                                                */
/* ------------------------------------------------------------------ */

export function App() {
  return (
    <Routes>
      {/* Public — login pages */}
      <Route element={<RedirectIfAuth />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>
      <Route path="/aluno" element={<LoginAlunoPage />} />

      {/* Student portal (CPF auth) */}
      <Route element={<RequireAluno />}>
        <Route path="/boletim" element={<BoletimPage />} />
      </Route>

      {/* Staff — authenticated */}
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          {/* Universal staff routes */}
          <Route index element={<PainelPage />} />
          <Route path="/diarios" element={<DiarioListPage />} />
          <Route path="/diarios/:id" element={<DiarioPage />} />
          <Route path="/mapa-turma" element={<MapaTurmaPage />} />
          <Route path="/aulas" element={<AulasPage />} />

          {/* Coordenação — coord + admin */}
          <Route element={<RequireRole allow={['administrador', 'coordenador_serie', 'coordenador_area']} />}>
            <Route path="/alertas" element={<AlertasPage />} />
          </Route>

          {/* Secretaria — secretaria + admin */}
          <Route element={<RequireRole allow={['administrador', 'secretaria']} />}>
            <Route path="/alunos" element={<AlunosPage />} />
            <Route path="/turmas" element={<TurmasPage />} />
            <Route path="/grade" element={<GradePage />} />
            <Route path="/calendario" element={<CalendarioPage />} />
          </Route>

          {/* Admin only */}
          <Route element={<RequireRole allow={['administrador']} />}>
            <Route path="/usuarios" element={<UsuariosPage />} />
            <Route path="/periodos" element={<PeriodosPage />} />
          </Route>

          {/* Segurança — admin real sempre pode acessar (mesmo emulando) */}
          <Route element={<RequireRole allow={['administrador']} allowRealAdmin />}>
            <Route path="/seguranca" element={<SegurancaPage />} />
          </Route>
        </Route>
      </Route>

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
