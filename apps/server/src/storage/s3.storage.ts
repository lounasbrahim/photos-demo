import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { StorageService } from "./storage";

export class S3Storage implements StorageService {
  private client: S3Client;
  // Separate client used only for the two getSignedUrl* methods below —
  // `config.endpoint` is what THIS SERVER uses to reach MinIO (often
  // "localhost", correct for a same-machine connection), but a signed URL
  // is handed to a *client* (browser/phone) that needs its own reachable
  // host — see config.publicEndpoint's own comment. Upload/download/delete/
  // exists stay on the internal client since those run server-side only.
  private publicClient: S3Client;
  private bucket: string;

  constructor(config: {
    endpoint: string;
    /** Host used when signing URLs handed to clients — defaults to
     * `endpoint` if omitted (previous behavior, unchanged for any setup
     * where the server's own address already is the public one). */
    publicEndpoint?: string;
    region: string;
    bucket: string;
    accessKey: string;
    secretKey: string;
  }) {
    const credentials = {
      accessKeyId: config.accessKey,
      secretAccessKey: config.secretKey,
    };
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      credentials,
      forcePathStyle: true, // Required for MinIO
    });
    this.publicClient = new S3Client({
      endpoint: config.publicEndpoint ?? config.endpoint,
      region: config.region,
      credentials,
      forcePathStyle: true,
    });
    this.bucket = config.bucket;
  }

  async upload(path: string, data: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: path,
        Body: data,
        ContentType: contentType,
      }),
    );
  }

  async download(path: string): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: path,
      }),
    );
    const stream = response.Body;
    if (!stream) throw new Error(`File not found: ${path}`);

    const chunks: Uint8Array[] = [];
    for await (const chunk of stream as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  async getSignedUrl(path: string, expiresInSeconds: number): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: path,
    });
    return getSignedUrl(this.publicClient, command, {
      expiresIn: expiresInSeconds,
    });
  }

  async getSignedUploadUrl(
    path: string,
    contentType: string,
    expiresInSeconds: number,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: path,
      ContentType: contentType,
    });
    return getSignedUrl(this.publicClient, command, {
      expiresIn: expiresInSeconds,
    });
  }

  async delete(path: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: path,
      }),
    );
  }

  async exists(path: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: path,
        }),
      );
      return true;
    } catch {
      return false;
    }
  }
}
