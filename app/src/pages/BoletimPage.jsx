import { useEffect, useState } from 'react';
import { useAluno } from '../hooks/useAluno';
import { Card, CardBody } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { PageLoading } from '../components/ui/Spinner';
import { Button } from '../components/ui/Button';
import { FileText, LogOut } from 'lucide-react';

function corNota(valor) {
  if (valor == null) return '';
  if (valor >= 70) return 'text-palm-verde-claro';
  if (valor >= 50) return 'text-palm-azul-escuro';
  return 'text-palm-laranja-escuro';
}

function fmtNota(val) {
  if (val == null) return '—';
  return Number(val).toFixed(1);
}

export function BoletimPage() {
  const { aluno, getBoletim, logoutAluno } = useAluno();
  const [boletim, setBoletim] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getBoletim()
      .then(setBoletim)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoading message="Carregando boletim..." />;

  return (
    <div className="min-h-screen bg-palm-offwhite">
      {/* Header do boletim */}
      <header className="bg-palm-verde-escuro text-white px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={import.meta.env.BASE_URL + 'assets/icon-palmeira-negativo.svg'} alt="" className="h-8" />
            <div>
              <h1 className="font-bold text-lg leading-tight">Boletim Escolar</h1>
              <p className="text-white/60 text-sm">{aluno?.nome}</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" className="text-white/70 hover:text-white hover:bg-white/10" onClick={logoutAluno}>
            <LogOut size={16} /> Sair
          </Button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6">
        {/* Resumo */}
        {boletim?.turma && (
          <div className="flex items-center gap-2 mb-6 text-sm text-palm-verde-escuro/60">
            <Badge color="blue">{boletim.turma.serie}</Badge>
            <span>Turma {boletim.turma.nome}</span>
            <span className="mx-1">·</span>
            <span>{boletim.ano_letivo}</span>
          </div>
        )}

        {/* Tabela de notas */}
        {boletim?.notas && boletim.notas.length > 0 ? (
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-palm-verde-escuro/10 text-left">
                    <th className="px-4 py-3 font-semibold text-palm-verde-escuro/70 sticky left-0 bg-white z-10">
                      Disciplina
                    </th>
                    <th className="px-4 py-3 text-center font-semibold text-palm-verde-escuro/70">1º Bim</th>
                    <th className="px-4 py-3 text-center font-semibold text-palm-verde-escuro/70">2º Bim</th>
                    <th className="px-4 py-3 text-center font-semibold text-palm-verde-escuro/70">3º Bim</th>
                    <th className="px-4 py-3 text-center font-semibold text-palm-verde-escuro/70">4º Bim</th>
                    <th className="px-4 py-3 text-center font-semibold text-palm-verde-escuro/70 bg-palm-verde-escuro/5">
                      Média Anual
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {boletim.notas.map((mat) => (
                    <tr key={mat.materia_id} className="border-b border-palm-verde-escuro/5">
                      <td className="px-4 py-2.5 font-medium sticky left-0 bg-white z-10">{mat.materia}</td>
                      {[0, 1, 2, 3].map((i) => (
                        <td key={i} className={`px-4 py-2.5 text-center font-mono ${corNota(mat.bimestres?.[i]?.media)}`}>
                          {fmtNota(mat.bimestres?.[i]?.media)}
                        </td>
                      ))}
                      <td className={`px-4 py-2.5 text-center font-bold font-mono bg-palm-verde-escuro/5 ${corNota(mat.media_anual)}`}>
                        {fmtNota(mat.media_anual)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ) : (
          <Card>
            <CardBody className="text-center py-12">
              <FileText size={48} className="mx-auto text-palm-verde-escuro/20 mb-4" />
              <p className="text-palm-verde-escuro/50 font-medium">Boletim não disponível</p>
              <p className="text-palm-verde-escuro/40 text-sm mt-1">As notas serão exibidas assim que forem lançadas.</p>
            </CardBody>
          </Card>
        )}

        {/* Legenda */}
        <div className="mt-6 flex flex-wrap gap-4 text-xs text-palm-verde-escuro/40">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-palm-verde-claro" /> Acima de 70
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-palm-azul-escuro" /> 50–69
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-palm-laranja-escuro" /> Abaixo de 50
          </span>
        </div>
      </main>
    </div>
  );
}
