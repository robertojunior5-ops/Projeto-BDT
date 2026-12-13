import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  createAccessToken,
  hashPassword,
  verifyPassword,
} from './src/lib/auth-tokens.ts';
import {
  DomainError,
  createBulletinWithTrips,
  createTripForUser,
  deleteBulletinForUser,
  deleteTripForUser,
  finalizeBulletinForUser,
  findUserByEmail,
  getBulletinWithTripsForUser,
  getUserByIdAndUid,
  listAllUserAccounts,
  listBulletinAuditLogsForUser,
  listBulletinsForUser,
  listTripsForUser,
  normalizeUserRole,
  queryAdminBulletinsReport,
  registerUserAccount,
  toAccountUser,
  updateBulletinDraftForUser,
  updateTripForUser,
  updateUserAccountByAdmin,
  type SanitizedBulletinPayload,
  type SanitizedTripPayload,
} from './src/db/bdtRepository.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '4mb' }));

interface CachedTrafficEntry {
  expiresAt: number;
  payload: unknown;
}

const LIVE_CACHE_TTL_MS = 2 * 60 * 1000;
const liveTrafficCache = new Map<string, CachedTrafficEntry>();

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw === 'GEMINI_API_KEY_MISSING') {
    return {
      status: 503,
      message: 'Chave da API Gemini não configurada no servidor (Settings > Secrets).',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Cota da API Gemini temporariamente excedida. Aguarde alguns instantes ou verifique seu plano/chave em Settings > Secrets. A telemetria climática em tempo real segue ativa.',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message:
        'Chave da API Gemini inválida ou sem permissão. Verifique a configuração em Settings > Secrets.',
    };
  }
  if (raw.includes('404') || raw.includes('NOT_FOUND')) {
    return {
      status: 502,
      message: 'Modelo de consulta de tráfego indisponível no momento.',
    };
  }
  return {
    status: 500,
    message: 'Falha temporária ao consultar boletins de tráfego na web.',
  };
}

function mapWeatherCodeToPortuguese(code: number | undefined): {
  label: string;
  risk: 'Seco' | 'Pista Molhada' | 'Visibilidade Reduzida';
} {
  if (code === undefined || code === null) {
    return { label: 'Tempo estável', risk: 'Seco' };
  }
  if (code === 0) return { label: 'Céu limpo', risk: 'Seco' };
  if (code <= 3) return { label: 'Parcialmente nublado', risk: 'Seco' };
  if (code === 45 || code === 48) return { label: 'Neblina / Nevoeiro', risk: 'Visibilidade Reduzida' };
  if (code >= 51 && code <= 67) return { label: 'Chuva / Garoa', risk: 'Pista Molhada' };
  if (code >= 80 && code <= 82) return { label: 'Pancadas de chuva', risk: 'Pista Molhada' };
  if (code >= 95) return { label: 'Tempestade', risk: 'Pista Molhada' };
  return { label: 'Nublado', risk: 'Seco' };
}

interface CorridorInput {
  id: string;
  name: string;
  highwayCode: string;
  region: string;
  segment: string;
  lat: number;
  lon: number;
}

async function fetchBatchWeather(corridors: CorridorInput[]) {
  if (!corridors.length) return [];
  const lats = corridors.map((c) => c.lat).join(',');
  const lons = corridors.map((c) => c.lon).join(',');
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,precipitation,weather_code,wind_speed_10m,visibility&timezone=America%2FSao_Paulo`;

  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!resp.ok) {
      return corridors.map(() => ({
        temperatureC: null,
        precipitationMm: null,
        windKmh: null,
        visibilityM: null,
        weatherLabel: 'Telemetria indisponível',
        pavementRisk: 'Seco' as const,
      }));
    }
    const raw = await resp.json();
    const list = Array.isArray(raw) ? raw : [raw];
    return corridors.map((_, idx) => {
      const current = list[idx]?.current;
      const mapped = mapWeatherCodeToPortuguese(current?.weather_code);
      const precipitation = typeof current?.precipitation === 'number' ? current.precipitation : null;
      const visibility = typeof current?.visibility === 'number' ? current.visibility : null;
      let risk = mapped.risk;
      if (precipitation !== null && precipitation > 0.2) risk = 'Pista Molhada';
      else if (visibility !== null && visibility < 3000) risk = 'Visibilidade Reduzida';

      return {
        temperatureC: typeof current?.temperature_2m === 'number' ? Math.round(current.temperature_2m) : null,
        precipitationMm: precipitation,
        windKmh: typeof current?.wind_speed_10m === 'number' ? Math.round(current.wind_speed_10m) : null,
        visibilityM: visibility,
        weatherLabel: mapped.label,
        pavementRisk: risk,
      };
    });
  } catch {
    return corridors.map(() => ({
      temperatureC: null,
      precipitationMm: null,
      windKmh: null,
      visibilityM: null,
      weatherLabel: 'Sem resposta meteorológica',
      pavementRisk: 'Seco' as const,
    }));
  }
}

async function fetchSingleLocationWeather(query: string) {
  try {
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=pt&format=json`;
    const geoResp = await fetch(geoUrl, { signal: AbortSignal.timeout(5000) });
    if (!geoResp.ok) return null;
    const geoData = await geoResp.json();
    const place = geoData?.results?.[0];
    if (!place) return null;

    const weatherResp = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,precipitation,weather_code,wind_speed_10m,visibility&timezone=America%2FSao_Paulo`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!weatherResp.ok) return null;
    const weatherJson = await weatherResp.json();
    const current = weatherJson?.current;
    if (!current) return null;

    const mapped = mapWeatherCodeToPortuguese(current.weather_code);
    return {
      temperatureC: typeof current.temperature_2m === 'number' ? Math.round(current.temperature_2m) : null,
      precipitationMm: typeof current.precipitation === 'number' ? current.precipitation : null,
      windKmh: typeof current.wind_speed_10m === 'number' ? Math.round(current.wind_speed_10m) : null,
      visibilityM: typeof current.visibility === 'number' ? current.visibility : null,
      weatherLabel: mapped.label,
      pavementRisk: mapped.risk,
    };
  } catch {
    return null;
  }
}

function extractJsonBlock(text: string): unknown {
  const trimmed = text.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const startObj = candidate.indexOf('{');
    const endObj = candidate.lastIndexOf('}');
    if (startObj !== -1 && endObj > startObj) {
      try {
        return JSON.parse(candidate.slice(startObj, endObj + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function extractGroundingSources(response: any) {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: { title: string; uri: string }[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (typeof uri === 'string' && uri.startsWith('http') && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        title: typeof title === 'string' && title.trim() ? title.trim() : uri,
        uri,
      });
    }
  }
  return sources.slice(0, 8);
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
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : new Date().toISOString().slice(0, 10);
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
    destination: sanitizeText(body.destination, 300),
    serviceOrderNumber: sanitizeText(body.serviceOrderNumber, 80),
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
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(fallbackMessage, err);
  const message = err instanceof Error ? err.message : fallbackMessage;
  res.status(500).json({ error: message });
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

app.post('/api/auth/register', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const name = sanitizeText(body.name, 120);
    const email = sanitizeText(body.email, 150).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';

    if (email.length < 3) {
      res.status(400).json({ error: 'Informe um e-mail ou usuário com pelo menos 3 caracteres.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 6 e 128 caracteres.' });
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
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 6 e 128 caracteres.' });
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
      res.status(400).json({ error: 'Informe o destino do deslocamento.' });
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
      res.status(400).json({ error: 'Informe o destino do deslocamento.' });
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

app.post('/api/traffic/weather', async (req, res) => {
  const corridors: CorridorInput[] = Array.isArray(req.body?.corridors)
    ? req.body.corridors.slice(0, 8)
    : [];

  if (corridors.length === 0) {
    res.status(400).json({ error: 'Informe ao menos um corredor viário.' });
    return;
  }

  const weatherList = await fetchBatchWeather(corridors);
  res.json({
    updatedAt: new Date().toISOString(),
    weatherList,
  });
});

app.post('/api/traffic/live', async (req, res) => {
  const corridors: CorridorInput[] = Array.isArray(req.body?.corridors) ? req.body.corridors.slice(0, 8) : [];
  const regionLabel = typeof req.body?.regionLabel === 'string' ? req.body.regionLabel : 'Brasil';
  const forceRefresh = Boolean(req.body?.force);

  if (corridors.length === 0) {
    res.status(400).json({ error: 'Informe ao menos um corredor viário para consultar.' });
    return;
  }

  const cacheKey = `${regionLabel}:${corridors.map((c) => c.id).join(',')}`;
  if (!forceRefresh) {
    const cached = liveTrafficCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }
  }

  const weatherList = await fetchBatchWeather(corridors);

  try {
    const ai = getGeminiClient();
    const nowStr = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const corridorPromptList = corridors
      .map((c, idx) => `${idx + 1}. id="${c.id}" | ${c.name} (${c.highwayCode}) — ${c.region} [${c.segment}]`)
      .join('\n');

    const prompt = `Você é um analista do Centro de Controle Operacional de Tráfego e Frotas.
Data/hora atual em Brasília: ${nowStr}.
Região monitorada: ${regionLabel}.

Pesquise na web notícias recentes, boletins da CET, COR-Rio, EcoPonte, CCR NovaDutra, Arteris, PRF, Concessionárias e alertas de trânsito de HOJE ou das últimas horas sobre as vias abaixo:
${corridorPromptList}

Retorne EXCLUSIVAMENTE um JSON válido (sem comentários nem texto fora do JSON) no formato exato:
{
  "advisory": "Resumo operacional geral da malha viária nesta região neste momento (1 a 2 frases objetivas em português).",
  "corridors": [
    {
      "corridorId": "id exato da lista acima",
      "severity": "livre" | "moderado" | "critico",
      "statusLabel": "Trânsito Livre" | "Trânsito Lento" | "Congestionado" | "Interdição Parcial" | "Atenção na Via",
      "estimatedDelay": "ex: +0 min" ou "+18 min",
      "averageSpeed": "ex: 72 km/h" ou "24 km/h",
      "summary": "Descrição objetiva da condição atual da via com base na busca em tempo real (máx 180 caracteres).",
      "incidents": ["lista curta de ocorrências reais encontradas na via hoje, obras, bloqueios ou fluxo normal"]
    }
  ]
}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const parsed = extractJsonBlock(response.text ?? '') as {
      advisory?: string;
      corridors?: Array<{
        corridorId?: string;
        severity?: string;
        statusLabel?: string;
        estimatedDelay?: string;
        averageSpeed?: string;
        summary?: string;
        incidents?: string[];
      }>;
    } | null;

    const sources = extractGroundingSources(response);

    if (!parsed || !Array.isArray(parsed.corridors)) {
      res.status(502).json({
        error: 'Não foi possível estruturar o boletim de tráfego em tempo real retornado pela consulta.',
        weatherList,
      });
      return;
    }

    const byId = new Map(parsed.corridors.map((item) => [item.corridorId, item]));
    const merged = corridors.map((c, idx) => {
      const found = byId.get(c.id) ?? parsed.corridors?.[idx];
      const rawSeverity = found?.severity;
      const severity =
        rawSeverity === 'livre' || rawSeverity === 'moderado' || rawSeverity === 'critico'
          ? rawSeverity
          : 'desconhecido';
      return {
        corridorId: c.id,
        corridorName: c.name,
        highwayCode: c.highwayCode,
        region: c.region,
        segment: c.segment,
        severity,
        statusLabel: found?.statusLabel || 'Sem confirmação recente',
        estimatedDelay: found?.estimatedDelay || '—',
        averageSpeed: found?.averageSpeed || '—',
        summary: found?.summary || 'Sem ocorrências registradas na busca recente.',
        incidents: Array.isArray(found?.incidents) ? found.incidents.slice(0, 4) : [],
        weather: weatherList[idx],
        updatedAt: new Date().toISOString(),
      };
    });

    const payload = {
      regionLabel,
      generatedAt: new Date().toISOString(),
      corridors: merged,
      sources,
      advisory: parsed.advisory || 'Boletim atualizado com dados de busca em tempo real e telemetria climática.',
    };

    liveTrafficCache.set(cacheKey, {
      expiresAt: Date.now() + LIVE_CACHE_TTL_MS,
      payload,
    });

    res.json(payload);
  } catch (error: unknown) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({
      error: formatted.message,
      weatherList,
    });
  }
});

app.post('/api/traffic/route-check', async (req, res) => {
  const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
  const origin = typeof req.body?.origin === 'string' ? req.body.origin.trim() : '';

  if (!query || query.length < 2) {
    res.status(400).json({ error: 'Informe uma via, rodovia ou endereço de destino válido.' });
    return;
  }

  const weather = await fetchSingleLocationWeather(query);

  try {
    const ai = getGeminiClient();
    const nowStr = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const routeText = origin ? `de "${origin}" até "${query}"` : `para a via/destino "${query}"`;

    const prompt = `Você é um analista de tráfego rodoviário e urbano para gestão de frotas.
Data/hora atual em Brasília: ${nowStr}.

Consulte informações recentes e alertas de trânsito de hoje sobre as condições das vias ${routeText}.
Retorne EXCLUSIVAMENTE um JSON válido no formato:
{
  "severity": "livre" | "moderado" | "critico",
  "statusLabel": "Trânsito Livre" | "Fluxo Moderado" | "Trânsito Intenso" | "Ocorrência / Bloqueio",
  "summary": "Resumo claro da situação atual da via/trajeto em português (máx 260 caracteres).",
  "incidents": ["ocorrências, obras, pontos de retenção ou trechos livres encontrados"],
  "recommendation": "Recomendação operacional prática para o motorista da frota (máx 180 caracteres)."
}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const parsed = extractJsonBlock(response.text ?? '') as {
      severity?: string;
      statusLabel?: string;
      summary?: string;
      incidents?: string[];
      recommendation?: string;
    } | null;

    const sources = extractGroundingSources(response);
    const rawSeverity = parsed?.severity;
    const severity =
      rawSeverity === 'livre' || rawSeverity === 'moderado' || rawSeverity === 'critico'
        ? rawSeverity
        : 'moderado';

    res.json({
      query,
      severity,
      statusLabel: parsed?.statusLabel || 'Condição Verificada',
      summary: parsed?.summary || (response.text ?? '').slice(0, 260),
      incidents: Array.isArray(parsed?.incidents) ? parsed.incidents.slice(0, 5) : [],
      recommendation:
        parsed?.recommendation || 'Manter atenção redobrada à sinalização e respeitar a distância de segurança.',
      weather,
      sources,
      checkedAt: new Date().toISOString(),
    });
  } catch (error: unknown) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({
      error: formatted.message,
      weather,
    });
  }
});

async function startServer() {
  const PORT = Number(process.env.PORT || 3000);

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
