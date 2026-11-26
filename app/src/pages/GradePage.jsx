import { useEffect, useState } from 'react';
import { listarGrade } from '../lib/api';
import { Card, CardBody } from '../components/ui/Card';
import { PageLoading } from '../components/ui/Spinner';
import { ClipboardList } from 'lucide-react';

export function GradePage() {
  const [grade, setGrade] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listarGrade()
      .then(setGrade)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoading message="Carregando grade curricular..." />;

  // Agrupar por série
  const porSerie = grade.reduce((acc, item) => {
    const nome = item.series?.nome || '?';
    if (!acc[nome]) acc[nome] = [];
    acc[nome].push(item);
    return acc;
  }, {});

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-palm-verde-escuro">Grade Curricular</h1>
        <p className="text-sm text-palm-verde-escuro/60">{new Date().getFullYear()}</p>
      </div>

      {Object.keys(porSerie).length === 0 ? (
        <Card>
          <CardBody className="text-center py-12">
            <ClipboardList size={48} className="mx-auto text-palm-verde-escuro/20 mb-4" />
            <p className="text-palm-verde-escuro/50">Grade curricular não definida.</p>
          </CardBody>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {Object.entries(porSerie).map(([serie, items]) => (
            <Card key={serie}>
              <div className="px-6 py-3 border-b border-palm-verde-escuro/10">
                <h2 className="font-semibold text-palm-verde-escuro">{serie}</h2>
              </div>
              <div className="px-6 py-3">
                <div className="flex flex-wrap gap-2">
                  {items
                    .sort((a, b) => (a.materias?.areas?.nome || '').localeCompare(b.materias?.areas?.nome || ''))
                    .map((item) => (
                      <span
                        key={item.id}
                        className="inline-flex items-center px-3 py-1.5 text-sm bg-palm-verde-escuro/5 rounded-lg"
                      >
                        <span className="text-[10px] text-palm-verde-escuro/40 mr-1.5 uppercase">
                          {item.materias?.areas?.nome}
                        </span>
                        {item.materias?.nome}
                      </span>
                    ))}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
