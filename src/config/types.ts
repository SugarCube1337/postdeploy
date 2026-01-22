export type AppConfig = {
    defaults?: { timeoutMs?: number; retries?: number };
    kafka?: { brokers: string[]; clientId: string; topicPrefix?: string };
    postgres?: { connectionString: string };
    steps: any[];
};
