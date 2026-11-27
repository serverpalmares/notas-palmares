import { useState, useEffect } from 'react';
import { rpc, tabela } from '../lib/supabase';
import { useDados, useToast, Modal, Carregando, Erro } from '../ui';
import { dataBR } from '../util';

// ============================================================
// Diário de Classe — frequência e registro de aulas
// ============================================================

export default function DiarioClasse() {
  const toast = useToast();
  const anoAtual = new Date().getFullYear();

  // Listar diários do professor
  const { dados: diarios, carregando: carregandoDiarios } = useDados(
    () => rpc('listar_diarios'),
    []
  );

  const [diarioId, setDiarioId] = useState(null);
  const [bimestre, setBimestre] = useState(1);

  if (carregandoDiarios) return <Carregando msg="Carregando diários..." />;

  const diariosList = diarios || [];

  return (
    <div>
      <h2 style={{ marginBottom: '1rem' }}>Diário de Classe</h2>

      {/* Seletor de diário */}
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <select
          value={diarioId || ''}
          onChange={(e) => setDiarioId(e.target.value ? Number(e.target.value) : null)}
          style={{ padding: '0.4rem 0.75rem', maxWidth: '400px' }}
        >
          <option value="">Selecione um diário</option>
          {diariosList.map((d) => (
            <option key={d.id} value={d.id}>{d.materia} — {d.serie} {d.turma}</option>
          ))}
        </select>

        <div className="bimestre-tabs">
          {[1, 2, 3, 4].map((b) => (
            <button key={b} className={bimestre === b ? 'ativo' : ''} onClick={() => setBimestre(b)}>
              {b}º Bim
            </button>
          ))}
        </div>
      </div>

      {!diarioId && <div className="vazio">Selecione um diário para gerenciar frequência e aulas.</div>}
      {diarioId && <AulasEFrequencia diarioId={diarioId} bimestre={bimestre} />}
    </div>
  );
}

// ============================================================
// Aulas e Frequência
// ============================================================

function AulasEFrequencia({ diarioId, bimestre }) {
  const toast = useToast();
  const [aba, setAba] = useState('aulas'); // 'aulas' | 'frequencia'

  // Buscar aulas
  const { dados: aulas, carregando, recarregar } = useDados(
    () => tabela('aulas', (q) =>
      q.select('id, data, horario, conteudo, observacoes')
       .eq('diario_id', diarioId)
       .eq('bimestre', bimestre)
       .order('data')
       .order('horario')
    ),
    [diarioId, bimestre]
  );

  // Gerar aulas
  const [gerando, setGerando] = useState(false);
  async function gerarAulas() {
    setGerando(true);
    try {
      // Precisa do turma_id do diário
      const diario = await rpc('carregar_diario', { p_diario_id: diarioId });
      if (!diario?.info?.turma_id) {
        toast.erro('Não foi possível identificar a turma.');
        return;
      }
      await rpc('gerar_aulas', { p_turma_id: diario.info.turma_id, p_bimestre: bimestre });
      toast.ok('Aulas geradas com sucesso.');
      recarregar();
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    } finally {
      setGerando(false);
    }
  }

  const [modalAula, setModalAula] = useState(null);
  const [modalFreq, setModalFreq] = useState(null);

  if (carregando) return <Carregando />;

  const aulasList = aulas || [];

  return (
    <>
      <div className="abas" style={{ marginBottom: '1rem' }}>
        <button className={aba === 'aulas' ? 'ativo' : ''} onClick={() => setAba('aulas')}>Aulas ({aulasList.length})</button>
        <button className={aba === 'frequencia' ? 'ativo' : ''} onClick={() => setAba('frequencia')}>Frequência</button>
      </div>

      {aba === 'aulas' && (
        <>
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
            {aulasList.length === 0 && (
              <button className="btn btn-primario" onClick={gerarAulas} disabled={gerando}>
                {gerando ? 'Gerando...' : 'Gerar aulas'}
              </button>
            )}
          </div>

          {aulasList.length === 0 ? (
            <div className="vazio">Nenhuma aula cadastrada neste bimestre. Clique em "Gerar aulas" para criar.</div>
          ) : (
            <table className="tabela">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Horário</th>
                  <th>Conteúdo</th>
                  <th>Observações</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {aulasList.map((a) => (
                  <tr key={a.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{dataBR(a.data)}</td>
                    <td>{a.horario || '—'}</td>
                    <td style={{ maxWidth: '300px' }}>{a.conteudo || '—'}</td>
                    <td style={{ fontSize: '0.8rem', maxWidth: '200px' }}>{a.observacoes || ''}</td>
                    <td style={{ display: 'flex', gap: '0.25rem' }}>
                      <button className="btn btn-secundario btn-sm" onClick={() => setModalAula(a)}>Editar</button>
                      <button className="btn btn-secundario btn-sm" onClick={() => setModalFreq(a)}>Freq.</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      {aba === 'frequencia' && (
        <ResumoFrequencia diarioId={diarioId} bimestre={bimestre} aulas={aulasList} />
      )}

      {modalAula && (
        <ModalRegistroAula
          aula={modalAula}
          fechar={() => setModalAula(null)}
          recarregar={recarregar}
        />
      )}

      {modalFreq && (
        <ModalFrequencia
          aula={modalFreq}
          diarioId={diarioId}
          fechar={() => setModalFreq(null)}
        />
      )}
    </>
  );
}

// ============================================================
// Modal: Registro de Aula (conteúdo, observações)
// ============================================================

function ModalRegistroAula({ aula, fechar, recarregar }) {
  const toast = useToast();
  const [conteudo, setConteudo] = useState(aula.conteudo || '');
  const [observacoes, setObservacoes] = useState(aula.observacoes || '');
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setSalvando(true);
    try {
      await rpc('salvar_registro_aula', {
        p_registro: {
          aula_id: aula.id,
          conteudo,
          observacoes,
        },
      });
      toast.ok('Registro salvo.');
      fechar();
      recarregar();
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal aberto titulo={`Aula — ${dataBR(aula.data)}`} fechar={fechar}>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Conteúdo</label>
        <textarea rows={4} value={conteudo} onChange={(e) => setConteudo(e.target.value)} placeholder="Descreva o conteúdo da aula..." />
      </div>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Observações</label>
        <textarea rows={2} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} placeholder="Observações gerais..." />
      </div>
      <div className="modal-rodape">
        <button className="btn btn-secundario" onClick={fechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar'}
        </button>
      </div>
    </Modal>
  );
}

// ============================================================
// Modal: Frequência de uma aula
// ============================================================

function ModalFrequencia({ aula, diarioId, fechar }) {
  const toast = useToast();
  const [alunos, setAlunos] = useState([]);
  const [frequencias, setFrequencias] = useState({});
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        // Carregar alunos do diário
        const d = await rpc('carregar_diario', { p_diario_id: diarioId });
        setAlunos(d.alunos || []);
        // Carregar frequência existente
        const freq = await tabela('frequencia', (q) => q.eq('aula_id', aula.id));
        const map = {};
        (freq || []).forEach((f) => { map[f.matricula_id] = f.presente; });
        setFrequencias(map);
      } catch (e) {
        toast.erro('Erro: ' + e.message);
      } finally {
        setCarregando(false);
      }
    })();
  }, [aula.id, diarioId, toast]);

  function toggle(mId) {
    setFrequencias((p) => ({ ...p, [mId]: p[mId] === false ? true : (p[mId] === true ? false : true) }));
  }

  function marcarTodos(presente) {
    const map = {};
    alunos.forEach((a) => { map[a.matricula_id] = presente; });
    setFrequencias(map);
  }

  async function salvar() {
    const arr = alunos.map((a) => ({
      matricula_id: a.matricula_id,
      presente: frequencias[a.matricula_id] !== false,
    }));
    setSalvando(true);
    try {
      await rpc('salvar_frequencia', { p_aula_id: aula.id, p_frequencias: arr });
      toast.ok('Frequência salva.');
      fechar();
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <Modal aberto titulo="Frequência" fechar={fechar}><Carregando /></Modal>;

  const presentes = alunos.filter((a) => frequencias[a.matricula_id] !== false).length;

  return (
    <Modal aberto titulo={`Frequência — ${dataBR(aula.data)}`} fechar={fechar} largo>
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', alignItems: 'center' }}>
        <button className="btn btn-secundario btn-sm" onClick={() => marcarTodos(true)}>Todos presentes</button>
        <button className="btn btn-secundario btn-sm" onClick={() => marcarTodos(false)}>Todos ausentes</button>
        <small style={{ color: 'var(--texto-claro)', marginLeft: 'auto' }}>
          {presentes}/{alunos.length} presentes
        </small>
      </div>
      <div style={{ maxHeight: '400px', overflow: 'auto' }}>
        <table className="tabela">
          <thead>
            <tr><th>Nº</th><th>Aluno</th><th>Presente</th></tr>
          </thead>
          <tbody>
            {alunos.map((a) => {
              const presente = frequencias[a.matricula_id] !== false;
              return (
                <tr key={a.matricula_id} style={{ cursor: 'pointer', background: presente ? '' : '#fff0f0' }} onClick={() => toggle(a.matricula_id)}>
                  <td>{a.numero}</td>
                  <td>{a.nome}</td>
                  <td style={{ textAlign: 'center', fontSize: '1.1rem' }}>{presente ? '✓' : '✗'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="modal-rodape">
        <button className="btn btn-secundario" onClick={fechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar frequência'}
        </button>
      </div>
    </Modal>
  );
}

// ============================================================
// Resumo de frequência
// ============================================================

function ResumoFrequencia({ diarioId, bimestre, aulas }) {
  const { dados: diarioData, carregando } = useDados(
    () => rpc('carregar_diario', { p_diario_id: diarioId }),
    [diarioId]
  );

  const { dados: todasFreq, carregando: carregandoFreq } = useDados(
    () => {
      const aulaIds = aulas.map((a) => a.id);
      if (!aulaIds.length) return Promise.resolve([]);
      return tabela('frequencia', (q) => q.in('aula_id', aulaIds));
    },
    [aulas]
  );

  if (carregando || carregandoFreq) return <Carregando />;

  const alunos = diarioData?.alunos || [];
  const freq = todasFreq || [];
  const totalAulas = aulas.length;

  // Contar faltas por aluno
  const faltasPorAluno = {};
  freq.forEach((f) => {
    if (!f.presente) {
      faltasPorAluno[f.matricula_id] = (faltasPorAluno[f.matricula_id] || 0) + 1;
    }
  });

  return (
    <>
      <p style={{ marginBottom: '1rem', color: 'var(--texto-claro)', fontSize: '0.85rem' }}>
        {totalAulas} aula(s) no {bimestre}º bimestre
      </p>
      <table className="tabela">
        <thead>
          <tr>
            <th>Nº</th>
            <th>Aluno</th>
            <th>Faltas</th>
            <th>Frequência</th>
          </tr>
        </thead>
        <tbody>
          {alunos.map((al) => {
            const faltas = faltasPorAluno[al.matricula_id] || 0;
            const freq = totalAulas > 0 ? ((totalAulas - faltas) / totalAulas) * 100 : 100;
            return (
              <tr key={al.matricula_id}>
                <td>{al.numero}</td>
                <td>{al.nome}</td>
                <td>{faltas}</td>
                <td>
                  <span style={{ color: freq < 75 ? 'var(--laranja-escuro)' : 'var(--verde-escuro)' }}>
                    {freq.toFixed(0)}%
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
