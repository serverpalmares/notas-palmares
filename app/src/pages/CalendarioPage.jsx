import { useEffect, useState } from 'react';
import { listarCalendario } from '../lib/api';
import { Card, CardBody } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { PageLoading } from '../components/ui/Spinner';
import { Calendar } from 'lucide-react';

const tipoColor = {
  bimestre: 'blue',
  feriado: 'orange',
  recesso: 'yellow',
  evento: 'green',
  reuniao: 'gray',
};

function fmtData(iso) {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

export function CalendarioPage() {
  const [eventos, setEventos] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listarCalendario()
      .then(setEventos)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoading message="Carregando calendário..." />;

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-palm-verde-escuro">Calendário Escolar</h1>
        <p className="text-sm text-palm-verde-escuro/60">{new Date().getFullYear()}</p>
      </div>

      {eventos.length === 0 ? (
        <Card>
          <CardBody className="text-center py-12">
            <Calendar size={48} className="mx-auto text-palm-verde-escuro/20 mb-4" />
            <p className="text-palm-verde-escuro/50">Nenhum evento no calendário.</p>
          </CardBody>
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {eventos.map((ev) => (
            <Card key={ev.id}>
              <CardBody className="flex items-center gap-4">
                <div className="w-14 text-center shrink-0">
                  <p className="text-xs text-palm-verde-escuro/40 uppercase">{fmtData(ev.inicio)}</p>
                  {ev.fim && ev.fim !== ev.inicio && (
                    <p className="text-[10px] text-palm-verde-escuro/30">até {fmtData(ev.fim)}</p>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-palm-verde-escuro truncate">{ev.titulo || ev.nome}</p>
                  {ev.descricao && (
                    <p className="text-xs text-palm-verde-escuro/50 mt-0.5 line-clamp-1">{ev.descricao}</p>
                  )}
                </div>
                <Badge color={tipoColor[ev.tipo] || 'gray'}>{ev.tipo}</Badge>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
