import { Step, StepContext, StepResult } from "../core/step";
import { interpolateCtxString } from "../utils/interpolateCtx";

type AssertEquals = { left: string; right: string };
type AssertContains = { value: string; substring: string };
type AssertMatches = { value: string; regex: string; flags?: string };

export class AssertStep implements Step {
    constructor(
        public name: string,
        private exists?: string,
        private equals?: AssertEquals,
        private contains?: AssertContains,
        private matches?: AssertMatches
    ) {}

    async run(ctx: StepContext): Promise<StepResult> {
        const t0 = Date.now();

        try {
            // exists
            if (this.exists !== undefined) {
                const v = interpolateCtxString(this.exists, ctx.state);
                const ok = v !== "" && v !== "null" && v !== "undefined";
                return {
                    status: ok ? "PASS" : "FAIL",
                    durationMs: Date.now() - t0,
                    error: ok ? undefined : `Expected value to exist, got: "${v}"`,
                    output: { exists: this.exists, value: v },
                };
            }

            // equals
            if (this.equals) {
                const left = interpolateCtxString(this.equals.left, ctx.state);
                const right = interpolateCtxString(this.equals.right, ctx.state);
                const ok = left === right;

                return {
                    status: ok ? "PASS" : "FAIL",
                    durationMs: Date.now() - t0,
                    error: ok ? undefined : `Not equal: left="${left}" right="${right}"`,
                    output: { left, right },
                };
            }

            // contains
            if (this.contains) {
                const value = interpolateCtxString(this.contains.value, ctx.state);
                const substring = interpolateCtxString(this.contains.substring, ctx.state);
                const ok = value.includes(substring);

                return {
                    status: ok ? "PASS" : "FAIL",
                    durationMs: Date.now() - t0,
                    error: ok ? undefined : `Expected "${value}" to contain "${substring}"`,
                    output: { value, substring },
                };
            }

            // matches
            if (this.matches) {
                const value = interpolateCtxString(this.matches.value, ctx.state);
                const pattern = interpolateCtxString(this.matches.regex, ctx.state);
                const re = new RegExp(pattern, this.matches.flags);
                const ok = re.test(value);

                return {
                    status: ok ? "PASS" : "FAIL",
                    durationMs: Date.now() - t0,
                    error: ok ? undefined : `Expected "${value}" to match /${pattern}/${this.matches.flags ?? ""}`,
                    output: { value, regex: pattern, flags: this.matches.flags },
                };
            }

            return {
                status: "FAIL",
                durationMs: Date.now() - t0,
                error: "AssertStep: no assertion specified (use exists / equals / contains / matches)",
            };
        } catch (e: any) {
            return { status: "FAIL", durationMs: Date.now() - t0, error: e?.message ?? String(e) };
        }
    }
}
