/**
 * Zero-dependency Web Push Cryptography (RFC 8291 aes128gcm + RFC 8292 VAPID ES256)
 * Powered exclusively by standard Web Crypto API (`crypto.subtle`) so the exact
 * same module runs seamlessly in both Node.js Express and Cloudflare Pages Functions.
 */

export interface VapidKeyPairRaw {
  publicKey: string; // Uncompressed 65-byte P-256 point (base64url)
  privateKey: string; // 32-byte P-256 scalar d (base64url)
}

export interface WebPushSubscriptionInput {
  id?: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface WebPushDispatchOutcome {
  ok: boolean;
  status: number;
  expired?: boolean;
  error?: string;
}

const textEncoder = new TextEncoder();

export function base64UrlEncode(input: Uint8Array | ArrayBuffer): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(input: string): Uint8Array {
  const cleaned = String(input || '')
    .trim()
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const padding = (4 - (cleaned.length % 4)) % 4;
  const base64 = cleaned + '='.repeat(padding);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/**
 * Generates a fresh P-256 VAPID key pair in standard base64url raw format.
 */
export async function generateVapidKeyPair(): Promise<VapidKeyPairRaw> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const rawPublic = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  const jwkPrivate = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  if (rawPublic.length !== 65 || rawPublic[0] !== 0x04 || !jwkPrivate.d) {
    throw new Error('FAILED_TO_GENERATE_VAPID_KEYS');
  }
  return {
    publicKey: base64UrlEncode(rawPublic),
    privateKey: jwkPrivate.d,
  };
}

/**
 * Imports a base64url VAPID keypair as an ECDSA P-256 signing CryptoKey.
 */
async function importVapidPrivateKey(keys: VapidKeyPairRaw): Promise<CryptoKey> {
  const pubBytes = base64UrlDecode(keys.publicKey);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('INVALID_VAPID_PUBLIC_KEY');
  }
  const privBytes = base64UrlDecode(keys.privateKey);
  if (privBytes.length !== 32) {
    throw new Error('INVALID_VAPID_PRIVATE_KEY');
  }
  const x = base64UrlEncode(pubBytes.slice(1, 33));
  const y = base64UrlEncode(pubBytes.slice(33, 65));
  const d = base64UrlEncode(privBytes);

  return crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d,
      ext: true,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

/**
 * Signs an RFC 8292 VAPID Authorization header (`vapid t=..., k=...`).
 */
export async function buildVapidAuthHeader(
  endpoint: string,
  vapidKeys: VapidKeyPairRaw,
  subject: string,
): Promise<string> {
  const parsedUrl = new URL(endpoint);
  const audience = `${parsedUrl.protocol}//${parsedUrl.host}`;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;

  const rawSub = String(subject || '').trim();
  const safeSub =
    rawSub.startsWith('mailto:') || rawSub.startsWith('https://')
      ? rawSub
      : rawSub.includes('@')
        ? `mailto:${rawSub}`
        : 'mailto:notifications@alsadiqoon.iq';

  const headerB64 = base64UrlEncode(
    textEncoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })),
  );
  const payloadB64 = base64UrlEncode(
    textEncoder.encode(
      JSON.stringify({
        aud: audience,
        exp,
        sub: safeSub,
      }),
    ),
  );

  const signingInput = `${headerB64}.${payloadB64}`;
  const privateKey = await importVapidPrivateKey(vapidKeys);
  const rawSignature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    textEncoder.encode(signingInput),
  );
  const signatureB64 = base64UrlEncode(rawSignature);
  const jwt = `${signingInput}.${signatureB64}`;
  return `vapid t=${jwt}, k=${vapidKeys.publicKey}`;
}

/**
 * Encrypts a push payload using RFC 8291 (`aes128gcm` content-coding).
 */
export async function encryptWebPushPayload(
  payloadText: string,
  p256dhBase64Url: string,
  authBase64Url: string,
): Promise<Uint8Array> {
  const uaPublicBytes = base64UrlDecode(p256dhBase64Url);
  const authSecretBytes = base64UrlDecode(authBase64Url);

  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('INVALID_SUBSCRIPTION_P256DH');
  }
  if (authSecretBytes.length !== 16) {
    throw new Error('INVALID_SUBSCRIPTION_AUTH');
  }

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(uaPublicBytes),
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    [],
  );

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const asPublicBytes = new Uint8Array(
    await crypto.subtle.exportKey('raw', asKeyPair.publicKey),
  );

  const ecdhSecretBuffer = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey },
    asKeyPair.privateKey,
    256,
  );

  const ecdhSecretKey = await crypto.subtle.importKey(
    'raw',
    ecdhSecretBuffer,
    'HKDF',
    false,
    ['deriveBits'],
  );

  const keyInfo = concatBytes(
    textEncoder.encode('WebPush: info\u0000'),
    uaPublicBytes,
    asPublicBytes,
  );

  const ikmBuffer = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(authSecretBytes),
      info: toArrayBuffer(keyInfo),
    },
    ecdhSecretKey,
    256,
  );

  const ikmKey = await crypto.subtle.importKey('raw', ikmBuffer, 'HKDF', false, [
    'deriveBits',
  ]);

  const salt = crypto.getRandomValues(new Uint8Array(16));

  const cekBits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(textEncoder.encode('Content-Encoding: aes128gcm\u0000')),
    },
    ikmKey,
    128,
  );

  const nonceBits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(textEncoder.encode('Content-Encoding: nonce\u0000')),
    },
    ikmKey,
    96,
  );

  const cekKey = await crypto.subtle.importKey(
    'raw',
    cekBits,
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );

  const plaintext = textEncoder.encode(payloadText);
  const paddedPlaintext = concatBytes(plaintext, new Uint8Array([0x02]));

  const ciphertextBuffer = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: nonceBits,
      tagLength: 128,
    },
    cekKey,
    toArrayBuffer(paddedPlaintext),
  );

  const recordSizeBytes = new Uint8Array(4);
  new DataView(recordSizeBytes.buffer).setUint32(0, 4096, false);

  const header = concatBytes(
    salt,
    recordSizeBytes,
    new Uint8Array([asPublicBytes.length]),
    asPublicBytes,
  );

  return concatBytes(header, new Uint8Array(ciphertextBuffer));
}

export function isAllowedPushEndpoint(rawEndpoint: string): boolean {
  try {
    const u = new URL(String(rawEndpoint || '').trim());
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.endsWith('.local') ||
      host.includes('[::1]')
    ) {
      return false;
    }
    return host.includes('.');
  } catch {
    return false;
  }
}

/**
 * Encrypts and delivers a single Web Push notification with high urgency and 28-day TTL.
 */
export async function sendWebPushMessage(
  subscription: WebPushSubscriptionInput,
  payload: Record<string, unknown>,
  vapidKeys: VapidKeyPairRaw,
  subject: string,
): Promise<WebPushDispatchOutcome> {
  if (!isAllowedPushEndpoint(subscription.endpoint)) {
    return { ok: false, status: 400, error: 'INVALID_PUSH_ENDPOINT' };
  }

  try {
    const payloadJson = JSON.stringify(payload);
    const bodyBytes = await encryptWebPushPayload(
      payloadJson,
      subscription.keys.p256dh,
      subscription.keys.auth,
    );
    const authorization = await buildVapidAuthHeader(
      subscription.endpoint,
      vapidKeys,
      subject,
    );

    const res = await fetch(subscription.endpoint, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '604800',
        Urgency: 'high',
      },
      body: toArrayBuffer(bodyBytes),
    });

    if (res.status === 201 || res.status === 200 || res.status === 202) {
      return { ok: true, status: res.status };
    }

    if (res.status === 404 || res.status === 410) {
      return { ok: false, status: res.status, expired: true, error: `HTTP_${res.status}:SUBSCRIPTION_EXPIRED` };
    }

    const errText = await res.text().catch(() => '');
    const cleanErr = errText.replace(/\s+/g, ' ').trim().slice(0, 140);
    return {
      ok: false,
      status: res.status,
      error: cleanErr ? `HTTP_${res.status}:${cleanErr}` : `HTTP_${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error: err instanceof Error ? err.message : 'PUSH_DISPATCH_ERROR',
    };
  }
}
