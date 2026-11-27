import { useEffect, useState } from 'react';
import { listarUsuarios, criarUsuario, atualizarUsuario } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Card, CardBody } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { PageLoading } from '../components/ui/Spinner';
import { Shield, Search, Plus, Pencil, X } from 'lucide-react';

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

const perfilOptions = [
  { value: 'administrador', label: 'Administrador' },
  { value: 'professor', label: 'Professor' },
  { value: 'coordenador_serie', label: 'Coordenador de Série' },
  { value: 'coordenador_area', label: 'Coordenador de Área' },
  { value: 'secretaria', label: 'Secretaria' },
];

function UsuarioModal({ usuario, onClose, onSave }) {
  const isEdit = !!usuario;
  const [nome, setNome] = useState(usuario?.nome || '');
  const [email, setEmail] = useState(usuario?.email || '');
  const [perfil, setPerfil] = useState(usuario?.perfil || 'professor');
  const [ativo, setAtivo] = useState(usuario?.ativo ?? true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setSalvando(true);
    setErro('');
    try {
      let res;
      if (isEdit) {
        res = await atualizarUsuario(usuario.id, { nome, email, perfil, ativo });
      } else {
        res = await criarUsuario(nome, email, perfil);
      }
      if (res?.ok === false) {
        setErro(res.erro);
        setSalvando(false);
        return;
      }
      onSave();
    } catch (err) {
      setErro(err.message);
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-4 border-b border-palm-verde-escuro/10">
          <h2 className="text-lg font-bold text-palm-verde-escuro">
            {isEdit ? 'Editar Usuário' : 'Novo Usuário'}
          </h2>
          <button onClick={onClose} className="text-palm-verde-escuro/40 hover:text-palm-verde-escuro">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {erro && (
            <div className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-lg">{erro}</div>
          )}

          <div>
            <label className="block text-sm font-medium text-palm-verde-escuro/70 mb-1">Nome</label>
            <input
              type="text"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-palm-verde-escuro/20 rounded-[var(--radius-input)] focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro"
              placeholder="Nome completo"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-palm-verde-escuro/70 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-palm-verde-escuro/20 rounded-[var(--radius-input)] focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro"
              placeholder="email@colegiopalmares.com.br"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-palm-verde-escuro/70 mb-1">Perfil</label>
            <select
              value={perfil}
              onChange={(e) => setPerfil(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-palm-verde-escuro/20 rounded-[var(--radius-input)] focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro bg-white"
            >
              {perfilOptions.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </div>

          {isEdit && (
            <div className="flex items-center gap-3">
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={ativo}
                  onChange={(e) => setAtivo(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-gray-300 peer-checked:bg-palm-verde-claro rounded-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-full" />
              </label>
              <span className="text-sm text-palm-verde-escuro/70">
                {ativo ? 'Ativo' : 'Inativo'}
              </span>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-palm-verde-escuro/60 hover:text-palm-verde-escuro"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando}
              className="px-4 py-2 text-sm font-medium text-white bg-palm-verde-escuro rounded-[var(--radius-btn)] hover:bg-palm-verde-escuro/90 disabled:opacity-50"
            >
              {salvando ? 'Salvando...' : isEdit ? 'Salvar' : 'Criar Usuário'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function UsuariosPage() {
  const toast = useToast();
  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState('');
  const [modal, setModal] = useState(null); // null | 'novo' | usuario obj

  async function carregarUsuarios() {
    try {
      const data = await listarUsuarios();
      setUsuarios(data);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { carregarUsuarios(); }, []);

  function handleSave() {
    setModal(null);
    toast.success(modal === 'novo' ? 'Usuário criado!' : 'Usuário atualizado!');
    carregarUsuarios();
  }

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
        <div className="flex items-center gap-3">
          <div className="relative sm:w-64">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-palm-verde-escuro/40" />
            <input
              type="text"
              placeholder="Buscar..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm border border-palm-verde-escuro/20 rounded-[var(--radius-input)] focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro"
            />
          </div>
          <button
            onClick={() => setModal('novo')}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-palm-verde-escuro rounded-[var(--radius-btn)] hover:bg-palm-verde-escuro/90 whitespace-nowrap"
          >
            <Plus size={16} />
            Novo Usuário
          </button>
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
                <th className="px-4 py-3 font-semibold text-palm-verde-escuro/70 w-16">Ações</th>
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
                  <td className="px-4 py-2.5">
                    <button
                      onClick={() => setModal(u)}
                      className="p-1.5 text-palm-verde-escuro/40 hover:text-palm-verde-escuro hover:bg-palm-verde-escuro/5 rounded-lg"
                      title="Editar"
                    >
                      <Pencil size={15} />
                    </button>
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

      {modal !== null && (
        <UsuarioModal
          usuario={modal === 'novo' ? null : modal}
          onClose={() => setModal(null)}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
