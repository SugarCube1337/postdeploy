import { Step, StepContext, StepResult } from "./step";

export type RunnableStep = { step: Step; saveAs?: string };


export async function runSteps(steps: RunnableStep[], ctx: StepContext): Promise<StepResult[]> {
    const results: StepResult[] = [];

    for (const item of steps) {
        const res = await item.step.run(ctx);
        results.push(res);

        if (item.saveAs) {
            ctx.state[item.saveAs] = res.output ?? res.details ?? res;
            ctx.log("Saved step output", { saveAs: item.saveAs });
        }

        if (res.status !== "PASS") break;
    }

    return results;
}
