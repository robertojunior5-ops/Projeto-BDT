import type { AccountUser, UserRole } from '../types';

export type AuthUser = AccountUser;

let inMemoryToken: string | null = null;

export function clearAccessToken(): void {
  inMemoryToken = null;
}

export function formatRoleLabel(role: UserRole): string {
  if (role === 'admin') return 'Administrador';
  if (role === 'gestor') return 'Gestor de Frota';
  return 'Motorista';
}

export async function loginWithCredentials(email: string, password: string): Promise<AuthUser> {
  const resp = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.token || !data?.user) {
    throw new Error(data?.error || 'Não foi possível entrar. Verifique suas credenciais.');
  }
  inMemoryToken = data.token as string;
  return data.user as AuthUser;
}

export async function registerWithCredentials(
  name: string,
  email: string,
  password: string
): Promise<AuthUser> {
  const resp = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.token || !data?.user) {
    throw new Error(data?.error || 'Não foi possível criar a conta.');
  }
  inMemoryToken = data.token as string;
  return data.user as AuthUser;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!inMemoryToken) {
    throw new Error('Sessão expirada. Faça login para acessar o banco de dados.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${inMemoryToken}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
