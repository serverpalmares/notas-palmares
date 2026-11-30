import { useEffect, useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Users, Contact, BarChart3, Image as ImageIcon, IdCard } from 'lucide-react';
import { rpc } from '../lib/supabase';
import { useDados, useToast, Carregando, Erro } from '../ui';
import { useSessao } from '../lib/sessao';
import { urlsFotos } from '../lib/foto';
import { novaPlanilha, baixarPlanilha, imprimirComponente, registrarExportacao, fotoBase64 } from '../lib/exportar';
import {
  rotuloDe, xlsxAlunos, ImpAlunos, xlsxResponsaveis, ImpResponsaveis, xlsxCarometro, ImpCarometro,
  xlsxFicha, ImpFicha, fichaDeRelatorio, xlsxMapa,
} from '../lib/relatorios';
import { TabelaMapa, TabelaTodos } from './MapaTurma';

// ============================================================
// Secretaria → Relatórios (Secretaria e Administrador)
// Alunos por turma · Responsáveis por turma · Notas (boletim da turma) · Carômetro · Ficha de um aluno
// Cada um em PDF (impressão → "Salvar como PDF") e Excel (.xlsx)
// ============================================================

const TIPOS = [
  { k: 'alunos', t: 'Alunos por turma', d: 'Nº, nome, nome social, RA, CPF, nascimento, sexo e situação', I: Users },
  { k: 'responsaveis', t: 'Responsáveis por turma', d: 'Pai, mãe e outro: telefones, e-mail, endereço e marcações', I: Contact },
  { k: 'notas', t: 'Notas da turma', d: 'Boletim da turma: médias por matéria (bimestre, anual ou todos)', I: BarChart3 },
  { k: 'carometro', t: 'Carômetro', d: 'Fotos dos alunos com nome e número', I: ImageIcon },
  { k: 'ficha', t: 'Ficha de um aluno', d: 'Dados do aluno e dos responsáveis, com foto', I: IdCard },
];
const PERIODOS = [['1', '1º bim'], ['2', '2º bim'], ['3', '3º bim'], ['4', '4º bim'], ['anual', 'Anual'], ['todos', 'Todos']];
const rotuloPeriodo = (p) => (p === 'anual' ? 'Média anual' : p === 'todos' ? 'Todos os bimestres' : `${p}º bimestre`);

async function rpcOk(nome, args) {
  const r = await rpc(nome, args);
  if (r && r.ok === false) throw new Error(r.erro || 'Operação não permitida');
  return r;
}

// Executa promessas com no máximo n ao mesmo tempo
async function emLotes(itens, n, fn) {
  const out = new Array(itens.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, itens.length) }, async () => {
    while (i < itens.length) { const k = i++; out[k] = await fn(itens[k], k); }
  }));
  return out;
}

export default function Relatorios() {
  const toast = useToast();
  const { anoVigente, anos, perfil } = useSessao();
  const autor = perfil?.nome || perfil?.email || '';
  const [tipo, setTipo] = useState('alunos');
  const [ano, setAno] = useState(anoVigente);
  const [sel, setSel] = useState(null);          // Set de turma_id (null = ainda não iniciado)
  const [inativos, setInativos] = useState(false);
  const [periodo, setPeriodo] = useState('1');
  const [busca, setBusca] = useState('');
  const [alunoSel, setAlunoSel] = useState(null); // matricula_id
  const [gerando, setGerando] = useState('');

  const base = useDados(() => rpcOk('relatorio_alunos', { p_ano: ano }), [ano]);
  const turmas = base.dados?.turmas || [];

  useEffect(() => { setSel(null); setAlunoSel(null); }, [ano]);
  useEffect(() => {
    if (sel === null && base.dados) setSel(new Set(turmas.filter((t) => t.ativa).map((t) => t.id)));
  }, [base.dados, sel, turmas]);

  const selecionadas = useMemo(() => turmas.filter((t) => sel?.has(t.id)), [turmas, sel]);
  const grupos = useMemo(() => selecionadas.map((t) => ({
    turma: t,
    alunos: (base.dados?.alunos || []).filter((a) => a.turma_id === t.id && (inativos || a.situacao === 'ativo')),
  })), [selecionadas, base.dados, inativos]);
  const chaveTurmas = selecionadas.map((t) => t.id).join(',');

  // Notas: um mapa por turma selecionada
  const mapas = useDados(async () => {
    if (tipo !== 'notas' || !selecionadas.length) return [];
    return emLotes(selecionadas, 4, async (t) => {
      const r = periodo === 'todos'
        ? await rpcOk('mapa_turma_todos', { p_turma_id: t.id })
        : await rpcOk('mapa_turma', { p_turma_id: t.id, p_bimestre: periodo === 'anual' ? null : Number(periodo) });
      return r;
    });
  }, [tipo, periodo, chaveTurmas]);
  const mapasFiltrados = useMemo(() => (mapas.dados || []).map((m) => ({ ...m, alunos: (m.alunos || []).filter((a) => inativos || a.situacao === 'ativo') })), [mapas.dados, inativos]);

  // Ficha
  const todosAlunos = base.dados?.alunos || [];
  const termo = busca.trim().toLowerCase();
  const encontrados = termo.length < 2 ? [] : todosAlunos.filter((a) => `${a.nome} ${a.ra || ''}`.toLowerCase().includes(termo)).slice(0, 15);
  const alunoFicha = todosAlunos.find((a) => a.matricula_id === alunoSel);
  const turmaFicha = alunoFicha && turmas.find((t) => t.id === alunoFicha.turma_id);
  const ficha = alunoFicha && turmaFicha ? fichaDeRelatorio(alunoFicha, turmaFicha, ano) : null;

  // Fotos (carômetro e ficha)
  const paths = tipo === 'carometro' ? grupos.flatMap((g) => g.alunos.map((a) => a.foto_path)) : tipo === 'ficha' && ficha ? [ficha.foto_path] : [];
  const chaveFotos = paths.filter(Boolean).join('|');
  const fotos = useDados(() => (chaveFotos ? urlsFotos(paths) : Promise.resolve({})), [chaveFotos]);
  const urls = fotos.dados || {};

  const turmaUnica = selecionadas.length === 1 ? rotuloDe(selecionadas[0]) : '';
  const nomeBase = (t) => `${t}${turmaUnica ? ' - ' + turmaUnica : ''} - ${ano}`;
  const detalhe = () => ({ ano, turmas: selecionadas.map((t) => t.id), inativos, ...(tipo === 'notas' ? { periodo } : {}), ...(tipo === 'ficha' ? { aluno_id: alunoFicha?.aluno_id } : {}) });

  const pronto = tipo === 'ficha' ? !!ficha
    : tipo === 'notas' ? !!mapas.dados?.length && !mapas.carregando
    : grupos.length > 0 && (tipo !== 'carometro' || !fotos.carregando);

  function documento() {
    if (tipo === 'alunos') return { el: <ImpAlunos grupos={grupos} ano={ano} autor={autor} />, titulo: nomeBase('Alunos por turma') };
    if (tipo === 'responsaveis') return { el: <ImpResponsaveis grupos={grupos} ano={ano} autor={autor} />, titulo: nomeBase('Responsáveis'), paisagem: true };
    if (tipo === 'carometro') return { el: <ImpCarometro grupos={grupos} urls={urls} ano={ano} autor={autor} />, titulo: nomeBase('Carômetro') };
    if (tipo === 'ficha' && ficha) return { el: <ImpFicha ficha={ficha} urlFoto={urls[ficha.foto_path]} autor={autor} />, titulo: `Ficha - ${ficha.nome}` };
    if (tipo === 'notas') {
      return {
        el: <div className="rel-doc">{mapasFiltrados.map((m, i) => (
          <div key={m.turma.id} className={`rel-pagina ${i ? 'rel-quebra' : ''}`}>
            <h3 className="rel-sub nao-imprimir">{rotuloDe(m.turma)} · {rotuloPeriodo(periodo)}</h3>
            {periodo === 'todos'
              ? <TabelaTodos mapa={m} rotuloPeriodo={rotuloPeriodo(periodo)} ano={ano} />
              : <TabelaMapa mapa={m} rotuloPeriodo={rotuloPeriodo(periodo)} ano={ano} />}
          </div>
        ))}</div>,
        titulo: nomeBase(`Notas - ${rotuloPeriodo(periodo)}`), paisagem: true,
      };
    }
    return null;
  }

  async function exportarPdf() {
    const d = documento();
    if (!d) return;
    registrarExportacao(tipo, 'pdf', detalhe());
    await imprimirComponente(d.el, { titulo: d.titulo, paisagem: d.paisagem });
  }

  async function exportarExcel() {
    setGerando('Gerando planilha…');
    try {
      const wb = await novaPlanilha();
      let nome = '';
      if (tipo === 'alunos') { xlsxAlunos(wb, grupos, { ano, autor }); nome = nomeBase('Alunos por turma'); }
      if (tipo === 'responsaveis') { xlsxResponsaveis(wb, grupos, { ano, autor }); nome = nomeBase('Responsáveis'); }
      if (tipo === 'notas') {
        mapasFiltrados.forEach((m) => xlsxMapa(wb, m, periodo, { ano, rotuloPeriodo: rotuloPeriodo(periodo), autor }));
        nome = nomeBase(`Notas - ${rotuloPeriodo(periodo)}`);
      }
      if (tipo === 'carometro') {
        const todos = grupos.flatMap((g) => g.alunos).filter((a) => a.foto_path && urls[a.foto_path]);
        let feitos = 0;
        const imgs = {};
        await emLotes(todos, 6, async (a) => {
          imgs[a.foto_path] = await fotoBase64(urls[a.foto_path]);
          feitos++;
          setGerando(`Preparando fotos… ${feitos}/${todos.length}`);
        });
        setGerando('Gerando planilha…');
        xlsxCarometro(wb, grupos, imgs, { ano, autor });
        nome = nomeBase('Carômetro');
      }
      if (tipo === 'ficha' && ficha) {
        const foto = ficha.foto_path ? await fotoBase64(urls[ficha.foto_path], 360) : null;
        xlsxFicha(wb, ficha, foto, { autor });
        nome = `Ficha - ${ficha.nome}`;
      }
      await baixarPlanilha(wb, nome);
      registrarExportacao(tipo, 'xlsx', detalhe());
    } catch (e) {
      console.error(e);
      toast.erro('Não foi possível gerar a planilha: ' + e.message);
    }
    setGerando('');
  }

  if (base.carregando && !base.dados) return <Carregando msg="Carregando alunos..." />;
  if (base.erro) return <Erro msg={base.erro} />;

  const alternar = (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const todasMarcadas = turmas.length > 0 && turmas.filter((t) => t.ativa).every((t) => sel?.has(t.id));
  const doc = pronto ? documento() : null;

  return (
    <div className="relatorios">
      <div className="rel-tipos">
        {TIPOS.map(({ k, t, d, I }) => (
          <button key={k} className={`rel-tipo ${tipo === k ? 'ativo' : ''}`} onClick={() => setTipo(k)}>
            <I size={20} />
            <span><b>{t}</b><small>{d}</small></span>
          </button>
        ))}
      </div>

      <div className="rel-filtros">
        <label className="rel-campo"><span>Ano letivo</span>
          <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>
            {anos.map((a) => <option key={a} value={a}>{a}{a === anoVigente ? ' (vigente)' : ''}</option>)}
          </select>
        </label>

        {tipo !== 'ficha' && (
          <div className="rel-campo rel-turmas">
            <span>Turmas <button className="link pequeno" onClick={() => setSel(todasMarcadas ? new Set() : new Set(turmas.filter((t) => t.ativa).map((t) => t.id)))}>{todasMarcadas ? 'desmarcar todas' : 'marcar todas'}</button></span>
            <div className="rel-chips">
              {turmas.map((t) => (
                <label key={t.id} className={`rel-chip ${sel?.has(t.id) ? 'on' : ''} ${t.ativa ? '' : 'fechada'}`}>
                  <input type="checkbox" checked={!!sel?.has(t.id)} onChange={() => alternar(t.id)} />
                  {rotuloDe(t)}{t.ativa ? '' : ' (fechada)'}
                </label>
              ))}
              {!turmas.length && <span className="cinza">Nenhuma turma em {ano}.</span>}
            </div>
          </div>
        )}

        {tipo === 'notas' && (
          <div className="rel-campo"><span>Período</span>
            <div className="bimestre-tabs">
              {PERIODOS.map(([k, t]) => <button key={k} className={periodo === k ? 'ativo' : ''} onClick={() => setPeriodo(k)}>{t}</button>)}
            </div>
          </div>
        )}

        {tipo === 'ficha' && (
          <div className="rel-campo rel-busca">
            <span>Aluno</span>
            <input type="search" placeholder="Digite o nome ou o RA…" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
            {encontrados.length > 0 && (
              <div className="rel-encontrados">
                {encontrados.map((a) => {
                  const t = turmas.find((x) => x.id === a.turma_id);
                  return (
                    <button key={a.matricula_id} className={alunoSel === a.matricula_id ? 'sel' : ''} onClick={() => { setAlunoSel(a.matricula_id); setBusca(''); }}>
                      <b>{a.nome}</b><small>{t ? rotuloDe(t) : ''}{a.situacao !== 'ativo' ? ' · ' + a.situacao : ''}</small>
                    </button>
                  );
                })}
              </div>
            )}
            {termo.length >= 2 && !encontrados.length && <small className="cinza">Ninguém encontrado.</small>}
          </div>
        )}

        {tipo !== 'ficha' && (
          <label className="check"><input type="checkbox" checked={inativos} onChange={(e) => setInativos(e.target.checked)} /> Incluir transferidos, desistentes e trancados</label>
        )}
      </div>

      <div className="rel-acoes">
        <button className="btn btn-primario" onClick={exportarPdf} disabled={!pronto || !!gerando}><FileDown size={16} style={{ verticalAlign: '-3px' }} /> Exportar PDF</button>
        <button className="btn btn-primario btn-excel" onClick={exportarExcel} disabled={!pronto || !!gerando}><FileSpreadsheet size={16} style={{ verticalAlign: '-3px' }} /> {gerando || 'Exportar Excel (.xlsx)'}</button>
        <small className="cinza">PDF: na janela de impressão, escolha “Salvar como PDF”. {tipo !== 'ficha' && selecionadas.length > 1 && 'Excel: uma aba por turma.'}</small>
      </div>

      <div className="rel-previa">
        <div className="rel-previa-rot">Pré-visualização</div>
        {tipo !== 'ficha' && !selecionadas.length && <div className="vazio">Marque pelo menos uma turma.</div>}
        {tipo === 'ficha' && !ficha && <div className="vazio">Busque e escolha um aluno.</div>}
        {tipo === 'notas' && mapas.carregando && <Carregando msg="Calculando médias..." />}
        {tipo === 'notas' && mapas.erro && <Erro msg={mapas.erro} />}
        {tipo === 'carometro' && fotos.carregando && <Carregando msg="Carregando fotos..." />}
        {doc && doc.el}
      </div>
    </div>
  );
}
