import { useEffect, useState } from 'react';
import { listarUsuarios } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Card, CardBody } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { PageLoading } from '../components/ui/Spinner';
import { Shield, Search } from 'lucide-react';

const perfilColor = {
  administrador: 'blue',
  professor: 'green',
  coordenador_serie: 'yellow',
  coordenador_area: 'orange',
  secretaria: 'gray',
};

const perfilLabel = {
  administrador: 'Admin',
  professor: 'Professor',
  coordenador_serie: 'Coord. Série',
  coordenador_area: 'Coord. Área',
  secretaria: 'Secretaria',
};

export function UsuariosPage() {
  const toast = useToast();
  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState('');

  useEffect(() => {
    listarUsuarios()
      .then(setUsuarios)
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, []);

  const filtrados = usuarios.filter(
    (u) =>
      u.nome?.toLowerCase().includes(busca.toLowerCase()) ||
      u.email?.toLowerCase().includes(busca.toLowerCase())
  );

  if (loading) return <PageLoading message="Carregando usuários..." />;

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-palm-verde-escuro">Usuários</h1>
          <p className="text-sm text-palm-verde-escuro/60">{usuarios.length} usuário(s)</p>
        </div>
        <div className="relative sm:w-64">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-palm-verde-escuro/40" />
          <input
            type="text"
            placeholder="Buscar por nome ou email..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-palm-verde-escuro/20 rounded-[var(--radius-input)] focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro"
          />
        </div>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm table-striped">
            <thead>
              <tr className="border-b border-palm-verde-escuro/10 text-left">
                <th className="px-4 py-3 font-semibold text-palm-verde-escuro/70">Nome</th>
                <th className="px-4 py-3 font-semibold text-palm-verde-escuro/70">Email</th>
                <th className="px-4 py-3 font-semibold text-palm-verde-escuro/70">Perfil</th>
                <th className="px-4 py-3 font-semibold text-palm-verde-escuro/70">Status</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((u) => (
                <tr key={u.id} className="border-b border-palm-verde-escuro/5">
                  <td className="px-4 py-2.5 font-medium">{u.nome}</td>
                  <td className="px-4 py-2.5 text-palm-verde-escuro/60 text-xs">{u.email}</td>
                  <td className="px-4 py-2.5">
                    <Badge color={perfilColor[u.perfil] || 'gray'}>
                      {perfilLabel[u.perfil] || u.perfil}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge color={u.ativo ? 'green' : 'red'}>
                      {u.ativo ? 'Ativo' : 'Inativo'}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtrados.length === 0 && (
          <CardBody className="text-center py-8">
            <Shield size={36} className="mx-auto text-palm-verde-escuro/20 mb-3" />
            <p className="text-palm-verde-escuro/50 text-sm">Nenhum usuário encontrado.</p>
          </CardBody>
        )}
      </Card>
    </div>
  );
}
