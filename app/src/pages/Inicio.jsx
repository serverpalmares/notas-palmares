import { rpc } from '../lib/supabase';
import { useDados, Carregando, Erro } from '../ui';
import { useSessao, rotuloTurma } from '../lib/sessao';

// ============================================================
// Meus diários — só as turmas/matérias atribuídas a mim, no ano vigente
// ============================================================

export default function Inicio() {
  const { anoVigente, isAdmin, isCoord, verComo } = useSessao();
  const { dados, erro, carregando } = useDados(
    () => rpc('listar_diarios', { p_ano_letivo: anoVigente, p_escopo: 'meus' }), [anoVigente]);

  if (carregando && !dados) return <Carregando msg="Carregando seus diários..." />;
  if (erro) return <Erro msg={erro} />;

  const diarios = dados || [];

  // Agrupar por turma
  const grupos = [];
  const porTurma = {};
  diarios.forEach((d) => {
    if (!porTurma[d.turma_id]) {
      porTurma[d.turma_id] = { titulo: rotuloTurma(d.serie, d.turma, d.turmas_na_serie), diarios: [] };
      grupos.push(porTurma[d.turma_id]);
    }
    porTurma[d.turma_id].diarios.push(d);
  });

  return (
    <div className="pag">
      <div className="pag-cab">
        <div>
          <h1>Meus diários</h1>
          <p className="pag-sub">
            {verComo ? `Diários de ${verComo.nome}` : 'Suas turmas e matérias'} · Ano letivo {anoVigente}
            {diarios.length > 0 && ` · ${diarios.length} ${diarios.length === 1 ? 'diário' : 'diários'}`}
          </p>
        </div>
        {(isAdmin || isCoord) && <a className="btn btn-secundario" href="#/todos">Ver todos os diários →</a>}
      </div>

      {!diarios.length && (
        <div className="vazio">
          Nenhum diário atribuído {verComo ? 'a esta pessoa' : 'a você'} em {anoVigente}.
          <br /><small>As atribuições (professor × turma × matéria) são feitas pela Secretaria.</small>
        </div>
      )}

      <div className="turmas-grade">
        {grupos.map((g) => (
          <section key={g.titulo} className="turma-bloco">
            <h3>{g.titulo}</h3>
            <div className="turma-materias">
              {g.diarios.map((d) => (
                <a key={d.id} className="materia-item" href={`#/turma/${d.id}`}>
                  <span className="materia-nome">{d.materia}</span>
                  <span className="materia-area">{d.area}</span>
                </a>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
