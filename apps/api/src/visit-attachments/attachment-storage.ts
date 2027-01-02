import { Logger } from '@nestjs/common';

/**
 * Where a visit document's bytes actually live.
 *
 * Not in the platform database. A visit may carry ten files of two megabytes, and the free database holds half a
 * gigabyte in total: a few dozen fully-filed visits would fill it and take the whole site down with them. The bytes go
 * to Cloudflare R2 — ten gigabytes free, no card, no egress charge — and the database keeps only what a screen needs to
 * list a file: its name, its type, its size, its hash and who filed it.
 *
 * The bucket is private and stays private. Nothing here ever produces a public URL or a signed link that could be
 * forwarded: a read is the API fetching the object itself, after it has decided the caller may have it.
 *
 * Two implementations, and the environment decides which one runs:
 *   - `R2`     the real one, when the four R2_* variables are set.
 *   - `MEMORY` the test one, only when VISIT_ATTACHMENTS_STORAGE=memory and the process is not production. It keeps the
 *              bytes in this process, so the integration suite can prove the whole flow without an account.
 * With neither, there is no storage and the feature answers «مقفولة» rather than quietly falling back to the database.
 *
 * Every write and every read of a file goes through this provider. No route touches the local disk: the server on the
 * free host has a temporary filesystem that is wiped on every deploy.
 */
export interface AttachmentStorage {
  readonly kind: 'R2' | 'MEMORY';
  put(key: string, bytes: Buffer, mimeType: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  remove(key: string): Promise<void>;
}

/**
 * Deletes one object, trying twice.
 *
 * A delete that fails once is usually a blip on the way to the bucket, and a second try is cheap. A delete that fails
 * twice is a real leak: the caller records it on the file's own row (`orphanedAt`) and in the audit log, so the object
 * can be found and removed later instead of living on in a private bucket with nothing pointing at it.
 */
export async function removeObject(storage: AttachmentStorage | null, key: string): Promise<boolean> {
  if (!storage) return true;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await storage.remove(key);
      return true;
    } catch {
      // The second attempt is the last one; the caller decides what to record.
    }
  }
  return false;
}

/** The key an object is stored under: the clinic, the visit and the file's own id. Never a patient's name or phone. */
export function attachmentKey(organizationId: string, bookingId: string, attachmentId: string): string {
  return `visit-attachments/${organizationId}/${bookingId}/${attachmentId}`;
}

class MemoryStorage implements AttachmentStorage {
  readonly kind = 'MEMORY' as const;
  private readonly objects = new Map<string, Buffer>();
  async put(key: string, bytes: Buffer): Promise<void> {
    this.objects.set(key, Buffer.from(bytes));
  }
  async get(key: string): Promise<Buffer | null> {
    const found = this.objects.get(key);
    return found ? Buffer.from(found) : null;
  }
  async remove(key: string): Promise<void> {
    this.objects.delete(key);
  }
}

interface R2Config {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/** The four values, or null when any of them is missing: a half-configured bucket is not a bucket. */
export function r2Config(env: NodeJS.ProcessEnv = process.env): R2Config | null {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const bucket = env.R2_BUCKET?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  if (!accountId || !bucket || !accessKeyId || !secretAccessKey) return null;
  return { accountId, bucket, accessKeyId, secretAccessKey };
}

/** The R2 client is loaded on first use, so a deployment that never files a document never pays for the import. */
class R2Storage implements AttachmentStorage {
  readonly kind = 'R2' as const;
  private client: { send: (command: unknown) => Promise<unknown> } | null = null;
  private sdk: typeof import('@aws-sdk/client-s3') | null = null;

  constructor(private readonly config: R2Config) {}

  private async ready() {
    if (this.client && this.sdk) return { client: this.client, sdk: this.sdk };
    const sdk = await import('@aws-sdk/client-s3');
    const client = new sdk.S3Client({
      region: 'auto',
      endpoint: `https://${this.config.accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: this.config.accessKeyId, secretAccessKey: this.config.secretAccessKey },
      // R2 does not implement every S3 feature the SDK would otherwise use; these keep it on the plain path.
      forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
    this.sdk = sdk;
    this.client = client as unknown as { send: (command: unknown) => Promise<unknown> };
    return { client: this.client, sdk };
  }

  async put(key: string, bytes: Buffer, mimeType: string): Promise<void> {
    const { client, sdk } = await this.ready();
    await client.send(
      new sdk.PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        Body: bytes,
        ContentType: mimeType,
        // No public read: the object is reachable with the API's own credentials and by nothing else.
        ACL: 'private',
      }),
    );
  }

  async get(key: string): Promise<Buffer | null> {
    const { client, sdk } = await this.ready();
    try {
      const answer = (await client.send(new sdk.GetObjectCommand({ Bucket: this.config.bucket, Key: key }))) as {
        Body?: { transformToByteArray?: () => Promise<Uint8Array> };
      };
      const bytes = await answer.Body?.transformToByteArray?.();
      return bytes ? Buffer.from(bytes) : null;
    } catch (error) {
      if ((error as { name?: string }).name === 'NoSuchKey') return null;
      throw error;
    }
  }

  async remove(key: string): Promise<void> {
    const { client, sdk } = await this.ready();
    await client.send(new sdk.DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }));
  }
}

const logger = new Logger('VisitAttachmentStorage');
let cached: AttachmentStorage | null | undefined;

/** The one storage this process uses, resolved once: a bucket is not something to re-read on every request. */
export function attachmentStorage(env: NodeJS.ProcessEnv = process.env): AttachmentStorage | null {
  if (cached !== undefined) return cached;
  const config = r2Config(env);
  if (config) {
    cached = new R2Storage(config);
    return cached;
  }
  if (env.VISIT_ATTACHMENTS_STORAGE === 'memory' && env.NODE_ENV !== 'production') {
    cached = new MemoryStorage();
    logger.warn('visit attachments are using in-memory storage: tests and local runs only, nothing survives a restart');
    return cached;
  }
  cached = null;
  return cached;
}

/** A test that changes the environment may need the resolution to start again. */
export function resetAttachmentStorage(): void {
  cached = undefined;
}
