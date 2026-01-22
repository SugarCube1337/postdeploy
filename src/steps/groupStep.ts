import { Step, StepContext, StepResult } from "../core/step";
import { runSteps } from "../core/runner";

export class GroupStep implements Step {
    constructor(
        public name: string,
        private mode: "sequence" | "parallel",
        private steps: Step[]
    ) {}

    async run(ctx: StepContext): Promise<StepResult> {
        const t0 = Date.now();

        if (this.mode === "sequence") {
            const res = await runSteps(this.steps, ctx);
            const ok = res.every((r) => r.status === "PASS");
            return {
                status: ok ? "PASS" : "FAIL",
                durationMs: Date.now() - t0,
                details: { mode: this.mode }
            };
        }

        const results = await Promise.all(
            this.steps.map(async (s) => {
                ctx.log(`PARALLEL START: ${s.name}`);
                const r = await s.run(ctx);
                ctx.log(`PARALLEL END: ${s.name}`, { status: r.status });
                return r;
            })
        );

        const ok = results.every((r) => r.status === "PASS");
        return {
            status: ok ? "PASS" : "FAIL",
            durationMs: Date.now() - t0,
            details: { mode: this.mode, count: results.length }
        };
    }
}
