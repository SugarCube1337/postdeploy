import { KafkaConnectionConfig, PostgresConnectionConfig } from "../config/types";

export type StepStatus = "PASS" | "FAIL";

export type StepResult = {
    status: StepStatus;
    durationMs: number;
    error?: string;
    details?: Record<string, unknown>;

    // NEW: сырой результат шага (для сохранения/сравнения)
    output?: unknown;
};

export interface StepContext {
    defaults: { timeoutMs: number; retries: number };

    postgresConnections: Record<string, PostgresConnectionConfig>;
    kafkaConnections: Record<string, KafkaConnectionConfig>;

    // NEW: общий контекст выполнения (shared state)
    state: Record<string, any>;

    log: (msg: string, meta?: Record<string, unknown>) => void;
}

export interface Step {
    name: string;
    run(ctx: StepContext): Promise<StepResult>;
}
