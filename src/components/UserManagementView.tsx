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

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-medium text-slate-500">
          Administração de Segurança e Perfis
        </div>
        <h1 className="mt-1 text-2xl font-bold text-slate-900 tracking-tight">
          Contas e Níveis de Acesso
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Gerencie motoristas, gestores de frota e administradores com permissões aplicadas diretamente no banco de dados.
        </p>
      </div>

      {/* Role Permissions Summary */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <div className="text-xs font-semibold text-[#0B3B66]">Administrador</div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Acesso completo: cria e gerencia contas, define níveis de acesso, visualiza toda a frota e libera veículos.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <div className="text-xs font-semibold text-slate-900">Gestor de Frota</div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Visualiza e audita todos os BDTs da frota, registra assinatura de gestor e define liberação de uso dos veículos.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <div className="text-xs font-semibold text-slate-900">Motorista / Condutor</div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Preenche inspeção diária e deslocamentos dos seus próprios BDTs, imprime relatórios e consulta apenas seus boletins.
          </p>
        </div>
      </section>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
          {error}
        </div>
      )}

      {feedback && (
        <div className="p-3 bg-slate-100 border border-slate-200 rounded-md text-xs text-slate-800">
          {feedback}
        </div>
      )}

      {/* Create New Account Form */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-4 pb-2 border-b border-slate-200 flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#0B3B66]" />
          <span>Criar Nova Conta com Nível de Acesso</span>
        </h2>

        <form onSubmit={handleCreateAccount} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 mb-1">Nome Completo</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: João Ferreira"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              E-mail ou Usuário
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="joao.motorista"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Senha Inicial</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mín. 6 caracteres"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Nível de Acesso</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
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
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#0B3B66] text-white rounded-md hover:bg-[#082D4F] disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{creating ? 'Criando...' : 'Criar Conta'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Accounts Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Nome</th>
                <th className="py-3 px-3">E-mail / Usuário</th>
                <th className="py-3 px-3">Nível de Acesso</th>
                <th className="py-3 px-3">Situação</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-xs text-slate-500">
                    Carregando contas cadastradas...
                  </td>
                </tr>
              ) : accounts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-xs text-slate-500">
                    Nenhuma conta encontrada.
                  </td>
                </tr>
              ) : (
                accounts.map((acc) => {
                  const isSelf = acc.id === currentUserId;
                  const isBusy = updatingId === acc.id;
                  return (
                    <tr key={acc.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 text-xs font-semibold text-slate-900">
                        {acc.name || acc.email}
                        {isSelf ? ' (Você)' : ''}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600">{acc.email}</td>
                      <td className="py-3 px-3">
                        <select
                          aria-label={`Nível de acesso de ${acc.email}`}
                          disabled={isSelf || isBusy}
                          value={acc.role}
                          onChange={(e) => handleRoleChange(acc, e.target.value as UserRole)}
                          className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded disabled:bg-slate-100 disabled:text-slate-500"
                        >
                          <option value="motorista">Motorista</option>
                          <option value="gestor">Gestor de Frota</option>
                          <option value="admin">Administrador</option>
                        </select>
                      </td>
                      <td className="py-3 px-3 text-xs font-medium">
                        <span className={acc.active ? 'text-emerald-700' : 'text-red-700'}>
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
                                ? 'border-slate-300 bg-white text-slate-700 hover:bg-red-50 hover:text-red-700 hover:border-red-300'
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
