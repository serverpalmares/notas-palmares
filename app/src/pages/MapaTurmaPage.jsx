import { useEffect, useState } from 'react';
import { mapaTurma, listarTurmas } from '../lib/api';
import { Card, CardBody } from '../components/ui/Card';
import { Select } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { PageLoading } from '../components/ui/Spinner';
import { Map } from 'lucide-react';

export function MapaTurmaPage() {
  const [turmas, setTurmas] = useState([]);
  const [turmaId, setTurmaId] = useState('');
  const [bimestre, setBimestre] = useState(1);
  const [dados, setDados] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    listarTurmas().then(setTurmas).catch(console.error);
  }, []);

  useEffect(() => {
    if (!turmaId) return;
    setLoading(true);
    mapaTurma(turmaId, bimestre)
      .then(setDados)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [turmaId, bimestre]);

  const materias = dados?.materias || [];
  const alunos = dados?.alunos || [];

  return (
    <div className="max-w-full mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end gap-4 mb-6">
        <div className="flex-1">
          <h1 className="text-xl font-bold text-palm-verde-escuro">Mapa da Turma</h1>
          <p className="text-sm text-palm-verde-escuro/60">Visão consolidada de todas as matérias</p>
        </div>
        <div className="flex items-center gap-3">
          <Select
            label="Turma"
            value={turmaId}
            onChange={(e) => setTurmaId(e.target.value)}
            className="w-52"
          >
            <option value="">Selecione...</option>
            {turmas.map((t) => (
              <option key={t.id} value={t.id}>
                {t.series?.nome} — T{t.nome}
              </option>
            ))}
          </Select>
          <Select
            label="Bimestre"
            value={bimestre}
            onChange={(e) => setBimestre(Number(e.target.value))}
            className="w-40"
          >
            <option value={1}>1º Bimestre</option>
            <option value={2}>2º Bimestre</option>
            <option value={3}>3º Bimestre</option>
            <option value={4}>4º Bimestre</option>
          </Select>
        </div>
      </div>

      {!turmaId ? (
        <Card>
          <CardBody className="text-center py-12">
            <Map size={48} className="mx-auto text-palm-verde-escuro/20 mb-4" />
            <p className="text-palm-verde-escuro/50">Selecione uma turma para ver o mapa.</p>
          </CardBody>
        </Card>
      ) : loading ? (
        <PageLoading message="Carregando mapa..." />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-palm-verde-escuro/10">
                  <th className="sticky left-0 bg-white px-4 py-3 text-left font-semibold text-palm-verde-escuro/70 min-w-[200px] z-10">
                    Aluno
                  </th>
                  {materias.map((m) => (
                    <th
                      key={m.materia_id}
                      className="px-3 py-3 text-center font-medium text-palm-verde-escuro/60 min-w-[80px]"
                    >
                      <div className="text-xs truncate max-w-[80px] mx-auto">{m.materia}</div>
                    </th>
                  ))}
                  <th className="px-3 py-3 text-center font-semibold text-palm-verde-escuro/70 bg-palm-amarelo/30">
                    Geral
                  </th>
                </tr>
              </thead>
              <tbody>
                {alunos.map((al) => {
                  const mediaGeral =
                    al.medias && al.medias.length > 0
                      ? al.medias.reduce((s, v) => s + (v ?? 0), 0) / al.medias.filter((v) => v != null).length
                      : null;
                  return (
                    <tr key={al.aluno_id} className="border-b border-palm-verde-escuro/5">
                      <td className="sticky left-0 bg-white px-4 py-2 font-medium text-palm-verde-escuro z-10">
                        {al.nome}
                      </td>
                      {materias.map((m, i) => {
                        const v = al.medias?.[i];
                        return (
                          <td key={m.materia_id} className="px-3 py-2 text-center">
                            <span
                              className={`font-medium ${
                                v != null && v < 50
                                  ? 'text-palm-laranja-escuro'
                                  : 'text-palm-verde-escuro'
                              }`}
                            >
                              {v != null ? v.toFixed(1) : '—'}
                            </span>
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-center bg-palm-amarelo/10">
                        <span
                          className={`font-semibold ${
                            mediaGeral != null && mediaGeral < 50
                              ? 'text-palm-laranja-escuro'
                              : 'text-palm-verde-escuro'
                          }`}
                        >
                          {mediaGeral != null ? mediaGeral.toFixed(1) : '—'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
