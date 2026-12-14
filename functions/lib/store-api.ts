// The reads and writes the shared storefront logic needs, so the same code serves the app's functions (req.swell,
// writes through write.ts) and its frontend's storefront routes for the embed blocks (@swell/apps-sdk's
// SwellBackendAPI). Both answer Swell's JSON. No imports: the frontend type-checks this without the functions runtime.
export interface StoreApi {
  get(path: string, query?: object): Promise<any>;
  post(path: string, data: unknown): Promise<any>;
  put(path: string, data: unknown): Promise<any>;
  delete(path: string): Promise<any>;
  settings(): Promise<any>;
}
