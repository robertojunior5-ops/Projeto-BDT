import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Mail,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { ScreenBanner } from './ScreenBanner';
import { authFetch, formatRoleLabel } from '../lib/authClient';
import type { AccountUser, PasswordResetRequestItem, UserRole } from '../types';

interface UserManagementViewProps {
  currentUserId: number;
}

export function UserManagementView({ currentUserId }: UserManagementViewProps) {
  const [accounts, setAccounts] = useState<AccountUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('motorista');
  const [creating, setCreating] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [resetUserId, setResetUserId] = useState<number>(0);
  const [resetPassword, setResetPassword] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);

  const [resetRequests, setResetRequests] = useState<PasswordResetRequestItem[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [resolvingRequestId, setResolvingRequestId] = useState<number | null>(null);
  const [temporaryPasswordInfo, setTemporaryPasswordInfo] = useState<{
    email: string;
    temporaryPassword: string;
  } | null>(null);
  const [copiedTemporaryPassword, setCopiedTemporaryPassword] = useState(false);

  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [savingRecoveryEmail, setSavingRecoveryEmail] = useState(false);
  const recoveryEmailTouchedRef = useRef(false);

  const [deleteTarget, setDeleteTarget] = useState<AccountUser | null>(null);
  const [deleteBulletinCount, setDeleteBulletinCount] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await authFetch('/api/users');
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Erro ao carregar contas de acesso.');
      }
      setAccounts(Array.isArray(data?.users) ? data.users : []);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar contas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const loadResetRequests = useCallback(async () => {
    setLoadingRequests(true);
    try {
      const resp = await authFetch('/api/admin/password-reset-requests');
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Erro ao carregar solicitações de redefinição.');
      }
      setResetRequests(Array.isArray(data?.requests) ? data.requests : []);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar solicitações de redefinição.');
    } finally {
      setLoadingRequests(false);
    }
  }, []);

  useEffect(() => {
    loadResetRequests();
  }, [loadResetRequests]);

  useEffect(() => {
    if (recoveryEmailTouchedRef.current) return;
    const self = accounts.find((acc) => acc.id === currentUserId);
    if (self) setRecoveryEmail(self.recoveryEmail || '');
  }, [accounts, currentUserId]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setFeedback(null);
    try {
      const resp = await authFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          role,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível criar a conta.');
      }
      const created = data.user as AccountUser;
      setAccounts((prev) => [...prev, created]);
      setName('');
      setEmail('');
      setPassword('');
      setRole('motorista');
      setFeedback(`Conta "${created.email}" criada com nível ${formatRoleLabel(created.role)}.`);
    } catch (err: any) {
      setError(err?.message || 'Erro ao criar conta.');
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (account: AccountUser, nextRole: UserRole) => {
    if (account.role === nextRole) return;
    setUpdatingId(account.id);
    setError(null);
    setFeedback(null);
    try {
      const resp = await authFetch(`/api/users/${account.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível alterar o nível de acesso.');
      }
      const updated = data.user as AccountUser;
      setAccounts((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setFeedback(`Nível de "${updated.email}" atualizado para ${formatRoleLabel(updated.role)}.`);
    } catch (err: any) {
      setError(err?.message || 'Erro ao atualizar nível de acesso.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleActive = async (account: AccountUser) => {
    setUpdatingId(account.id);
    setError(null);
    setFeedback(null);
    try {
      const resp = await authFetch(`/api/users/${account.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !account.active }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível alterar o status da conta.');
      }
      const updated = data.user as AccountUser;
      setAccounts((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setFeedback(
        updated.active
          ? `Conta "${updated.email}" reativada.`
          : `Conta "${updated.email}" desativada.`
      );
    } catch (err: any) {
      setError(err?.message || 'Erro ao atualizar status da conta.');
    } finally {
      setUpdatingId(null);
    }
  };

  const openDeleteConfirmation = (account: AccountUser) => {
    setDeleteTarget(account);
    setDeleteBulletinCount(null);
    setDeleteError(null);
    setError(null);
    setFeedback(null);
  };

  const closeDeleteConfirmation = () => {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteBulletinCount(null);
    setDeleteError(null);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const resp = await authFetch(`/api/users/${deleteTarget.id}`, {
        method: 'DELETE',
        body: JSON.stringify({
          confirmDeleteBulletins: deleteBulletinCount !== null,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.status === 409 && typeof data?.bulletinCount === 'number') {
        // A conta tem boletins: exige uma segunda confirmação explícita.
        setDeleteBulletinCount(data.bulletinCount);
        return;
      }
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível excluir a conta.');
      }
      const deletedEmail = deleteTarget.email;
      const deletedBulletins =
        typeof data?.bulletinCount === 'number' ? data.bulletinCount : 0;
      setAccounts((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      setResetRequests((prev) => prev.filter((r) => r.email !== deletedEmail));
      if (resetUserId === deleteTarget.id) setResetUserId(0);
      setDeleteTarget(null);
      setDeleteBulletinCount(null);
      setFeedback(
        deletedBulletins > 0
          ? `Conta "${deletedEmail}" excluída, junto com ${deletedBulletins} boletim(ns).`
          : `Conta "${deletedEmail}" excluída.`
      );
    } catch (err: any) {
      setDeleteError(err?.message || 'Erro ao excluir a conta.');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeactivateInsteadOfDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setDeleteBulletinCount(null);
    setDeleteError(null);
    if (target.active) {
      await handleToggleActive(target);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUserId) return;
    setResettingPassword(true);
    setError(null);
    setFeedback(null);
    try {
      const resp = await authFetch(`/api/users/${resetUserId}/password`, {
        method: 'PATCH',
        body: JSON.stringify({ password: resetPassword }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível redefinir a senha.');
      }
      setResetPassword('');
      setFeedback(`Senha de "${data.user?.email || 'usuário'}" redefinida.`);
    } catch (err: any) {
      setError(err?.message || 'Erro ao redefinir senha.');
    } finally {
      setResettingPassword(false);
    }
  };

  const handleApproveResetRequest = async (request: PasswordResetRequestItem) => {
    setResolvingRequestId(request.id);
    setError(null);
    setFeedback(null);
    try {
      const resp = await authFetch(
        `/api/admin/password-reset-requests/${request.id}/approve`,
        { method: 'POST' }
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.temporaryPassword) {
        throw new Error(data?.error || 'Não foi possível aprovar a solicitação.');
      }
      setResetRequests((prev) => prev.filter((r) => r.id !== request.id));
      setCopiedTemporaryPassword(false);
      setTemporaryPasswordInfo({
        email: data.user?.email || request.email,
        temporaryPassword: data.temporaryPassword as string,
      });
    } catch (err: any) {
      setError(err?.message || 'Erro ao aprovar a solicitação.');
    } finally {
      setResolvingRequestId(null);
    }
  };

  const handleRejectResetRequest = async (request: PasswordResetRequestItem) => {
    setResolvingRequestId(request.id);
    setError(null);
    setFeedback(null);
    try {
      const resp = await authFetch(
        `/api/admin/password-reset-requests/${request.id}/reject`,
        { method: 'POST' }
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível recusar a solicitação.');
      }
      setResetRequests((prev) => prev.filter((r) => r.id !== request.id));
      setFeedback(`Solicitação de "${request.email}" recusada.`);
    } catch (err: any) {
      setError(err?.message || 'Erro ao recusar a solicitação.');
    } finally {
      setResolvingRequestId(null);
    }
  };

  const handleCopyTemporaryPassword = async () => {
    if (!temporaryPasswordInfo) return;
    try {
      await navigator.clipboard.writeText(temporaryPasswordInfo.temporaryPassword);
      setCopiedTemporaryPassword(true);
    } catch {
      setCopiedTemporaryPassword(false);
    }
  };

  const handleSaveRecoveryEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRecoveryEmail(true);
    setError(null);
    setFeedback(null);
    try {
      const resp = await authFetch('/api/auth/recovery-email', {
        method: 'PATCH',
        body: JSON.stringify({ recoveryEmail: recoveryEmail.trim() }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível salvar o e-mail de recuperação.');
      }
      const saved = (data.user?.recoveryEmail as string) || '';
      recoveryEmailTouchedRef.current = false;
      setRecoveryEmail(saved);
      setAccounts((prev) =>
        prev.map((u) => (u.id === currentUserId ? { ...u, recoveryEmail: saved } : u))
      );
      setFeedback(
        saved
          ? 'E-mail de recuperação salvo. Você receberá nele o link para redefinir sua senha de administrador.'
          : 'E-mail de recuperação removido.'
      );
    } catch (err: any) {
      setError(err?.message || 'Erro ao salvar o e-mail de recuperação.');
    } finally {
      setSavingRecoveryEmail(false);
    }
  };

  return (
    <div className="space-y-6">
      <ScreenBanner
        image="/images/contas-frota.webp"
        alt="Equipe de motoristas e gestores junto aos veículos da frota"
        eyebrow="Contas e Acessos"
        title="Equipe da Frota"
        subtitle="Motoristas, gestores e administradores do sistema."
      />
      <div>
        <div className="text-xs font-medium bdt-text-muted">
          Administração de Segurança e Perfis
        </div>
        <h1 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight">
          Contas e Níveis de Acesso
        </h1>
        <p className="mt-1 text-sm bdt-text-secondary">
          Gerencie motoristas, gestores de frota e administradores com permissões aplicadas diretamente no banco de dados.
        </p>
      </div>

      {/* Role Permissions Summary */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bdt-panel rounded-lg p-4 space-y-1">
          <div className="text-xs font-semibold" style={{ color: 'var(--accent-soft-text)' }}>
            Administrador
          </div>
          <p className="text-xs bdt-text-secondary leading-relaxed">
            Acesso completo: cria e gerencia contas, define níveis de acesso, visualiza toda a frota e libera veículos.
          </p>
        </div>
        <div className="bdt-panel rounded-lg p-4 space-y-1">
          <div className="text-xs font-semibold">Gestor de Frota</div>
          <p className="text-xs bdt-text-secondary leading-relaxed">
            Visualiza e audita todos os BDTs da frota, registra assinatura de gestor e define liberação de uso dos veículos.
          </p>
        </div>
        <div className="bdt-panel rounded-lg p-4 space-y-1">
          <div className="text-xs font-semibold">Motorista / Condutor</div>
          <p className="text-xs bdt-text-secondary leading-relaxed">
            Preenche inspeção diária e deslocamentos dos seus próprios BDTs, imprime relatórios e consulta apenas seus boletins.
          </p>
        </div>
      </section>

      {error && (
        <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {feedback && (
        <div className="bdt-panel-subtle p-3 rounded-md text-xs">
          {feedback}
        </div>
      )}

      {/* Password Reset Requests */}
      <section className="bdt-panel rounded-lg p-4 sm:p-5">
        <h2 className="text-sm font-semibold mb-4 pb-2 border-b bdt-border flex items-center gap-2">
          <KeyRound className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-soft-text)' }} />
          <span>Solicitações de Redefinição de Senha</span>
          {resetRequests.length > 0 && (
            <span className="text-xs font-medium bdt-text-muted">
              ({resetRequests.length} pendente{resetRequests.length > 1 ? 's' : ''})
            </span>
          )}
        </h2>

        {temporaryPasswordInfo && (
          <div className="mb-4 p-4 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 space-y-2">
            <div className="text-xs font-semibold text-amber-900 dark:text-amber-100">
              Senha temporária de {temporaryPasswordInfo.email}
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <code className="text-base sm:text-lg font-bold font-mono tracking-wider break-all">
                {temporaryPasswordInfo.temporaryPassword}
              </code>
              <button
                type="button"
                onClick={handleCopyTemporaryPassword}
                className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md min-h-[44px] sm:min-h-0"
              >
                {copiedTemporaryPassword ? (
                  <Check className="w-4 h-4 shrink-0" />
                ) : (
                  <Copy className="w-4 h-4 shrink-0" />
                )}
                <span>{copiedTemporaryPassword ? 'Copiada' : 'Copiar'}</span>
              </button>
              <button
                type="button"
                onClick={() => setTemporaryPasswordInfo(null)}
                className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium rounded-md bdt-text-secondary hover:opacity-80 min-h-[44px] sm:min-h-0"
              >
                <X className="w-4 h-4 shrink-0" />
                <span>Fechar</span>
              </button>
            </div>
            <p className="text-xs text-amber-900 dark:text-amber-100">
              Repasse esta senha ao usuário por um canal seguro. Ela é exibida uma única
              vez e o usuário será obrigado a trocá-la no primeiro login.
            </p>
          </div>
        )}

        {loadingRequests ? (
          <p className="text-xs bdt-text-muted">Carregando solicitações...</p>
        ) : resetRequests.length === 0 ? (
          <p className="text-xs bdt-text-muted">
            Nenhuma solicitação pendente. Quando um usuário usar “Esqueci minha senha” na
            tela de login, o pedido aparece aqui.
          </p>
        ) : (
          <ul className="divide-y bdt-border">
            {resetRequests.map((request) => (
              <li
                key={request.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center gap-3"
              >
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold">
                    {request.name}{' '}
                    <span className="font-normal bdt-text-muted">
                      ({formatRoleLabel(request.role)})
                    </span>
                  </div>
                  <div className="font-mono text-xs bdt-text-muted break-all">
                    {request.email}
                  </div>
                  <div className="text-xs bdt-text-muted">
                    Solicitado em{' '}
                    {new Date(request.createdAt).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={resolvingRequestId === request.id}
                    onClick={() => handleApproveResetRequest(request)}
                    className="bdt-btn-primary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md disabled:opacity-60 min-h-[44px] sm:min-h-0"
                  >
                    <Check className="w-4 h-4 shrink-0" />
                    <span>
                      {resolvingRequestId === request.id
                        ? 'Aprovando...'
                        : 'Aprovar e gerar senha temporária'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={resolvingRequestId === request.id}
                    onClick={() => handleRejectResetRequest(request)}
                    className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md disabled:opacity-60 min-h-[44px] sm:min-h-0"
                  >
                    <X className="w-4 h-4 shrink-0" />
                    <span>Recusar</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Admin Recovery Email */}
      <section className="bdt-panel rounded-lg p-4 sm:p-5">
        <h2 className="text-sm font-semibold mb-2 pb-2 border-b bdt-border flex items-center gap-2">
          <Mail className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-soft-text)' }} />
          <span>Meu E-mail de Recuperação (Administrador)</span>
        </h2>
        <p className="text-xs bdt-text-secondary leading-relaxed mb-4">
          Se você esquecer sua senha de administrador, o link de redefinição (válido por
          30 minutos) será enviado para este e-mail. Deixe vazio e salve para remover.
        </p>
        <form
          onSubmit={handleSaveRecoveryEmail}
          className="grid grid-cols-1 md:grid-cols-12 gap-3"
        >
          <div className="md:col-span-9">
            <label className="block text-xs font-medium bdt-text-secondary mb-1">
              E-mail de recuperação
            </label>
            <input
              type="email"
              value={recoveryEmail}
              onChange={(e) => {
                recoveryEmailTouchedRef.current = true;
                setRecoveryEmail(e.target.value);
              }}
              placeholder="Ex: seu-email@gmail.com"
              className="w-full px-3 py-2 bdt-input rounded-md"
            />
          </div>
          <div className="md:col-span-3 flex items-end">
            <button
              type="submit"
              disabled={savingRecoveryEmail}
              className="w-full bdt-btn-primary px-4 py-2 text-sm font-semibold rounded-md disabled:opacity-60"
            >
              {savingRecoveryEmail ? 'Salvando...' : 'Salvar E-mail'}
            </button>
          </div>
        </form>
      </section>

      {/* Create New Account Form */}
      <section className="bdt-panel rounded-lg p-4 sm:p-5">
        <h2 className="text-sm font-semibold mb-4 pb-2 border-b bdt-border flex items-center gap-2">
          <UserPlus className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-soft-text)' }} />
          <span>Criar Nova Conta com Nível de Acesso</span>
        </h2>

        <form onSubmit={handleCreateAccount} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Nome Completo</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: João Ferreira"
              className="w-full px-3 py-2 bdt-input rounded-md"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium bdt-text-secondary mb-1">
              E-mail ou Usuário
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="joao.motorista"
              className="w-full px-3 py-2 bdt-input rounded-md"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Senha Inicial</label>
            <input
              type="password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mín. 10 caracteres"
              className="w-full px-3 py-2 bdt-input rounded-md"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Nível de Acesso</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 bdt-input rounded-md"
            >
              <option value="motorista">Motorista</option>
              <option value="gestor">Gestor de Frota</option>
              <option value="admin">Administrador</option>
            </select>
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={creating}
              className="w-full bdt-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-md disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{creating ? 'Criando...' : 'Criar Conta'}</span>
            </button>
          </div>
        </form>
      </section>

      <section className="bdt-panel rounded-lg p-4 sm:p-5">
        <h2 className="text-sm font-semibold mb-4 pb-2 border-b bdt-border">
          Redefinir Senha de Usuário
        </h2>
        <form onSubmit={handleResetPassword} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5">
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Conta</label>
            <select
              required
              value={resetUserId || ''}
              onChange={(e) => setResetUserId(Number(e.target.value))}
              className="w-full px-3 py-2 bdt-input rounded-md"
            >
              <option value="">Selecione a conta...</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name || acc.email} ({acc.email})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Nova Senha</label>
            <input
              type="password"
              required
              minLength={10}
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="Mín. 10 caracteres"
              className="w-full px-3 py-2 bdt-input rounded-md"
            />
          </div>
          <div className="md:col-span-3 flex items-end">
            <button
              type="submit"
              disabled={resettingPassword || !resetUserId}
              className="w-full bdt-btn-primary px-4 py-2 text-sm font-semibold rounded-md disabled:opacity-60"
            >
              {resettingPassword ? 'Redefinindo...' : 'Redefinir Senha'}
            </button>
          </div>
        </form>
      </section>

      {/* Accounts List: Mobile Stacked Cards + Desktop Table */}
      <section className="bdt-panel rounded-lg overflow-hidden">
        {/* Mobile stacked account cards */}
        <div className="md:hidden divide-y bdt-border">
          {loading ? (
            <div className="py-8 px-4 text-center text-xs bdt-text-muted">
              Carregando contas cadastradas...
            </div>
          ) : accounts.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs bdt-text-muted">
              Nenhuma conta encontrada.
            </div>
          ) : (
            accounts.map((acc) => {
              const isSelf = acc.id === currentUserId;
              const isBusy = updatingId === acc.id;
              return (
                <div key={acc.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">
                        {acc.name || acc.email}
                        {isSelf ? ' (Você)' : ''}
                      </div>
                      <div className="font-mono text-xs bdt-text-muted break-all">{acc.email}</div>
                    </div>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        acc.active
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {acc.active ? 'Ativa' : 'Desativada'}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch gap-2">
                    <select
                      aria-label={`Nível de acesso de ${acc.email}`}
                      disabled={isSelf || isBusy}
                      value={acc.role}
                      onChange={(e) => handleRoleChange(acc, e.target.value as UserRole)}
                      className="flex-1 px-3 py-2 bdt-input rounded-md"
                    >
                      <option value="motorista">Motorista</option>
                      <option value="gestor">Gestor de Frota</option>
                      <option value="admin">Administrador</option>
                    </select>

                    {!isSelf && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleActive(acc)}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] text-xs font-medium rounded-md border transition-colors ${
                          acc.active
                            ? 'bdt-btn-secondary hover:text-red-700 dark:hover:text-red-400'
                            : 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                        } disabled:opacity-50`}
                      >
                        {acc.active ? (
                          <>
                            <UserX className="w-4 h-4" />
                            <span>Desativar</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-4 h-4" />
                            <span>Reativar</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isSelf || isBusy}
                      title={
                        isSelf
                          ? 'Você não pode excluir a sua própria conta.'
                          : `Excluir a conta ${acc.email}`
                      }
                      onClick={() => openDeleteConfirmation(acc)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] text-xs font-medium rounded-md border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Excluir</span>
                    </button>
                  </div>
                  {isSelf && (
                    <p className="text-xs bdt-text-muted">
                      Você não pode excluir a sua própria conta.
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bdt-panel-subtle border-x-0 border-t-0 text-xs font-semibold bdt-text-secondary">
                <th className="py-3 px-4">Nome</th>
                <th className="py-3 px-3">E-mail / Usuário</th>
                <th className="py-3 px-3">Nível de Acesso</th>
                <th className="py-3 px-3">Situação</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y bdt-border text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-xs bdt-text-muted">
                    Carregando contas cadastradas...
                  </td>
                </tr>
              ) : accounts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-xs bdt-text-muted">
                    Nenhuma conta encontrada.
                  </td>
                </tr>
              ) : (
                accounts.map((acc) => {
                  const isSelf = acc.id === currentUserId;
                  const isBusy = updatingId === acc.id;
                  return (
                    <tr key={acc.id}>
                      <td className="py-3 px-4 text-xs font-semibold">
                        {acc.name || acc.email}
                        {isSelf ? ' (Você)' : ''}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs bdt-text-muted">{acc.email}</td>
                      <td className="py-3 px-3">
                        <select
                          aria-label={`Nível de acesso de ${acc.email}`}
                          disabled={isSelf || isBusy}
                          value={acc.role}
                          onChange={(e) => handleRoleChange(acc, e.target.value as UserRole)}
                          className="px-2.5 py-1 text-xs bdt-input rounded min-h-[34px]"
                        >
                          <option value="motorista">Motorista</option>
                          <option value="gestor">Gestor de Frota</option>
                          <option value="admin">Administrador</option>
                        </select>
                      </td>
                      <td className="py-3 px-3 text-xs font-medium">
                        <span
                          className={
                            acc.active
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }
                        >
                          {acc.active ? 'Ativa' : 'Desativada'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {!isSelf && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleActive(acc)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${
                              acc.active
                                ? 'bdt-btn-secondary hover:text-red-700 dark:hover:text-red-400'
                                : 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                            } disabled:opacity-50`}
                          >
                            {acc.active ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                <span>Desativar</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Reativar</span>
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isSelf || isBusy}
                          title={
                            isSelf
                              ? 'Você não pode excluir a sua própria conta.'
                              : `Excluir a conta ${acc.email}`
                          }
                          onClick={() => openDeleteConfirmation(acc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 ml-2 text-xs font-medium rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Excluir</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Delete account confirmation */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Excluir conta ${deleteTarget.email}`}
          onClick={closeDeleteConfirmation}
        >
          <div
            className="bdt-panel rounded-lg w-full max-w-md p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 shrink-0 text-red-600 dark:text-red-400" />
              <div className="min-w-0">
                <h2 className="text-base font-bold">Excluir conta</h2>
                <p className="text-sm bdt-text-secondary mt-1">
                  Você está prestes a excluir a conta de{' '}
                  <strong>{deleteTarget.name || deleteTarget.email}</strong> (
                  <span className="font-mono">{deleteTarget.email}</span>,{' '}
                  {formatRoleLabel(deleteTarget.role)}).
                </p>
              </div>
            </div>

            {deleteBulletinCount !== null ? (
              <div className="p-3 rounded-md border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-xs text-red-800 dark:text-red-200 space-y-2">
                <p>
                  <strong>
                    Esta conta possui {deleteBulletinCount} boletim(ns), que serão
                    apagados junto com ela
                  </strong>{' '}
                  — incluindo deslocamentos, fotos e assinaturas. Essa ação é
                  irreversível e não há como recuperar os boletins depois.
                </p>
                <p>
                  Se a intenção é só impedir o acesso mantendo o histórico,{' '}
                  <strong>desative a conta</strong> em vez de excluir.
                </p>
              </div>
            ) : (
              <p className="text-xs bdt-text-secondary leading-relaxed">
                A exclusão é <strong>irreversível</strong>: a conta perde o acesso
                imediatamente e não pode ser recuperada. Se a conta tiver boletins,
                eles também serão apagados — nesse caso pediremos uma confirmação
                adicional antes de excluir. Para apenas bloquear o acesso mantendo o
                histórico, prefira <strong>desativar</strong> a conta.
              </p>
            )}

            {deleteError && (
              <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200">
                {deleteError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 sm:justify-end">
              <button
                type="button"
                disabled={deleting}
                onClick={closeDeleteConfirmation}
                className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md disabled:opacity-60 min-h-[44px] sm:min-h-0"
              >
                <span>Cancelar</span>
              </button>
              {deleteBulletinCount !== null && deleteTarget.active && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeactivateInsteadOfDelete}
                  className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md disabled:opacity-60 min-h-[44px] sm:min-h-0"
                >
                  <UserX className="w-4 h-4 shrink-0" />
                  <span>Desativar em vez de excluir</span>
                </button>
              )}
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-md bg-red-700 text-white hover:bg-red-800 disabled:opacity-60 min-h-[44px] sm:min-h-0"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>
                  {deleting
                    ? 'Excluindo...'
                    : deleteBulletinCount !== null
                      ? `Excluir conta e ${deleteBulletinCount} boletim(ns)`
                      : 'Excluir conta'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
