import { useEffect, useState } from 'react';
import { listarAlertas } from '../lib/api';
import { Card, CardBody } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { PageLoading } from '../components/ui/Spinner';
import { Bell, AlertTriangle, Info, CheckCircle2 } from 'lucide-react';

const nivelIcon = {
  critico: AlertTriangle,
  aviso: Bell,
  info: Info,
  ok: CheckCircle2,
};

const nivelColor = {
  critico: 'red',
  aviso: 'orange',
  info: 'blue',
  ok: 'green',
};

function fmtDataHora(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function AlertasPage() {
  const [alertas, setAlertas] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listarAlertas()
      .then(setAlertas)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoading message="Carregando alertas..." />;

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-palm-verde-escuro">Alertas da Coordenação</h1>
        <p className="text-sm text-palm-verde-escuro/60">{alertas.length} alerta(s)</p>
      </div>

      {alertas.length === 0 ? (
        <Card>
          <CardBody className="text-center py-12">
            <CheckCircle2 size={48} className="mx-auto text-palm-verde-claro/40 mb-4" />
            <p className="text-palm-verde-escuro/50 font-medium">Nenhum alerta pendente</p>
            <p className="text-palm-verde-escuro/40 text-sm mt-1">Tudo em ordem por aqui.</p>
          </CardBody>
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {alertas.map((al) => {
            const Icon = nivelIcon[al.nivel] || Info;
            return (
              <Card key={al.id}>
                <CardBody className="flex items-start gap-4">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    al.nivel === 'critico' ? 'bg-red-50 text-red-500'
                    : al.nivel === 'aviso' ? 'bg-orange-50 text-orange-500'
                    : 'bg-palm-azul-claro text-palm-azul-escuro'
                  }`}>
                    <Icon size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <p className="font-medium text-palm-verde-escuro">{al.titulo}</p>
                      <Badge color={nivelColor[al.nivel] || 'gray'}>{al.nivel}</Badge>
                    </div>
                    <p className="text-sm text-palm-verde-escuro/60 line-clamp-2">{al.mensagem}</p>
                    <p className="text-xs text-palm-verde-escuro/30 mt-1">{fmtDataHora(al.created_at)}</p>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
