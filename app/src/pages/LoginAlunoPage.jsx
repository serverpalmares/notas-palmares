import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAluno } from '../hooks/useAluno';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

function formatCPF(value) {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9)
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function LoginAlunoPage() {
  const { login, loading } = useAluno();
  const navigate = useNavigate();
  const [cpf, setCpf] = useState('');
  const [nascimento, setNascimento] = useState('');
  const [erro, setErro] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErro('');
    try {
      await login(cpf, nascimento);
      navigate('/boletim');
    } catch (err) {
      setErro(err.message || 'CPF ou data de nascimento inválidos');
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-palm-offwhite relative overflow-hidden">
      <div className="absolute inset-0 flex items-center justify-center opacity-[0.03] pointer-events-none">
        <img src="/notas-palmares/assets/icon-palmeira.svg" alt="" className="w-[600px] h-[600px]" />
      </div>

      <div className="relative z-10 w-full max-w-sm mx-auto px-6">
        <div className="flex flex-col items-center mb-10">
          <img src="/notas-palmares/assets/logo-horizontal.svg" alt="Colégio Palmares" className="h-12 mb-6" />
          <h1 className="text-2xl font-bold text-palm-verde-escuro">Boletim</h1>
          <p className="text-sm text-palm-verde-escuro/60 mt-1">Consulte suas notas e frequência</p>
        </div>

        <div className="bg-white rounded-[var(--radius-card)] shadow-[var(--shadow-card)] p-8">
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Input
              label="CPF do aluno"
              placeholder="000.000.000-00"
              value={cpf}
              onChange={(e) => setCpf(formatCPF(e.target.value))}
              required
              autoComplete="off"
            />
            <Input
              label="Data de nascimento"
              type="date"
              value={nascimento}
              onChange={(e) => setNascimento(e.target.value)}
              required
            />

            {erro && (
              <p className="text-sm text-palm-laranja-escuro bg-palm-laranja-escuro/10 px-3 py-2 rounded-lg">
                {erro}
              </p>
            )}

            <Button type="submit" size="lg" className="w-full mt-2" disabled={loading}>
              {loading ? 'Verificando...' : 'Consultar boletim'}
            </Button>
          </form>

          <div className="mt-6 pt-4 border-t border-palm-verde-escuro/10 text-center">
            <a
              href="/notas-palmares/"
              className="text-sm text-palm-azul-escuro hover:underline"
            >
              Acesso para professores
            </a>
          </div>
        </div>
      </div>

      <p className="relative z-10 mt-12 text-xs text-palm-verde-escuro/30">
        Colégio Palmares © {new Date().getFullYear()}
      </p>
    </div>
  );
}
