import axios from "axios";
import { Step, StepContext, StepResult } from "../core/step";

type HttpExpect = {
    status: number;
    jsonPathEquals?: Record<string, string | number | boolean>;
};

export class HttpStep implements Step {
    constructor(
        public name: string,
        private url: string,
        private expect: HttpExpect,
        private timeoutMs?: number
    ) {}

    async run(ctx: StepContext): Promise<StepResult> {
        const t0 = Date.now();
        const timeoutMs = this.timeoutMs ?? ctx.defaults.timeoutMs;

        try {
            ctx.log("HTTP request", { url: this.url, timeoutMs });

            const res = await axios.get(this.url, { timeout: timeoutMs, validateStatus: () => true });

            const okStatus = res.status === this.expect.status;

            let okBody = true;
            if (this.expect.jsonPathEquals) {
                for (const [path, expected] of Object.entries(this.expect.jsonPathEquals)) {
                    const got = getBySimpleJsonPath(res.data, path);
                    if (got !== expected) {
                        okBody = false;
                        ctx.log("JSON mismatch", { path, expected, got });
                    }
                }
            }

            const ok = okStatus && okBody;

            return {
                status: ok ? "PASS" : "FAIL",
                durationMs: Date.now() - t0,
                details: { status: res.status },
                error: ok ? undefined : `HTTP expectation failed`,
            };
        } catch (e: any) {
            return {
                status: "FAIL",
                durationMs: Date.now() - t0,
                error: e?.message ?? String(e),
            };
        }
    }
}

function getBySimpleJsonPath(obj: any, path: string): any {
    if (!path.startsWith("$."))
        throw new Error(`Unsupported jsonPath: ${path}. Use $.a.b.c`);

    const keys = path.slice(2).split(".");
    let cur = obj;
    for (const k of keys) cur = cur?.[k];
    return cur;
}
