import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listarDiarios } from '../lib/api';
import { Card, CardBody } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { PageLoading } from '../components/ui/Spinner';
import { BookOpen, Search } from 'lucide-react';

export function DiarioListPage() {
  const [diarios, setDiarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    listarDiarios()
      .then(setDiarios)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoading message="Carregando diários..." />;

  const filtrados = diarios.filter((d) => {
    const texto = `${d.materia} ${d.turma} ${d.serie}`.toLowerCase();
    return texto.includes(busca.toLowerCase());
  });

  // Agrupar por série
  const porSerie = filtrados.reduce((acc, d) => {
    const key = d.serie || 'Sem série';
    if (!acc[key]) acc[key] = [];
    acc[key].push(d);
    return acc;
  }, {});

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-palm-verde-escuro">Meus Diários</h1>
          <p className="text-sm text-palm-verde-escuro/60">{diarios.length} diário(s)</p>
        </div>
        <div className="w-full sm:w-64">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-palm-verde-escuro/40" />
            <input
              type="text"
              placeholder="Buscar..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm border border-palm-verde-escuro/20 rounded-[var(--radius-input)] focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro"
            />
          </div>
        </div>
      </div>

      {Object.keys(porSerie).length === 0 ? (
        <Card>
          <CardBody className="text-center py-12">
            <BookOpen size={48} className="mx-auto text-palm-verde-escuro/20 mb-4" />
            <p className="text-palm-verde-escuro/50">
              {busca ? 'Nenhum diário encontrado.' : 'Nenhum diário atribuído.'}
            </p>
          </CardBody>
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          {Object.entries(porSerie).map(([serie, items]) => (
            <div key={serie}>
              <h2 className="text-sm font-semibold text-palm-verde-escuro/50 uppercase tracking-wider mb-2 px-1">
                {serie}
              </h2>
              <div className="grid gap-2">
                {items.map((d) => (
                  <Card
                    key={d.diario_id}
                    className="cursor-pointer hover:shadow-[var(--shadow-card-hover)] transition-shadow"
                    onClick={() => navigate(`/diarios/${d.diario_id}`)}
                  >
                    <CardBody className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-palm-verde-escuro/5 flex items-center justify-center shrink-0">
                          <BookOpen size={18} className="text-palm-verde-escuro/60" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-palm-verde-escuro truncate">
                            {d.materia}
                          </p>
                          <p className="text-xs text-palm-verde-escuro/50">
                            {d.serie} — Turma {d.turma}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge color={d.peso_bimestral > 0 ? 'blue' : 'gray'}>
                          {d.peso_bimestral > 0
                            ? `${Math.round(d.peso_bimestral * 100)}/${Math.round(d.peso_continuas * 100)}`
                            : '100% cont.'}
                        </Badge>
                      </div>
                    </CardBody>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
