import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { BACKUP_APP_NAME, BACKUP_FORMAT_VERSION } from './src/types.ts';
import {
  createAccessToken,
  hashPassword,
  verifyPassword,
} from './src/lib/auth-tokens.ts';
import {
  DomainError,
  approvePasswordResetRequest,
  changeOwnPassword,
  consumePasswordResetToken,
  collectFullSystemSnapshot,
  createBulletinWithTrips,
  createPasswordResetRequest,
  createPasswordResetToken,
  ensurePasswordRecoverySchema,
  ensureSystemBackupSchema,
  getLastServerBackupAlertAt,
  getLatestServerBackup,
  recordServerBackupAlertSent,
  getServerBackupPayload,
  insertServerBackup,
  listServerBackups,
  invalidatePasswordResetToken,
  listPendingPasswordResetRequests,
  rejectPasswordResetRequest,
  updateRecoveryEmail,
  countUserAccounts,
  createTripForUser,
  deleteBulletinForUser,
  deleteUserAccountByAdmin,
  deleteTripForUser,
  exportFullSystemSnapshotForAdmin,
  finalizeBulletinForUser,
  findUserByEmail,
  getBulletinWithTripsForUser,
  getUserByIdAndUid,
  importFullSystemSnapshotForAdmin,
  listAllUserAccounts,
  listBulletinAuditLogsForUser,
  listBulletinsForUser,
  listTripsForUser,
  normalizeUserRole,
  queryAdminBulletinsReport,
  queryDailyVehicleTripsDashboard,
  recordBackupAuditEventForAdmin,
  registerUserAccount,
  resetUserPasswordByAdmin,
  toAccountUser,
  updateBulletinDraftForUser,
  updateTripForUser,
  updateUserAccountByAdmin,
  type FullSystemSnapshot,
  type SanitizedBulletinPayload,
  type SanitizedTripPayload,
} from './src/db/bdtRepository.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use('/api/admin/backup/import', express.json({ limit: '60mb' }));
app.use(express.json({ limit: '4mb' }));
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  next();
});

type RateBucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, RateBucket>();
function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= max;
}
function clientRateKey(req: express.Request, scope: string, identity = ''): string {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded || req.ip || 'unknown')
    .split(',')[0]
    .trim();
  return `${scope}:${ip}:${identity.toLowerCase()}`;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

function sanitizeText(value: unknown, maxLen = 500): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function sanitizeNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function sanitizePercent(value: unknown, fallback = 50): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, n));
}

function sanitizeIsoDate(value: unknown): string {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) return new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw new DomainError(400, 'Data inválida. Use o formato AAAA-MM-DD.');
  }
  return s;
}

function sanitizeCheckMap(input: unknown): Record<string, 'S' | 'N' | 'A' | ''> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const result: Record<string, 'S' | 'N' | 'A' | ''> = {};
  for (const [k, v] of Object.entries(input).slice(0, 150)) {
    const key = String(k).slice(0, 80);
    if (v === 'S' || v === 'N' || v === 'A' || v === '') {
      result[key] = v;
    }
  }
  return result;
}

function sanitizeFleetReleased(value: unknown): 'pendente' | 'liberado' | 'nao_liberado' {
  return value === 'liberado' || value === 'nao_liberado' ? value : 'pendente';
}

function sanitizeSeverity(value: unknown): 'livre' | 'moderado' | 'critico' | 'desconhecido' {
  return value === 'livre' || value === 'moderado' || value === 'critico' ? value : 'desconhecido';
}

const ALLOWED_SECTORS = new Set([
  'INFORMATICA',
  'REFRIGERAÇÃO',
  'DIRETORIA',
  'OUTROS',
  '',
]);

function sanitizeSector(value: unknown): string {
  const sector = sanitizeText(value, 120).toUpperCase();
  if (!ALLOWED_SECTORS.has(sector)) {
    throw new DomainError(
      400,
      'Selecione um setor válido: INFORMATICA, REFRIGERAÇÃO, DIRETORIA ou OUTROS.'
    );
  }
  return sector;
}

const MAX_PHOTO_DATA_URL_LENGTH = 700_000;
const VALID_IMAGE_DATA_URL = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

function sanitizeVehiclePhotos(input: unknown) {
  const result = {
    frente: '',
    lateralEsquerda: '',
    lateralDireita: '',
    traseira: '',
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return result;
  }
  const source = input as Record<string, unknown>;
  for (const key of ['frente', 'lateralEsquerda', 'lateralDireita', 'traseira'] as const) {
    const raw = source[key];
    if (typeof raw !== 'string' || !raw.trim()) {
      result[key] = '';
      continue;
    }
    const trimmed = raw.trim();
    if (!VALID_IMAGE_DATA_URL.test(trimmed)) {
      throw new DomainError(
        400,
        'Formato de foto inválido. Envie uma imagem JPEG, PNG ou WebP.'
      );
    }
    if (trimmed.length > MAX_PHOTO_DATA_URL_LENGTH) {
      throw new DomainError(
        400,
        'Uma das fotos excede o limite de tamanho permitido após compressão.'
      );
    }
    result[key] = trimmed;
  }
  return result;
}

function buildBulletinPayload(body: Record<string, any>): SanitizedBulletinPayload {
  const refueled = Boolean(body.refueled);
  return {
    bulletinNumber: sanitizeText(body.bulletinNumber, 80) || `BDT-${Date.now()}`,
    date: sanitizeIsoDate(body.date),
    plate: sanitizeText(body.plate, 20).toUpperCase(),
    model: sanitizeText(body.model, 120),
    color: sanitizeText(body.color, 60),
    year: sanitizeText(body.year, 20),
    currentKm: sanitizeNumber(body.currentKm, 0),
    driverName: sanitizeText(body.driverName, 150),
    sector: sanitizeSector(body.sector),
    fuelInitial: sanitizePercent(body.fuelInitial, 50),
    fuelFinal: sanitizePercent(body.fuelFinal, 50),
    refueled,
    refueledLiters: refueled ? sanitizeNumber(body.refueledLiters, 0) : 0,
    tiresJson: JSON.stringify(sanitizeCheckMap(body.tires)),
    checklistJson: JSON.stringify(sanitizeCheckMap(body.checklist)),
    vehiclePhotosJson: JSON.stringify(sanitizeVehiclePhotos(body.vehiclePhotos)),
    observations: sanitizeText(body.observations, 2000),
    fleetManagerSignature: sanitizeText(body.fleetManagerSignature, 150),
    fleetReleased: sanitizeFleetReleased(body.fleetReleased),
    notReleasedReason: sanitizeText(body.notReleasedReason, 500),
    residenceAddress: sanitizeText(body.residenceAddress, 300),
    residenceDepartureTime: sanitizeText(body.residenceDepartureTime, 20),
    residenceDepartureKm: sanitizeNumber(body.residenceDepartureKm, 0),
    companyArrivalTime: sanitizeText(body.companyArrivalTime, 20),
    companyArrivalKm: sanitizeNumber(body.companyArrivalKm, 0),
    team: sanitizeText(body.team, 300),
    driverSignature: sanitizeText(body.driverSignature, 150),
    additionalObservations: sanitizeText(body.additionalObservations, 2000),
  };
}

function buildTripPayload(body: Record<string, any>, fallbackOrder = 0): SanitizedTripPayload {
  return {
    orderIndex: sanitizeNumber(body.orderIndex, fallbackOrder),
    destination: sanitizeText(body.client ?? body.destination, 300),
    serviceOrderNumber: sanitizeText(body.location ?? body.serviceOrderNumber, 120),
    mechanic: sanitizeText(body.mechanic, 150),
    departureTime: sanitizeText(body.departureTime, 20),
    departureKm: sanitizeNumber(body.departureKm, 0),
    arrivalTime: sanitizeText(body.arrivalTime, 20),
    arrivalKm: sanitizeNumber(body.arrivalKm, 0),
    serviceExecuted: sanitizeText(body.serviceExecuted, 400),
    nextDepartureTime: sanitizeText(body.nextDepartureTime, 20),
    roadConditionSummary: sanitizeText(body.roadConditionSummary, 500),
    roadConditionSeverity: sanitizeSeverity(body.roadConditionSeverity),
  };
}

function handleRouteError(res: express.Response, err: unknown, fallbackMessage: string) {
  if (err instanceof DomainError) {
    res.status(err.status).json({ error: err.message, ...(err.details ?? {}) });
    return;
  }
  console.error(fallbackMessage, err);
  res.status(500).json({ error: fallbackMessage });
}

async function requireAdminUser(req: AuthRequest) {
  const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
  if (normalizeUserRole(dbUser.role) !== 'admin') {
    throw new DomainError(403, 'Acesso restrito a administradores.');
  }
  return dbUser;
}

async function requireSupervisorUser(req: AuthRequest) {
  const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
  const role = normalizeUserRole(dbUser.role);
  if (role !== 'admin' && role !== 'gestor') {
    throw new DomainError(403, 'Acesso restrito a administradores e gestores de frota.');
  }
  return dbUser;
}

app.get('/api/auth/bootstrap-status', async (_req, res) => {
  try {
    res.json({ registrationOpen: (await countUserAccounts()) === 0 });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao verificar o cadastro inicial.');
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const name = sanitizeText(body.name, 120);
    const email = sanitizeText(body.email, 150).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';

    if (!rateLimit(clientRateKey(req, 'register', email), 5, 60 * 60 * 1000)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde e tente novamente.' });
      return;
    }
    if (email.length < 3) {
      res.status(400).json({ error: 'Informe um e-mail ou usuário com pelo menos 3 caracteres.' });
      return;
    }
    if (password.length < 10 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 10 e 128 caracteres.' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const created = await registerUserAccount({
      name: name || email,
      email,
      passwordHash,
    });

    const role = normalizeUserRole(created.role);
    const token = createAccessToken({
      userId: created.id,
      uid: created.uid,
      email: created.email,
      name: created.name,
      role,
    });

    res.status(201).json({
      token,
      user: toAccountUser(created),
    });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao criar conta.');
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const email = sanitizeText(body.email, 150).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Informe usuário/e-mail e senha.' });
      return;
    }
    if (!rateLimit(clientRateKey(req, 'login', email), 10, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Muitas tentativas de login. Aguarde 15 minutos.' });
      return;
    }

    const found = await findUserByEmail(email);
    if (!found) {
      res.status(401).json({ error: 'Credenciais inválidas.' });
      return;
    }

    const valid = await verifyPassword(password, found.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Credenciais inválidas.' });
      return;
    }

    if (!found.active) {
      res.status(403).json({ error: 'Esta conta foi desativada pelo administrador.' });
      return;
    }

    const role = normalizeUserRole(found.role);
    const token = createAccessToken({
      userId: found.id,
      uid: found.uid,
      email: found.email,
      name: found.name,
      role,
    });

    res.json({
      token,
      user: toAccountUser(found),
    });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao autenticar.');
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    res.json({
      user: toAccountUser(dbUser),
    });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao validar sessão.');
  }
});

// ---------------------------------------------------------------------------
// Recuperação de senha (esqueci minha senha)
// ---------------------------------------------------------------------------

const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isValidEmailFormat(value: string): boolean {
  return value.length <= 254 && EMAIL_FORMAT.test(value);
}

function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Senha temporária legível (sem caracteres ambíguos), ex.: K7MP-4XQD-9RTA. */
function generateTemporaryPassword(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const pick = () => alphabet[crypto.randomInt(alphabet.length)];
  const group = () => Array.from({ length: 4 }, pick).join('');
  return `${group()}-${group()}-${group()}`;
}

/** Envio transacional via Brevo. Nunca loga chave, token ou corpo. */
async function sendBrevoEmail(input: {
  toEmail: string;
  subject: string;
  textContent: string;
  htmlContent: string;
}): Promise<void> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
  if (!apiKey || !senderEmail) {
    throw new Error(
      'Envio de e-mail não configurado: defina BREVO_API_KEY e BREVO_SENDER_EMAIL nos segredos do ambiente.'
    );
  }
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: 'Boletim Diário de Tráfego', email: senderEmail },
      to: [{ email: input.toEmail }],
      subject: input.subject,
      textContent: input.textContent,
      htmlContent: input.htmlContent,
    }),
  });
  if (!response.ok) {
    throw new Error(`Brevo recusou o envio do e-mail (HTTP ${response.status}).`);
  }
}

async function sendPasswordResetEmail(
  req: express.Request,
  toEmail: string,
  token: string
): Promise<void> {
  const appUrl = (process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host')}`).replace(
    /\/+$/,
    ''
  );
  const resetLink = `${appUrl}/?resetToken=${encodeURIComponent(token)}`;
  await sendBrevoEmail({
    toEmail,
    subject: 'Redefinição de senha — Boletim Diário de Tráfego',
    textContent:
      'Recebemos uma solicitação para redefinir a senha da sua conta de administrador no Boletim Diário de Tráfego.\n\n' +
      `Para criar uma nova senha, acesse o link abaixo (válido por 30 minutos e de uso único):\n${resetLink}\n\n` +
      'Se você não solicitou esta redefinição, ignore este e-mail; sua senha atual continua válida.',
    htmlContent:
      '<p>Recebemos uma solicitação para redefinir a senha da sua conta de administrador no <strong>Boletim Diário de Tráfego</strong>.</p>' +
      `<p><a href="${resetLink}">Clique aqui para criar uma nova senha</a> (link válido por 30 minutos e de uso único).</p>` +
      '<p>Se você não solicitou esta redefinição, ignore este e-mail; sua senha atual continua válida.</p>',
  });
}

app.post('/api/auth/forgot-password', async (req, res) => {
  // Resposta sempre genérica: nunca revela se a conta existe ou qual caminho
  // foi usado (e-mail para admin ou solicitação ao administrador).
  const genericResponse = {
    ok: true,
    message:
      'Se a conta existir, sua solicitação foi registrada. Administradores com e-mail de recuperação recebem um link por e-mail; os demais usuários devem aguardar o administrador aprovar a solicitação e repassar uma senha temporária.',
  };
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const email = sanitizeText(body.email, 150).toLowerCase();
    if (
      !rateLimit(clientRateKey(req, 'forgot-password', email), 5, 60 * 60 * 1000) ||
      !rateLimit(clientRateKey(req, 'forgot-password-ip'), 20, 60 * 60 * 1000)
    ) {
      // Mesmo no limite, mantém a resposta genérica para não vazar informação.
      res.json(genericResponse);
      return;
    }
    if (email.length >= 3) {
      await ensurePasswordRecoverySchema();
      const found = await findUserByEmail(email);
      if (found && found.active) {
        const isAdmin = normalizeUserRole(found.role) === 'admin';
        // Admin sem e-mail de recuperação cadastrado usa o e-mail definido na
        // configuração do servidor (ADMIN_RECOVERY_EMAIL), se houver. Isso evita
        // o beco sem saída de não conseguir logar para cadastrar o e-mail.
        const configuredRecoveryEmail = (process.env.ADMIN_RECOVERY_EMAIL || '')
          .trim()
          .toLowerCase();
        const recoveryEmail =
          (found.recoveryEmail || '').trim().toLowerCase() ||
          (isAdmin && isValidEmailFormat(configuredRecoveryEmail)
            ? configuredRecoveryEmail
            : '');
        if (isAdmin && isValidEmailFormat(recoveryEmail)) {
          const token = crypto.randomBytes(32).toString('base64url');
          const tokenHash = hashResetToken(token);
          const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
          await createPasswordResetToken(found.id, tokenHash, expiresAt);
          try {
            await sendPasswordResetEmail(req, recoveryEmail, token);
          } catch (mailError) {
            console.error(
              'Falha ao enviar e-mail de recuperação de senha do administrador; registrando solicitação pendente como alternativa:',
              mailError instanceof Error ? mailError.message : mailError
            );
            await invalidatePasswordResetToken(tokenHash).catch(() => undefined);
            await createPasswordResetRequest(found.id);
          }
        } else {
          await createPasswordResetRequest(found.id);
        }
      }
    }
  } catch (err) {
    console.error('Erro ao processar solicitação de recuperação de senha:', err);
  }
  res.json(genericResponse);
});

app.post('/api/auth/reset-password', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!rateLimit(clientRateKey(req, 'reset-password'), 10, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde 15 minutos e tente novamente.' });
      return;
    }
    if (password.length < 10 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 10 e 128 caracteres.' });
      return;
    }
    if (!token) {
      res.status(400).json({
        error: 'Link de redefinição inválido ou expirado. Solicite um novo link.',
      });
      return;
    }
    await ensurePasswordRecoverySchema();
    await consumePasswordResetToken(hashResetToken(token), await hashPassword(password));
    res.json({ ok: true, message: 'Senha redefinida com sucesso. Faça login com a nova senha.' });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao redefinir a senha.');
  }
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const currentPassword =
      typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (!rateLimit(clientRateKey(req, 'change-password', dbUser.email), 10, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde 15 minutos e tente novamente.' });
      return;
    }
    if (newPassword.length < 10 || newPassword.length > 128) {
      res.status(400).json({ error: 'A nova senha deve ter entre 10 e 128 caracteres.' });
      return;
    }
    if (!(await verifyPassword(currentPassword, dbUser.passwordHash))) {
      res.status(401).json({ error: 'Senha atual incorreta.' });
      return;
    }
    if (newPassword === currentPassword) {
      res.status(400).json({ error: 'A nova senha deve ser diferente da senha atual.' });
      return;
    }
    await ensurePasswordRecoverySchema();
    const updated = await changeOwnPassword(dbUser, await hashPassword(newPassword));
    res.json({ ok: true, user: updated });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao trocar a senha.');
  }
});

app.patch('/api/auth/recovery-email', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await requireAdminUser(req);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const recoveryEmail = sanitizeText(body.recoveryEmail, 254).toLowerCase();
    if (recoveryEmail && !isValidEmailFormat(recoveryEmail)) {
      res.status(400).json({ error: 'Informe um e-mail de recuperação válido ou deixe vazio para remover.' });
      return;
    }
    await ensurePasswordRecoverySchema();
    const updated = await updateRecoveryEmail(dbUser, recoveryEmail);
    res.json({ ok: true, user: updated });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao salvar o e-mail de recuperação.');
  }
});

app.get(
  '/api/admin/password-reset-requests',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      await requireAdminUser(req);
      await ensurePasswordRecoverySchema();
      const requests = await listPendingPasswordResetRequests();
      res.json({ requests });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao listar solicitações de redefinição de senha.');
    }
  }
);

app.post(
  '/api/admin/password-reset-requests/:id/approve',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const actor = await requireAdminUser(req);
      const requestId = Number(req.params.id);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        res.status(400).json({ error: 'Identificador de solicitação inválido.' });
        return;
      }
      await ensurePasswordRecoverySchema();
      const temporaryPassword = generateTemporaryPassword();
      const user = await approvePasswordResetRequest(
        requestId,
        actor,
        await hashPassword(temporaryPassword)
      );
      // A senha temporária é retornada uma única vez, só nesta resposta.
      res.json({ ok: true, user, temporaryPassword });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao aprovar a solicitação de redefinição de senha.');
    }
  }
);

app.post(
  '/api/admin/password-reset-requests/:id/reject',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const actor = await requireAdminUser(req);
      const requestId = Number(req.params.id);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        res.status(400).json({ error: 'Identificador de solicitação inválido.' });
        return;
      }
      await ensurePasswordRecoverySchema();
      await rejectPasswordResetRequest(requestId, actor);
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao recusar a solicitação de redefinição de senha.');
    }
  }
);

app.get('/api/users', requireAuth, async (req: AuthRequest, res) => {
  try {
    await requireAdminUser(req);
    const accounts = await listAllUserAccounts();
    res.json({ users: accounts });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao listar contas de acesso.');
  }
});

app.post('/api/users', requireAuth, async (req: AuthRequest, res) => {
  try {
    await requireAdminUser(req);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const name = sanitizeText(body.name, 120);
    const email = sanitizeText(body.email, 150).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const rawRole = body.role;

    if (rawRole !== 'admin' && rawRole !== 'gestor' && rawRole !== 'motorista') {
      res.status(400).json({ error: 'Selecione um nível de acesso válido (admin, gestor ou motorista).' });
      return;
    }
    if (email.length < 3) {
      res.status(400).json({ error: 'Informe um e-mail ou usuário com pelo menos 3 caracteres.' });
      return;
    }
    if (password.length < 10 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 10 e 128 caracteres.' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const created = await registerUserAccount({
      name: name || email,
      email,
      passwordHash,
      explicitRole: rawRole,
    });

    res.status(201).json({ user: toAccountUser(created) });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao criar conta de usuário.');
  }
});

app.patch('/api/users/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const actor = await requireAdminUser(req);
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: 'Identificador de usuário inválido.' });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    let nextRole: 'admin' | 'gestor' | 'motorista' | undefined;
    if (body.role !== undefined) {
      if (body.role !== 'admin' && body.role !== 'gestor' && body.role !== 'motorista') {
        res.status(400).json({ error: 'Nível de acesso inválido.' });
        return;
      }
      nextRole = body.role;
    }

    const nextActive = typeof body.active === 'boolean' ? body.active : undefined;
    const nextName = typeof body.name === 'string' ? sanitizeText(body.name, 120) : undefined;

    const updated = await updateUserAccountByAdmin(targetId, actor.id, {
      role: nextRole,
      active: nextActive,
      name: nextName,
    });
    res.json({ user: updated });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao atualizar conta de usuário.');
  }
});

app.patch('/api/users/:id/password', requireAuth, async (req: AuthRequest, res) => {
  try {
    await requireAdminUser(req);
    const targetId = Number(req.params.id);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const password = typeof body.password === 'string' ? body.password : '';
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: 'Identificador de usuário inválido.' });
      return;
    }
    if (password.length < 10 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 10 e 128 caracteres.' });
      return;
    }
    const updated = await resetUserPasswordByAdmin(targetId, await hashPassword(password));
    res.json({ user: updated });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao redefinir a senha do usuário.');
  }
});

app.delete('/api/users/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const actor = await requireAdminUser(req);
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: 'Identificador de usuário inválido.' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const confirmDeleteBulletins = body.confirmDeleteBulletins === true;
    const result = await deleteUserAccountByAdmin(targetId, actor, confirmDeleteBulletins);
    res.json({ ok: true, user: result.user, bulletinCount: result.bulletinCount });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao excluir conta de usuário.');
  }
});

app.get('/api/bulletins', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    const list = await listBulletinsForUser(dbUser);
    res.json({ bulletins: list });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao consultar boletins no banco de dados.');
  }
});

app.get('/api/admin/bulletins/report', requireAuth, async (req: AuthRequest, res) => {
  try {
    await requireSupervisorUser(req);

    const plate = sanitizeText(req.query.plate, 20).toUpperCase();
    const driverName = sanitizeText(req.query.driverName, 150);
    const rawStart = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const rawEnd = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';

    if (rawStart && !/^\d{4}-\d{2}-\d{2}$/.test(rawStart)) {
      res.status(400).json({ error: 'Data inicial inválida. Use o formato AAAA-MM-DD.' });
      return;
    }
    if (rawEnd && !/^\d{4}-\d{2}-\d{2}$/.test(rawEnd)) {
      res.status(400).json({ error: 'Data final inválida. Use o formato AAAA-MM-DD.' });
      return;
    }
    if (rawStart && rawEnd && rawStart > rawEnd) {
      res.status(400).json({ error: 'A data inicial não pode ser maior que a data final.' });
      return;
    }

    const status =
      rawStatus === 'rascunho' || rawStatus === 'finalizado' ? rawStatus : 'all';

    const report = await queryAdminBulletinsReport({
      plate,
      startDate: rawStart,
      endDate: rawEnd,
      driverName,
      status,
    });

    res.json(report);
  } catch (err) {
    handleRouteError(res, err, 'Erro ao gerar relatório administrativo de boletins.');
  }
});

// ---------------------------------------------------------------------------
// Backup automático do servidor (system_backups, payload criptografado)
// ---------------------------------------------------------------------------
//
// Diferente do backup em nuvem do navegador, este roda no servidor: uma
// verificação ~1min após a subida e depois de hora em hora gera um snapshot
// completo se o mais recente tiver 24h ou mais. O snapshot é gravado
// criptografado com AES-256-GCM (chave derivada por HKDF-SHA256 de
// BACKUP_ENCRYPTION_KEY, ou de SESSION_SECRET se aquela não existir) na
// tabela system_backups, com retenção dos últimos 14. Sem ator humano, não
// grava em audit_logs (que exige ator real); falhas vão para o log do
// servidor e, no máximo 1x/dia, para um e-mail de alerta ao administrador.
// O limite de alertas é persistente (tabela backup_alert_state, no mesmo
// schema dos backups) para valer entre instâncias e republicações, com o
// limite em memória apenas como fallback.

const SERVER_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const SERVER_BACKUP_RETENTION = 14;
const SERVER_BACKUP_CHECK_MS = 60 * 60 * 1000;

let serverBackupInFlight = false;
let serverBackupLastAlertAtMs = 0;
let serverBackupWeakKeyWarned = false;
let serverBackupDevelopmentNoticeLogged = false;

/**
 * A instância de preview/desenvolvimento do AI Studio usa um banco separado
 * (cloud_sql_development_database), onde o usuário pode não ter permissão
 * para criar o schema dos backups. Esse ambiente não deve gerar backup
 * agendado nem e-mail de alerta como se fosse produção; falhas manuais
 * continuam visíveis na tela e no log local.
 */
function isDevelopmentDatabase(): boolean {
  return /development/i.test(process.env.SQL_DB_NAME || '');
}

function logServerBackupDisabledInDevelopment(): void {
  if (serverBackupDevelopmentNoticeLogged) return;
  serverBackupDevelopmentNoticeLogged = true;
  console.log(
    'Backup automático do servidor desativado em ambiente de desenvolvimento ' +
      '(SQL_DB_NAME contém "development"); alertas por e-mail também estão desativados.'
  );
}

function serverBackupSecret(): string {
  const dedicated = process.env.BACKUP_ENCRYPTION_KEY?.trim();
  const secret = dedicated || process.env.SESSION_SECRET?.trim() || '';
  if (!secret) {
    throw new Error(
      'BACKUP_ENCRYPTION_KEY e SESSION_SECRET ausentes: sem segredo estável o backup do servidor não pode ser criptografado de forma recuperável.'
    );
  }
  if (secret.length < 32 && !serverBackupWeakKeyWarned) {
    serverBackupWeakKeyWarned = true;
    console.warn(
      'AVISO: o segredo usado para criptografar o backup do servidor tem menos de 32 caracteres. Defina BACKUP_ENCRYPTION_KEY com um valor longo e aleatório.'
    );
  }
  return secret;
}

function deriveServerBackupKey(secret: string, salt: Buffer): Buffer {
  return Buffer.from(
    crypto.hkdfSync('sha256', secret, salt, 'bdt-system-backup-v1', 32)
  );
}

function encryptServerBackupPayload(plaintext: string): string {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveServerBackupKey(serverBackupSecret(), salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return JSON.stringify({
    v: 1,
    alg: 'AES-256-GCM',
    kdf: 'HKDF-SHA256',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  });
}

function decryptServerBackupPayload(payload: string): string {
  let parsed: any;
  try {
    parsed = JSON.parse(payload);
  } catch {
    throw new Error('Payload do backup do servidor corrompido (JSON inválido).');
  }
  if (
    !parsed ||
    parsed.v !== 1 ||
    parsed.alg !== 'AES-256-GCM' ||
    typeof parsed.salt !== 'string' ||
    typeof parsed.iv !== 'string' ||
    typeof parsed.tag !== 'string' ||
    typeof parsed.data !== 'string'
  ) {
    throw new Error('Payload do backup do servidor em formato não suportado.');
  }
  const key = deriveServerBackupKey(
    serverBackupSecret(),
    Buffer.from(parsed.salt, 'base64')
  );
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(parsed.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
  try {
    return Buffer.concat([
      decipher.update(Buffer.from(parsed.data, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new Error(
      'Não foi possível descriptografar o backup do servidor. A chave (BACKUP_ENCRYPTION_KEY/SESSION_SECRET) pode ter mudado desde a geração.'
    );
  }
}

/** Envelope no mesmo formato do arquivo de backup (restaurável pela tela). */
function buildServerBackupEnvelope(snapshot: FullSystemSnapshot, exportedAt: string) {
  const data = {
    users: snapshot.users,
    bulletins: snapshot.bulletins,
    trips: snapshot.trips,
    vehicles: snapshot.vehicles,
    auditLogs: snapshot.auditLogs,
    settings: { themeId: 'claro-moderno', lastDarkThemeId: 'grafite-azul' },
  };
  const checksumSha256 = crypto
    .createHash('sha256')
    .update(JSON.stringify(data))
    .digest('hex');
  return {
    appName: BACKUP_APP_NAME,
    formatVersion: BACKUP_FORMAT_VERSION,
    encrypted: false as const,
    exportedAt,
    metadata: {
      appName: BACKUP_APP_NAME,
      formatVersion: BACKUP_FORMAT_VERSION,
      exportedAt,
      exportedBy: {
        uid: 'servidor',
        name: 'Backup automático do servidor',
        email: 'servidor',
        role: 'admin' as const,
      },
      counts: {
        users: data.users.length,
        bulletins: data.bulletins.length,
        trips: data.trips.length,
        vehicles: data.vehicles.length,
        auditLogs: data.auditLogs.length,
        settings: 1,
      },
      checksumSha256,
      source: 'local_file' as const,
    },
    data,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Horário legível em pt-BR (America/Sao_Paulo) a partir de um ISO/ms. */
function formatBackupAlertDateTime(value: string | number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

/**
 * Alerta de falha do backup do servidor por e-mail, no máximo 1x/dia.
 *
 * Antes de enviar: (1) reconsulta o último backup — se outra instância já
 * fez um backup com menos de 24h, não alerta (corrida/transiente); (2)
 * consulta o limite persistente em backup_alert_state — se já houve alerta
 * nas últimas 24h (de qualquer instância), não envia. Se a tabela de estado
 * estiver indisponível, cai para o limite em memória desta instância, sem
 * bloquear o alerta. Ao enviar, atualiza memória e registro persistente.
 */
async function maybeSendServerBackupFailureAlert(error: unknown): Promise<void> {
  if (isDevelopmentDatabase()) {
    logServerBackupDisabledInDevelopment();
    console.warn(
      'Alerta de falha de backup suprimido em desenvolvimento; erro registrado apenas localmente:',
      error instanceof Error ? error.message : error
    );
    return;
  }
  const toEmail = (process.env.ADMIN_RECOVERY_EMAIL || '').trim().toLowerCase();
  if (!isValidEmailFormat(toEmail)) return;
  const now = Date.now();
  if (now - serverBackupLastAlertAtMs < SERVER_BACKUP_INTERVAL_MS) return;
  try {
    // Reconsulta: a falha pode ter sido transitória ou de uma instância que
    // não enxergava o backup que outra já tinha criado.
    let latest: Awaited<ReturnType<typeof getLatestServerBackup>> = null;
    let latestLookupFailed = false;
    try {
      latest = await getLatestServerBackup();
    } catch (lookupError) {
      latestLookupFailed = true;
      console.warn(
        'Não foi possível consultar o último backup do servidor antes do alerta:',
        lookupError instanceof Error ? lookupError.message : lookupError
      );
    }
    const latestMs = latest ? Date.parse(latest.createdAt) : 0;
    if (latest && Number.isFinite(latestMs) && now - latestMs < SERVER_BACKUP_INTERVAL_MS) {
      console.log(
        'Alerta de falha de backup suprimido: já existe backup do servidor ' +
          `recente (id ${latest.id}, ${latest.createdAt}).`
      );
      return;
    }
    // Limite persistente (vale entre instâncias/republicações).
    try {
      const lastAlertAt = await getLastServerBackupAlertAt();
      const lastAlertMs = lastAlertAt ? Date.parse(lastAlertAt) : 0;
      if (lastAlertAt && Number.isFinite(lastAlertMs) && now - lastAlertMs < SERVER_BACKUP_INTERVAL_MS) {
        serverBackupLastAlertAtMs = lastAlertMs;
        console.log(
          'Alerta de falha de backup suprimido: já houve alerta nas últimas ' +
            `24h (último em ${lastAlertAt}).`
        );
        return;
      }
    } catch (stateError) {
      console.warn(
        'Tabela de estado do alerta de backup indisponível; usando apenas o ' +
          'limite em memória desta instância:',
        stateError instanceof Error ? stateError.message : stateError
      );
    }
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
    const failureAt = formatBackupAlertDateTime(now);
    const lastSuccess = latest
      ? `${formatBackupAlertDateTime(latest.createdAt)} (id ${latest.id})`
      : latestLookupFailed
        ? 'não foi possível consultar'
        : 'nenhum registrado';
    await sendBrevoEmail({
      toEmail,
      subject: 'Falha no backup automático — Boletim Diário de Tráfego',
      textContent:
        'O backup automático do servidor do Boletim Diário de Tráfego falhou.\n\n' +
        `Horário da falha: ${failureAt} (America/Sao_Paulo).\n` +
        `Último backup do servidor com sucesso: ${lastSuccess}.\n` +
        `Erro: ${message}\n\n` +
        'Verifique os logs do servidor e a tela de Backup do sistema. ' +
        'Este alerta é enviado no máximo uma vez por dia.',
      htmlContent:
        '<p>O backup automático do servidor do <strong>Boletim Diário de Tráfego</strong> falhou.</p>' +
        `<p>Horário da falha: ${escapeHtml(failureAt)} (America/Sao_Paulo).</p>` +
        `<p>Último backup do servidor com sucesso: ${escapeHtml(lastSuccess)}.</p>` +
        `<p>Erro: ${escapeHtml(message)}</p>` +
        '<p>Verifique os logs do servidor e a tela de Backup do sistema. ' +
        'Este alerta é enviado no máximo uma vez por dia.</p>',
    });
    serverBackupLastAlertAtMs = now;
    await recordServerBackupAlertSent(new Date(now).toISOString()).catch((recordError) =>
      console.warn(
        'Alerta de backup enviado, mas não foi possível registrar o envio ' +
          'na tabela backup_alert_state:',
        recordError instanceof Error ? recordError.message : recordError
      )
    );
  } catch (alertError) {
    console.error(
      'Falha ao enviar e-mail de alerta do backup do servidor:',
      alertError instanceof Error ? alertError.message : alertError
    );
  }
}

/**
 * Gera um backup do servidor se vencido (ou sempre, com force). Retorna o
 * registro criado ou null se ainda não venceu. Lança em caso de falha —
 * quem chama decide entre responder erro (rota manual) ou logar/alertar
 * (agendador).
 */
async function runServerBackupIfDue(force = false) {
  if (!force && isDevelopmentDatabase()) {
    logServerBackupDisabledInDevelopment();
    return null;
  }
  if (serverBackupInFlight) {
    if (force) {
      throw new DomainError(409, 'Já existe um backup do servidor em andamento.');
    }
    return null;
  }
  serverBackupInFlight = true;
  try {
    const schemaOk = await ensureSystemBackupSchema();
    if (!schemaOk) {
      throw new Error('Tabela system_backups indisponível (ver log de schema).');
    }
    if (!force) {
      const latest = await getLatestServerBackup();
      const latestMs = latest ? Date.parse(latest.createdAt) : 0;
      if (latest && Number.isFinite(latestMs) && Date.now() - latestMs < SERVER_BACKUP_INTERVAL_MS) {
        return null;
      }
    }
    const exportedAt = new Date().toISOString();
    const snapshot = await collectFullSystemSnapshot();
    const envelope = buildServerBackupEnvelope(snapshot, exportedAt);
    const plaintext = JSON.stringify(envelope);
    const record = await insertServerBackup(
      {
        createdAt: exportedAt,
        sizeBytes: Buffer.byteLength(plaintext, 'utf8'),
        checksum: envelope.metadata.checksumSha256,
        payload: encryptServerBackupPayload(plaintext),
      },
      SERVER_BACKUP_RETENTION
    );
    console.log(
      `Backup automático do servidor criado (id ${record.id}, ${record.sizeBytes} bytes, ${envelope.metadata.counts.bulletins} BDTs).`
    );
    return record;
  } finally {
    serverBackupInFlight = false;
  }
}

function scheduleServerBackups(): void {
  if (isDevelopmentDatabase()) {
    logServerBackupDisabledInDevelopment();
    return;
  }
  const check = () => {
    void runServerBackupIfDue(false).catch(async (error) => {
      console.error(
        'Falha no backup automático do servidor:',
        error instanceof Error ? error.message : error
      );
      await maybeSendServerBackupFailureAlert(error);
    });
  };
  setTimeout(check, 60 * 1000).unref?.();
  setInterval(check, SERVER_BACKUP_CHECK_MS).unref?.();
}

app.get('/api/admin/backup/server', requireAuth, async (req: AuthRequest, res) => {
  try {
    await requireAdminUser(req);
    await ensureSystemBackupSchema();
    const backups = await listServerBackups(SERVER_BACKUP_RETENTION);
    res.json({ backups });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao listar backups do servidor.');
  }
});

app.post('/api/admin/backup/server/run', requireAuth, async (req: AuthRequest, res) => {
  try {
    const actor = await requireAdminUser(req);
    const record = await runServerBackupIfDue(true);
    if (record) {
      await recordBackupAuditEventForAdmin(
        actor,
        'create_server_backup',
        `Backup do servidor gerado manualmente pelo administrador (id ${record.id}, ${record.sizeBytes} bytes).`,
        String(record.id)
      ).catch((auditError) =>
        console.error('Falha ao auditar backup manual do servidor:', auditError)
      );
    }
    res.json({ ok: true, backup: record });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao gerar backup do servidor.');
  }
});

app.get(
  '/api/admin/backup/server/:id/download',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const actor = await requireAdminUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Identificador de backup inválido.' });
        return;
      }
      await ensureSystemBackupSchema();
      const found = await getServerBackupPayload(id);
      if (!found) {
        res.status(404).json({ error: 'Backup do servidor não encontrado.' });
        return;
      }
      const plaintext = decryptServerBackupPayload(found.payload);
      const parsed = JSON.parse(plaintext);
      const actualChecksum = crypto
        .createHash('sha256')
        .update(JSON.stringify(parsed?.data ?? null))
        .digest('hex');
      if (found.record.checksum && actualChecksum !== found.record.checksum) {
        throw new Error('Checksum do backup do servidor divergente; download bloqueado.');
      }
      await recordBackupAuditEventForAdmin(
        actor,
        'download_server_backup',
        `Backup do servidor (id ${id}) baixado pelo administrador.`,
        String(id)
      ).catch((auditError) =>
        console.error('Falha ao auditar download de backup do servidor:', auditError)
      );
      const stamp = found.record.createdAt.replace(/[:.]/g, '-').slice(0, 19);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="bdt-backup-servidor-${stamp}.json"`
      );
      res.send(plaintext);
    } catch (err) {
      handleRouteError(res, err, 'Erro ao baixar backup do servidor.');
    }
  }
);

app.get('/api/admin/backup/export', requireAuth, async (req: AuthRequest, res) => {
  try {
    const actor = await requireAdminUser(req);
    const purpose =
      req.query.purpose === 'cloud'
        ? 'Snapshot gerado para backup em nuvem Firebase.'
        : req.query.purpose === 'safety'
        ? 'Snapshot automático de segurança antes de restauração.'
        : undefined;
    const snapshot = await exportFullSystemSnapshotForAdmin(actor, {
      recordAudit: true,
      auditDetails: purpose,
    });
    res.json({
      exportedAt: new Date().toISOString(),
      exportedBy: {
        uid: actor.uid,
        name: actor.name || actor.email,
        email: actor.email,
        role: normalizeUserRole(actor.role),
      },
      snapshot,
    });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao exportar backup completo do sistema.');
  }
});

app.post('/api/admin/backup/import', requireAuth, async (req: AuthRequest, res) => {
  try {
    const actor = await requireAdminUser(req);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const mode = body.mode === 'replace' ? 'replace' : body.mode === 'merge' ? 'merge' : null;
    if (!mode) {
      res.status(400).json({ error: 'Modo de importação inválido. Use Substituir ou Mesclar.' });
      return;
    }

    const source = body.source === 'cloud' ? 'cloud' : 'file';
    const data = body.data && typeof body.data === 'object' ? body.data : null;
    if (
      !data ||
      !Array.isArray(data.users) ||
      !Array.isArray(data.bulletins) ||
      !Array.isArray(data.trips) ||
      !Array.isArray(data.auditLogs)
    ) {
      res.status(400).json({
        error: 'Estrutura de dados do backup inválida: coleções obrigatórias ausentes.',
      });
      return;
    }

    const result = await importFullSystemSnapshotForAdmin(actor, {
      mode,
      source,
      users: data.users,
      bulletins: data.bulletins,
      trips: data.trips,
      auditLogs: data.auditLogs,
      settingsApplied: Boolean(body.settingsApplied),
    });

    res.json(result);
  } catch (err) {
    handleRouteError(res, err, 'Erro ao importar dados de backup.');
  }
});

app.post('/api/admin/backup/audit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const actor = await requireAdminUser(req);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const allowedActions = new Set([
      'export_backup',
      'import_backup',
      'restore_backup',
      'create_cloud_backup',
      'create_auto_cloud_backup',
      'download_cloud_backup',
      'delete_cloud_backup',
      'create_server_backup',
      'download_server_backup',
    ]);
    const action = typeof body.action === 'string' ? body.action.trim() : '';
    if (!allowedActions.has(action)) {
      res.status(400).json({ error: 'Ação de auditoria de backup inválida.' });
      return;
    }
    const details = sanitizeText(body.details, 500) || `Operação de backup: ${action}`;
    const entityId = sanitizeText(body.entityId, 120);
    await recordBackupAuditEventForAdmin(actor, action as any, details, entityId || undefined);
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao registrar auditoria de backup.');
  }
});

app.get('/api/bulletins/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = sanitizeText(req.params.id, 120);
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    const result = await getBulletinWithTripsForUser(dbUser, id);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err, 'Erro ao consultar boletim no banco de dados.');
  }
});

app.get('/api/bulletins/:id/audit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = sanitizeText(req.params.id, 120);
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    const logs = await listBulletinAuditLogsForUser(dbUser, id);
    res.json({ logs });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao consultar histórico de auditoria do boletim.');
  }
});

app.post('/api/bulletins', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const payload = buildBulletinPayload(body);
    const rawTrips = Array.isArray(body.initialTrips) ? body.initialTrips.slice(0, 100) : [];
    const initialTrips = rawTrips
      .map((t: any, idx: number) => buildTripPayload(t && typeof t === 'object' ? t : {}, idx + 1))
      .filter((t: SanitizedTripPayload) => t.destination.length > 0);

    const created = await createBulletinWithTrips(dbUser, payload, initialTrips);
    res.status(201).json({ bulletin: created });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao salvar boletim no banco de dados.');
  }
});

app.put('/api/bulletins/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = sanitizeText(req.params.id, 120);
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const payload = buildBulletinPayload(body);
    const updated = await updateBulletinDraftForUser(dbUser, id, payload);
    res.json({ bulletin: updated });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao atualizar boletim no banco de dados.');
  }
});

app.post('/api/bulletins/:id/finalize', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = sanitizeText(req.params.id, 120);
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const payload = buildBulletinPayload(body);
    const finalized = await finalizeBulletinForUser(dbUser, id, payload);
    res.json({ bulletin: finalized });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao finalizar boletim no banco de dados.');
  }
});

app.delete('/api/bulletins/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = sanitizeText(req.params.id, 120);
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    await deleteBulletinForUser(dbUser, id);
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao excluir boletim do banco de dados.');
  }
});

app.get('/api/bulletins/:id/trips', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = sanitizeText(req.params.id, 120);
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    const list = await listTripsForUser(dbUser, id);
    res.json({ trips: list });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao consultar deslocamentos no banco de dados.');
  }
});

app.post('/api/bulletins/:id/trips', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bulletinId = sanitizeText(req.params.id, 120);
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const tripPayload = buildTripPayload(body, 0);
    if (!tripPayload.destination) {
      res.status(400).json({ error: 'Informe o cliente do deslocamento.' });
      return;
    }
    const created = await createTripForUser(dbUser, bulletinId, tripPayload);
    res.status(201).json({ trip: created });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao salvar deslocamento no banco de dados.');
  }
});

app.put('/api/bulletins/:id/trips/:tripId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bulletinId = sanitizeText(req.params.id, 120);
    const tripId = sanitizeText(req.params.tripId, 120);
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const tripPayload = buildTripPayload(body, 0);
    if (!tripPayload.destination) {
      res.status(400).json({ error: 'Informe o cliente do deslocamento.' });
      return;
    }
    const updated = await updateTripForUser(dbUser, bulletinId, tripId, tripPayload);
    res.json({ trip: updated });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao atualizar deslocamento no banco de dados.');
  }
});

app.delete('/api/bulletins/:id/trips/:tripId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bulletinId = sanitizeText(req.params.id, 120);
    const tripId = sanitizeText(req.params.tripId, 120);
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    await deleteTripForUser(dbUser, bulletinId, tripId);
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, err, 'Erro ao excluir deslocamento do banco de dados.');
  }
});

app.get('/api/dashboard/daily-trips', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByIdAndUid(req.user!.userId, req.user!.uid);
    const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const dateIso = rawDate || new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
      res.status(400).json({ error: 'Data inválida. Use o formato AAAA-MM-DD.' });
      return;
    }
    const dashboard = await queryDailyVehicleTripsDashboard(dbUser, dateIso);
    res.json(dashboard);
  } catch (err) {
    handleRouteError(res, err, 'Erro ao carregar o painel diário de deslocamentos.');
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Rota de API não encontrada.' });
});

async function startServer() {
  const PORT = Number(process.env.PORT || 3000);

  // Idempotente e sem derrubar o servidor em caso de falha (loga o erro).
  await ensurePasswordRecoverySchema();
  await ensureSystemBackupSchema();
  scheduleServerBackups();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
