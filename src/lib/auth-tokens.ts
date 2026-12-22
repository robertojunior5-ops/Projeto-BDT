import crypto from 'node:crypto';

const configuredSessionSecret = process.env['SESSION_SECRET']?.trim();
if (
  process.env['NODE_ENV'] === 'production' &&
  (!configuredSessionSecret || configuredSessionSecret.length < 32)
) {
  console.error(
    'AVISO DE SEGURANÇA: configure SESSION_SECRET estável com pelo menos 32 caracteres; sem isso, sessões caem a cada reinício.'
  );
}
const SESSION_SECRET =
  configuredSessionSecret && configuredSessionSecret.length >= 32
    ? configuredSessionSecret
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

export interface SessionTokenPayload {
  userId: number;
  uid: string;
  email: string;
  name: string;
  role: 'admin' | 'gestor' | 'motorista';
  exp: number;
}

function scryptAsync(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt);
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = await scryptAsync(password, salt);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

function signSegment(data: string): string {
  return toBase64Url(crypto.createHmac('sha256', SESSION_SECRET).update(data).digest());
}

export function createAccessToken(user: {
  userId: number;
  uid: string;
  email: string;
  name: string;
  role: 'admin' | 'gestor' | 'motorista';
}): string {
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: SessionTokenPayload = {
    userId: user.userId,
    uid: user.uid,
    email: user.email,
    name: user.name,
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const body = toBase64Url(JSON.stringify(payload));
  const signature = signSegment(`${header}.${body}`);
  return `${header}.${body}.${signature}`;
}

export function verifyAccessToken(token: string): SessionTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  if (!header || !body || !sig) return null;

  const expectedSig = signSegment(`${header}.${body}`);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(body)) as SessionTokenPayload;
    if (
      typeof parsed?.userId !== 'number' ||
      typeof parsed?.uid !== 'string' ||
      typeof parsed?.email !== 'string' ||
      typeof parsed?.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
