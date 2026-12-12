export interface StoredAssetPayload {
  storageKey: string;
  mimeType: string;
  data: Buffer;
}

export interface AssetStorage {
  readonly driver: 'local' | 's3';
  putObject(storageKey: string, data: Buffer, mimeType: string): Promise<void>;
  getObject(storageKey: string): Promise<Buffer | null>;
  deleteObject(storageKey: string): Promise<void>;
}
