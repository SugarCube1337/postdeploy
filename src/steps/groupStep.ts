import { Step, StepContext, StepResult } from "../core/step";
import { runSteps, RunnableStep } from "../core/runner";

export class GroupStep implements Step {
    constructor(
        public name: string,
        private mode: "sequence" | "parallel",
        private steps: RunnableStep[]
    ) {}

    async run(ctx: StepContext): Promise<StepResult> {
        const t0 = Date.now();

        if (this.mode === "sequence") {
            const results = await runSteps(this.steps, ctx);
            const ok = results.every((r) => r.status === "PASS");
            return {
                status: ok ? "PASS" : "FAIL",
                durationMs: Date.now() - t0,
                output: { results },
                error: ok ? undefined : "Group(sequence) failed",
            };
        }

        // parallel
        // ВАЖНО: общий ctx.state => saveAs в параллели может давать гонки.
        // На первом этапе запрещаем saveAs в parallel.
        for (const s of this.steps) {
            if (s.saveAs) {
                return {
                    status: "FAIL",
                    durationMs: Date.now() - t0,
                    error: `Group(parallel) does not support saveAs (step saveAs="${s.saveAs}")`,
                };
            }
        }

        const results = await Promise.all(this.steps.map((s) => s.step.run(ctx)));
        const ok = results.every((r) => r.status === "PASS");

        return {
            status: ok ? "PASS" : "FAIL",
            durationMs: Date.now() - t0,
            output: { results },
            error: ok ? undefined : "Group(parallel) failed",
        };
    }
}
