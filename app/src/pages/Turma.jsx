import { ClipboardList, CalendarCheck, BookOpen, FileText } from 'lucide-react';
import { rpc } from '../lib/supabase';
import { useDados, Carregando, Erro } from '../ui';
import { useSessao, rotuloTurma } from '../lib/sessao';

// ============================================================
// Turma (diário) — ponto de entrada com as 3 opções:
// Lançamento de notas · Lançamento de faltas · Plano de aula
// Rota: #/turma/<diarioId>
// ============================================================

export default function Turma({ diarioId }) {
  const id = Number(diarioId);
  const { somenteLeitura } = useSessao();
  const { dados, erro, carregando } = useDados(async () => {
    const r = await rpc('diario_carregar', { p_diario_id: id, p_bimestre: 1 });
    if (r?.ok === false) throw new Error(r.erro);
    return r;
  }, [id]);

  if (!id) return <div className="vazio">Diário não informado.</div>;
  if (carregando && !dados) return <Carregando msg="Carregando turma..." />;
  if (erro) return <Erro msg={erro} />;

  const d = dados.diario;
  const opcoes = [
    { titulo: 'Lançamento de notas', desc: 'Pacotes B/C/R, avaliações, notas e médias de cada bimestre.',
      href: `#/diario/${id}/1`, Icone: ClipboardList },
    { titulo: 'Boletim da turma', desc: 'Médias do 1º ao 4º bimestre e média anual de cada aluno nesta matéria. Clique no nome para ver o boletim do aluno.',
      href: `#/diario/${id}/anual`, Icone: FileText },
    { titulo: 'Lançamento de faltas', desc: 'Chamada (presente/falta) de cada aula do horário e frequência dos alunos.',
      href: `#/aulas/${id}/chamada`, Icone: CalendarCheck },
    { titulo: 'Plano de aula', desc: 'Conteúdo previsto, conteúdo dado e tarefa de casa de cada aula.',
      href: `#/aulas/${id}/plano`, Icone: BookOpen },
  ];

  return (
    <div className="pag">
      <a className="voltar" href="#/">← Meus diários</a>
      <div className="pag-cab">
        <div>
          <h1>{d.materia}</h1>
          <p className="pag-sub">
            {rotuloTurma(d.serie, d.turma, d.turmas_na_serie)} · {d.area} · {d.ano}
            {' · '}Professor(es): {d.professores?.length ? d.professores.join(', ') : '—'}
          </p>
        </div>
        {somenteLeitura && <span className="selo-leitura">Somente leitura</span>}
      </div>

      <div className="opcoes-turma">
        {opcoes.map((o) => o.emBreve ? (
          <div key={o.titulo} className="opcao-turma desabilitada" title="Em construção">
            <span className="opcao-icone"><o.Icone size={26} /></span>
            <span className="opcao-titulo">{o.titulo} <span className="selo-breve">em breve</span></span>
            <span className="opcao-desc">{o.desc}</span>
          </div>
        ) : (
          <a key={o.titulo} className="opcao-turma" href={o.href}>
            <span className="opcao-icone"><o.Icone size={26} /></span>
            <span className="opcao-titulo">{o.titulo}</span>
            <span className="opcao-desc">{o.desc}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
