export type StepStatus = "PASS" | "FAIL";

export interface StepResult {
    status: StepStatus;
    details?: Record<string, unknown>;
    error?: string; //error?: { message: string }
    durationMs: number;
}

export interface StepContext { 
    defaults: { timeoutMs: number; retries: number };
    kafka?: { brokers: string[]; clientId: string; topicPrefix?: string };
    postgres?: { connectionString: string };
    log: (msg: string, meta?: Record<string, unknown>) => void;
}

export interface Step {
    name: string;
    run(ctx: StepContext): Promise<StepResult>;
}
