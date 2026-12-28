import {
  BACKUP_FORMAT_VERSION,
  type BackupEncryptedFileEnvelope,
  type BackupPlainFileEnvelope,
} from '../types';

const PBKDF2_ITERATIONS = 210_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

function ensureWebCrypto(): SubtleCrypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Web Crypto API indisponível neste navegador para criptografia de backup.');
  }
  return globalThis.crypto.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    throw new Error('Arquivo de backup inválido: bloco criptografado corrompido.');
  }
}

export async function computeSha256Hex(text: string): Promise<string> {
  const subtle = ensureWebCrypto();
  const encoded = new TextEncoder().encode(text);
  const digest = await subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveAesGcmKey(
  password: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  const subtle = ensureWebCrypto();
  const rawKey = await subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    rawKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    usage
  );
}

export async function encryptBackupPayload(
  plainEnvelope: BackupPlainFileEnvelope,
  password: string
): Promise<BackupEncryptedFileEnvelope> {
  // Espaços nas pontas são ignorados (na exportação e na importação);
  // o mínimo de 10 caracteres vale para a senha já sem esses espaços.
  const trimmedPassword = password.trim();
  if (trimmedPassword.length < 10) {
    throw new Error('Informe uma senha com pelo menos 10 caracteres para criptografar o backup.');
  }

  const subtle = ensureWebCrypto();
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const aesKey = await deriveAesGcmKey(trimmedPassword, salt, PBKDF2_ITERATIONS, ['encrypt']);

  const serialized = JSON.stringify(plainEnvelope);
  const plaintextBytes = new TextEncoder().encode(serialized);
  const ciphertextBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    aesKey,
    plaintextBytes
  );

  return {
    appName: plainEnvelope.appName,
    formatVersion: BACKUP_FORMAT_VERSION,
    encrypted: true,
    exportedAt: plainEnvelope.exportedAt,
    encryption: {
      algorithm: 'AES-GCM',
      kdf: 'PBKDF2',
      hash: 'SHA-256',
      iterations: PBKDF2_ITERATIONS,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
    },
    ciphertext: bytesToBase64(new Uint8Array(ciphertextBuffer)),
  };
}

export async function decryptBackupEnvelope(
  encryptedEnvelope: BackupEncryptedFileEnvelope,
  password: string
): Promise<BackupPlainFileEnvelope> {
  // Mesma regra da exportação: espaços nas pontas são ignorados. Arquivos
  // antigos com senha curta continuam abrindo (o mínimo só vale ao criar).
  const trimmedPassword = password.trim();
  if (!trimmedPassword) {
    throw new Error('Digite a senha para descriptografar o arquivo de backup.');
  }

  const spec = encryptedEnvelope.encryption;
  if (
    !spec ||
    spec.algorithm !== 'AES-GCM' ||
    spec.kdf !== 'PBKDF2' ||
    typeof spec.salt !== 'string' ||
    typeof spec.iv !== 'string' ||
    typeof encryptedEnvelope.ciphertext !== 'string'
  ) {
    throw new Error('Metadados de criptografia inválidos ou ausentes no arquivo.');
  }

  const iterations =
    typeof spec.iterations === 'number' && spec.iterations >= 10_000 && spec.iterations <= 2_000_000
      ? spec.iterations
      : PBKDF2_ITERATIONS;

  const salt = base64ToBytes(spec.salt);
  const iv = base64ToBytes(spec.iv);
  const ciphertext = base64ToBytes(encryptedEnvelope.ciphertext);

  const subtle = ensureWebCrypto();
  const aesKey = await deriveAesGcmKey(trimmedPassword, salt, iterations, ['decrypt']);

  try {
    const decryptedBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      aesKey,
      ciphertext.buffer as ArrayBuffer
    );
    const decodedText = new TextDecoder().decode(decryptedBuffer);
    return JSON.parse(decodedText) as BackupPlainFileEnvelope;
  } catch {
    throw new Error('Senha incorreta ou arquivo corrompido. Não foi possível descriptografar o backup.');
  }
}
