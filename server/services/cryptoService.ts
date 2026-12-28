import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const KEY_PREFIX = 'enc:v1:';

export class CryptoService {
  private key: Buffer;

  constructor(keyMaterial?: string, keyFileDir?: string) {
    const envSecret = (keyMaterial ?? process.env.DB_ENCRYPTION_KEY ?? '').trim();
    if (envSecret.length > 0) {
      this.key = crypto.createHash('sha256').update(envSecret, 'utf8').digest();
      return;
    }

    const isVercel = Boolean(process.env.VERCEL);
    const dir = keyFileDir || (isVercel ? '/tmp' : path.resolve(process.cwd(), 'server/data'));
    if (isVercel && !keyFileDir) {
      console.warn(
        '[CryptoService] DB_ENCRYPTION_KEY is not set on Vercel; using ephemeral /tmp/.db.key. Set DB_ENCRYPTION_KEY in Vercel Environment Variables.'
      );
    }
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const keyFile = path.join(dir, '.db.key');
    if (fs.existsSync(keyFile)) {
      const hex = fs.readFileSync(keyFile, 'utf8').trim();
      if (/^[a-f0-9]{64}$/i.test(hex)) {
        this.key = Buffer.from(hex, 'hex');
        return;
      }
    }

    // Generate a random 256-bit local key if DB_ENCRYPTION_KEY is not configured
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(keyFile, generated.toString('hex'), { encoding: 'utf8', mode: 0o600 });
    try {
      fs.chmodSync(keyFile, 0o600);
    } catch {
      // Windows ACLs do not map POSIX chmod bits identically
    }
    this.key = generated;
  }

  public encrypt(plaintext: string | null | undefined): string {
    const value = plaintext ?? '';
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, this.key, iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${KEY_PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
  }

  public decrypt(ciphertext: string | null | undefined): string {
    if (!ciphertext) return '';
    if (!ciphertext.startsWith(KEY_PREFIX)) {
      return ciphertext;
    }
    const payload = ciphertext.slice(KEY_PREFIX.length);
    const parts = payload.split(':');
    if (parts.length !== 3) {
      throw new Error('Malformed encrypted payload.');
    }
    const iv = Buffer.from(parts[0], 'base64');
    const authTag = Buffer.from(parts[1], 'base64');
    const encrypted = Buffer.from(parts[2], 'base64');
    const decipher = crypto.createDecipheriv(ALGORITHM, this.key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  }

  public hashIdentifier(value: string): string {
    return crypto.createHmac('sha256', this.key).update(value.trim().toLowerCase()).digest('hex');
  }
}

export const cryptoService = new CryptoService();
