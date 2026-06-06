export interface TransactionClient {
  query<T = unknown>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface DatabaseClient extends TransactionClient {
  transaction<T>(handler: (client: TransactionClient) => Promise<T>): Promise<T>;
}

export class InMemoryTransactionalBoundary implements DatabaseClient {
  async query<T = unknown>(): Promise<{ rows: T[] }> {
    return { rows: [] };
  }

  async transaction<T>(handler: (client: TransactionClient) => Promise<T>): Promise<T> {
    return handler(this);
  }
}
