import { useState } from 'react';
import { rpc, tabela, gravar, supabase } from '../lib/supabase';
import { useDados, useToast, Modal, Carregando, Erro } from '../ui';

// ============================================================
// Secretaria — CRUD: Disciplinas, Séries/Turmas, Professores, Atribuições
// ============================================================

const ABAS = ['Disciplinas', 'Séries', 'Turmas', 'Professores', 'Atribuições'];

export default function Secretaria() {
  const [aba, setAba] = useState(0);
  const Comp = [Disciplinas, Series, Turmas, Professores, AtribuicoesSec][aba];

  return (
    <div>
      <h2 style={{ marginBottom: '1rem' }}>Secretaria</h2>
      <div className="abas">
        {ABAS.map((nome, i) => (
          <button key={i} className={aba === i ? 'ativo' : ''} onClick={() => setAba(i)}>{nome}</button>
        ))}
      </div>
      <div style={{ marginTop: '1rem' }}>
        <Comp />
      </div>
    </div>
  );
}

// ============================================================
// Disciplinas
// ============================================================

function Disciplinas() {
  const toast = useToast();
  const { dados: areas } = useDados(() => tabela('areas', (q) => q.order('ordem')), []);
  const { dados, carregando, erro, recarregar } = useDados(
    () => tabela('materias', (q) => q.select('id, nome, area_id, ordem, ativa, areas(nome)').order('nome')),
    []
  );
  const [modal, setModal] = useState(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(form) {
    setSalvando(true);
    try {
      const payload = { nome: form.nome, area_id: form.area_id ? Number(form.area_id) : null, ordem: Number(form.ordem) || 0, ativa: form.ativa !== false };
      if (form.id) {
        await gravar('materias', (q) => q.update(payload).eq('id', form.id));
      } else {
        await gravar('materias', (q) => q.insert(payload));
      }
      toast.ok(form.id ? 'Disciplina atualizada.' : 'Disciplina criada.');
      setModal(null);
      recarregar();
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <Carregando />;
  if (erro) return <Erro msg={erro} />;

  return (
    <>
      <button className="btn btn-primario" style={{ marginBottom: '1rem' }} onClick={() => setModal({ nome: '', area_id: areas?.[0]?.id || '', ordem: 0, ativa: true })}>
        + Nova disciplina
      </button>
      <table className="tabela">
        <thead>
          <tr><th>Nome</th><th>Área</th><th>Ordem</th><th>Ativa</th><th></th></tr>
        </thead>
        <tbody>
          {(dados || []).map((d) => (
            <tr key={d.id}>
              <td>{d.nome}</td>
              <td>{d.areas?.nome || '—'}</td>
              <td>{d.ordem}</td>
              <td>{d.ativa ? '✓' : '✗'}</td>
              <td><button className="btn btn-secundario btn-sm" onClick={() => setModal({ ...d, area_id: d.area_id || '' })}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {modal && (
        <ModalSimples
          titulo={modal.id ? 'Editar disciplina' : 'Nova disciplina'}
          campos={[
            { nome: 'nome', label: 'Nome', tipo: 'text' },
            { nome: 'area_id', label: 'Área', tipo: 'select', opcoes: (areas || []).map((a) => ({ value: a.id, label: a.nome })) },
            { nome: 'ordem', label: 'Ordem', tipo: 'number' },
          ]}
          form={modal}
          salvando={salvando}
          onSave={salvar}
          fechar={() => setModal(null)}
        />
      )}
    </>
  );
}

// ============================================================
// Séries
// ============================================================

function Series() {
  const toast = useToast();
  const { dados, carregando, recarregar } = useDados(
    () => tabela('series', (q) => q.order('ordem')),
    []
  );
  const [modal, setModal] = useState(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(form) {
    setSalvando(true);
    try {
      const payload = { nome: form.nome, ordem: Number(form.ordem) || 0 };
      if (form.id) {
        await gravar('series', (q) => q.update(payload).eq('id', form.id));
      } else {
        await gravar('series', (q) => q.insert(payload));
      }
      toast.ok(form.id ? 'Série atualizada.' : 'Série criada.');
      setModal(null);
      recarregar();
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <Carregando />;

  return (
    <>
      <button className="btn btn-primario" style={{ marginBottom: '1rem' }} onClick={() => setModal({ nome: '', ordem: 0 })}>
        + Nova série
      </button>
      <table className="tabela">
        <thead>
          <tr><th>Nome</th><th>Ordem</th><th></th></tr>
        </thead>
        <tbody>
          {(dados || []).map((s) => (
            <tr key={s.id}>
              <td>{s.nome}</td>
              <td>{s.ordem}</td>
              <td><button className="btn btn-secundario btn-sm" onClick={() => setModal(s)}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {modal && (
        <ModalSimples
          titulo={modal.id ? 'Editar série' : 'Nova série'}
          campos={[
            { nome: 'nome', label: 'Nome', tipo: 'text' },
            { nome: 'ordem', label: 'Ordem', tipo: 'number' },
          ]}
          form={modal}
          salvando={salvando}
          onSave={salvar}
          fechar={() => setModal(null)}
        />
      )}
    </>
  );
}

// ============================================================
// Turmas
// ============================================================

function Turmas() {
  const toast = useToast();
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(anoAtual);

  const { dados: seriesList } = useDados(() => tabela('series', (q) => q.order('ordem')), []);
  const { dados, carregando, recarregar } = useDados(
    () => tabela('turmas', (q) => q.select('id, nome, serie_id, ano_letivo, series(nome)').eq('ano_letivo', ano).order('nome')),
    [ano]
  );
  const [modal, setModal] = useState(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(form) {
    setSalvando(true);
    try {
      const payload = { nome: form.nome, serie_id: Number(form.serie_id), ano_letivo: ano };
      if (form.id) {
        await gravar('turmas', (q) => q.update(payload).eq('id', form.id));
      } else {
        await gravar('turmas', (q) => q.insert(payload));
      }
      toast.ok(form.id ? 'Turma atualizada.' : 'Turma criada.');
      setModal(null);
      recarregar();
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <Carregando />;

  return (
    <>
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem', alignItems: 'center' }}>
        <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>
          {[anoAtual, anoAtual - 1].map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <button className="btn btn-primario" onClick={() => setModal({ nome: '', serie_id: seriesList?.[0]?.id || '' })}>
          + Nova turma
        </button>
      </div>
      <table className="tabela">
        <thead>
          <tr><th>Nome</th><th>Série</th><th></th></tr>
        </thead>
        <tbody>
          {(dados || []).map((t) => (
            <tr key={t.id}>
              <td>{t.nome}</td>
              <td>{t.series?.nome || '—'}</td>
              <td><button className="btn btn-secundario btn-sm" onClick={() => setModal({ ...t, serie_id: t.serie_id })}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {modal && (
        <ModalSimples
          titulo={modal.id ? 'Editar turma' : 'Nova turma'}
          campos={[
            { nome: 'nome', label: 'Nome (ex: A, B)', tipo: 'text' },
            { nome: 'serie_id', label: 'Série', tipo: 'select', opcoes: (seriesList || []).map((s) => ({ value: s.id, label: s.nome })) },
          ]}
          form={modal}
          salvando={salvando}
          onSave={salvar}
          fechar={() => setModal(null)}
        />
      )}
    </>
  );
}

// ============================================================
// Professores — lista professores (perfil = professor)
// ============================================================

function Professores() {
  const toast = useToast();
  const { dados, carregando, recarregar } = useDados(
    () => tabela('usuarios', (q) => q.in('perfil', ['professor', 'coordenador_serie', 'coordenador_area']).order('nome')),
    []
  );
  const [modal, setModal] = useState(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(form) {
    setSalvando(true);
    try {
      if (form.id) {
        await rpc('atualizar_usuario', { p_id: form.id, p_nome: form.nome, p_email: form.email, p_perfil: form.perfil, p_ativo: form.ativo });
      } else {
        await rpc('criar_usuario', { p_nome: form.nome, p_email: form.email, p_perfil: form.perfil });
      }
      toast.ok(form.id ? 'Professor atualizado.' : 'Professor cadastrado.');
      setModal(null);
      recarregar();
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <Carregando />;

  return (
    <>
      <button className="btn btn-primario" style={{ marginBottom: '1rem' }} onClick={() => setModal({ nome: '', email: '', perfil: 'professor', ativo: true })}>
        + Novo professor
      </button>
      <table className="tabela">
        <thead>
          <tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Ativo</th><th></th></tr>
        </thead>
        <tbody>
          {(dados || []).map((p) => (
            <tr key={p.id}>
              <td>{p.nome}</td>
              <td style={{ fontSize: '0.8rem' }}>{p.email}</td>
              <td><span className="chip">{p.perfil}</span></td>
              <td>{p.ativo ? '✓' : '✗'}</td>
              <td><button className="btn btn-secundario btn-sm" onClick={() => setModal(p)}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {modal && (
        <ModalSimples
          titulo={modal.id ? 'Editar professor' : 'Novo professor'}
          campos={[
            { nome: 'nome', label: 'Nome', tipo: 'text' },
            { nome: 'email', label: 'E-mail', tipo: 'email' },
            { nome: 'perfil', label: 'Perfil', tipo: 'select', opcoes: [
              { value: 'professor', label: 'Professor' },
              { value: 'coordenador_serie', label: 'Coordenador de Série' },
              { value: 'coordenador_area', label: 'Coordenador de Área' },
            ]},
          ]}
          form={modal}
          salvando={salvando}
          onSave={salvar}
          fechar={() => setModal(null)}
        />
      )}
    </>
  );
}

// ============================================================
// Atribuições (Secretaria) — vincular professor × disciplina × turma
// ============================================================

function AtribuicoesSec() {
  const toast = useToast();
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(anoAtual);

  const { dados: materias } = useDados(() => tabela('materias', (q) => q.eq('ativa', true).order('nome')), []);
  const { dados: turmas } = useDados(
    () => tabela('turmas', (q) => q.select('id, nome, serie_id, series(nome, ordem)').eq('ano_letivo', ano).order('nome')),
    [ano]
  );
  const { dados: professores } = useDados(
    () => tabela('usuarios', (q) => q.in('perfil', ['professor', 'coordenador_serie', 'coordenador_area']).eq('ativo', true).order('nome')),
    []
  );

  const { dados: diarios, carregando, erro, recarregar } = useDados(
    () => tabela('diarios', (q) =>
      q.select('id, turma_id, materia_id, ano_letivo, peso_bimestral, peso_continuas, turmas(nome, serie_id, series(nome, ordem)), materias(nome), atribuicoes(id, usuario_id, usuarios(nome))')
       .eq('ano_letivo', ano)
       .order('id')
    ),
    [ano]
  );

  const [modal, setModal] = useState(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(form) {
    setSalvando(true);
    try {
      if (form.id) {
        // Atualizar diário existente (pesos)
        await gravar('diarios', (q) => q.update({
          peso_bimestral: form.peso_bimestral != null ? Number(form.peso_bimestral) : 0.4,
          peso_continuas: form.peso_continuas != null ? Number(form.peso_continuas) : 0.6,
        }).eq('id', form.id));

        // Gerenciar atribuição do professor
        const atribId = form.atribuicao_id;
        if (form.professor_id && atribId) {
          await gravar('atribuicoes', (q) => q.update({ usuario_id: form.professor_id }).eq('id', atribId));
        } else if (form.professor_id && !atribId) {
          await gravar('atribuicoes', (q) => q.insert({ usuario_id: form.professor_id, diario_id: form.id }));
        } else if (!form.professor_id && atribId) {
          await gravar('atribuicoes', (q) => q.delete().eq('id', atribId));
        }
      } else {
        // Criar novo diário
        const diario = await gravar('diarios', (q) => q.insert({
          turma_id: Number(form.turma_id),
          materia_id: Number(form.materia_id),
          ano_letivo: ano,
          peso_bimestral: form.peso_bimestral != null ? Number(form.peso_bimestral) : 0.4,
          peso_continuas: form.peso_continuas != null ? Number(form.peso_continuas) : 0.6,
        }).select('id').single());

        if (form.professor_id && diario?.id) {
          await gravar('atribuicoes', (q) => q.insert({ usuario_id: form.professor_id, diario_id: diario.id }));
        }
      }
      toast.ok(form.id ? 'Atribuição atualizada.' : 'Atribuição criada.');
      setModal(null);
      recarregar();
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <Carregando />;
  if (erro) return <Erro msg={erro} />;

  const turmasOrdenadas = (turmas || []).sort((a, b) => {
    const oa = a.series?.ordem ?? 999;
    const ob = b.series?.ordem ?? 999;
    return oa - ob || a.nome.localeCompare(b.nome);
  });

  const items = (diarios || []).sort((a, b) => {
    const oa = a.turmas?.series?.ordem ?? 999;
    const ob = b.turmas?.series?.ordem ?? 999;
    return oa - ob || (a.turmas?.nome || '').localeCompare(b.turmas?.nome || '') || (a.materias?.nome || '').localeCompare(b.materias?.nome || '');
  });

  return (
    <>
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>
          {[anoAtual, anoAtual - 1].map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <button className="btn btn-primario" onClick={() => setModal({
          materia_id: materias?.[0]?.id || '',
          turma_id: turmasOrdenadas?.[0]?.id || '',
          professor_id: '',
          peso_bimestral: 0.4,
          peso_continuas: 0.6,
        })}>
          + Nova atribuição
        </button>
        <small style={{ color: 'var(--texto-claro)' }}>{items.length} diário(s)</small>
      </div>

      <table className="tabela">
        <thead>
          <tr>
            <th>Disciplina</th>
            <th>Série</th>
            <th>Turma</th>
            <th>Professor</th>
            <th>Peso B.</th>
            <th>Peso C.</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {items.map((g) => (
            <tr key={g.id}>
              <td>{g.materias?.nome}</td>
              <td>{g.turmas?.series?.nome}</td>
              <td>{g.turmas?.nome}</td>
              <td>{g.atribuicoes?.[0]?.usuarios?.nome || '— não atribuído —'}</td>
              <td>{g.peso_bimestral != null ? `${Math.round(g.peso_bimestral * 100)}%` : '—'}</td>
              <td>{g.peso_continuas != null ? `${Math.round(g.peso_continuas * 100)}%` : '—'}</td>
              <td>
                <button className="btn btn-secundario btn-sm" onClick={() => setModal({
                  id: g.id,
                  materia_id: g.materia_id,
                  turma_id: g.turma_id,
                  professor_id: g.atribuicoes?.[0]?.usuario_id || '',
                  atribuicao_id: g.atribuicoes?.[0]?.id || null,
                  peso_bimestral: g.peso_bimestral,
                  peso_continuas: g.peso_continuas,
                })}>
                  Editar
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {modal && (
        <ModalAtribuicao
          form={modal}
          materias={materias || []}
          turmas={turmasOrdenadas}
          professores={professores || []}
          salvando={salvando}
          onSave={salvar}
          fechar={() => setModal(null)}
        />
      )}
    </>
  );
}

function ModalAtribuicao({ form: init, materias, turmas, professores, salvando, onSave, fechar }) {
  const [form, setForm] = useState(init);
  const isEdit = !!form.id;
  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  return (
    <Modal aberto titulo={isEdit ? 'Editar atribuição' : 'Nova atribuição'} fechar={fechar}>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Disciplina</label>
        <select value={form.materia_id} onChange={(e) => set('materia_id', e.target.value)} disabled={isEdit}>
          {materias.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
        </select>
      </div>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Turma</label>
        <select value={form.turma_id} onChange={(e) => set('turma_id', e.target.value)} disabled={isEdit}>
          {turmas.map((t) => <option key={t.id} value={t.id}>{t.series?.nome} — {t.nome}</option>)}
        </select>
      </div>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Professor</label>
        <select value={form.professor_id} onChange={(e) => set('professor_id', e.target.value)}>
          <option value="">— Não atribuído —</option>
          {professores.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
      </div>
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '0.75rem' }}>
        <div className="form-grupo" style={{ flex: 1 }}>
          <label>Peso bimestral (%)</label>
          <input type="number" min="0" max="100" value={Math.round((form.peso_bimestral || 0) * 100)}
            onChange={(e) => set('peso_bimestral', Number(e.target.value) / 100)} />
        </div>
        <div className="form-grupo" style={{ flex: 1 }}>
          <label>Peso contínuas (%)</label>
          <input type="number" min="0" max="100" value={Math.round((form.peso_continuas || 0) * 100)}
            onChange={(e) => set('peso_continuas', Number(e.target.value) / 100)} />
        </div>
      </div>
      <div className="modal-rodape">
        <button className="btn btn-secundario" onClick={fechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={() => onSave(form)} disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar'}
        </button>
      </div>
    </Modal>
  );
}

// ============================================================
// Modal genérico reutilizável
// ============================================================

function ModalSimples({ titulo, campos, form: init, salvando, onSave, fechar }) {
  const [form, setForm] = useState(init);
  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  return (
    <Modal aberto titulo={titulo} fechar={fechar}>
      {campos.map((c) => (
        <div key={c.nome} className="form-grupo" style={{ marginBottom: '0.75rem' }}>
          <label>{c.label}</label>
          {c.tipo === 'select' ? (
            <select value={form[c.nome] || ''} onChange={(e) => set(c.nome, e.target.value)}>
              {(c.opcoes || []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : (
            <input type={c.tipo || 'text'} value={form[c.nome] || ''} onChange={(e) => set(c.nome, c.tipo === 'number' ? Number(e.target.value) : e.target.value)} />
          )}
        </div>
      ))}
      <div className="modal-rodape">
        <button className="btn btn-secundario" onClick={fechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={() => onSave(form)} disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar'}
        </button>
      </div>
    </Modal>
  );
}
