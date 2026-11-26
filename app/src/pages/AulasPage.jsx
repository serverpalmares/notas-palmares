import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { salvarFrequencia, salvarRegistroAula } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../components/ui/Toast';
import { Card, CardBody, CardHeader, CardFooter } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageLoading } from '../components/ui/Spinner';
import { ClipboardCheck, Save, Check, X as XIcon, Clock } from 'lucide-react';

const PRESENCA_OPTIONS = [
  { value: 'P', label: 'P', color: 'green' },
  { value: 'F', label: 'F', color: 'red' },
  { value: 'FJ', label: 'FJ', color: 'orange' },
  { value: 'A', label: 'A', color: 'gray' },
];

export function AulasPage() {
  const { perfil } = useAuth();
  const toast = useToast();
  const [aulas, setAulas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [aulaAtiva, setAulaAtiva] = useState(null);
  const [frequencias, setFrequencias] = useState({});
  const [registro, setRegistro] = useState({ conteudo: '', atividades: '', tarefa: '', observacoes: '' });
  const [saving, setSaving] = useState(false);

  const hoje = new Date().toISOString().split('T')[0];

  useEffect(() => {
    async function carregar() {
      try {
        // Buscar aulas de hoje para o professor
        const { data, error } = await supabase
          .from('aulas')
          .select(`
            id, data, numero_aula, status,
            diarios (
              id, turma_id, materia_id,
              turmas (nome, series (nome)),
              materias (nome)
            )
          `)
          .eq('data', hoje)
          .in('status', ['prevista', 'realizada'])
          .order('numero_aula');
        if (error) throw error;
        setAulas(data || []);
      } catch (err) {
        toast.error('Erro ao carregar aulas: ' + err.message);
      } finally {
        setLoading(false);
      }
    }
    carregar();
  }, [hoje, toast]);

  const abrirChamada = useCallback(async (aula) => {
    setAulaAtiva(aula);
    // Buscar alunos matriculados e frequência existente
    try {
      const { data: matriculas } = await supabase
        .from('matriculas')
        .select('id, alunos (id, nome)')
        .eq('turma_id', aula.diarios?.turma_id)
        .eq('situacao', 'ativa')
        .order('alunos(nome)');

      const { data: freqExistente } = await supabase
        .from('frequencia')
        .select('matricula_id, tipo')
        .eq('aula_id', aula.id);

      const freqMap = {};
      (matriculas || []).forEach((m) => {
        const existente = (freqExistente || []).find((f) => f.matricula_id === m.id);
        freqMap[m.id] = {
          matricula_id: m.id,
          nome: m.alunos?.nome,
          tipo: existente?.tipo || 'P',
        };
      });
      setFrequencias(freqMap);

      // Buscar registro existente
      const { data: regExistente } = await supabase
        .from('registro_aula')
        .select('*')
        .eq('aula_id', aula.id)
        .maybeSingle();

      if (regExistente) {
        setRegistro({
          conteudo: regExistente.conteudo || '',
          atividades: regExistente.atividades || '',
          tarefa: regExistente.tarefa || '',
          observacoes: regExistente.observacoes || '',
        });
      } else {
        setRegistro({ conteudo: '', atividades: '', tarefa: '', observacoes: '' });
      }
    } catch (err) {
      toast.error('Erro: ' + err.message);
    }
  }, [toast]);

  const handleSalvarChamada = async () => {
    if (!aulaAtiva) return;
    setSaving(true);
    try {
      const freqArr = Object.values(frequencias).map((f) => ({
        matricula_id: f.matricula_id,
        tipo: f.tipo,
      }));
      await salvarFrequencia(aulaAtiva.id, freqArr);
      await salvarRegistroAula({
        aula_id: aulaAtiva.id,
        ...registro,
      });
      toast.success('Chamada e registro salvos.');
      setAulaAtiva(null);
    } catch (err) {
      toast.error('Erro ao salvar: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoading message="Carregando aulas de hoje..." />;

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-palm-verde-escuro">Chamada / Aulas</h1>
        <p className="text-sm text-palm-verde-escuro/60">
          {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
      </div>

      {!aulaAtiva ? (
        <>
          {aulas.length === 0 ? (
            <Card>
              <CardBody className="text-center py-12">
                <ClipboardCheck size={48} className="mx-auto text-palm-verde-escuro/20 mb-4" />
                <p className="text-palm-verde-escuro/50">Nenhuma aula prevista para hoje.</p>
              </CardBody>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {aulas.map((aula) => (
                <Card
                  key={aula.id}
                  className="cursor-pointer hover:shadow-[var(--shadow-card-hover)] transition-shadow"
                  onClick={() => abrirChamada(aula)}
                >
                  <CardBody className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-palm-verde-escuro/5 flex items-center justify-center">
                        <Clock size={18} className="text-palm-verde-escuro/60" />
                      </div>
                      <div>
                        <p className="font-medium text-palm-verde-escuro">
                          {aula.numero_aula}ª aula — {aula.diarios?.materias?.nome}
                        </p>
                        <p className="text-xs text-palm-verde-escuro/50">
                          {aula.diarios?.turmas?.series?.nome} — Turma {aula.diarios?.turmas?.nome}
                        </p>
                      </div>
                    </div>
                    <Badge color={aula.status === 'realizada' ? 'green' : 'yellow'}>
                      {aula.status === 'realizada' ? 'Realizada' : 'Pendente'}
                    </Badge>
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-semibold text-palm-verde-escuro">
                    {aulaAtiva.numero_aula}ª aula — {aulaAtiva.diarios?.materias?.nome}
                  </h2>
                  <p className="text-sm text-palm-verde-escuro/50">
                    {aulaAtiva.diarios?.turmas?.series?.nome} — Turma {aulaAtiva.diarios?.turmas?.nome}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setAulaAtiva(null)}>
                  Voltar
                </Button>
              </div>
            </CardHeader>
            <div className="divide-y divide-palm-verde-escuro/5">
              {Object.values(frequencias)
                .sort((a, b) => a.nome?.localeCompare(b.nome))
                .map((f) => (
                  <div key={f.matricula_id} className="flex items-center justify-between px-6 py-2.5">
                    <span className="text-sm font-medium text-palm-verde-escuro">{f.nome}</span>
                    <div className="flex gap-1">
                      {PRESENCA_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() =>
                            setFrequencias((prev) => ({
                              ...prev,
                              [f.matricula_id]: { ...prev[f.matricula_id], tipo: opt.value },
                            }))
                          }
                          className={`
                            w-9 h-9 rounded-lg text-xs font-bold transition-colors
                            ${f.tipo === opt.value
                              ? opt.value === 'P'
                                ? 'bg-palm-verde-claro text-white'
                                : opt.value === 'F'
                                ? 'bg-palm-laranja-escuro text-white'
                                : opt.value === 'FJ'
                                ? 'bg-palm-laranja-claro text-palm-verde-escuro'
                                : 'bg-palm-verde-escuro/20 text-palm-verde-escuro'
                              : 'bg-palm-verde-escuro/5 text-palm-verde-escuro/40 hover:bg-palm-verde-escuro/10'
                            }
                          `}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="font-semibold text-palm-verde-escuro">Registro da aula</h2>
            </CardHeader>
            <CardBody className="flex flex-col gap-3">
              <div>
                <label className="text-sm font-medium text-palm-verde-escuro/70 mb-1 block">Conteúdo</label>
                <textarea
                  value={registro.conteudo}
                  onChange={(e) => setRegistro((r) => ({ ...r, conteudo: e.target.value }))}
                  rows={2}
                  className="w-full px-3 py-2 text-sm border border-palm-verde-escuro/20 rounded-[var(--radius-input)] focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-palm-verde-escuro/70 mb-1 block">Atividades</label>
                <textarea
                  value={registro.atividades}
                  onChange={(e) => setRegistro((r) => ({ ...r, atividades: e.target.value }))}
                  rows={2}
                  className="w-full px-3 py-2 text-sm border border-palm-verde-escuro/20 rounded-[var(--radius-input)] focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-palm-verde-escuro/70 mb-1 block">Tarefa de casa</label>
                <textarea
                  value={registro.tarefa}
                  onChange={(e) => setRegistro((r) => ({ ...r, tarefa: e.target.value }))}
                  rows={1}
                  className="w-full px-3 py-2 text-sm border border-palm-verde-escuro/20 rounded-[var(--radius-input)] focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-palm-verde-escuro/70 mb-1 block">Observações</label>
                <textarea
                  value={registro.observacoes}
                  onChange={(e) => setRegistro((r) => ({ ...r, observacoes: e.target.value }))}
                  rows={2}
                  className="w-full px-3 py-2 text-sm border border-palm-verde-escuro/20 rounded-[var(--radius-input)] focus:border-palm-verde-claro focus:ring-1 focus:ring-palm-verde-claro"
                />
              </div>
            </CardBody>
            <CardFooter className="flex justify-end">
              <Button onClick={handleSalvarChamada} disabled={saving}>
                <Save size={16} />
                {saving ? 'Salvando...' : 'Salvar chamada e registro'}
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}
    </div>
  );
}
