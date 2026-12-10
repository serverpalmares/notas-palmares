import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, ArrowLeft, Camera, Trash2, Search } from 'lucide-react';
import { rpc } from '../lib/supabase';
import { useDados, useToast, Carregando, Erro } from '../ui';
import { useSessao, rotuloTurma } from '../lib/sessao';
import { definirGuarda } from '../util';
import { urlFoto, enviarFoto, removerFoto } from '../lib/foto';
import { novaPlanilha, baixarPlanilha, imprimirComponente, registrarExportacao, fotoBase64 } from '../lib/exportar';
import { xlsxBoletimAluno, xlsxFicha, ImpFicha, fichaDeAlunoFicha } from '../lib/relatorios';

// ============================================================
// Página do aluno — Boletim (todas as matérias visíveis para quem abre) e Cadastro
// Rota: #/aluno/<matriculaId>[/cadastro]
// Professor: boletim só das matérias que leciona. Secretaria, coordenação e admin: todas.
// Cadastro (contatos): Secretaria, coordenação e admin; edição: Secretaria e admin.
// Exportar (PDF/Excel): boletim → Secretaria, coordenação e admin; ficha cadastral → Secretaria e admin.
// ============================================================

const f1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fN = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const media = (v) => (v === null || v === undefined || v === '' ? '' : f1.format(Number(v)));
const num = (v) => (v === null || v === undefined || v === '' ? '' : fN.format(Number(v)));
const abaixo = (v) => v !== null && v !== undefined && Number(v) < 50;
const SITUACAO = { ativo: 'Ativo', transferido: 'Transferido', desistente: 'Desistente', trancado: 'Trancado' };
const media4 = (vals) => { const v = vals.filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + Number(b), 0) / v.length : null; };

async function chamar(nome, args) {
  const r = await rpc(nome, args);
  if (r && r.ok === false) throw new Error(r.erro || 'Operação não permitida');
  return r;
}

export function FotoAluno({ path, nome, tamanho = 72 }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let vivo = true;
    setUrl(null);
    if (path) urlFoto(path).then((u) => { if (vivo) setUrl(u); });
    return () => { vivo = false; };
  }, [path]);
  const iniciais = String(nome || '?').split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return url
    ? <img className="foto-aluno" src={url} alt={nome} style={{ width: tamanho, height: tamanho * 1.25 }} />
    : <div className="foto-aluno vazia" style={{ width: tamanho, height: tamanho * 1.25, fontSize: tamanho / 3 }}>{iniciais}</div>;
}

export default function Aluno({ matriculaId, aba }) {
  const id = Number(matriculaId);
  const toast = useToast();
  const sessao = useSessao();
  const autor = sessao.perfil?.nome || '';
  const [gerando, setGerando] = useState(false);
  const bol = useDados(() => chamar('boletim_matricula', { p_matricula_id: id }), [id]);
  const alunoId = bol.dados?.aluno?.aluno_id;
  const ficha = useDados(() => (alunoId ? chamar('aluno_ficha', { p_aluno_id: alunoId }) : Promise.resolve(null)), [alunoId]);

  if (!id) return <div className="vazio">Aluno não informado.</div>;
  if (bol.carregando && !bol.dados) return <Carregando msg="Carregando aluno..." />;
  if (bol.erro) return <Erro msg={bol.erro} />;

  const a = bol.dados.aluno;
  const podeCadastro = !!ficha.dados?.permissoes?.contatos;
  const abaAtual = aba === 'cadastro' && podeCadastro ? 'cadastro' : 'boletim';
  const fotoPath = ficha.dados?.aluno?.foto_path ?? a.foto_path;
  const recarregar = () => { bol.recarregar(); ficha.recarregar(); };
  const podeExportarBoletim = !!bol.dados.analise;                 // Secretaria, coordenação e admin
  const podeExportarFicha = sessao.isAdmin || sessao.isSecretaria;
  const fichaRel = () => fichaDeAlunoFicha(ficha.dados, rotuloTurma(a.serie, a.turma, a.turmas_na_serie), a.numero, a.situacao, a.ano);

  async function excel(fn, nome, tipo) {
    setGerando(true);
    try {
      const wb = await novaPlanilha();
      await fn(wb);
      await baixarPlanilha(wb, nome);
      registrarExportacao(tipo, 'xlsx', { aluno_id: alunoId, matricula_id: id });
    } catch (e) { console.error(e); toast.erro('Não foi possível gerar a planilha: ' + e.message); }
    setGerando(false);
  }
  const boletimExcel = () => excel((wb) => xlsxBoletimAluno(wb, bol.dados, { autor }), `Boletim - ${a.nome} - ${a.ano}`, 'boletim_aluno');
  const fichaExcel = () => excel(async (wb) => {
    const f = fichaRel();
    const foto = f.foto_path ? await fotoBase64(await urlFoto(f.foto_path), 360) : null;
    xlsxFicha(wb, f, foto, { autor });
  }, `Ficha - ${a.nome}`, 'ficha');
  async function fichaPdf() {
    const f = fichaRel();
    const url = f.foto_path ? await urlFoto(f.foto_path) : null;
    registrarExportacao('ficha', 'pdf', { aluno_id: alunoId, matricula_id: id });
    await imprimirComponente(<ImpFicha ficha={f} urlFoto={url} autor={autor} />, { titulo: `Ficha - ${a.nome}` });
  }

  return (
    <div className="pag aluno-pag">
      <button className="voltar link-voltar nao-imprimir" onClick={() => history.back()}><ArrowLeft size={14} /> Voltar</button>

      <div className="aluno-cab">
        <FotoAluno path={fotoPath} nome={a.nome} tamanho={76} />
        <div className="aluno-cab-info">
          <div className="impressao-escola">Colégio Palmares · Boletim escolar {a.ano}</div>
          <h1>{a.nome}</h1>
          <p className="pag-sub">
            {rotuloTurma(a.serie, a.turma, a.turmas_na_serie)} · Nº {a.numero ?? '—'} · Ano letivo {a.ano}
            {a.situacao !== 'ativo' && <> · <span className="tag-alerta">{SITUACAO[a.situacao] || a.situacao}</span></>}
          </p>
        </div>
        {abaAtual === 'boletim' && podeExportarBoletim && (
          <div className="botoes-exportar nao-imprimir">
            <button className="btn btn-primario" onClick={() => { registrarExportacao('boletim_aluno', 'pdf', { aluno_id: alunoId, matricula_id: id }); exportarPdf(a); }}>
              <FileDown size={16} style={{ verticalAlign: '-3px' }} /> Exportar PDF
            </button>
            <button className="btn btn-primario btn-excel" onClick={boletimExcel} disabled={gerando}>
              <FileSpreadsheet size={16} style={{ verticalAlign: '-3px' }} /> {gerando ? 'Gerando…' : 'Exportar Excel'}
            </button>
          </div>
        )}
        {abaAtual === 'cadastro' && podeExportarFicha && ficha.dados && (
          <div className="botoes-exportar nao-imprimir">
            <button className="btn btn-primario" onClick={fichaPdf}><FileDown size={16} style={{ verticalAlign: '-3px' }} /> Ficha em PDF</button>
            <button className="btn btn-primario btn-excel" onClick={fichaExcel} disabled={gerando}>
              <FileSpreadsheet size={16} style={{ verticalAlign: '-3px' }} /> {gerando ? 'Gerando…' : 'Ficha em Excel'}
            </button>
          </div>
        )}
      </div>

      {podeCadastro && (
        <div className="abas-aluno nao-imprimir">
          <a href={`#/aluno/${id}`} className={abaAtual === 'boletim' ? 'ativa' : ''}>Boletim</a>
          <a href={`#/aluno/${id}/cadastro`} className={abaAtual === 'cadastro' ? 'ativa' : ''}>Cadastro</a>
        </div>
      )}

      {abaAtual === 'boletim'
        ? <Boletim dados={bol.dados} />
        : (ficha.dados ? <Cadastro ficha={ficha.dados} alunoId={alunoId} aoSalvar={recarregar} /> : <Carregando />)}
    </div>
  );
}

function exportarPdf(a) {
  const t = document.title;
  document.title = `Boletim - ${a.nome} - ${a.ano}`;
  document.body.classList.add('imprimindo-boletim');
  window.print();
  setTimeout(() => { document.title = t; document.body.classList.remove('imprimindo-boletim'); }, 500);
}

// ============================================================
// Boletim
// ============================================================
const LINHAS_DET = [
  ['prova', 'Prova bimestral'],
  ['continuas', 'Contínuas'],
  ['recuperacao', 'Recuperação'],
  ['conselho', 'Conselho'],
  ['acrescimo', 'Arredondamento'],
  ['bonus', 'Bônus'],
  ['faltas', 'Faltas'],
];

function Boletim({ dados }) {
  const [detalhado, setDetalhado] = useState(false);
  const { materias = [], analise } = dados;

  const bim = (m, b) => (m.bimestres || []).find((x) => x.bimestre === b) || {};
  const geral = [1, 2, 3, 4].map((b) => media4(materias.map((m) => bim(m, b).final)));
  const geralAnual = media4(materias.map((m) => m.anual));
  const geralFinal = media4(materias.map((m) => m.resultado_final));
  const faltasDe = (m) => (m.bimestres || []).reduce((s, x) => s + (Number(x.faltas) || 0), 0);

  if (!materias.length) return <div className="vazio">Nenhuma matéria disponível para você neste boletim.</div>;

  const selo = (x) => {
    if (x.final === null || x.final === undefined) return null;
    if (x.conselho !== null && x.conselho !== undefined) return <span className="origem o-conselho" title="Nota do conselho">C</span>;
    const s = [];
    if (x.origem === 'recuperacao') s.push(<span key="r" className="origem o-rec" title="Recuperação aplicada">R</span>);
    if (x.bonus !== null && x.bonus !== undefined) s.push(<span key="b" className="origem o-bonus" title="Com bônus">+</span>);
    return s;
  };

  const celulaDet = (m, b, campo) => {
    const x = bim(m, b);
    const v = x[campo];
    if (v === null || v === undefined) return '';
    if (campo === 'prova' && Number(m.peso_bimestral) === 0) return '';
    const comConselho = x.conselho !== null && x.conselho !== undefined;
    if ((campo === 'acrescimo' || campo === 'bonus') && comConselho) {
      return analise ? <s className="nao-aplicado" title="Não aplicado: há nota do conselho">{num(v)}</s> : '';
    }
    if (campo === 'faltas') return x.aulas ? `${v} de ${x.aulas}` : '';
    return campo === 'acrescimo' || campo === 'bonus' ? num(v) : media(v);
  };

  return (
    <div className="boletim">
      <div className="filtros nao-imprimir">
        <label className="check"><input type="checkbox" checked={detalhado} onChange={(e) => setDetalhado(e.target.checked)} /> Mostrar composição (prova, contínuas, recuperação, conselho, arredondamento, bônus e faltas)</label>
      </div>
      <div className="tabela-wrap">
        <table className={`tabela tabela-boletim ${detalhado ? 'det' : ''}`}>
          <thead>
            <tr><th>Matéria</th><th className="c">1º bim</th><th className="c">2º bim</th><th className="c">3º bim</th><th className="c">4º bim</th><th className="c">Média anual</th><th className="c">Rec. final</th><th className="c">Cons. final</th><th className="c final">Resultado final</th><th className="c">Faltas</th></tr>
          </thead>
          <tbody>
            {materias.map((m) => [
              <tr key={m.diario_id} className="linha-materia">
                <td><b>{m.materia}</b><span className="cinza pequeno"> · {m.area}</span></td>
                {[1, 2, 3, 4].map((b) => {
                  const x = bim(m, b);
                  return (
                    <td key={b} className={`c nota ${abaixo(x.final) ? 'abaixo' : ''}`}>
                      {media(x.final)} {selo(x)}
                      {x.recuperacao !== null && x.recuperacao !== undefined && <small className="nota-rec">Rec. {media(x.recuperacao)}</small>}
                    </td>
                  );
                })}
                <td className={`c nota ${abaixo(m.anual) ? 'abaixo' : ''}`}>
                  {media(m.anual)}{m.bimestres_com_nota > 0 && m.bimestres_com_nota < 4 && <small className="parcial"> parcial</small>}
                </td>
                <td className="c">{media(m.rec_final)}</td>
                <td className="c">{media(m.conselho_final)}</td>
                <td className={`c nota final ${abaixo(m.resultado_final) || m.reprovado ? 'abaixo' : ''}`}>{media(m.resultado_final)}{m.reprovado && <small className="parcial" title="Bimestre abaixo de 50: só o conselho final com nota 50 ou mais aprova"> reprovado</small>}</td>
                <td className="c cinza">{faltasDe(m) || ''}</td>
              </tr>,
              ...(detalhado ? LINHAS_DET.map(([campo, rot]) => (
                <tr key={`${m.diario_id}-${campo}`} className="linha-det">
                  <td className="det-rot">{rot}</td>
                  {[1, 2, 3, 4].map((b) => <td key={b} className="c">{celulaDet(m, b, campo)}</td>)}
                  <td /><td /><td /><td /><td />
                </tr>
              )) : []),
            ])}
          </tbody>
          <tfoot>
            <tr>
              <td><b>Média geral</b> <span className="cinza pequeno">(média das matérias)</span></td>
              {geral.map((v, i) => <td key={i} className={`c nota ${abaixo(v) ? 'abaixo' : ''}`}>{media(v)}</td>)}
              <td className={`c nota ${abaixo(geralAnual) ? 'abaixo' : ''}`}>{media(geralAnual)}</td>
              <td /><td />
              <td className={`c nota final ${abaixo(geralFinal) ? 'abaixo' : ''}`}>{media(geralFinal)}</td>
              <td className="c cinza">{materias.reduce((s, m) => s + faltasDe(m), 0) || ''}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="ajuda-rodape">
        <span className="origem o-rec">R</span> recuperação aplicada · <span className="origem o-conselho">C</span> nota do conselho (vira a média final do bimestre) ·{' '}
        <span className="origem o-bonus">+</span> com bônus. “Rec.” = nota original da recuperação. Média anual = média simples dos bimestres com nota; o resultado final considera a recuperação final e o conselho final. Médias abaixo de 50 em destaque.
        {analise && detalhado && ' Valores riscados: registrados, mas não aplicados porque há nota do conselho.'}
      </p>
    </div>
  );
}

// ============================================================
// Cadastro
// ============================================================
const PAPEIS = [['pai', 'Pai'], ['mae', 'Mãe'], ['outro', 'Outro responsável']];
const VAZIO = { nome: '', parentesco: '', email: '', telefone: '', telefone2: '', cep: '', logradouro: '', numero: '',
  complemento: '', bairro: '', cidade: '', uf: '', endereco_do_aluno: false, financeiro: false, pedagogico: false };
const CAMPOS_END = ['cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf'];

function estadoInicial(ficha) {
  const a = ficha.aluno || {};
  const resp = Object.fromEntries(PAPEIS.map(([p]) => {
    const r = (ficha.responsaveis || []).find((x) => x.papel === p) || {};
    const o = { ...VAZIO };
    Object.keys(VAZIO).forEach((k) => { if (r[k] !== null && r[k] !== undefined) o[k] = r[k]; });
    if (p !== 'outro') o.parentesco = '';
    return [p, o];
  }));
  return {
    aluno: { nome: a.nome || '', nome_social: a.nome_social || '', ra: a.ra || '', cpf: a.cpf || '', nascimento: a.nascimento || '', sexo: a.sexo || '' },
    resp,
  };
}

function Cadastro({ ficha, alunoId, aoSalvar }) {
  const toast = useToast();
  const editar = !!ficha.permissoes?.editar;
  const inicial = useMemo(() => estadoInicial(ficha), [ficha]);
  const [form, setForm] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [fotoOcupada, setFotoOcupada] = useState(false);
  useEffect(() => { setForm(inicial); }, [inicial]);

  const sujo = editar && JSON.stringify(form) !== JSON.stringify(inicial);

  const setAluno = (k, v) => setForm((f) => ({ ...f, aluno: { ...f.aluno, [k]: v } }));
  const setResp = (p, k, v) => setForm((f) => {
    const resp = { ...f.resp, [p]: { ...f.resp[p], [k]: v } };
    if (k === 'endereco_do_aluno' && v) PAPEIS.forEach(([q]) => { if (q !== p) resp[q] = { ...resp[q], endereco_do_aluno: false }; });
    return { ...f, resp };
  });
  const copiarEndereco = (de, para) => setForm((f) => ({
    ...f, resp: { ...f.resp, [para]: { ...f.resp[para], ...Object.fromEntries(CAMPOS_END.map((k) => [k, f.resp[de][k]])) } },
  }));

  const salvar = useCallback(async () => {
    setSalvando(true);
    try {
      await chamar('aluno_ficha_salvar', {
        p_aluno_id: alunoId,
        p: { aluno: form.aluno, responsaveis: PAPEIS.map(([p]) => ({ papel: p, ...form.resp[p] })) },
      });
      toast.ok('Cadastro salvo.');
      definirGuarda(false, null);
      aoSalvar();
    } catch (e) { toast.erro(e.message); }
    setSalvando(false);
  }, [alunoId, form, toast, aoSalvar]);

  useEffect(() => {
    definirGuarda(sujo, salvar);
    return () => definirGuarda(false, null);
  }, [sujo, salvar]);

  async function trocarFoto(e) {
    const arq = e.target.files?.[0];
    e.target.value = '';
    if (!arq) return;
    setFotoOcupada(true);
    try { await enviarFoto(alunoId, arq, ficha.aluno?.foto_path); toast.ok('Foto atualizada.'); aoSalvar(); }
    catch (err) { toast.erro(err.message); }
    setFotoOcupada(false);
  }
  async function tirarFoto() {
    if (!window.confirm('Remover a foto deste aluno?')) return;
    setFotoOcupada(true);
    try { await removerFoto(alunoId, ficha.aluno?.foto_path); toast.ok('Foto removida.'); aoSalvar(); }
    catch (err) { toast.erro(err.message); }
    setFotoOcupada(false);
  }

  const a = form.aluno;
  const campo = (rot, valor, onChange, props = {}) => (
    <label className={`campo ${props.largo ? 'largo' : ''} ${props.curto ? 'curto' : ''}`}>
      <span>{rot}</span>
      <input value={valor ?? ''} onChange={(e) => onChange(e.target.value)} disabled={!editar} {...(props.input || {})} />
    </label>
  );

  return (
    <div className="cadastro">
      {!editar && <div className="aviso aviso-info">Somente leitura. Alterações no cadastro são feitas pela Secretaria.</div>}

      <section className="cad-bloco">
        <h3>Aluno</h3>
        <div className="cad-aluno">
          <div className="cad-foto">
            <FotoAluno path={ficha.aluno?.foto_path} nome={a.nome} tamanho={110} />
            {editar && (
              <div className="cad-foto-acoes">
                <label className="btn btn-secundario btn-pequeno">
                  <Camera size={14} style={{ verticalAlign: '-2px' }} /> {fotoOcupada ? 'Enviando…' : ficha.aluno?.foto_path ? 'Trocar foto' : 'Enviar foto'}
                  <input type="file" accept="image/*" hidden onChange={trocarFoto} disabled={fotoOcupada} />
                </label>
                {ficha.aluno?.foto_path && <button className="btn btn-secundario btn-pequeno" onClick={tirarFoto} disabled={fotoOcupada}><Trash2 size={14} /></button>}
              </div>
            )}
          </div>
          <div className="cad-grade">
            {campo('Nome completo', a.nome, (v) => setAluno('nome', v), { largo: true })}
            {campo('Nome social', a.nome_social, (v) => setAluno('nome_social', v))}
            {campo('RA', a.ra, (v) => setAluno('ra', v), { curto: true })}
            {campo('CPF', a.cpf, (v) => setAluno('cpf', v), { input: { inputMode: 'numeric', placeholder: 'só números' } })}
            {campo('Nascimento', a.nascimento, (v) => setAluno('nascimento', v), { input: { type: 'date' } })}
            <label className="campo curto"><span>Sexo</span>
              <select value={a.sexo} onChange={(e) => setAluno('sexo', e.target.value)} disabled={!editar}>
                <option value="">—</option><option value="F">Feminino</option><option value="M">Masculino</option><option value="outro">Outro</option>
              </select>
            </label>
          </div>
        </div>
        {ficha.matriculas?.length > 1 && (
          <p className="cinza pequeno" style={{ marginTop: 8 }}>
            Matrículas: {ficha.matriculas.map((m) => `${m.ano} · ${rotuloTurma(m.serie, m.turma, m.turmas_na_serie)} (${SITUACAO[m.situacao] || m.situacao})`).join(' · ')}
          </p>
        )}
      </section>

      {PAPEIS.map(([p, titulo]) => (
        <Responsavel key={p} papel={p} titulo={titulo} r={form.resp[p]} editar={editar}
                     set={(k, v) => setResp(p, k, v)} copiar={(de) => copiarEndereco(de, p)} form={form} />
      ))}

      {editar && (
        <div className="cad-rodape">
          {sujo && <span className="dia-pendentes">Alterações não salvas</span>}
          {sujo && <button className="btn btn-secundario" onClick={() => setForm(inicial)} disabled={salvando}>Desfazer</button>}
          <button className="btn btn-primario" onClick={salvar} disabled={!sujo || salvando}>{salvando ? 'Salvando…' : 'Salvar cadastro'}</button>
        </div>
      )}
    </div>
  );
}

function Responsavel({ papel, titulo, r, editar, set, copiar, form }) {
  const toast = useToast();
  const [buscando, setBuscando] = useState(false);
  const outros = PAPEIS.filter(([q]) => q !== papel && form.resp[q].cep && form.resp[q].logradouro);

  async function buscarCep() {
    const cep = String(r.cep || '').replace(/\D/g, '');
    if (cep.length !== 8) { toast.erro('CEP deve ter 8 números.'); return; }
    setBuscando(true);
    try {
      const resp = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = await resp.json();
      if (d.erro) throw new Error('CEP não encontrado.');
      set('logradouro', d.logradouro || r.logradouro);
      set('bairro', d.bairro || r.bairro);
      set('cidade', d.localidade || r.cidade);
      set('uf', d.uf || r.uf);
    } catch (e) { toast.erro(e.message || 'Não foi possível consultar o CEP.'); }
    setBuscando(false);
  }

  const campo = (rot, k, props = {}) => (
    <label className={`campo ${props.largo ? 'largo' : ''} ${props.curto ? 'curto' : ''}`}>
      <span>{rot}</span>
      <input value={r[k] ?? ''} onChange={(e) => set(k, e.target.value)} disabled={!editar} {...(props.input || {})} />
    </label>
  );
  const check = (rot, k) => (
    <label className="check"><input type="checkbox" checked={!!r[k]} onChange={(e) => set(k, e.target.checked)} disabled={!editar} /> {rot}</label>
  );

  return (
    <section className="cad-bloco">
      <h3>{titulo}</h3>
      <div className="cad-grade">
        {campo('Nome', 'nome', { largo: true })}
        {papel === 'outro' && campo('Parentesco', 'parentesco', { input: { placeholder: 'Avó, tio, tutor legal…' } })}
        {campo('E-mail', 'email', { input: { type: 'email' } })}
        {campo('Telefone 1', 'telefone', { input: { inputMode: 'tel' } })}
        {campo('Telefone 2', 'telefone2', { input: { inputMode: 'tel' } })}
      </div>
      <div className="cad-sub">
        Endereço
        {editar && outros.map(([q, t]) => <button key={q} className="link pequeno" onClick={() => copiar(q)}>copiar do(a) {t.toLowerCase()}</button>)}
      </div>
      <div className="cad-grade">
        <label className="campo curto"><span>CEP</span>
          <span className="cep-linha">
            <input value={r.cep ?? ''} onChange={(e) => set('cep', e.target.value)} onBlur={() => { if (editar && String(r.cep || '').replace(/\D/g, '').length === 8 && !r.logradouro) buscarCep(); }} disabled={!editar} inputMode="numeric" />
            {editar && <button type="button" className="btn btn-secundario btn-pequeno" onClick={buscarCep} disabled={buscando} title="Buscar endereço pelo CEP"><Search size={14} /></button>}
          </span>
        </label>
        {campo('Rua / avenida', 'logradouro', { largo: true })}
        {campo('Número', 'numero', { curto: true })}
        {campo('Complemento', 'complemento')}
        {campo('Bairro', 'bairro')}
        {campo('Cidade', 'cidade')}
        {campo('UF', 'uf', { curto: true, input: { maxLength: 2 } })}
      </div>
      <div className="cad-checks">
        <label className="check destaque"><input type="radio" name="endereco_do_aluno" checked={!!r.endereco_do_aluno}
          onChange={() => set('endereco_do_aluno', true)} disabled={!editar} /> É o endereço do aluno</label>
        {check('Responsável financeiro', 'financeiro')}
        {check('Responsável pedagógico', 'pedagogico')}
      </div>
    </section>
  );
}
