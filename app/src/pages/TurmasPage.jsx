import { useEffect, useState } from 'react';
import { listarTurmas } from '../lib/api';
import { Card, CardBody } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { PageLoading } from '../components/ui/Spinner';
import { Users } from 'lucide-react';

export function TurmasPage() {
  const [turmas, setTurmas] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listarTurmas()
      .then(setTurmas)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoading message="Carregando turmas..." />;

  const porSegmento = turmas.reduce((acc, t) => {
    const seg = t.series?.segmento || 'outro';
    if (!acc[seg]) acc[seg] = [];
    acc[seg].push(t);
    return acc;
  }, {});

  const segmentoLabel = { fund1: 'Fundamental I', fund2: 'Fundamental II', em: 'Ensino Médio' };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-palm-verde-escuro">Turmas</h1>
        <p className="text-sm text-palm-verde-escuro/60">{turmas.length} turma(s) em {new Date().getFullYear()}</p>
      </div>

      {Object.entries(porSegmento).map(([seg, items]) => (
        <div key={seg} className="mb-6">
          <h2 className="text-sm font-semibold text-palm-verde-escuro/50 uppercase tracking-wider mb-2 px-1">
            {segmentoLabel[seg] || seg}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {items
              .sort((a, b) => (a.series?.ordem || 0) - (b.series?.ordem || 0))
              .map((t) => (
                <Card key={t.id} className="hover:shadow-[var(--shadow-card-hover)] transition-shadow">
                  <CardBody className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-palm-verde-escuro/5 flex items-center justify-center">
                      <Users size={18} className="text-palm-verde-escuro/60" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-palm-verde-escuro">{t.series?.nome}</p>
                      <p className="text-xs text-palm-verde-escuro/50">Turma {t.nome}</p>
                    </div>
                    <Badge color={t.ativa ? 'green' : 'gray'}>
                      {t.ativa ? 'Ativa' : 'Fechada'}
                    </Badge>
                  </CardBody>
                </Card>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}
