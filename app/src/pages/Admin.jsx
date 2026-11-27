import { useState, useEffect } from 'react';
import { rpc, tabela, gravar } from '../lib/supabase';
import { useDados, useToast, Modal, Carregando, Erro } from '../ui';

// ============================================================
// Admin — 7 abas: Usuários, Atribuições, Períodos, Pesos,
//          Ano Letivo, Importação, Auditoria
// ============================================================

const ABAS = ['Usuários', 'Atribuições', 'Períodos', 'Pesos', 'Ano Letivo', 'Importação', 'Auditoria'];

export default function Admin() {
  const [aba, setAba] = useState(0);

  const Comp = [Usuarios, Atribuicoes, Periodos, Pesos, AnoLetivo, Importacao, Auditoria][aba];

  return (
    <div>
      <h2 style={{ marginBottom: '1rem' }}>Administração</h2>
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
// Usuários
// ============================================================

function Usuarios() {
  const toast = useToast();
  const { dados: users, carregando, erro, recarregar } = useDados(
    () => tabela('usuarios', (q) => q.order('nome')),
    []
  );
  const [modal, setModal] = useState(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(form) {
    setSalvando(true);
    try {
      if (form.id) {
        await rpc('atualizar_usuario', {
          p_id: form.id,
          p_nome: form.nome,
          p_email: form.email,
          p_perfil: form.perfil,
          p_ativo: form.ativo,
        });
        toast.ok('Usuário atualizado.');
      } else {
        await rpc('criar_usuario', { p_nome: form.nome, p_email: form.email, p_perfil: form.perfil });
        toast.ok('Usuário criado.');
      }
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
      <button className="btn btn-primario" style={{ marginBottom: '1rem' }} onClick={() => setModal({ nome: '', email: '', perfil: 'professor', ativo: true })}>
        + Novo usuário
      </button>
      <table className="tabela">
        <thead>
          <tr>
            <th>Nome</th>
            <th>E-mail</th>
            <th>Perfil</th>
            <th>Ativo</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {(users || []).map((u) => (
            <tr key={u.id}>
              <td>{u.nome}</td>
              <td style={{ fontSize: '0.8rem' }}>{u.email}</td>
              <td><span className="chip">{u.perfil}</span></td>
              <td>{u.ativo ? '✓' : '✗'}</td>
              <td>
                <button className="btn btn-secundario btn-sm" onClick={() => setModal(u)}>Editar</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {modal && (
        <ModalUsuario
          form={modal}
          salvando={salvando}
          onSave={salvar}
          fechar={() => setModal(null)}
        />
      )}
    </>
  );
}

function ModalUsuario({ form: init, salvando, onSave, fechar }) {
  const [form, setForm] = useState(init);
  const isEdit = !!form.id;
  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  return (
    <Modal aberto titulo={isEdit ? 'Editar usuário' : 'Novo usuário'} fechar={fechar}>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Nome</label>
        <input value={form.nome} onChange={(e) => set('nome', e.target.value)} />
      </div>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>E-mail</label>
        <input value={form.email} onChange={(e) => set('email', e.target.value)} type="email" />
      </div>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Perfil</label>
        <select value={form.perfil} onChange={(e) => set('perfil', e.target.value)}>
          <option value="administrador">Administrador</option>
          <option value="coordenador_serie">Coordenador de Série</option>
          <option value="coordenador_area">Coordenador de Área</option>
          <option value="professor">Professor</option>
          <option value="secretaria">Secretaria</option>
        </select>
      </div>
      {isEdit && (
        <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <input type="checkbox" checked={form.ativo} onChange={(e) => set('ativo', e.target.checked)} />
            Ativo
          </label>
        </div>
      )}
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
// Atribuições
// ============================================================

function Atribuicoes() {
  const toast = useToast();
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(anoAtual);

  const { dados: diarios, carregando, erro, recarregar } = useDados(
    () => tabela('diarios', (q) =>
      q.select('id, turma_id, materia_id, ano_letivo, peso_bimestral, peso_continuas, turmas(nome, serie_id, series(nome, ordem)), materias(nome), atribuicoes(usuario_id, usuarios(nome, email))')
       .eq('ano_letivo', ano)
       .order('id')
    ),
    [ano]
  );

  if (carregando) return <Carregando />;
  if (erro) return <Erro msg={erro} />;

  const items = (diarios || []).sort((a, b) => {
    const oa = a.turmas?.series?.ordem ?? 999;
    const ob = b.turmas?.series?.ordem ?? 999;
    return oa - ob || (a.turmas?.nome || '').localeCompare(b.turmas?.nome || '') || (a.materias?.nome || '').localeCompare(b.materias?.nome || '');
  });

  return (
    <>
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem', alignItems: 'center' }}>
        <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>
          {[anoAtual, anoAtual - 1, anoAtual - 2].map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <small style={{ color: 'var(--texto-claro)' }}>{items.length} diário(s)</small>
      </div>
      <table className="tabela">
        <thead>
          <tr>
            <th>Série</th>
            <th>Turma</th>
            <th>Disciplina</th>
            <th>Professor</th>
            <th>Peso B.</th>
            <th>Peso C.</th>
          </tr>
        </thead>
        <tbody>
          {items.map((g) => (
            <tr key={g.id}>
              <td>{g.turmas?.series?.nome}</td>
              <td>{g.turmas?.nome}</td>
              <td>{g.materias?.nome}</td>
              <td>{g.atribuicoes?.[0]?.usuarios?.nome || '—'}</td>
              <td>{g.peso_bimestral != null ? `${Math.round(g.peso_bimestral * 100)}%` : '—'}</td>
              <td>{g.peso_continuas != null ? `${Math.round(g.peso_continuas * 100)}%` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

// ============================================================
// Períodos
// ============================================================

function Periodos() {
  const toast = useToast();
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(anoAtual);

  const { dados: periodos, carregando, recarregar } = useDados(
    () => tabela('periodos', (q) => q.eq('ano_letivo', ano).order('bimestre')),
    [ano]
  );

  const [salvando, setSalvando] = useState(false);
  const [edits, setEdits] = useState({});

  useEffect(() => { setEdits({}); }, [ano, periodos]);

  function editField(id, campo, valor) {
    setEdits((p) => ({ ...p, [`${id}_${campo}`]: valor }));
  }

  function getVal(p, campo) {
    const k = `${p.id}_${campo}`;
    return edits[k] !== undefined ? edits[k] : (p[campo] || '');
  }

  async function salvarTodos() {
    setSalvando(true);
    try {
      for (const p of periodos) {
        const inicio = getVal(p, 'inicio');
        const fim = getVal(p, 'fim');
        const aberto = getVal(p, 'aberto');
        await gravar('periodos', (q) =>
          q.update({ inicio, fim, aberto }).eq('id', p.id)
        );
      }
      toast.ok('Períodos salvos.');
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
        <button className="btn btn-primario" onClick={salvarTodos} disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar períodos'}
        </button>
      </div>
      <table className="tabela">
        <thead>
          <tr>
            <th>Bimestre</th>
            <th>Início</th>
            <th>Fim</th>
            <th>Aberto</th>
          </tr>
        </thead>
        <tbody>
          {(periodos || []).map((p) => (
            <tr key={p.id}>
              <td>{p.bimestre}º Bimestre</td>
              <td><input type="date" value={getVal(p, 'inicio')} onChange={(e) => editField(p.id, 'inicio', e.target.value)} /></td>
              <td><input type="date" value={getVal(p, 'fim')} onChange={(e) => editField(p.id, 'fim', e.target.value)} /></td>
              <td>
                <input
                  type="checkbox"
                  checked={getVal(p, 'aberto') === true || getVal(p, 'aberto') === 'true'}
                  onChange={(e) => editField(p.id, 'aberto', e.target.checked)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

// ============================================================
// Pesos
// ============================================================

function Pesos() {
  return (
    <div className="vazio">
      <p>Configuração de pesos é feita por diário.</p>
      <p>Acesse um diário e clique no nome do bloco (Prova Bimestral, Contínuas, Recuperação) para ajustar pesos dos pacotes.</p>
    </div>
  );
}

// ============================================================
// Ano Letivo — copiar estrutura
// ============================================================

function AnoLetivo() {
  const toast = useToast();
  const anoAtual = new Date().getFullYear();
  const [origem, setOrigem] = useState(anoAtual);
  const [destino, setDestino] = useState(anoAtual + 1);
  const [copiando, setCopiando] = useState(false);

  async function copiar() {
    if (origem === destino) { toast.erro('Origem e destino devem ser diferentes.'); return; }
    setCopiando(true);
    try {
      const r = await rpc('admin_copiar_estrutura', { p_ano_origem: origem, p_ano_destino: destino });
      toast.ok(`Estrutura copiada de ${origem} para ${destino}.`);
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    } finally {
      setCopiando(false);
    }
  }

  return (
    <div>
      <p style={{ marginBottom: '1rem', color: 'var(--texto-claro)', fontSize: '0.85rem' }}>
        Copia séries, turmas, disciplinas e grade curricular de um ano para outro.
      </p>
      <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <div className="form-grupo">
          <label>Ano de origem</label>
          <select value={origem} onChange={(e) => setOrigem(Number(e.target.value))}>
            {[anoAtual - 1, anoAtual, anoAtual + 1].map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <span style={{ fontSize: '1.5rem' }}>→</span>
        <div className="form-grupo">
          <label>Ano de destino</label>
          <select value={destino} onChange={(e) => setDestino(Number(e.target.value))}>
            {[anoAtual, anoAtual + 1, anoAtual + 2].map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <button className="btn btn-primario" onClick={copiar} disabled={copiando}>
          {copiando ? 'Copiando...' : 'Copiar estrutura'}
        </button>
      </div>
    </div>
  );
}

// ============================================================
// Importação
// ============================================================

function Importacao() {
  return (
    <div className="vazio">
      <p>Importação de dados via planilha.</p>
      <p style={{ color: 'var(--texto-claro)', fontSize: '0.85rem' }}>Funcionalidade em desenvolvimento.</p>
    </div>
  );
}

// ============================================================
// Auditoria
// ============================================================

function Auditoria() {
  const { dados: logs, carregando } = useDados(
    () => tabela('auditoria', (q) => q.order('created_at', { ascending: false }).limit(100)),
    []
  );

  if (carregando) return <Carregando />;

  return (
    <>
      <p style={{ marginBottom: '1rem', color: 'var(--texto-claro)', fontSize: '0.85rem' }}>Últimas 100 ações registradas.</p>
      <table className="tabela">
        <thead>
          <tr>
            <th>Data/Hora</th>
            <th>Usuário</th>
            <th>Ação</th>
            <th>Detalhes</th>
          </tr>
        </thead>
        <tbody>
          {(logs || []).map((l) => (
            <tr key={l.id}>
              <td style={{ fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                {l.created_at ? new Date(l.created_at).toLocaleString('pt-BR') : '—'}
              </td>
              <td>{l.usuario_nome || l.usuario_email || '—'}</td>
              <td><span className="chip">{l.acao}</span></td>
              <td style={{ fontSize: '0.75rem', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {typeof l.detalhes === 'object' ? JSON.stringify(l.detalhes) : l.detalhes || '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
