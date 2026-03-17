import axios, { AxiosRequestConfig, Method } from "axios";
import { Step, StepContext, StepResult } from "../core/step";
import { interpolateCtxDeep } from "../utils/interpolateCtx";

type HttpJsonPathEqualsRule = {
    path: string;
    equals: unknown;
};

type HttpExpect = {
    status?: number;
    bodyContains?: string;
    jsonPathExists?: string[];
    jsonPathEquals?: HttpJsonPathEqualsRule[];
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
            const resolved = interpolateCtxDeep(
                {
                    url: this.url,
                    method: this.method,
                    headers: this.headers,
                    body: this.body,
                    expect: this.expect,
                },
                ctx.state
            );

            const config: AxiosRequestConfig = {
                url: resolved.url,
                method: resolved.method as Method,
                headers: resolved.headers as any,
                data: resolved.body,
                timeout: this.timeoutMs ?? ctx.defaults.timeoutMs,
                validateStatus: () => true,
            };

            const resp = await axios.request(config);

            const errors: string[] = [];

            if (resolved.expect?.status !== undefined && resp.status !== resolved.expect.status) {
                errors.push(`Unexpected status: expected ${resolved.expect.status}, got ${resp.status}`);
            }

            if (resolved.expect?.bodyContains !== undefined) {
                const bodyText = toBodyText(resp.data);
                if (!bodyText.includes(resolved.expect.bodyContains)) {
                    errors.push(
                        `Response body does not contain "${resolved.expect.bodyContains}"`
                    );
                }
            }

            if (resolved.expect?.jsonPathExists) {
                for (const path of resolved.expect.jsonPathExists) {
                    const value = getBySimpleJsonPath(resp.data, path);
                    if (value === undefined || value === null) {
                        errors.push(`jsonPath does not exist: ${path}`);
                    }
                }
            }

            if (resolved.expect?.jsonPathEquals) {
                for (const rule of resolved.expect.jsonPathEquals) {
                    const actual = getBySimpleJsonPath(resp.data, rule.path);
                    if (!isDeepEqual(actual, rule.equals)) {
                        errors.push(
                            `jsonPath mismatch at ${rule.path}: expected ${safeStringify(rule.equals)}, got ${safeStringify(actual)}`
                        );
                    }
                }
            }

            const ok = errors.length === 0;

            return {
                status: ok ? "PASS" : "FAIL",
                durationMs: Date.now() - t0,
                error: ok ? undefined : errors.join("; "),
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
    if (!path.startsWith("$.")) {
        throw new Error(`Unsupported jsonPath: ${path}. Use $.a.b.c`);
    }

    const keys = path.slice(2).split(".");
    let cur = obj;

    for (const k of keys) {
        cur = cur?.[k];
    }

    return cur;
}

function toBodyText(value: unknown): string {
    if (typeof value === "string") {
        return value;
    }

    try {
        return JSON.stringify(value);
    } catch {
        return String(value);
    }
}

function safeStringify(value: unknown): string {
    try {
        return JSON.stringify(value);
    } catch {
        return String(value);
    }
}

function isDeepEqual(left: unknown, right: unknown): boolean {
    return safeStringify(left) === safeStringify(right);
}