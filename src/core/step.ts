import { KafkaConnectionConfig, PostgresConnectionConfig } from "../config/types";

export type StepStatus = "PASS" | "FAIL";

export type StepResult = {
    status: StepStatus;
    durationMs: number;
    error?: string;
    details?: Record<string, unknown>;
    output?: unknown;
};

export interface StepContext {
    defaults: { timeoutMs: number; retries: number };
    postgresConnections: Record<string, PostgresConnectionConfig>;
    kafkaConnections: Record<string, KafkaConnectionConfig>;
    state: Record<string, any>;
    log: (msg: string, meta?: Record<string, unknown>) => void;
}

export interface Step {
    name: string;
    retryable?: boolean;
    run(ctx: StepContext): Promise<StepResult>;
}
