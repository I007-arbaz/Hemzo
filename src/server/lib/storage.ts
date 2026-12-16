// Where uploaded images live: an S3-compatible bucket when S3_BUCKET is set (Railway, AWS S3, R2), else local disk.
import path from "node:path";
import fs from "node:fs/promises";
import { GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export interface FileStorage {
  put(name: string, data: Buffer, contentType: string): Promise<void>;
  /** Returns null when the file doesn't exist. */
  get(name: string): Promise<Uint8Array<ArrayBuffer> | null>;
}

class DiskStorage implements FileStorage {
  private dir = path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR ?? "uploads");

  async put(name: string, data: Buffer) {
    await fs.mkdir(/*turbopackIgnore: true*/ this.dir, { recursive: true });
    await fs.writeFile(path.join(/*turbopackIgnore: true*/ this.dir, name), data);
  }
  async get(name: string) {
    try {
      return new Uint8Array(await fs.readFile(path.join(/*turbopackIgnore: true*/ this.dir, name)));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }
}

class S3Storage implements FileStorage {
  private client: S3Client;

  constructor(private bucket: string) {
    const accessKeyId = process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
    this.client = new S3Client({
      region: process.env.S3_REGION || "auto",
      // Leave S3_ENDPOINT unset on AWS
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
      // Without keys the SDK uses its default chain, e.g. an IAM role on AWS
      credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
      // Not every S3-compatible service accepts the SDK's newer default checksums
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }
  private key(name: string) {
    return `uploads/${name}`;
  }
  async put(name: string, data: Buffer, contentType: string) {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: this.key(name), Body: data, ContentType: contentType }));
  }
  async get(name: string) {
    try {
      const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: this.key(name) }));
      return new Uint8Array(await res.Body!.transformToByteArray());
    } catch (e) {
      if (e instanceof NoSuchKey) return null;
      throw e;
    }
  }
}

export const storage: FileStorage = process.env.S3_BUCKET ? new S3Storage(process.env.S3_BUCKET) : new DiskStorage();
