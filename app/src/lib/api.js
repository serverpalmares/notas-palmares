import { supabase } from './supabase';

// ============================================================
// API helpers — chamam as funções RPC do Supabase
// ============================================================

// --- Auth ---
export async function meuPerfil() {
  const { data, error } = await supabase.rpc('meu_perfil');
  if (error) throw error;
  return data;
}

// --- Diários ---
export async function listarDiarios() {
  const { data, error } = await supabase.rpc('listar_diarios');
  if (error) throw error;
  return data || [];
}

export async function carregarDiario(diarioId) {
  const { data, error } = await supabase.rpc('carregar_diario', {
    p_diario_id: diarioId,
  });
  if (error) throw error;
  return data;
}

// --- Notas ---
export async function salvarNotas(diarioId, bimestre, notas) {
  const { data, error } = await supabase.rpc('salvar_notas', {
    p_diario_id: diarioId,
    p_bimestre: bimestre,
    p_notas: notas,
  });
  if (error) throw error;
  return data;
}

// --- Avaliações ---
export async function salvarAvaliacao(avaliacao) {
  const { data, error } = await supabase.rpc('salvar_avaliacao', {
    p_avaliacao: avaliacao,
  });
  if (error) throw error;
  return data;
}

// --- Pacotes ---
export async function salvarPacotes(diarioId, bimestre, bloco, pacotes) {
  const { data, error } = await supabase.rpc('salvar_pacotes', {
    p_diario_id: diarioId,
    p_bimestre: bimestre,
    p_bloco: bloco,
    p_pacotes: pacotes,
  });
  if (error) throw error;
  return data;
}

// --- Ajustes ---
export async function salvarAjuste(ajuste) {
  const { data, error } = await supabase.rpc('salvar_ajuste', {
    p_ajuste: ajuste,
  });
  if (error) throw error;
  return data;
}

// --- Painel ---
export async function carregarPainel(anoLetivo) {
  const { data, error } = await supabase.rpc('painel', {
    p_ano_letivo: anoLetivo || new Date().getFullYear(),
  });
  if (error) throw error;
  if (!data?.ok) return {};

  const totais = data.totais || {};
  const series = data.series || [];

  return {
    total_diarios: totais.diarios ?? 0,
    total_alunos: totais.alunos_ativos ?? 0,
    total_notas: totais.notas_lancadas ?? 0,
    total_alertas: totais.alertas ?? 0,
    por_serie: series
      .filter((s) => s.turmas && s.turmas.length > 0)
      .map((s) => ({
        serie: s.nome,
        turmas: s.turmas.length,
        alunos: s.turmas.reduce((sum, t) => sum + (t.alunos_ativos || 0), 0),
        diarios: s.turmas.reduce((sum, t) => sum + (t.diarios || 0), 0),
        progresso: 0,
      })),
    periodos: data.periodos || [],
  };
}

// --- Mapa da turma ---
export async function mapaTurma(turmaId, bimestre) {
  const { data, error } = await supabase.rpc('mapa_turma', {
    p_turma_id: turmaId,
    p_bimestre: bimestre,
  });
  if (error) throw error;
  return data;
}

// --- Histórico do aluno ---
export async function historicoAluno(alunoId) {
  const { data, error } = await supabase.rpc('historico_aluno', {
    p_aluno_id: alunoId,
  });
  if (error) throw error;
  return data;
}

// --- Admin: Ver como ---
export async function ativarVerComo(usuarioAlvoId) {
  const { data, error } = await supabase.rpc('ativar_ver_como', {
    p_usuario_alvo_id: usuarioAlvoId,
  });
  if (error) throw error;
  return data;
}

export async function desativarVerComo() {
  const { data, error } = await supabase.rpc('desativar_ver_como');
  if (error) throw error;
  return data;
}

// --- Admin: Copiar estrutura ---
export async function copiarEstrutura(anoOrigem, anoDestino) {
  const { data, error } = await supabase.rpc('admin_copiar_estrutura', {
    p_ano_origem: anoOrigem,
    p_ano_destino: anoDestino,
  });
  if (error) throw error;
  return data;
}

// --- Secretaria: Alunos ---
export async function listarAlunos(filtros = {}) {
  let query = supabase.from('alunos').select(`
    id, ra, nome, cpf, nascimento,
    matriculas (id, turma_id, ano_letivo, situacao, turmas (nome, series (nome)))
  `);
  if (filtros.nome) query = query.ilike('nome', `%${filtros.nome}%`);
  const { data, error } = await query.order('nome');
  if (error) throw error;
  return data || [];
}

export async function salvarAluno(aluno) {
  if (aluno.id) {
    const { data, error } = await supabase
      .from('alunos')
      .update(aluno)
      .eq('id', aluno.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  } else {
    const { data, error } = await supabase
      .from('alunos')
      .insert(aluno)
      .select()
      .single();
    if (error) throw error;
    return data;
  }
}

// --- Secretaria: Matrículas ---
export async function matricularAluno(matricula) {
  const { data, error } = await supabase
    .from('matriculas')
    .insert(matricula)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function transferirAluno(matriculaId, dados) {
  const { data, error } = await supabase
    .from('matriculas')
    .update({ situacao: 'transferido', ...dados })
    .eq('id', matriculaId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// --- Secretaria: Turmas ---
export async function listarTurmas(anoLetivo) {
  const { data, error } = await supabase
    .from('turmas')
    .select('id, nome, ativa, series (id, nome, segmento, ordem)')
    .eq('ano_letivo', anoLetivo || new Date().getFullYear())
    .order('nome');
  if (error) throw error;
  return data || [];
}

// --- Secretaria: Grade curricular ---
export async function listarGrade(anoLetivo) {
  const { data, error } = await supabase
    .from('grade_curricular')
    .select('id, serie_id, materia_id, series (nome), materias (nome, areas (nome))')
    .eq('ano_letivo', anoLetivo || new Date().getFullYear());
  if (error) throw error;
  return data || [];
}

// --- Secretaria: Calendário ---
export async function listarCalendario(anoLetivo) {
  const { data, error } = await supabase
    .from('calendario_letivo')
    .select('*')
    .eq('ano_letivo', anoLetivo || new Date().getFullYear())
    .order('data');
  if (error) throw error;
  return data || [];
}

// --- Diário de classe ---
export async function gerarAulas(turmaId, bimestre) {
  const { data, error } = await supabase.rpc('gerar_aulas', {
    p_turma_id: turmaId,
    p_bimestre: bimestre,
  });
  if (error) throw error;
  return data;
}

export async function salvarFrequencia(aulaId, frequencias) {
  const { data, error } = await supabase.rpc('salvar_frequencia', {
    p_aula_id: aulaId,
    p_frequencias: frequencias,
  });
  if (error) throw error;
  return data;
}

export async function salvarRegistroAula(registro) {
  const { data, error } = await supabase.rpc('salvar_registro_aula', {
    p_registro: registro,
  });
  if (error) throw error;
  return data;
}

// --- Portal do aluno ---
export async function loginAluno(cpf, nascimento) {
  const { data, error } = await supabase.rpc('login_aluno', {
    p_cpf: cpf,
    p_nascimento: nascimento,
  });
  if (error) throw error;
  return data;
}

export async function validarSessaoAluno(token) {
  const { data, error } = await supabase.rpc('validar_sessao_aluno', {
    p_token: token,
  });
  if (error) throw error;
  return data;
}

export async function boletimAluno(alunoId, anoLetivo) {
  const { data, error } = await supabase.rpc('boletim_aluno', {
    p_aluno_id: alunoId,
    p_ano_letivo: anoLetivo || new Date().getFullYear(),
  });
  if (error) throw error;
  return data;
}

// --- Usuários (admin) ---
export async function listarUsuarios() {
  const { data, error } = await supabase
    .from('usuarios')
    .select('id, nome, email, perfil, ativo')
    .order('nome');
  if (error) throw error;
  return data || [];
}

export async function criarUsuario(nome, email, perfil) {
  const { data, error } = await supabase.rpc('criar_usuario', {
    p_nome: nome,
    p_email: email,
    p_perfil: perfil,
  });
  if (error) throw error;
  return data;
}

export async function atualizarUsuario(id, campos) {
  const { data, error } = await supabase.rpc('atualizar_usuario', {
    p_id: id,
    p_nome: campos.nome || null,
    p_email: campos.email || null,
    p_perfil: campos.perfil || null,
    p_ativo: campos.ativo !== undefined ? campos.ativo : null,
  });
  if (error) throw error;
  return data;
}

// --- Períodos ---
export async function listarPeriodos(anoLetivo) {
  const { data, error } = await supabase
    .from('periodos')
    .select('*')
    .eq('ano_letivo', anoLetivo || new Date().getFullYear())
    .order('bimestre');
  if (error) throw error;
  return data || [];
}

// --- Alertas (coordenação) ---
export async function listarAlertas(filtros = {}) {
  let query = supabase
    .from('alertas_coordenacao')
    .select('*')
    .eq('lido', false)
    .order('created_at', { ascending: false });
  if (filtros.tipo) query = query.eq('tipo', filtros.tipo);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}
