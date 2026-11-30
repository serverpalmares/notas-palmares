import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, AlertCircle } from 'lucide-react';
import { rpc } from '../lib/supabase';
import { useDados, useToast, Carregando, Erro } from '../ui';
import { rotuloTurma } from '../lib/sessao';
import { definirGuarda } from '../util';

// ============================================================
// Aulas do diário — chamada (Presente/Falta), plano de aula e frequência
// Rota: #/aulas/<diarioId>[/chamada|plano|frequencia][/<bimestre>]
// As aulas vêm do horário da turma (Secretaria → Horários) × dias letivos
// (datas do bimestre menos as exceções do calendário).
// ============================================================

const DIAS = ['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dt = (iso) => new Date(String(iso).slice(0, 10) + 'T12:00');
const dataCurta = (iso) => { const d = dt(iso); return `${DIAS[d.getDay() || 7]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
const dataLonga = (iso) => dt(iso).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
const chave = (a) => `${a.data}|${a.horario}`;

async function chamar(nome, args) {
  const r = await rpc(nome, args);
  if (r && r.ok === false) throw new Error(r.erro || 'Operação não permitida');
  return r;
}

export default function Aulas({ diarioId, modo, bim }) {
  const id = Number(diarioId);
  const aba = ['chamada', 'plano', 'frequencia'].includes(modo) ? modo : 'chamada';
  const info = useDados(() => chamar('diario_carregar', { p_diario_id: id, p_bimestre: 1 }), [id]);
  const [bimestre, setBimestre] = useState(Number(bim) || null);

  if (!id) return <div className="vazio">Diário não informado.</div>;
  if (info.carregando && !info.dados) return <Carregando msg="Carregando diário..." />;
  if (info.erro) return <Erro msg={info.erro} />;
  const d = info.dados.diario;

  const irAba = (k) => { location.hash = `#/aulas/${id}/${k}${bimestre ? '/' + bimestre : ''}`; };

  return (
    <div className="pag aulas-pag">
      <a className="voltar" href={`#/turma/${id}`}>← Voltar à turma</a>
      <div className="pag-cab">
        <div>
          <h1>{d.materia}</h1>
          <p className="pag-sub">{rotuloTurma(d.serie, d.turma, d.turmas_na_serie)} · {d.ano} · Professor(es): {d.professores?.length ? d.professores.join(', ') : '—'}</p>
        </div>
      </div>
      <div className="abas-aluno">
        <a href={`#/aulas/${id}/chamada${bimestre ? '/' + bimestre : ''}`} className={aba === 'chamada' ? 'ativa' : ''} onClick={(e) => { e.preventDefault(); irAba('chamada'); }}>Chamada</a>
        <a href={`#/aulas/${id}/plano${bimestre ? '/' + bimestre : ''}`} className={aba === 'plano' ? 'ativa' : ''} onClick={(e) => { e.preventDefault(); irAba('plano'); }}>Plano de aula</a>
        <a href={`#/aulas/${id}/frequencia${bimestre ? '/' + bimestre : ''}`} className={aba === 'frequencia' ? 'ativa' : ''} onClick={(e) => { e.preventDefault(); irAba('frequencia'); }}>Frequência</a>
      </div>
      {aba === 'frequencia'
        ? <Frequencia diarioId={id} bimestre={bimestre} setBimestre={setBimestre} />
        : <ListaAulas diarioId={id} modo={aba} bimestre={bimestre} setBimestre={setBimestre} />}
    </div>
  );
}

function Bimestres({ valor, setValor, comAno }) {
  return (
    <div className="bimestre-tabs">
      {comAno && <button className={!valor ? 'ativo' : ''} onClick={() => setValor(null)}>Ano todo</button>}
      {[1, 2, 3, 4].map((b) => <button key={b} className={valor === b ? 'ativo' : ''} onClick={() => setValor(b)}>{b}º bim</button>)}
    </div>
  );
}

// ------------------------------------------------------------
// Lista de aulas + editor
// ------------------------------------------------------------
function ListaAulas({ diarioId, modo, bimestre, setBimestre }) {
  const bim = bimestre || 1;
  const lista = useDados(() => chamar('diario_aulas', { p_diario_id: diarioId, p_bimestre: bim }), [diarioId, bim]);
  const [sel, setSel] = useState(null);

  const aulas = lista.dados?.aulas || [];
  const hoje = lista.dados?.hoje;

  // Seleciona a aula mais útil: a última aula até hoje sem chamada (ou sem plano), senão a última passada
  useEffect(() => {
    if (!lista.dados) return;
    const passadas = aulas.filter((a) => a.data <= hoje);
    const pend = passadas.filter((a) => (modo === 'plano' ? !a.plano : !a.chamada));
    const alvo = pend[pend.length - 1] || passadas[passadas.length - 1] || aulas.find((a) => a.data > hoje) || null;
    setSel((s) => (s && aulas.some((a) => chave(a) === s) ? s : alvo ? chave(alvo) : null));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista.dados]);

  const grupos = useMemo(() => {
    const g = [];
    aulas.forEach((a) => {
      const m = dt(a.data).getMonth();
      if (!g.length || g[g.length - 1].m !== m) g.push({ m, aulas: [] });
      g[g.length - 1].aulas.push(a);
    });
    return g;
  }, [aulas]);

  const selecionada = aulas.find((a) => chave(a) === sel);
  const passadas = aulas.filter((a) => a.data <= hoje);
  const semChamada = passadas.filter((a) => !a.chamada).length;
  const semPlano = passadas.filter((a) => !a.plano).length;

  return (
    <>
      <div className="filtros">
        <Bimestres valor={bim} setValor={(b) => { setBimestre(b); setSel(null); }} />
        {lista.dados && (
          <span className="cinza pequeno">
            {aulas.length} aulas no bimestre · {passadas.length} até hoje
            {semChamada > 0 && <> · <span className="tag-alerta">{semChamada} sem chamada</span></>}
            {semPlano > 0 && <> · <span className="tag-aviso">{semPlano} sem plano</span></>}
          </span>
        )}
      </div>

      {lista.carregando && !lista.dados && <Carregando msg="Carregando aulas..." />}
      {lista.erro && <Erro msg={lista.erro} />}
      {lista.dados && !lista.dados.periodo?.inicio && (
        <div className="aviso aviso-warn">As datas do {bim}º bimestre ainda não foram definidas (Administração → Bimestres e prazos). Sem elas não há como montar as aulas.</div>
      )}
      {lista.dados && lista.dados.periodo?.inicio && !lista.dados.tem_horario && (
        <div className="aviso aviso-warn">A Secretaria ainda não montou o horário desta turma (Secretaria → Horários). As aulas aparecem aqui assim que o horário for cadastrado.</div>
      )}

      {lista.dados && aulas.length > 0 && (
        <div className="aulas-layout">
          <div className="aulas-lista">
            {grupos.map((g) => (
              <div key={g.m}>
                <div className="aulas-mes">{MESES[g.m]}</div>
                {g.aulas.map((a) => {
                  const futura = a.data > hoje;
                  return (
                    <button key={chave(a)} className={`aula-item ${sel === chave(a) ? 'sel' : ''} ${futura ? 'futura' : ''}`} onClick={() => setSel(chave(a))}>
                      <span className="aula-data">{dataCurta(a.data)} <small>{a.horario}ª aula</small></span>
                      <span className="aula-status">
                        {a.chamada
                          ? <span className="st ok" title="Chamada feita"><Check size={12} />{a.faltas > 0 ? ` ${a.faltas}F` : ''}</span>
                          : !futura && <span className="st pend" title="Chamada pendente"><AlertCircle size={12} /></span>}
                        {a.plano && <span className="st plano" title="Plano preenchido">P</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="aula-editor">
            {selecionada
              ? <EditorAula key={sel} diarioId={diarioId} aula={selecionada} hoje={hoje} modo={modo} aoSalvar={lista.recarregar} />
              : <div className="vazio">Selecione uma aula.</div>}
          </div>
        </div>
      )}
    </>
  );
}

function EditorAula({ diarioId, aula, hoje, modo, aoSalvar }) {
  const toast = useToast();
  const det = useDados(() => chamar('aula_carregar', { p_diario_id: diarioId, p_data: aula.data, p_horario: aula.horario }), [diarioId, aula.data, aula.horario]);
  const [faltas, setFaltas] = useState(new Set());
  const [fazerChamada, setFazerChamada] = useState(false);
  const [plano, setPlano] = useState({ previsto: '', dado: '', tarefa: '' });
  const [inicial, setInicial] = useState(null);
  const [repetir, setRepetir] = useState(true);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!det.dados) return;
    const f = new Set(det.dados.alunos.filter((a) => a.presenca === 'F').map((a) => a.matricula_id));
    const p = { previsto: det.dados.plano?.previsto || '', dado: det.dados.plano?.dado || '', tarefa: det.dados.plano?.tarefa || '' };
    setFaltas(f); setPlano(p); setFazerChamada(det.dados.chamada_feita);
    setInicial({ faltas: [...f].sort().join(','), plano: JSON.stringify(p), chamada: det.dados.chamada_feita });
  }, [det.dados]);

  const futura = aula.data > hoje;
  const pode = !!det.dados?.pode_editar;
  const outras = (det.dados?.mesmo_dia || []).filter((h) => h !== aula.horario);
  const chamadaSuja = !!inicial && (fazerChamada !== inicial.chamada || [...faltas].sort().join(',') !== inicial.faltas);
  const planoSujo = !!inicial && JSON.stringify(plano) !== inicial.plano;
  const sujo = pode && (chamadaSuja || planoSujo);

  const salvar = useCallback(async () => {
    if (!sujo || salvando) return;
    setSalvando(true);
    try {
      await chamar('aula_salvar', {
        p_diario_id: diarioId, p_data: aula.data,
        p_horarios: repetir && outras.length ? [aula.horario, ...outras] : [aula.horario],
        p_faltas: chamadaSuja && fazerChamada && !futura ? [...faltas] : null,
        p_plano: planoSujo ? plano : null,
      });
      toast.ok(repetir && outras.length ? `Salvo nas ${outras.length + 1} aulas do dia.` : 'Aula salva.');
      definirGuarda(false, null);
      await det.recarregar();
      aoSalvar();
    } catch (e) { toast.erro(e.message); }
    setSalvando(false);
  }, [sujo, salvando, diarioId, aula, repetir, outras, chamadaSuja, fazerChamada, futura, faltas, planoSujo, plano, toast, det, aoSalvar]);

  useEffect(() => {
    definirGuarda(sujo, salvar);
    return () => definirGuarda(false, null);
  }, [sujo, salvar]);
  useEffect(() => {
    const f = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); salvar(); } };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [salvar]);

  if (det.carregando && !det.dados) return <Carregando msg="Carregando aula..." />;
  if (det.erro) return <Erro msg={det.erro} />;

  const alunos = det.dados.alunos;
  const ativos = alunos.filter((a) => a.situacao === 'ativo');
  const alternar = (mid) => {
    if (!pode || futura) return;
    setFazerChamada(true);
    setFaltas((s) => { const n = new Set(s); if (n.has(mid)) n.delete(mid); else n.add(mid); return n; });
  };

  const secChamada = (
    <section className="aula-sec" key="chamada">
      <div className="aula-sec-cab">
        <h3>Chamada</h3>
        {fazerChamada && <span className="cinza pequeno">{ativos.length - [...faltas].filter((m) => ativos.some((a) => a.matricula_id === m)).length} presentes · <b className={faltas.size ? 'texto-alerta' : ''}>{faltas.size} falta(s)</b></span>}
      </div>
      {futura ? (
        <p className="cinza">A chamada fica liberada no dia da aula.</p>
      ) : !fazerChamada ? (
        <div className="chamada-vazia">
          <p className="cinza">Chamada ainda não feita.</p>
          {pode && <button className="btn btn-secundario" onClick={() => setFazerChamada(true)}>Fazer chamada (todos presentes)</button>}
          <p className="cinza pequeno">Ou clique direto no aluno que faltou.</p>
        </div>
      ) : null}
      {!futura && (
        <div className={`chamada-lista ${!fazerChamada ? 'apagada' : ''}`}>
          {alunos.map((a) => {
            const falta = faltas.has(a.matricula_id);
            const inativo = a.situacao !== 'ativo';
            return (
              <button key={a.matricula_id} className={`chamada-aluno ${falta ? 'falta' : ''} ${inativo ? 'inativo' : ''}`}
                      onClick={() => !inativo && alternar(a.matricula_id)} disabled={!pode || inativo}>
                <span className="num">{a.numero}</span>
                <span className="nome">{a.nome}</span>
                <span className={`pf ${falta ? 'f' : 'p'}`}>{fazerChamada ? (falta ? 'F' : 'P') : ''}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );

  const campo = (rot, k, ph) => (
    <label className="campo-texto">
      <span>{rot}</span>
      <textarea value={plano[k]} onChange={(e) => setPlano({ ...plano, [k]: e.target.value })} disabled={!pode} placeholder={ph} rows={k === 'tarefa' ? 2 : 3} />
    </label>
  );
  const secPlano = (
    <section className="aula-sec" key="plano">
      <div className="aula-sec-cab">
        <h3>Plano de aula</h3>
        {det.dados.plano?.por && <span className="cinza pequeno">por {det.dados.plano.por} · {new Date(det.dados.plano.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>}
      </div>
      {campo('Conteúdo previsto', 'previsto', 'O que está planejado para esta aula')}
      {campo('Conteúdo dado', 'dado', 'O que de fato foi trabalhado')}
      {campo('Tarefa de casa', 'tarefa', 'Opcional')}
    </section>
  );

  return (
    <div>
      <div className="aula-cab">
        <div>
          <h2>{dataLonga(aula.data)} · {aula.horario}ª aula</h2>
          {!aula.prevista && <span className="tag-aviso">fora do horário atual</span>}
        </div>
        {!pode && <span className="selo-leitura">Somente leitura</span>}
      </div>
      {outras.length > 0 && pode && (
        <label className="check repetir"><input type="checkbox" checked={repetir} onChange={(e) => setRepetir(e.target.checked)} />
          Salvar também na{outras.length > 1 ? 's' : ''} {outras.map((h) => `${h}ª`).join(' e ')} aula{outras.length > 1 ? 's' : ''} deste dia (aulas seguidas)</label>
      )}
      {modo === 'plano' ? [secPlano, secChamada] : [secChamada, secPlano]}
      {pode && (
        <div className="cad-rodape">
          {sujo && <span className="dia-pendentes">Alterações não salvas</span>}
          <button className="btn btn-primario" onClick={salvar} disabled={!sujo || salvando}>{salvando ? 'Salvando…' : 'Salvar (Ctrl+S)'}</button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------
// Frequência
// ------------------------------------------------------------
function Frequencia({ diarioId, bimestre, setBimestre }) {
  const q = useDados(() => chamar('diario_frequencia', { p_diario_id: diarioId, p_bimestre: bimestre }), [diarioId, bimestre]);
  return (
    <>
      <div className="filtros"><Bimestres valor={bimestre} setValor={setBimestre} comAno /></div>
      {q.carregando && !q.dados && <Carregando />}
      {q.erro && <Erro msg={q.erro} />}
      {q.dados && (
        <div className="tabela-wrap">
          <table className="tabela">
            <thead><tr><th>Nº</th><th>Aluno</th><th className="c">Aulas com chamada</th><th className="c">Faltas</th><th className="c">Frequência</th></tr></thead>
            <tbody>
              {q.dados.alunos.map((a) => (
                <tr key={a.matricula_id} className={a.situacao !== 'ativo' ? 'inativo' : ''}>
                  <td className="cinza">{a.numero}</td>
                  <td><a href={`#/aluno/${a.matricula_id}`}>{a.nome}</a></td>
                  <td className="c">{a.aulas}</td>
                  <td className={`c ${a.faltas ? 'texto-alerta' : ''}`}>{a.faltas}</td>
                  <td className={`c ${a.frequencia != null && a.frequencia < 75 ? 'texto-alerta' : ''}`}><b>{a.frequencia != null ? `${String(a.frequencia).replace('.', ',')}%` : '—'}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="rodape-tabela">{q.dados.aulas_com_chamada} aulas com chamada. Frequência abaixo de 75% em destaque.</div>
        </div>
      )}
    </>
  );
}
