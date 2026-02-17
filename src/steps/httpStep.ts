import axios, { AxiosRequestConfig, Method } from "axios";
import { Step, StepContext, StepResult } from "../core/step";
import { interpolateCtxDeep } from "../utils/interpolateCtx";

type HttpExpect = {
    status?: number;
};

export class HttpStep implements Step {
    constructor(
        public name: string,
        private url: string,
        private expect: HttpExpect = {},
        private timeoutMs?: number,
        private method: Method = "GET",
        private headers?: Record<string, string>,
        private body?: unknown
    ) {}

    async run(ctx: StepContext): Promise<StepResult> {
        const t0 = Date.now();

        try {
            // интерполируем ctx только в значениях
            const resolved = interpolateCtxDeep(
                {
                    url: this.url,
                    method: this.method,
                    headers: this.headers,
                    body: this.body,
                },
                ctx.state
            );

            const config: AxiosRequestConfig = {
                url: resolved.url,
                method: resolved.method as Method,
                // FIX: кастуем под axios headers type
                headers: resolved.headers as any,
                data: resolved.body,
                timeout: this.timeoutMs ?? ctx.defaults.timeoutMs,
                validateStatus: () => true,
            };

            const resp = await axios.request(config);

            const okStatus = this.expect.status !== undefined ? resp.status === this.expect.status : true;
            const ok = okStatus;

            return {
                status: ok ? "PASS" : "FAIL",
                durationMs: Date.now() - t0,
                error: ok ? undefined : `Unexpected status: ${resp.status}`,
                output: {
                    status: resp.status,
                    headers: resp.headers,
                    data: resp.data,
                },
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
