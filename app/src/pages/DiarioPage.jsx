import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { carregarDiario, salvarNotas, salvarAjuste } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../components/ui/Toast';
import { Card, CardBody, CardHeader, CardFooter } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Select } from '../components/ui/Input';
import { PageLoading } from '../components/ui/Spinner';
import { Save, ArrowLeft, ChevronDown } from 'lucide-react';

function NotaCell({ valor, onChange, disabled }) {
  const [local, setLocal] = useState(valor ?? '');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setLocal(valor ?? '');
  }, [valor, editing]);

  const commit = () => {
    setEditing(false);
    const num = local === '' || local === '-' ? null : parseFloat(local);
    if (num !== null && (isNaN(num) || num < 0 || num > 100)) {
      setLocal(valor ?? '');
      return;
    }
    if (num !== (valor ?? null)) onChange(num);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={editing ? local : (valor != null ? valor : '—')}
      disabled={disabled}
      onFocus={() => {
        setEditing(true);
        setLocal(valor != null ? String(valor) : '');
      }}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.target.blur(); }
        if (e.key === 'Tab') { commit(); }
      }}
      className={`
        w-16 text-center text-sm py-1.5 rounded-md border
        ${disabled ? 'bg-palm-offwhite cursor-not-allowed border-transparent' : 'border-palm-verde-escuro/15 focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro'}
        ${valor != null && valor < 50 ? 'text-palm-laranja-escuro font-medium' : 'text-palm-verde-escuro'}
      `}
    />
  );
}

export function DiarioPage() {
  const { id } = useParams();
  const { perfil } = useAuth();
  const toast = useToast();

  const [diario, setDiario] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [bimestre, setBimestre] = useState(1);
  const [changes, setChanges] = useState({});

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      const d = await carregarDiario(id);
      setDiario(d);
      setChanges({});
    } catch (err) {
      toast.error('Erro ao carregar diário: ' + err.message);
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const handleNotaChange = (matriculaId, avaliacaoId, valor) => {
    setChanges((prev) => ({
      ...prev,
      [`${matriculaId}_${avaliacaoId}`]: { matricula_id: matriculaId, avaliacao_id: avaliacaoId, valor },
    }));
  };

  const handleSalvar = async () => {
    const notasArr = Object.values(changes);
    if (notasArr.length === 0) {
      toast.info('Nenhuma alteração para salvar.');
      return;
    }
    setSaving(true);
    try {
      await salvarNotas(id, bimestre, notasArr);
      toast.success(`${notasArr.length} nota(s) salva(s).`);
      await carregar();
    } catch (err) {
      toast.error('Erro ao salvar: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoading message="Carregando diário..." />;
  if (!diario) return <p className="text-center text-palm-verde-escuro/50 mt-12">Diário não encontrado.</p>;

  const info = diario.info || {};
  const alunos = diario.alunos || [];
  const avaliacoes = (diario.avaliacoes || []).filter((a) => a.bimestre === bimestre);
  const notas = diario.notas || {};
  const medias = diario.medias || {};
  const periodoAberto = diario.periodo_aberto !== false;

  return (
    <div className="max-w-full mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <button
            onClick={() => window.history.back()}
            className="p-2 rounded-lg hover:bg-palm-verde-escuro/5 text-palm-verde-escuro/60"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-xl font-bold text-palm-verde-escuro">{info.materia}</h1>
            <p className="text-sm text-palm-verde-escuro/60">
              {info.serie} — Turma {info.turma} · {info.ano_letivo}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Select
            value={bimestre}
            onChange={(e) => setBimestre(Number(e.target.value))}
            className="w-40"
          >
            <option value={1}>1º Bimestre</option>
            <option value={2}>2º Bimestre</option>
            <option value={3}>3º Bimestre</option>
            <option value={4}>4º Bimestre</option>
          </Select>

          <Badge color={periodoAberto ? 'green' : 'red'}>
            {periodoAberto ? 'Aberto' : 'Fechado'}
          </Badge>
        </div>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-palm-verde-escuro/10">
                <th className="sticky left-0 bg-white px-4 py-3 text-left font-semibold text-palm-verde-escuro/70 min-w-[200px] z-10">
                  Aluno
                </th>
                {avaliacoes.map((av) => (
                  <th
                    key={av.id}
                    className="px-2 py-3 text-center font-medium text-palm-verde-escuro/60 min-w-[72px]"
                    title={`${av.nome} (${av.pacote})`}
                  >
                    <div className="text-xs truncate max-w-[64px] mx-auto">{av.nome}</div>
                    <div className="text-[10px] text-palm-verde-escuro/40">{av.pacote}</div>
                  </th>
                ))}
                <th className="px-3 py-3 text-center font-semibold text-palm-verde-escuro/70 bg-palm-amarelo/30 min-w-[72px]">
                  Média
                </th>
              </tr>
            </thead>
            <tbody>
              {alunos.map((al) => {
                const alunoMedia = medias[al.matricula_id]?.[bimestre];
                return (
                  <tr
                    key={al.matricula_id}
                    className="border-b border-palm-verde-escuro/5 hover:bg-palm-verde-escuro/[0.02]"
                  >
                    <td className="sticky left-0 bg-white px-4 py-2 font-medium text-palm-verde-escuro z-10">
                      <span className="text-xs text-palm-verde-escuro/40 mr-2">{al.numero}</span>
                      {al.nome}
                    </td>
                    {avaliacoes.map((av) => {
                      const key = `${al.matricula_id}_${av.id}`;
                      const notaAtual = changes[key]?.valor ?? notas[key]?.valor ?? null;
                      return (
                        <td key={av.id} className="px-2 py-2 text-center">
                          <NotaCell
                            valor={notaAtual}
                            onChange={(v) => handleNotaChange(al.matricula_id, av.id, v)}
                            disabled={!periodoAberto}
                          />
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-center bg-palm-amarelo/10">
                      <span
                        className={`font-semibold ${
                          alunoMedia != null && alunoMedia < 50
                            ? 'text-palm-laranja-escuro'
                            : 'text-palm-verde-escuro'
                        }`}
                      >
                        {alunoMedia != null ? alunoMedia.toFixed(1) : '—'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {periodoAberto && Object.keys(changes).length > 0 && (
          <CardFooter className="flex items-center justify-between">
            <span className="text-sm text-palm-verde-escuro/60">
              {Object.keys(changes).length} alteração(ões) pendente(s)
            </span>
            <Button onClick={handleSalvar} disabled={saving}>
              <Save size={16} />
              {saving ? 'Salvando...' : 'Salvar notas'}
            </Button>
          </CardFooter>
        )}
      </Card>
    </div>
  );
}
