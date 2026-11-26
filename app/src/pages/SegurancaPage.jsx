import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { ativarVerComo, desativarVerComo } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Card, CardBody } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { ShieldCheck, Eye, EyeOff, KeyRound } from 'lucide-react';

export function SegurancaPage() {
  const { perfil, recarregarPerfil } = useAuth();
  const toast = useToast();
  const [verComoEmail, setVerComoEmail] = useState('');
  const [verComoAtivo, setVerComoAtivo] = useState(false);

  const handleVerComo = async () => {
    try {
      await ativarVerComo(verComoEmail);
      toast.success(`Ver como: ${verComoEmail}`);
      setVerComoAtivo(true);
      await recarregarPerfil();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDesativarVerComo = async () => {
    try {
      await desativarVerComo();
      toast.success('Voltou ao perfil original.');
      setVerComoAtivo(false);
      await recarregarPerfil();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-palm-verde-escuro">Segurança</h1>
        <p className="text-sm text-palm-verde-escuro/60">Administração de acessos e permissões</p>
      </div>

      <div className="flex flex-col gap-6">
        {/* Ver Como */}
        <Card>
          <div className="px-6 py-4 border-b border-palm-verde-escuro/10 flex items-center gap-3">
            <Eye size={18} className="text-palm-verde-escuro/60" />
            <h2 className="font-semibold text-palm-verde-escuro">Ver como outro usuário</h2>
          </div>
          <CardBody>
            <p className="text-sm text-palm-verde-escuro/60 mb-4">
              Permite visualizar o sistema como se fosse outro usuário, para suporte e verificação.
              Todas as ações ficam registradas na auditoria.
            </p>
            {verComoAtivo ? (
              <div className="flex items-center gap-3">
                <Badge color="yellow">Visualizando como outro usuário</Badge>
                <Button variant="secondary" size="sm" onClick={handleDesativarVerComo}>
                  <EyeOff size={14} /> Desativar
                </Button>
              </div>
            ) : (
              <div className="flex gap-3">
                <Input
                  placeholder="email@colegiopalmares.com.br"
                  value={verComoEmail}
                  onChange={(e) => setVerComoEmail(e.target.value)}
                  className="flex-1"
                />
                <Button onClick={handleVerComo} disabled={!verComoEmail}>
                  <Eye size={14} /> Ativar
                </Button>
              </div>
            )}
          </CardBody>
        </Card>

        {/* Informações de segurança */}
        <Card>
          <div className="px-6 py-4 border-b border-palm-verde-escuro/10 flex items-center gap-3">
            <ShieldCheck size={18} className="text-palm-verde-escuro/60" />
            <h2 className="font-semibold text-palm-verde-escuro">Políticas ativas</h2>
          </div>
          <CardBody>
            <ul className="space-y-3 text-sm">
              <li className="flex items-start gap-3">
                <KeyRound size={16} className="mt-0.5 text-palm-verde-claro shrink-0" />
                <div>
                  <p className="font-medium text-palm-verde-escuro">Autenticação Google OAuth</p>
                  <p className="text-palm-verde-escuro/50">Restrito ao domínio @colegiopalmares.com.br</p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <ShieldCheck size={16} className="mt-0.5 text-palm-verde-claro shrink-0" />
                <div>
                  <p className="font-medium text-palm-verde-escuro">Row Level Security (RLS)</p>
                  <p className="text-palm-verde-escuro/50">Todas as tabelas protegidas com políticas de acesso por perfil</p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <ShieldCheck size={16} className="mt-0.5 text-palm-verde-claro shrink-0" />
                <div>
                  <p className="font-medium text-palm-verde-escuro">Auditoria completa</p>
                  <p className="text-palm-verde-escuro/50">Append-only: todas as alterações em notas, ajustes e matrículas são registradas</p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <ShieldCheck size={16} className="mt-0.5 text-palm-verde-claro shrink-0" />
                <div>
                  <p className="font-medium text-palm-verde-escuro">Concorrência otimista</p>
                  <p className="text-palm-verde-escuro/50">Verificação de versão antes de salvar notas, evitando conflitos</p>
                </div>
              </li>
            </ul>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
