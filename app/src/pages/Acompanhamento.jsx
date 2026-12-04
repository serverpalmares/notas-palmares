import { useMemo, useState } from 'react';
import { rpc } from '../lib/supabase';
import { useDados, Carregando, Erro } from '../ui';
import { useSessao } from '../lib/sessao';

// ============================================================
// Acompanhamento de lançamento — coordenação e administração
// Quanto de cada diário já foi lançado no bimestre, pacotes, prazo e alertas.
// ============================================================

const turmaNum = (t) => String(t || '').replace(/^T/i, '');
const dataBR = (iso) => (iso ? new Date(String(iso).slice(0, 10) + 'T12:00').toLocaleDateString('pt-BR') : '');
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const hoje = () => new Date().toISOString().slice(0, 10);

const STATUS = {
  completo: { t: 'Completo', c: 's-ok' },
  andamento: { t: 'Em andamento', c: 's-and' },
  nao: { t: 'Não iniciado', c: 's-nao' },
  atrasado: { t: 'Atrasado', c: 's-atr' },
};

function statusDe(d, prazoPassou) {
  const pct = d.esperadas > 0 ? d.lancadas / d.esperadas : 0;
  if (d.avaliacoes > 0 && d.esperadas > 0 && d.lancadas >= d.esperadas) return 'completo';
  if (prazoPassou) return 'atrasado';
  return d.avaliacoes === 0 || pct === 0 ? 'nao' : 'andamento';
}

const SEM_FILTRO = { serie: '', area: '', status: '', professor: '', entrega: '' };
const entregue = (d) => d.entrega?.acao === 'entregue';

export default function Acompanhamento() {
  const { anoVigente, anos } = useSessao();
  const [ano, setAno] = useState(anoVigente);
  const [bim, setBim] = useState(1);
  const [f, setF] = useState(SEM_FILTRO);

  const { dados, erro, carregando } = useDados(async () => {
    const r = await rpc('acompanhamento', { p_ano_letivo: ano, p_bimestre: bim });
    if (r?.ok === false) throw new Error(r.erro);
    const e = await rpc('entregas_bimestre', { p_ano_letivo: ano, p_bimestre: bim });
    r.entregas = Object.fromEntries((e || []).map((x) => [x.diario_id, x]));
    return r;
  }, [ano, bim]);

  const prazo = dados?.periodo?.prazo;
  const prazoPassou = !!prazo && prazo < hoje();

  const linhas = useMemo(() => (dados?.diarios || []).map((d) => ({ ...d, st: statusDe(d, prazoPassou), entrega: dados.entregas[d.id] })), [dados, prazoPassou]);
  const series = useMemo(() => [...new Map(linhas.map((d) => [d.serie_id, d.serie])).entries()], [linhas]);
  const areas = useMemo(() => [...new Map(linhas.map((d) => [d.area_id, d.area])).entries()], [linhas]);

  const professores = useMemo(() => [...new Set(linhas.flatMap((d) => d.professores || []))].sort((a, b) => a.localeCompare(b)), [linhas]);
  const entregues = linhas.filter(entregue).length;

  const filtradas = linhas.filter((d) => (!f.professor || d.professores?.includes(f.professor))
    && (!f.entrega || (f.entrega === 'sim') === entregue(d))
    && (!f.serie || String(d.serie_id) === f.serie)
    && (!f.area || String(d.area_id) === f.area)
    && (!f.status || (f.status === 'pacotes' ? !d.pacotes_ok : d.st === f.status)));

  const conta = (st) => linhas.filter((d) => d.st === st).length;
  const semPacotes = linhas.filter((d) => !d.pacotes_ok).length;
  const totEsp = linhas.reduce((s, d) => s + d.esperadas, 0);
  const totLanc = linhas.reduce((s, d) => s + Math.min(d.lancadas, d.esperadas), 0);
  const alertas = dados?.alertas || [];

  return (
    <div className="pag">
      <div className="pag-cab">
        <div>
          <h1>Acompanhamento de lançamento</h1>
          <p className="pag-sub">
            {dados?.periodo
              ? <>{bim}º bimestre {dados.periodo.aberto ? 'aberto' : 'fechado'}
                  {dados.periodo.inicio && ` · ${dataBR(dados.periodo.inicio)} a ${dataBR(dados.periodo.fim)}`}
                  {prazo ? <> · prazo de lançamento <b className={prazoPassou ? 'texto-alerta' : ''}>{dataBR(prazo)}</b></> : ' · sem prazo definido'}</>
              : `${bim}º bimestre`}
          </p>
        </div>
        <div className="filtros" style={{ margin: 0 }}>
          <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>
            {anos.map((a) => <option key={a} value={a}>{a}{a === anoVigente ? ' (vigente)' : ''}</option>)}
          </select>
          <div className="bimestre-tabs">
            {[1, 2, 3, 4].map((b) => <button key={b} className={bim === b ? 'ativo' : ''} onClick={() => setBim(b)}>{b}º bim</button>)}
          </div>
        </div>
      </div>

      {carregando && !dados && <Carregando msg="Calculando..." />}
      {erro && <Erro msg={erro} />}

      {dados && (
        <>
          <div className="kpis">
            <Kpi rotulo="Entregues" valor={entregues} sub={`de ${linhas.length} diários`} onClick={() => setF({ ...f, entrega: 'sim' })} />
            <Kpi rotulo="Falta entregar" valor={linhas.length - entregues} onClick={() => setF({ ...f, entrega: 'nao' })} />
            <Kpi rotulo="Notas lançadas" valor={totEsp ? Math.round((totLanc / totEsp) * 100) + '%' : '—'} sub={`${totLanc} de ${totEsp}`} />
            <Kpi rotulo="Completos" valor={conta('completo')} sub={`de ${linhas.length} diários`} onClick={() => setF({ ...f, status: 'completo' })} />
            <Kpi rotulo="Em andamento" valor={conta('andamento')} onClick={() => setF({ ...f, status: 'andamento' })} />
            {prazoPassou
              ? <Kpi rotulo="Atrasados" valor={conta('atrasado')} alerta={conta('atrasado') > 0} onClick={() => setF({ ...f, status: 'atrasado' })} />
              : <Kpi rotulo="Não iniciados" valor={conta('nao')} onClick={() => setF({ ...f, status: 'nao' })} />}
            <Kpi rotulo="Pacotes incompletos" valor={semPacotes} alerta={semPacotes > 0} onClick={() => setF({ ...f, status: 'pacotes' })} />
          </div>

          <div className="filtros">
            <select value={f.entrega} onChange={(e) => setF({ ...f, entrega: e.target.value })}>
              <option value="">Entregues e não entregues</option>
              <option value="nao">Falta entregar</option>
              <option value="sim">Entregues</option>
            </select>
            <select value={f.professor} onChange={(e) => setF({ ...f, professor: e.target.value })}>
              <option value="">Todos os professores</option>
              {professores.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select value={f.serie} onChange={(e) => setF({ ...f, serie: e.target.value })}>
              <option value="">Todas as séries</option>
              {series.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>
            <select value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}>
              <option value="">Todas as áreas</option>
              {areas.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>
            <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              <option value="">Todas as situações</option>
              {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.t}</option>)}
              <option value="pacotes">Pacotes incompletos</option>
            </select>
            {Object.values(f).some(Boolean) && <button className="link" onClick={() => setF(SEM_FILTRO)}>Limpar filtros</button>}
          </div>

          <div className="tabela-wrap">
            <table className="tabela">
              <thead>
                <tr><th>Série / turma</th><th>Matéria</th><th>Professor(es)</th><th>Pacotes</th><th style={{ width: 200 }}>Lançado</th><th>Chamadas</th><th>Última alteração</th><th>Situação</th><th>Entrega</th></tr>
              </thead>
              <tbody>
                {filtradas.map((d) => {
                  const pct = d.esperadas ? Math.min(100, Math.round((d.lancadas / d.esperadas) * 100)) : 0;
                  return (
                    <tr key={d.id} className="clicavel" onClick={() => { location.hash = `#/diario/${d.id}/${bim}`; }}>
                      <td>{d.serie}{d.turmas_na_serie > 1 && <span className="cinza"> · Turma {turmaNum(d.turma)}</span>}</td>
                      <td><b>{d.materia}</b><div className="cinza pequeno">{d.area}</div></td>
                      <td>{d.professores?.length ? d.professores.join(', ') : <span className="tag-alerta">sem professor</span>}</td>
                      <td>{d.pacotes_ok ? <span className="cinza">ok</span> : <span className="tag-alerta">incompletos</span>}</td>
                      <td>
                        <div className="barra"><div className="barra-fill" style={{ width: pct + '%' }} /></div>
                        <span className="cinza pequeno">{d.avaliacoes} aval. · {d.lancadas}/{d.esperadas} notas</span>
                      </td>
                      <td className="pequeno">{d.aulas_previstas ? <span className={d.chamadas < d.aulas_previstas ? 'texto-alerta' : 'cinza'} title="Chamadas feitas / aulas até hoje">{Math.min(d.chamadas, d.aulas_previstas)}/{d.aulas_previstas}</span> : <span className="cinza">—</span>}</td>
                      <td className="cinza pequeno">{dataHora(d.ultima)}</td>
                      <td><span className={`status ${STATUS[d.st].c}`}>{STATUS[d.st].t}</span></td>
                      <td className="pequeno">
                        {entregue(d) ? <><span className="status s-ok">Entregue</span><div className="cinza">{dataHora(d.entrega.em)}</div>{d.entrega.pendencias > 0 && <div className="texto-alerta">com {d.entrega.pendencias} pendência(s)</div>}</>
                          : <span className={`status ${d.entrega ? 's-atr' : 's-nao'}`}>{d.entrega ? 'Devolvido' : 'Não entregue'}</span>}
                      </td>
                    </tr>
                  );
                })}
                {!filtradas.length && <tr><td colSpan={9} className="vazio-linha">Nenhum diário com esses filtros.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="ajuda-rodape">“Lançado” conta as notas das avaliações bimestrais e contínuas dos alunos ativos (o “-” de não avaliado conta como lançado). Recuperação não entra na conta. “Chamadas” = aulas com chamada feita / aulas do horário até hoje.</p>

          <h3 className="secao-titulo">Alertas do {bim}º bimestre</h3>
          {!alertas.length && <div className="cinza">Nenhum alerta.</div>}
          {alertas.length > 0 && (
            <div className="tabela-wrap">
              <table className="tabela">
                <thead><tr><th>Quando</th><th>Alerta</th><th>Por</th></tr></thead>
                <tbody>
                  {alertas.map((a) => (
                    <tr key={a.id} className={a.diario_id ? 'clicavel' : ''} onClick={() => a.diario_id && (location.hash = `#/diario/${a.diario_id}/${bim}`)}>
                      <td className="cinza pequeno">{dataHora(a.quando)}</td>
                      <td>{a.mensagem}</td>
                      <td className="cinza">{a.autor || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Kpi({ rotulo, valor, sub, alerta, onClick }) {
  return (
    <button className={`kpi ${alerta ? 'kpi-alerta' : ''}`} onClick={onClick} disabled={!onClick}>
      <span className="kpi-rotulo">{rotulo}</span>
      <span className="kpi-valor">{valor}</span>
      {sub && <span className="kpi-sub">{sub}</span>}
    </button>
  );
}
