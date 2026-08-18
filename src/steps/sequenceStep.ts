import { Step, StepContext, StepResult } from "../core/step";
import { runSteps, RunnableStep } from "../core/runner";

export class SequenceStep implements Step {
    readonly retryable = false;

    constructor(public name: string, private steps: RunnableStep[]) {}

    async run(ctx: StepContext): Promise<StepResult> {
        const t0 = Date.now();

        const results = await runSteps(this.steps, ctx);
        const ok = results.every((r) => r.status === "PASS");

        return {
            status: ok ? "PASS" : "FAIL",
            durationMs: Date.now() - t0,
            output: { results },
            error: ok ? undefined : "Sequence failed",
        };
    }
}
