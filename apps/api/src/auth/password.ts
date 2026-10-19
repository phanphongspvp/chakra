import { hash, verify } from '@node-rs/argon2';

export function hashPassword(password: string) {
  // Giá trị 2 là Argon2id; enum const của thư viện không tương thích verbatimModuleSyntax.
  return hash(password, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

export function verifyPassword(encoded: string, password: string) {
  return verify(encoded, password);
}
