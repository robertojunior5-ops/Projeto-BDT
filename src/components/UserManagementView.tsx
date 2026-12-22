import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, UserCheck, UserPlus, UserX } from 'lucide-react';
import { authFetch, formatRoleLabel } from '../lib/authClient';
import type { AccountUser, UserRole } from '../types';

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

  return (
    <div className="space-y-6">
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
                  </div>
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
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
