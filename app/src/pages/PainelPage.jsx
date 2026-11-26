import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { carregarPainel } from '../lib/api';
import { Card, CardBody } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { PageLoading } from '../components/ui/Spinner';
import { LayoutDashboard, BookOpen, Users, AlertTriangle, TrendingUp } from 'lucide-react';

function StatCard({ icon: Icon, label, value, color = 'palm-verde-escuro' }) {
  return (
    <Card className="hover:shadow-[var(--shadow-card-hover)] transition-shadow">
      <CardBody className="flex items-center gap-4">
        <div className={`p-3 rounded-xl bg-${color}/10`}>
          <Icon size={24} className={`text-${color}`} />
        </div>
        <div>
          <p className="text-2xl font-bold text-palm-verde-escuro">{value}</p>
          <p className="text-sm text-palm-verde-escuro/60">{label}</p>
        </div>
      </CardBody>
    </Card>
  );
}

export function PainelPage() {
  const { perfil, isAdmin, isCoordSerie, isCoordArea } = useAuth();
  const [dados, setDados] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    carregarPainel()
      .then(setDados)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoading message="Carregando painel..." />;

  const stats = dados || {};

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-palm-verde-escuro">
          Olá, {perfil?.nome?.split(' ')[0]}
        </h1>
        <p className="text-sm text-palm-verde-escuro/60 mt-0.5">
          Visão geral do ano letivo {new Date().getFullYear()}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard
          icon={BookOpen}
          label="Diários"
          value={stats.total_diarios ?? '—'}
          color="palm-verde-escuro"
        />
        <StatCard
          icon={Users}
          label="Alunos matriculados"
          value={stats.total_alunos ?? '—'}
          color="palm-azul-escuro"
        />
        <StatCard
          icon={TrendingUp}
          label="Notas lançadas"
          value={stats.total_notas?.toLocaleString('pt-BR') ?? '—'}
          color="palm-verde-claro"
        />
        {(isAdmin || isCoordSerie || isCoordArea) && (
          <StatCard
            icon={AlertTriangle}
            label="Alertas pendentes"
            value={stats.total_alertas ?? '—'}
            color="palm-laranja-escuro"
          />
        )}
      </div>

      {/* Resumo por série */}
      {stats.por_serie && stats.por_serie.length > 0 && (
        <Card>
          <div className="px-6 py-4 border-b border-palm-verde-escuro/10">
            <h2 className="font-semibold text-palm-verde-escuro flex items-center gap-2">
              <LayoutDashboard size={18} /> Resumo por série
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-striped">
              <thead>
                <tr className="text-left border-b border-palm-verde-escuro/10">
                  <th className="px-6 py-3 font-semibold text-palm-verde-escuro/70">Série</th>
                  <th className="px-6 py-3 font-semibold text-palm-verde-escuro/70">Turmas</th>
                  <th className="px-6 py-3 font-semibold text-palm-verde-escuro/70">Alunos</th>
                  <th className="px-6 py-3 font-semibold text-palm-verde-escuro/70">Diários</th>
                  <th className="px-6 py-3 font-semibold text-palm-verde-escuro/70">Progresso</th>
                </tr>
              </thead>
              <tbody>
                {stats.por_serie.map((s, i) => (
                  <tr key={i} className="border-b border-palm-verde-escuro/5">
                    <td className="px-6 py-3 font-medium">{s.serie}</td>
                    <td className="px-6 py-3">{s.turmas}</td>
                    <td className="px-6 py-3">{s.alunos}</td>
                    <td className="px-6 py-3">{s.diarios}</td>
                    <td className="px-6 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-24 h-2 bg-palm-verde-escuro/10 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-palm-verde-claro rounded-full transition-all"
                            style={{ width: `${s.progresso ?? 0}%` }}
                          />
                        </div>
                        <span className="text-xs text-palm-verde-escuro/50">
                          {s.progresso ?? 0}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Placeholder se não houver dados */}
      {!stats.por_serie && (
        <Card>
          <CardBody className="text-center py-12">
            <LayoutDashboard size={48} className="mx-auto text-palm-verde-escuro/20 mb-4" />
            <p className="text-palm-verde-escuro/50">
              O painel será preenchido conforme os dados forem importados.
            </p>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
