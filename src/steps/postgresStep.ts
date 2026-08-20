import fs from "fs";
import { Client } from "pg";
import { Step, StepContext, StepResult } from "../core/step";

function buildPgSsl(cfg: {
    sslMode?: string;
    caFile?: string;
}): false | { rejectUnauthorized: boolean; ca?: string } {
    const mode = cfg.sslMode ?? "disable";

    if (mode === "disable") return false;

    const rejectUnauthorized = mode === "verify-ca" || mode === "verify-full";
    const ca = cfg.caFile ? fs.readFileSync(cfg.caFile, "utf8") : undefined;

    return ca ? { rejectUnauthorized, ca } : { rejectUnauthorized };
}

function normalizeConnectionString(value: string): string {
    return value.startsWith("jdbc:") ? value.slice(5) : value;
}

export class PostgresStep implements Step {
    constructor(
        public name: string,
        private query: string,
        private expect: { rowsMin?: number } = {},
        private connectionRef?: string
    ) {}

    async run(ctx: StepContext): Promise<StepResult> {
        const t0 = Date.now();
        const timeoutMs = ctx.defaults.timeoutMs;
        const ref = this.connectionRef ?? "default";
        const c = ctx.postgresConnections[ref];

        if (!c) {
            return { status: "FAIL", durationMs: 0, error: `Postgres connection missing (ref="${ref}")` };
        }

        const client = new Client({
            ...(c.url
                ? { connectionString: normalizeConnectionString(c.url) }
                : {
                      host: c.host,
                      port: c.port ?? 5432,
                      database: c.database,
                  }),
            user: c.user,
            password: c.password,
            ssl: buildPgSsl({ sslMode: c.sslMode, caFile: c.caFile }),
            connectionTimeoutMillis: timeoutMs,
            query_timeout: timeoutMs,
            statement_timeout: timeoutMs,
        });

        try {
            ctx.log("PG connect", {
                ref,
                mode: c.url ? "url" : "host",
                host: c.host,
                port: c.port ?? 5432,
                db: c.database,
                timeoutMs,
            });
            await client.connect();

            ctx.log("PG query", { ref, timeoutMs });
            const res = await client.query(this.query);

            const rowsMin = this.expect.rowsMin ?? 0;
            const rowCount = res.rowCount ?? 0;
            const ok = rowCount >= rowsMin;

            return {
                status: ok ? "PASS" : "FAIL",
                durationMs: Date.now() - t0,
                details: { rowCount, ref },
                error: ok ? undefined : `Expected at least ${rowsMin} rows`,
            };
        } catch (e: any) {
            return { status: "FAIL", durationMs: Date.now() - t0, error: e?.message ?? String(e) };
        } finally {
            await client.end().catch(() => undefined);
        }
    }
}
