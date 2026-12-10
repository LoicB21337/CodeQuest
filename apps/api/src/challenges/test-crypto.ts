import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';

export function encryptionKey(): Buffer {
  const configured = process.env.HIDDEN_TESTS_ENCRYPTION_KEY;
  if (!configured) {
    throw new ServiceUnavailableException(
      'Hidden-test encryption is not configured.',
    );
  }
  let key: Buffer;
  if (/^[a-f\d]{64}$/i.test(configured)) {
    key = Buffer.from(configured, 'hex');
  } else {
    key = Buffer.from(configured, 'base64');
  }
  if (key.length !== 32) {
    throw new ServiceUnavailableException(
      'HIDDEN_TESTS_ENCRYPTION_KEY must contain exactly 32 bytes.',
    );
  }
  return key;
}

export function encryptJson(value: unknown): {
  ciphertext: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  tag: Uint8Array<ArrayBuffer>;
} {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(value), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    ciphertext: new Uint8Array(ciphertext),
    iv: new Uint8Array(iv),
    tag: new Uint8Array(cipher.getAuthTag()),
  };
}

export function decryptJson(
  ciphertext: Uint8Array<ArrayBufferLike>,
  iv: Uint8Array<ArrayBufferLike>,
  tag: Uint8Array<ArrayBufferLike>,
): unknown {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(iv),
  );
  decipher.setAuthTag(Buffer.from(tag));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(ciphertext)),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString('utf8'));
}
