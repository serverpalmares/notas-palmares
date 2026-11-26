import { useEffect, useState } from 'react';
import { listarAlunos, salvarAluno } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { PageLoading } from '../components/ui/Spinner';
import { GraduationCap, Plus, Search, Edit2 } from 'lucide-react';

export function AlunosPage() {
  const toast = useToast();
  const [alunos, setAlunos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editando, setEditando] = useState(null);

  const carregar = () => {
    setLoading(true);
    listarAlunos()
      .then(setAlunos)
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { carregar(); }, []);

  const filtrados = alunos.filter(
    (a) => a.nome?.toLowerCase().includes(busca.toLowerCase()) || a.ra?.includes(busca)
  );

  const handleSalvar = async (dados) => {
    try {
      await salvarAluno(dados);
      toast.success(dados.id ? 'Aluno atualizado.' : 'Aluno cadastrado.');
      setModalOpen(false);
      setEditando(null);
      carregar();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <PageLoading message="Carregando alunos..." />;

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-palm-verde-escuro">Alunos</h1>
          <p className="text-sm text-palm-verde-escuro/60">{alunos.length} aluno(s) cadastrado(s)</p>
        </div>
        <div className="flex gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-palm-verde-escuro/40" />
            <input
              type="text"
              placeholder="Buscar por nome ou RA..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm border border-palm-verde-escuro/20 rounded-[var(--radius-input)] focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro"
            />
          </div>
          <Button onClick={() => { setEditando(null); setModalOpen(true); }}>
            <Plus size={16} /> Novo
          </Button>
        </div>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm table-striped">
            <thead>
              <tr className="border-b border-palm-verde-escuro/10 text-left">
                <th className="px-4 py-3 font-semibold text-palm-verde-escuro/70">RA</th>
                <th className="px-4 py-3 font-semibold text-palm-verde-escuro/70">Nome</th>
                <th className="px-4 py-3 font-semibold text-palm-verde-escuro/70">Série/Turma</th>
                <th className="px-4 py-3 font-semibold text-palm-verde-escuro/70">Situação</th>
                <th className="px-4 py-3 w-16"></th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((al) => {
                const mat = al.matriculas?.find((m) => m.situacao === 'ativo');
                const temMatriculaAtiva = !!mat;
                return (
                  <tr key={al.id} className="border-b border-palm-verde-escuro/5">
                    <td className="px-4 py-2.5 text-palm-verde-escuro/60 font-mono text-xs">{al.ra}</td>
                    <td className="px-4 py-2.5 font-medium">{al.nome}</td>
                    <td className="px-4 py-2.5 text-palm-verde-escuro/60">
                      {mat ? `${mat.turmas?.series?.nome} — T${mat.turmas?.nome}` : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge color={temMatriculaAtiva ? 'green' : 'gray'}>
                        {temMatriculaAtiva ? 'Matriculado' : 'Sem matrícula'}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        onClick={() => { setEditando(al); setModalOpen(true); }}
                        className="p-1.5 rounded-lg hover:bg-palm-verde-escuro/5 text-palm-verde-escuro/50"
                      >
                        <Edit2 size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filtrados.length === 0 && (
          <CardBody className="text-center py-8">
            <GraduationCap size={36} className="mx-auto text-palm-verde-escuro/20 mb-3" />
            <p className="text-palm-verde-escuro/50 text-sm">Nenhum aluno encontrado.</p>
          </CardBody>
        )}
      </Card>

      <AlunoModal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setEditando(null); }}
        aluno={editando}
        onSalvar={handleSalvar}
      />
    </div>
  );
}

function AlunoModal({ open, onClose, aluno, onSalvar }) {
  const [form, setForm] = useState({ nome: '', ra: '', cpf: '', nascimento: '' });

  useEffect(() => {
    if (aluno) {
      setForm({ nome: aluno.nome || '', ra: aluno.ra || '', cpf: aluno.cpf || '', nascimento: aluno.nascimento || '' });
    } else {
      setForm({ nome: '', ra: '', cpf: '', nascimento: '' });
    }
  }, [aluno, open]);

  const handleSubmit = (e) => {
    e.preventDefault();
    onSalvar({ ...(aluno ? { id: aluno.id } : {}), ...form });
  };

  return (
    <Modal open={open} onClose={onClose} title={aluno ? 'Editar aluno' : 'Novo aluno'}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input label="Nome completo" value={form.nome} onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))} required />
        <div className="grid grid-cols-2 gap-4">
          <Input label="RA" value={form.ra} onChange={(e) => setForm((f) => ({ ...f, ra: e.target.value }))} required />
          <Input label="CPF" value={form.cpf} onChange={(e) => setForm((f) => ({ ...f, cpf: e.target.value }))} />
        </div>
        <Input label="Data de nascimento" type="date" value={form.nascimento} onChange={(e) => setForm((f) => ({ ...f, nascimento: e.target.value }))} />
        <div className="flex justify-end gap-3 mt-2">
          <Button variant="secondary" type="button" onClick={onClose}>Cancelar</Button>
          <Button type="submit">{aluno ? 'Salvar' : 'Cadastrar'}</Button>
        </div>
      </form>
    </Modal>
  );
}
