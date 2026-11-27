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
  const { dados, carregando, recarregar } = useDados(
    () => tabela('disciplinas', (q) => q.order('nome')),
    []
  );
  const [modal, setModal] = useState(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(form) {
    setSalvando(true);
    try {
      if (form.id) {
        await gravar('disciplinas', (q) => q.update({ nome: form.nome, area: form.area }).eq('id', form.id));
      } else {
        await gravar('disciplinas', (q) => q.insert({ nome: form.nome, area: form.area }));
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

  return (
    <>
      <button className="btn btn-primario" style={{ marginBottom: '1rem' }} onClick={() => setModal({ nome: '', area: '' })}>
        + Nova disciplina
      </button>
      <table className="tabela">
        <thead>
          <tr><th>Nome</th><th>Área</th><th></th></tr>
        </thead>
        <tbody>
          {(dados || []).map((d) => (
            <tr key={d.id}>
              <td>{d.nome}</td>
              <td>{d.area || '—'}</td>
              <td><button className="btn btn-secundario btn-sm" onClick={() => setModal(d)}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {modal && (
        <ModalSimples
          titulo={modal.id ? 'Editar disciplina' : 'Nova disciplina'}
          campos={[
            { nome: 'nome', label: 'Nome', tipo: 'text' },
            { nome: 'area', label: 'Área', tipo: 'text' },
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

  const { dados: disciplinas } = useDados(() => tabela('disciplinas', (q) => q.order('nome')), []);
  const { dados: turmas } = useDados(
    () => tabela('turmas', (q) => q.select('id, nome, serie_id, series(nome, ordem)').eq('ano_letivo', ano).order('nome')),
    [ano]
  );
  const { dados: professores } = useDados(
    () => tabela('usuarios', (q) => q.in('perfil', ['professor', 'coordenador_serie', 'coordenador_area']).eq('ativo', true).order('nome')),
    []
  );

  const { dados: grade, carregando, recarregar } = useDados(
    () => tabela('grade_curricular', (q) =>
      q.select('id, disciplina_id, serie_id, turma_id, professor_id, peso_bimestral, peso_continuas, disciplinas(nome), series(nome), turmas(nome), usuarios(nome)')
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
      const payload = {
        disciplina_id: Number(form.disciplina_id),
        serie_id: Number(form.serie_id),
        turma_id: Number(form.turma_id),
        professor_id: form.professor_id || null,
        ano_letivo: ano,
        peso_bimestral: form.peso_bimestral != null ? Number(form.peso_bimestral) : 0.4,
        peso_continuas: form.peso_continuas != null ? Number(form.peso_continuas) : 0.6,
      };
      if (form.id) {
        await gravar('grade_curricular', (q) => q.update(payload).eq('id', form.id));
      } else {
        await gravar('grade_curricular', (q) => q.insert(payload));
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

  const turmasOrdenadas = (turmas || []).sort((a, b) => {
    const oa = a.series?.ordem ?? 999;
    const ob = b.series?.ordem ?? 999;
    return oa - ob || a.nome.localeCompare(b.nome);
  });

  return (
    <>
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>
          {[anoAtual, anoAtual - 1].map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <button className="btn btn-primario" onClick={() => setModal({
          disciplina_id: disciplinas?.[0]?.id || '',
          serie_id: turmasOrdenadas?.[0]?.serie_id || '',
          turma_id: turmasOrdenadas?.[0]?.id || '',
          professor_id: '',
          peso_bimestral: 0.4,
          peso_continuas: 0.6,
        })}>
          + Nova atribuição
        </button>
        <small style={{ color: 'var(--texto-claro)' }}>{(grade || []).length} atribuição(ões)</small>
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
          {(grade || []).map((g) => (
            <tr key={g.id}>
              <td>{g.disciplinas?.nome}</td>
              <td>{g.series?.nome}</td>
              <td>{g.turmas?.nome}</td>
              <td>{g.usuarios?.nome || '— não atribuído —'}</td>
              <td>{g.peso_bimestral != null ? `${Math.round(g.peso_bimestral * 100)}%` : '—'}</td>
              <td>{g.peso_continuas != null ? `${Math.round(g.peso_continuas * 100)}%` : '—'}</td>
              <td>
                <button className="btn btn-secundario btn-sm" onClick={() => setModal({
                  id: g.id,
                  disciplina_id: g.disciplina_id,
                  serie_id: g.serie_id,
                  turma_id: g.turma_id,
                  professor_id: g.professor_id || '',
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
          disciplinas={disciplinas || []}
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

function ModalAtribuicao({ form: init, disciplinas, turmas, professores, salvando, onSave, fechar }) {
  const [form, setForm] = useState(init);
  const isEdit = !!form.id;
  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  return (
    <Modal aberto titulo={isEdit ? 'Editar atribuição' : 'Nova atribuição'} fechar={fechar}>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Disciplina</label>
        <select value={form.disciplina_id} onChange={(e) => set('disciplina_id', e.target.value)}>
          {disciplinas.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
        </select>
      </div>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Turma</label>
        <select value={form.turma_id} onChange={(e) => {
          const t = turmas.find((t) => t.id === Number(e.target.value));
          set('turma_id', e.target.value);
          if (t) set('serie_id', t.serie_id);
        }}>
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
