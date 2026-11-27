const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/** Generate a 256-bit cryptographically random URL-safe token. Never log or store raw. */
export function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

/** Generate a random opaque ID (128-bit URL-safe). */
export function generateId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

/** Compute SHA-256 hex digest of a string. */
export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Constant-time string equality via SHA-256 digest comparison.
 * Hashing first normalizes length so timing does not leak secret length.
 */
export async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

async function deriveMatchKey(matchSecret: string, giverId: string): Promise<CryptoKey> {
  if (!matchSecret || matchSecret.length < 16) {
    throw new Error('MATCH_SECRET is not configured');
  }
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(matchSecret),
    'HKDF',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: encoder.encode('secret-santa:match:v1'),
      info: encoder.encode(`giver:${giverId}`),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt a recipient ID for a specific giver using AES-GCM with a key derived via
 * HKDF(MATCH_SECRET, giverId), random 96-bit IV, and giverId as additional authenticated data.
 */
export async function encryptRecipient(
  matchSecret: string,
  giverId: string,
  recipientId: string
): Promise<{ ciphertext: string; iv: string }> {
  const key = await deriveMatchKey(matchSecret, giverId);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: encoder.encode(giverId),
    },
    key,
    encoder.encode(recipientId)
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(iv),
  };
}

/**
 * Decrypt a recipient ID exclusively for the authenticated giver.
 * Fails cryptographically if called with any other giverId or wrong MATCH_SECRET.
 */
export async function decryptRecipient(
  matchSecret: string,
  giverId: string,
  ciphertextB64: string,
  ivB64: string
): Promise<string> {
  const key = await deriveMatchKey(matchSecret, giverId);
  const iv = base64ToBytes(ivB64);
  const ciphertext = base64ToBytes(ciphertextB64);
  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: encoder.encode(giverId),
    },
    key,
    ciphertext
  );
  return decoder.decode(decrypted);
}
