import { useEffect, useState } from 'react';
import { listarPeriodos } from '../lib/api';
import { Card, CardBody } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { PageLoading } from '../components/ui/Spinner';
import { Clock } from 'lucide-react';

function fmtData(iso) {
  if (!iso) return '—';
  return new Date(iso + 'T00:00:00').toLocaleDateString('pt-BR');
}

export function PeriodosPage() {
  const [periodos, setPeriodos] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listarPeriodos()
      .then(setPeriodos)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoading message="Carregando períodos..." />;

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-palm-verde-escuro">Períodos (Bimestres)</h1>
        <p className="text-sm text-palm-verde-escuro/60">Ano letivo {new Date().getFullYear()}</p>
      </div>

      {periodos.length === 0 ? (
        <Card>
          <CardBody className="text-center py-12">
            <Clock size={48} className="mx-auto text-palm-verde-escuro/20 mb-4" />
            <p className="text-palm-verde-escuro/50">Nenhum período configurado.</p>
          </CardBody>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {periodos
            .sort((a, b) => a.ordem - b.ordem)
            .map((p) => {
              const agora = new Date().toISOString().slice(0, 10);
              const ativo = agora >= p.inicio && agora <= p.fim;
              const passado = agora > p.fim;

              return (
                <Card key={p.id} className={ativo ? 'ring-2 ring-palm-verde-claro' : ''}>
                  <CardBody>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-semibold text-palm-verde-escuro">{p.nome}</h3>
                      <Badge color={ativo ? 'green' : passado ? 'gray' : 'blue'}>
                        {ativo ? 'Em andamento' : passado ? 'Encerrado' : 'Futuro'}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <p className="text-palm-verde-escuro/40 text-xs">Início</p>
                        <p className="font-medium">{fmtData(p.inicio)}</p>
                      </div>
                      <div>
                        <p className="text-palm-verde-escuro/40 text-xs">Fim</p>
                        <p className="font-medium">{fmtData(p.fim)}</p>
                      </div>
                      <div>
                        <p className="text-palm-verde-escuro/40 text-xs">Notas abertas</p>
                        <p className="font-medium">{fmtData(p.inicio_notas)}</p>
                      </div>
                      <div>
                        <p className="text-palm-verde-escuro/40 text-xs">Notas fecham</p>
                        <p className="font-medium">{fmtData(p.fim_notas)}</p>
                      </div>
                    </div>
                    {p.aberto != null && (
                      <div className="mt-3 pt-3 border-t border-palm-verde-escuro/5 flex items-center gap-2 text-xs">
                        <span className={`w-2 h-2 rounded-full ${p.aberto ? 'bg-palm-verde-claro' : 'bg-palm-laranja-escuro'}`} />
                        <span className="text-palm-verde-escuro/50">
                          {p.aberto ? 'Lançamento de notas aberto' : 'Lançamento fechado'}
                        </span>
                      </div>
                    )}
                  </CardBody>
                </Card>
              );
            })}
        </div>
      )}
    </div>
  );
}
