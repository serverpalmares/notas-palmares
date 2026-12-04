import { rotuloTurma } from './sessao';
import {
  abaTabela, cabecalhoAba, estiloCabecalho, nomeAba, COR,
  fmtCpf, fmtCep, fmtData, SEXO, SITUACAO, PAPEL, simNao, enderecoLinha, agoraBR,
} from './exportar';

// ============================================================
// Relatórios: montagem das planilhas (Excel) e das páginas de impressão (PDF)
// grupos = [{ turma: { id, serie, nome, turmas_na_serie }, alunos: [...] }]
// ============================================================

export const rotuloDe = (t) => rotuloTurma(t.serie, t.nome, t.turmas_na_serie);
const papelRotulo = (r) => (r.papel === 'outro' ? `Outro${r.parentesco ? ' (' + r.parentesco + ')' : ''}` : PAPEL[r.papel] || r.papel);
const rodape = (autor) => `Gerado em ${agoraBR()}${autor ? ' por ' + autor : ''} · Notas Palmares`;
const media1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nota = (v) => (v === null || v === undefined ? '' : media1.format(Number(v)));
const mediaDe = (vals) => { const v = vals.filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + Number(b), 0) / v.length : null; };

// ---------------------------------------------------------------- Alunos por turma
const COLS_ALUNOS = [
  { titulo: 'Nº', chave: 'numero', largura: 6, tipo: 'num' },
  { titulo: 'Nome', chave: 'nome', largura: 38 },
  { titulo: 'Nome social', chave: 'nome_social', largura: 22 },
  { titulo: 'RA', chave: 'ra', largura: 12, tipo: 'centro' },
  { titulo: 'CPF', valor: (a) => fmtCpf(a.cpf), largura: 16, tipo: 'centro' },
  { titulo: 'Nascimento', chave: 'nascimento', largura: 12, tipo: 'data' },
  { titulo: 'Sexo', valor: (a) => SEXO[a.sexo] || '', largura: 11, tipo: 'centro' },
  { titulo: 'Situação', valor: (a) => SITUACAO[a.situacao] || a.situacao, largura: 13, tipo: 'centro' },
];
const inativo = (a) => a.situacao !== 'ativo';

export function xlsxAlunos(wb, grupos, { ano, autor }) {
  if (grupos.length > 1) {
    const todas = grupos.flatMap((g) => g.alunos.map((a) => ({ ...a, _turma: rotuloDe(g.turma) })));
    abaTabela(wb, 'Todas as turmas', [{ titulo: 'Turma', chave: '_turma', largura: 18 }, ...COLS_ALUNOS], todas,
      { titulo: `Colégio Palmares · Alunos por turma · ${ano}`, subtitulo: `${todas.length} alunos · ${rodape(autor)}`, congelarColunas: 3, cinza: inativo });
  }
  grupos.forEach((g) => abaTabela(wb, rotuloDe(g.turma), COLS_ALUNOS, g.alunos,
    { titulo: `Colégio Palmares · Alunos · ${rotuloDe(g.turma)} · ${ano}`, subtitulo: `${g.alunos.length} alunos · ${rodape(autor)}`, congelarColunas: 2, cinza: inativo }));
}

export function ImpAlunos({ grupos, ano, autor }) {
  return (
    <div className="rel-doc">
      {grupos.map((g, i) => (
        <section key={g.turma.id} className={`rel-pagina ${i ? 'rel-quebra' : ''}`}>
          <CabRel titulo="Alunos por turma" turma={rotuloDe(g.turma)} ano={ano} extra={`${g.alunos.length} alunos`} />
          <table className="rel-tabela">
            <thead><tr><th className="c">Nº</th><th>Nome</th><th>Nome social</th><th className="c">RA</th><th className="c">CPF</th><th className="c">Nascimento</th><th className="c">Sexo</th><th className="c">Situação</th></tr></thead>
            <tbody>
              {g.alunos.map((a) => (
                <tr key={a.matricula_id} className={inativo(a) ? 'inativo' : ''}>
                  <td className="c">{a.numero}</td><td>{a.nome}</td><td>{a.nome_social}</td><td className="c">{a.ra}</td>
                  <td className="c nw">{fmtCpf(a.cpf)}</td><td className="c">{fmtData(a.nascimento)}</td><td className="c">{SEXO[a.sexo] || ''}</td>
                  <td className="c">{SITUACAO[a.situacao] || a.situacao}</td>
                </tr>
              ))}
              {!g.alunos.length && <tr><td colSpan={8} className="c cinza">Nenhum aluno.</td></tr>}
            </tbody>
          </table>
          <RodRel autor={autor} />
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Responsáveis por turma
function linhasResponsaveis(alunos) {
  const out = [];
  alunos.forEach((a, i) => {
    const resp = a.responsaveis || [];
    if (!resp.length) out.push({ _a: a, _i: i, _vazio: true });
    else resp.forEach((r) => out.push({ ...r, _a: a, _i: i }));
  });
  return out;
}
const COLS_RESP = [
  { titulo: 'Nº', valor: (l) => l._a.numero, largura: 6, tipo: 'num' },
  { titulo: 'Aluno', valor: (l) => l._a.nome, largura: 32 },
  { titulo: 'Responsável', valor: (l) => (l._vazio ? 'Sem cadastro' : papelRotulo(l)), largura: 14 },
  { titulo: 'Nome', chave: 'nome', largura: 30 },
  { titulo: 'Telefone 1', chave: 'telefone', largura: 16, tipo: 'centro' },
  { titulo: 'Telefone 2', chave: 'telefone2', largura: 16, tipo: 'centro' },
  { titulo: 'E-mail', chave: 'email', largura: 28 },
  { titulo: 'CEP', valor: (l) => fmtCep(l.cep), largura: 11, tipo: 'centro' },
  { titulo: 'Endereço', chave: 'logradouro', largura: 30 },
  { titulo: 'Número', chave: 'numero', largura: 8, tipo: 'centro' },
  { titulo: 'Complemento', chave: 'complemento', largura: 16 },
  { titulo: 'Bairro', chave: 'bairro', largura: 18 },
  { titulo: 'Cidade', chave: 'cidade', largura: 18 },
  { titulo: 'UF', chave: 'uf', largura: 5, tipo: 'centro' },
  { titulo: 'Endereço do aluno', valor: (l) => simNao(l.endereco_do_aluno), largura: 10, tipo: 'centro' },
  { titulo: 'Resp. financeiro', valor: (l) => simNao(l.financeiro), largura: 10, tipo: 'centro' },
  { titulo: 'Resp. pedagógico', valor: (l) => simNao(l.pedagogico), largura: 10, tipo: 'centro' },
];

export function xlsxResponsaveis(wb, grupos, { ano, autor }) {
  const opc = (titulo, n) => ({ titulo, subtitulo: `${n} alunos · ${rodape(autor)}`, paisagem: true,
    destacar: (l) => (l._i % 2 ? COR.cinza : null), cinza: (l) => inativo(l._a) });
  if (grupos.length > 1) {
    const todas = [];
    let k = 0;
    grupos.forEach((g) => {
      linhasResponsaveis(g.alunos).forEach((l) => todas.push({ ...l, _i: k + l._i, _turma: rotuloDe(g.turma) }));
      k += g.alunos.length;
    });
    abaTabela(wb, 'Todas as turmas', [{ titulo: 'Turma', chave: '_turma', largura: 18 }, ...COLS_RESP], todas,
      { ...opc(`Colégio Palmares · Responsáveis · ${ano}`, grupos.reduce((s, g) => s + g.alunos.length, 0)), congelarColunas: 3 });
  }
  grupos.forEach((g) => abaTabela(wb, rotuloDe(g.turma), COLS_RESP, linhasResponsaveis(g.alunos),
    { ...opc(`Colégio Palmares · Responsáveis · ${rotuloDe(g.turma)} · ${ano}`, g.alunos.length), congelarColunas: 2 }));
}

export function ImpResponsaveis({ grupos, ano, autor }) {
  return (
    <div className="rel-doc">
      {grupos.map((g, i) => (
        <section key={g.turma.id} className={`rel-pagina ${i ? 'rel-quebra' : ''}`}>
          <CabRel titulo="Responsáveis por turma" turma={rotuloDe(g.turma)} ano={ano} extra={`${g.alunos.length} alunos`} />
          <table className="rel-tabela rel-resp">
            <thead><tr><th className="c">Nº</th><th>Aluno</th><th>Responsável</th><th>Telefones</th><th>E-mail</th><th>Endereço</th><th className="c">Marcações</th></tr></thead>
            {g.alunos.map((a) => {
              const resp = a.responsaveis || [];
              const n = Math.max(resp.length, 1);
              return (
                <tbody key={a.matricula_id} className={`rel-grupo ${inativo(a) ? 'inativo' : ''}`}>
                  {(resp.length ? resp : [null]).map((r, j) => (
                    <tr key={j}>
                      {j === 0 && <td className="c" rowSpan={n}>{a.numero}</td>}
                      {j === 0 && <td rowSpan={n}><b>{a.nome}</b>{inativo(a) && <small> · {SITUACAO[a.situacao]}</small>}</td>}
                      {r ? <>
                        <td><small className="cinza">{papelRotulo(r)}</small><br />{r.nome}</td>
                        <td className="nw">{[r.telefone, r.telefone2].filter(Boolean).map((t) => <div key={t}>{t}</div>)}</td>
                        <td className="quebra">{r.email}</td>
                        <td>{enderecoLinha(r)}</td>
                        <td className="c">{[r.endereco_do_aluno && 'End. do aluno', r.financeiro && 'Financeiro', r.pedagogico && 'Pedagógico'].filter(Boolean).map((t) => <span key={t} className="rel-tag">{t}</span>)}</td>
                      </> : <td colSpan={5} className="cinza">Sem responsáveis cadastrados</td>}
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
          <RodRel autor={autor} />
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Carômetro
const POR_LINHA = 5;
export function xlsxCarometro(wb, grupos, fotos, { ano, autor }) {
  grupos.forEach((g) => {
    const ws = wb.addWorksheet(nomeAba(wb, rotuloDe(g.turma)));
    cabecalhoAba(ws, `Colégio Palmares · Carômetro · ${rotuloDe(g.turma)} · ${ano}`, `${g.alunos.length} alunos · ${rodape(autor)}`, POR_LINHA);
    for (let c = 1; c <= POR_LINHA; c++) ws.getColumn(c).width = 22;
    g.alunos.forEach((a, i) => {
      const lin = 4 + Math.floor(i / POR_LINHA) * 3;   // linha da foto; +1 = nome; +2 = espaço
      const col = 1 + (i % POR_LINHA);
      ws.getRow(lin).height = 118;
      ws.getRow(lin + 1).height = 30;
      ws.getRow(lin + 2).height = 6;
      const f = fotos[a.foto_path];
      const cf = ws.getCell(lin, col);
      cf.border = { top: { style: 'thin', color: { argb: COR.borda } }, left: { style: 'thin', color: { argb: COR.borda } }, right: { style: 'thin', color: { argb: COR.borda } } };
      if (f) {
        const id = wb.addImage({ base64: f.base64, extension: 'jpeg' });
        const alt = 148;
        const larg = Math.round(alt * (f.largura / f.altura));
        // centraliza na célula (coluna de 22 ≈ 159 px)
        const off = Math.max(0, (159 - larg) / 2 / 159);
        ws.addImage(id, { tl: { col: col - 1 + off, row: lin - 1 + 0.04 }, ext: { width: larg, height: alt }, editAs: 'oneCell' });
      } else {
        cf.value = 'sem foto';
        cf.alignment = { horizontal: 'center', vertical: 'middle' };
        cf.font = { color: { argb: 'FF9AA29E' }, italic: true, size: 9 };
      }
      const cn = ws.getCell(lin + 1, col);
      cn.value = `${a.numero ?? ''}${a.numero != null ? ' · ' : ''}${a.nome}${inativo(a) ? ` (${SITUACAO[a.situacao]})` : ''}`;
      cn.alignment = { horizontal: 'center', vertical: 'top', wrapText: true };
      cn.font = { size: 9, bold: true, color: { argb: inativo(a) ? 'FF9AA29E' : 'FF1F2A26' } };
      cn.border = { bottom: { style: 'thin', color: { argb: COR.borda } }, left: { style: 'thin', color: { argb: COR.borda } }, right: { style: 'thin', color: { argb: COR.borda } } };
    });
    ws.pageSetup = { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
  });
}

export function ImpCarometro({ grupos, urls, ano, autor }) {
  return (
    <div className="rel-doc">
      {grupos.map((g, i) => (
        <section key={g.turma.id} className={`rel-pagina ${i ? 'rel-quebra' : ''}`}>
          <CabRel titulo="Carômetro" turma={rotuloDe(g.turma)} ano={ano} extra={`${g.alunos.length} alunos`} />
          <div className="rel-carometro">
            {g.alunos.map((a) => (
              <figure key={a.matricula_id} className={inativo(a) ? 'inativo' : ''}>
                {urls[a.foto_path]
                  ? <img src={urls[a.foto_path]} alt={a.nome} />
                  : <div className="rel-sem-foto">{String(a.nome || '?').split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase()}</div>}
                <figcaption><b>{a.numero}</b> {a.nome}{inativo(a) && <small> ({SITUACAO[a.situacao]})</small>}</figcaption>
              </figure>
            ))}
          </div>
          <RodRel autor={autor} />
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Ficha do aluno
// ficha = { nome, nome_social, ra, cpf, nascimento, sexo, foto_path, turma, numero, situacao, ano, responsaveis[] }
const CAMPOS_ALUNO = (f) => [
  ['Nome completo', f.nome], ['Nome social', f.nome_social], ['RA', f.ra], ['CPF', fmtCpf(f.cpf)],
  ['Nascimento', fmtData(f.nascimento)], ['Sexo', SEXO[f.sexo] || ''],
  ['Turma', f.turma ? `${f.turma} · ${f.ano}` : ''], ['Nº de chamada', f.numero == null ? '' : String(f.numero)], ['Situação', SITUACAO[f.situacao] || f.situacao || ''],
];
const CAMPOS_RESP = (r) => [
  ['Nome', r.nome], ...(r.papel === 'outro' ? [['Parentesco', r.parentesco]] : []), ['E-mail', r.email],
  ['Telefone 1', r.telefone], ['Telefone 2', r.telefone2], ['CEP', fmtCep(r.cep)], ['Endereço', r.logradouro],
  ['Número', r.numero], ['Complemento', r.complemento], ['Bairro', r.bairro], ['Cidade', r.cidade], ['UF', r.uf],
  ['Endereço do aluno', r.endereco_do_aluno ? 'Sim' : 'Não'], ['Responsável financeiro', r.financeiro ? 'Sim' : 'Não'],
  ['Responsável pedagógico', r.pedagogico ? 'Sim' : 'Não'],
];
const ORDEM_PAPEIS = ['pai', 'mae', 'outro'];
const TIT_PAPEL = { pai: 'Pai', mae: 'Mãe', outro: 'Outro responsável' };

export function xlsxFicha(wb, f, foto, { autor }) {
  const ws = wb.addWorksheet(nomeAba(wb, f.nome));
  cabecalhoAba(ws, `Colégio Palmares · Ficha cadastral do aluno`, rodape(autor), 3);
  ws.getColumn(1).width = 26;
  ws.getColumn(2).width = 48;
  ws.getColumn(3).width = 24;
  let lin = 4;
  const secao = (titulo) => {
    const c = ws.getCell(lin, 1);
    c.value = titulo;
    estiloCabecalho(c);
    c.alignment = { horizontal: 'left', vertical: 'middle' };
    ws.mergeCells(lin, 1, lin, 2);
    ws.getRow(lin).height = 20;
    lin++;
  };
  const campo = (rot, val) => {
    const a = ws.getCell(lin, 1); const b = ws.getCell(lin, 2);
    a.value = rot; b.value = val === '' || val === undefined ? null : val;
    a.font = { bold: true, size: 10, color: { argb: 'FF4A5551' } };
    b.font = { size: 10 };
    a.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.cinza } };
    [a, b].forEach((c) => { c.border = { bottom: { style: 'thin', color: { argb: COR.borda } } }; c.alignment = { vertical: 'middle', wrapText: true }; });
    lin++;
  };
  const inicioAluno = lin;
  secao('Aluno');
  CAMPOS_ALUNO(f).forEach(([r, v]) => campo(r, v));
  if (foto) {
    const id = wb.addImage({ base64: foto.base64, extension: 'jpeg' });
    const alt = 170;
    ws.addImage(id, { tl: { col: 2.1, row: inicioAluno - 1 + 0.2 }, ext: { width: Math.round(alt * foto.largura / foto.altura), height: alt }, editAs: 'oneCell' });
  }
  const resp = f.responsaveis || [];
  ORDEM_PAPEIS.forEach((p) => {
    const r = resp.find((x) => x.papel === p);
    lin++;
    secao(TIT_PAPEL[p]);
    if (!r) { campo('—', 'Não cadastrado'); return; }
    CAMPOS_RESP(r).forEach(([rot, v]) => campo(rot, v));
  });
  ws.pageSetup = { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

export function ImpFicha({ ficha: f, urlFoto, autor }) {
  const resp = f.responsaveis || [];
  return (
    <div className="rel-doc rel-ficha">
      <CabRel titulo="Ficha cadastral do aluno" turma={f.turma} ano={f.ano} />
      <div className="rel-ficha-topo">
        {urlFoto ? <img src={urlFoto} alt={f.nome} /> : <div className="rel-sem-foto grande">sem foto</div>}
        <dl className="rel-campos">
          {CAMPOS_ALUNO(f).map(([r, v]) => <div key={r}><dt>{r}</dt><dd>{v || '—'}</dd></div>)}
        </dl>
      </div>
      {ORDEM_PAPEIS.map((p) => {
        const r = resp.find((x) => x.papel === p);
        return (
          <section key={p} className="rel-ficha-sec">
            <h3>{TIT_PAPEL[p]}</h3>
            {r
              ? <dl className="rel-campos duas">{CAMPOS_RESP(r).map(([rot, v]) => <div key={rot}><dt>{rot}</dt><dd>{v || '—'}</dd></div>)}</dl>
              : <p className="cinza">Não cadastrado.</p>}
          </section>
        );
      })}
      <RodRel autor={autor} />
    </div>
  );
}

// Ficha a partir de aluno_ficha (página do aluno) ou de relatorio_alunos (relatórios)
export function fichaDeAlunoFicha(fd, turmaRotulo, numero, situacao, ano) {
  const a = fd.aluno || {};
  return { nome: a.nome, nome_social: a.nome_social, ra: a.ra, cpf: a.cpf, nascimento: a.nascimento, sexo: a.sexo,
    foto_path: a.foto_path, turma: turmaRotulo, numero, situacao, ano, responsaveis: fd.responsaveis || [] };
}
export function fichaDeRelatorio(a, turma, ano) {
  return { ...a, turma: rotuloDe(turma), ano };
}

// ---------------------------------------------------------------- Notas (mapa / boletim da turma)
// periodo: '1'..'4' | 'anual' | 'todos'; mapa = resposta de mapa_turma / mapa_turma_todos
export function xlsxMapa(wb, mapa, periodo, { ano, rotuloPeriodo, autor, incluirInativos = true }) {
  const { materias = [], valores = [], turma } = mapa;
  const alunos = (mapa.alunos || []).filter((a) => incluirInativos || a.situacao === 'ativo');
  const titTurma = rotuloDe(turma);
  const val = {};
  const todos = periodo === 'todos';
  valores.forEach(([d, mat, ...v]) => { (val[mat] ||= {})[d] = todos ? v : v[0]; });
  const ws = wb.addWorksheet(nomeAba(wb, titTurma), { views: [{ state: 'frozen', xSplit: 2, ySplit: todos ? 4 : 3 }] });
  const ncols = 2 + (todos ? (materias.length + 1) * 5 : materias.length + 2);
  cabecalhoAba(ws, `Colégio Palmares · Boletim da turma · ${titTurma} · ${rotuloPeriodo} · ${ano}`, rodape(autor), ncols);
  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 36;
  const celNota = (cell, v, extra = {}) => {
    cell.value = v === null || v === undefined ? null : Number(v);
    cell.numFmt = '0.0';
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = { top: { style: 'thin', color: { argb: COR.borda } }, left: { style: 'thin', color: { argb: COR.borda } }, bottom: { style: 'thin', color: { argb: COR.borda } }, right: { style: 'thin', color: { argb: COR.borda } } };
    cell.font = { size: 10, ...(cell.value !== null && cell.value < 50 ? { color: { argb: COR.abaixo }, bold: true } : {}), ...extra.font };
    if (extra.fundo) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: extra.fundo } };
  };
  const celTexto = (cell, v, cinza) => {
    cell.value = v;
    cell.font = { size: 10, ...(cinza ? { color: { argb: 'FF9AA29E' } } : {}) };
    cell.border = { top: { style: 'thin', color: { argb: COR.borda } }, left: { style: 'thin', color: { argb: COR.borda } }, bottom: { style: 'thin', color: { argb: COR.borda } }, right: { style: 'thin', color: { argb: COR.borda } } };
    cell.alignment = { vertical: 'middle', horizontal: typeof v === 'number' ? 'center' : 'left' };
  };

  if (!todos) {
    const cab = ws.getRow(3);
    const tits = ['Nº', 'Aluno', ...materias.map((m) => m.materia), 'Média geral', 'Abaixo de 50'];
    tits.forEach((t, i) => {
      const c = cab.getCell(i + 1);
      c.value = t;
      estiloCabecalho(c);
      if (i >= 2) { c.alignment = { textRotation: 90, horizontal: 'center', vertical: 'bottom', wrapText: true }; ws.getColumn(i + 1).width = 7; }
      if (i >= 2 + materias.length) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF004D93' } };
    });
    cab.height = 120;
    alunos.forEach((a, li) => {
      const row = ws.getRow(4 + li);
      const linha = val[a.matricula_id] || {};
      const cinza = a.situacao !== 'ativo';
      celTexto(row.getCell(1), a.numero ?? null, cinza);
      celTexto(row.getCell(2), a.nome + (cinza ? ` (${SITUACAO[a.situacao] || a.situacao})` : ''), cinza);
      materias.forEach((m, i) => celNota(row.getCell(3 + i), linha[m.diario_id]));
      const vals = materias.map((m) => linha[m.diario_id]);
      celNota(row.getCell(3 + materias.length), mediaDe(vals), { fundo: 'FFF3F8F6', font: { bold: true } });
      const abaixo = vals.filter((v) => v !== null && v !== undefined && Number(v) < 50).length;
      celTexto(row.getCell(4 + materias.length), cinza ? null : abaixo || null);
      row.getCell(4 + materias.length).alignment = { horizontal: 'center' };
      if (abaixo && !cinza) row.getCell(4 + materias.length).font = { size: 10, bold: true, color: { argb: COR.abaixo } };
    });
  } else {
    const r3 = ws.getRow(3);
    const r4 = ws.getRow(4);
    ['Nº', 'Aluno'].forEach((t, i) => { const c = r3.getCell(i + 1); c.value = t; estiloCabecalho(c); estiloCabecalho(r4.getCell(i + 1)); ws.mergeCells(3, i + 1, 4, i + 1); });
    const grupos = [...materias.map((m) => m.materia), 'Média geral'];
    grupos.forEach((t, gi) => {
      const col = 3 + gi * 5;
      const c = r3.getCell(col);
      c.value = t;
      estiloCabecalho(c);
      if (gi === materias.length) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF004D93' } };
      ws.mergeCells(3, col, 3, col + 4);
      ['1º', '2º', '3º', '4º', 'Anual'].forEach((p, pi) => {
        const s = r4.getCell(col + pi);
        s.value = p;
        estiloCabecalho(s);
        s.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pi === 4 ? 'FF00845A' : 'FF2E7D6B' } };
        ws.getColumn(col + pi).width = pi === 4 ? 7 : 5.5;
      });
    });
    r3.height = 30;
    alunos.forEach((a, li) => {
      const row = ws.getRow(5 + li);
      const linha = val[a.matricula_id] || {};
      const cinza = a.situacao !== 'ativo';
      celTexto(row.getCell(1), a.numero ?? null, cinza);
      celTexto(row.getCell(2), a.nome + (cinza ? ` (${SITUACAO[a.situacao] || a.situacao})` : ''), cinza);
      materias.forEach((m, gi) => [0, 1, 2, 3, 4].forEach((pi) => celNota(row.getCell(3 + gi * 5 + pi), linha[m.diario_id]?.[pi], pi === 4 ? { fundo: 'FFF3F8F6', font: { bold: true } } : {})));
      const gcol = 3 + materias.length * 5;
      [0, 1, 2, 3, 4].forEach((pi) => celNota(row.getCell(gcol + pi), mediaDe(materias.map((m) => linha[m.diario_id]?.[pi])), { fundo: 'FFEAF1FB', font: { bold: true } }));
    });
  }
  ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
  return ws;
}

// ---------------------------------------------------------------- Boletim do aluno (Excel)
export function xlsxBoletimAluno(wb, dados, { autor }) {
  const a = dados.aluno;
  const materias = dados.materias || [];
  const turma = rotuloTurma(a.serie, a.turma, a.turmas_na_serie);
  const bim = (m, b) => (m.bimestres || []).find((x) => x.bimestre === b) || {};
  const faltas = (m) => (m.bimestres || []).reduce((s, x) => s + (Number(x.faltas) || 0), 0);
  const linhas = materias.map((m) => ({ materia: m.materia, area: m.area, b1: bim(m, 1).final, b2: bim(m, 2).final, b3: bim(m, 3).final, b4: bim(m, 4).final, anual: m.anual, r1: bim(m, 1).recuperacao, r2: bim(m, 2).recuperacao, r3: bim(m, 3).recuperacao, r4: bim(m, 4).recuperacao, recf: m.rec_final, consf: m.conselho_final, resultado: m.resultado_final, faltas: faltas(m) || null }));
  linhas.push({ materia: 'Média geral', area: '(média das matérias)', b1: mediaDe(linhas.map((l) => l.b1)), b2: mediaDe(linhas.map((l) => l.b2)), b3: mediaDe(linhas.map((l) => l.b3)), b4: mediaDe(linhas.map((l) => l.b4)), anual: mediaDe(linhas.map((l) => l.anual)), resultado: mediaDe(linhas.map((l) => l.resultado)), faltas: linhas.reduce((s, l) => s + (l.faltas || 0), 0) || null, _geral: true });
  const ws = abaTabela(wb, 'Boletim', [
    { titulo: 'Matéria', chave: 'materia', largura: 36, negrito: true },
    { titulo: 'Área', chave: 'area', largura: 22 },
    { titulo: '1º bim', chave: 'b1', largura: 9, tipo: 'nota' },
    { titulo: '2º bim', chave: 'b2', largura: 9, tipo: 'nota' },
    { titulo: '3º bim', chave: 'b3', largura: 9, tipo: 'nota' },
    { titulo: '4º bim', chave: 'b4', largura: 9, tipo: 'nota' },
    { titulo: 'Média anual', chave: 'anual', largura: 11, tipo: 'nota' },
    { titulo: 'Rec. final', chave: 'recf', largura: 10, tipo: 'nota' },
    { titulo: 'Conselho final', chave: 'consf', largura: 10, tipo: 'nota' },
    { titulo: 'Resultado final', chave: 'resultado', largura: 11, tipo: 'nota', fundo: 'FFF3F8F6' },
    ...[1, 2, 3, 4].map((b) => ({ titulo: `Rec. ${b}º bim`, chave: `r${b}`, largura: 9, tipo: 'nota' })),
    { titulo: 'Faltas', chave: 'faltas', largura: 8, tipo: 'num' },
  ], linhas, { titulo: `Colégio Palmares · Boletim ${a.ano} · ${a.nome}`, subtitulo: `${turma} · Nº ${a.numero ?? '—'}${a.situacao !== 'ativo' ? ' · ' + (SITUACAO[a.situacao] || a.situacao) : ''} · ${rodape(autor)}`, destacar: (l) => (l._geral ? 'FFE6FFBF' : null) });
  ws.autoFilter = undefined;

  // Composição: uma linha por matéria × bimestre
  const comp = [];
  materias.forEach((m) => [1, 2, 3, 4].forEach((b) => {
    const x = bim(m, b);
    if ([x.prova, x.continuas, x.recuperacao, x.conselho, x.acrescimo, x.bonus, x.final].every((v) => v === null || v === undefined) && !x.aulas) return;
    const comConselho = x.conselho !== null && x.conselho !== undefined;
    comp.push({ materia: m.materia, bimestre: `${b}º`, prova: Number(m.peso_bimestral) === 0 ? null : x.prova, continuas: x.continuas, recuperacao: x.recuperacao,
      calculada: x.calculada, conselho: x.conselho, acrescimo: x.acrescimo, bonus: x.bonus, final: x.final,
      faltas: x.aulas ? `${x.faltas ?? 0} de ${x.aulas}` : '',
      obs: comConselho && (x.acrescimo != null || x.bonus != null) ? 'Com conselho: arredondamento/bônus não aplicados' : (x.origem === 'recuperacao' ? 'Recuperação aplicada' : '') });
  }));
  abaTabela(wb, 'Composição', [
    { titulo: 'Matéria', chave: 'materia', largura: 24, negrito: true },
    { titulo: 'Bimestre', chave: 'bimestre', largura: 9, tipo: 'centro' },
    { titulo: 'Prova bimestral', chave: 'prova', largura: 10, tipo: 'nota' },
    { titulo: 'Contínuas', chave: 'continuas', largura: 10, tipo: 'nota' },
    { titulo: 'Recuperação', chave: 'recuperacao', largura: 11, tipo: 'nota' },
    { titulo: 'Média calculada', chave: 'calculada', largura: 10, tipo: 'nota' },
    { titulo: 'Conselho', chave: 'conselho', largura: 10, tipo: 'nota' },
    { titulo: 'Arredond.', valor: (l) => (l.acrescimo == null ? null : Number(l.acrescimo)), largura: 10, tipo: 'num' },
    { titulo: 'Bônus', valor: (l) => (l.bonus == null ? null : Number(l.bonus)), largura: 9, tipo: 'num' },
    { titulo: 'Média final', chave: 'final', largura: 10, tipo: 'nota', fundo: 'FFF3F8F6' },
    { titulo: 'Faltas', chave: 'faltas', largura: 11, tipo: 'centro' },
    { titulo: 'Observação', chave: 'obs', largura: 40 },
  ], comp, { titulo: `Composição das médias · ${a.nome} · ${a.ano}`, subtitulo: rodape(autor), paisagem: true, congelarColunas: 2 });
}

// ---------------------------------------------------------------- partes comuns da impressão
export function CabRel({ titulo, turma, ano, extra }) {
  return (
    <header className="rel-cab">
      <div className="rel-escola">Colégio Palmares</div>
      <h2>{titulo}{turma ? <> · {turma}</> : null}{ano ? <> · {ano}</> : null}</h2>
      {extra && <div className="rel-extra">{extra}</div>}
    </header>
  );
}
export function RodRel({ autor }) {
  return <footer className="rel-rod">{rodape(autor)}</footer>;
}
export { nota as notaFmt };
