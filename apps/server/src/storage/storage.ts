export interface StorageService {
  upload(path: string, data: Buffer, contentType: string): Promise<void>;
  download(path: string): Promise<Buffer>;
  getSignedUrl(path: string, expiresInSeconds: number): Promise<string>;
  getSignedUploadUrl(
    path: string,
    contentType: string,
    expiresInSeconds: number,
  ): Promise<string>;
  delete(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
}
