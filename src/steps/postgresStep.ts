import { Client } from "pg";
import { Step, StepContext, StepResult } from "../core/step";

export class PostgresStep implements Step {
    constructor(
        public name: string,
        private query: string,
        private expect: { rowsMin?: number } = {}
    ) {}

    async run(ctx: StepContext): Promise<StepResult> {
        const t0 = Date.now();
        if (!ctx.postgres?.connectionString) {
            return { status: "FAIL", durationMs: 0, error: "Postgres config missing" };
        }

        const client = new Client({ connectionString: ctx.postgres.connectionString });

        try {
            ctx.log("PG connect");
            await client.connect();

            ctx.log("PG query", { query: this.query });
            const res = await client.query(this.query);

            const rowsMin = this.expect.rowsMin ?? 0;
            const rowCount = res.rowCount ?? 0;
            const ok = rowCount >= rowsMin;

            return {
                status: ok ? "PASS" : "FAIL",
                durationMs: Date.now() - t0,
                details: { rowCount },
                error: ok ? undefined : `Expected at least ${rowsMin} rows`,
            };
        } catch (e: any) {
            return { status: "FAIL", durationMs: Date.now() - t0, error: e?.message ?? String(e) };
        } finally {
            await client.end().catch(() => undefined);
        }
    }
}
