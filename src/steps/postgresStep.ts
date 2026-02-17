import fs from "fs";
import { Client } from "pg";
import { Step, StepContext, StepResult } from "../core/step";

function buildPgSsl(cfg: {
    sslMode?: string;
    caFile?: string;
}): false | { rejectUnauthorized: boolean; ca?: string } {
    const mode = cfg.sslMode ?? "disable";

    if (mode === "disable") return false;

    // require / verify-ca / verify-full
    const rejectUnauthorized = mode === "verify-ca" || mode === "verify-full";

    const ca = cfg.caFile ? fs.readFileSync(cfg.caFile, "utf8") : undefined;

    return ca
        ? { rejectUnauthorized, ca }
        : { rejectUnauthorized };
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

        const ref = this.connectionRef ?? "default";
        const c = ctx.postgresConnections[ref];
        if (!c) {
            return { status: "FAIL", durationMs: 0, error: `Postgres connection missing (ref="${ref}")` };
        }

        const client = new Client({
            host: c.host,
            port: c.port ?? 5432,
            database: c.database,
            user: c.user,
            password: c.password,
            ssl: buildPgSsl({ sslMode: c.sslMode, caFile: c.caFile }),
        });

        try {
            ctx.log("PG connect", { ref, host: c.host, port: c.port ?? 5432, db: c.database });
            await client.connect();

            ctx.log("PG query", { ref });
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
