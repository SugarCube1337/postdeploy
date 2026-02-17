import fs from "fs";
import { Kafka, KafkaConfig } from "kafkajs";
import { Step, StepContext, StepResult } from "../core/step";

function readPem(path?: string): string | undefined {
    if (!path || !path.trim()) return undefined;
    return fs.readFileSync(path, "utf8");
}


function buildKafkaConfig(
    cfg: {
        clientId: string;
        brokers: string[];
        ssl?: {
            enabled: boolean;
            caFile?: string;
            certFile?: string;
            keyFile?: string;
            rejectUnauthorized?: boolean;
        };
    }
): KafkaConfig {
    const base: KafkaConfig = {
        clientId: cfg.clientId,
        brokers: cfg.brokers,
    };

    const ssl = cfg.ssl;
    if (!ssl || !ssl.enabled) return base;

    const ca = readPem(ssl.caFile);
    const cert = readPem(ssl.certFile);
    const key = readPem(ssl.keyFile);

    if (ssl.enabled) {
        if (!ssl.caFile && !ssl.certFile && !ssl.keyFile) {
            throw new Error("Kafka SSL enabled but no caFile/certFile/keyFile provided");
        }
    }

    return {
        ...base,
        ssl: {
            // kafkajs ждёт массив CA
            ...(ca ? { ca: [ca] } : {}),
            ...(cert ? { cert } : {}),
            ...(key ? { key } : {}),
            rejectUnauthorized: ssl.rejectUnauthorized ?? true,
        },
    };
}

export class KafkaRoundtripStep implements Step {
    constructor(
        public name: string,
        private topic: string,
        private message: { key: string; value: string },
        private expect: { consume: { groupId: string; timeoutMs: number; match: { key?: string } } },
        private connectionRef?: string
    ) {}

    async run(ctx: StepContext): Promise<StepResult> {
        const t0 = Date.now();

        const ref = this.connectionRef ?? "default";
        const cfg = ctx.kafkaConnections[ref];
        if (!cfg?.brokers?.length) {
            return { status: "FAIL", durationMs: 0, error: `Kafka connection missing (ref="${ref}")` };
        }

        const kafka = new Kafka(buildKafkaConfig(cfg));

        const producer = kafka.producer();
        const consumer = kafka.consumer({ groupId: this.expect.consume.groupId });

        const fullTopic = cfg.topicPrefix ? `${cfg.topicPrefix}.${this.topic}` : this.topic;

        let timer: NodeJS.Timeout | undefined;

        try {
            ctx.log("Kafka connect producer/consumer", { topic: fullTopic, ref });

            await producer.connect();
            await consumer.connect();
            await consumer.subscribe({ topic: fullTopic, fromBeginning: false });

            const targetKey = this.expect.consume.match.key ?? this.message.key;

            const got = await new Promise<boolean>(async (resolve) => {
                timer = setTimeout(() => resolve(false), this.expect.consume.timeoutMs);

                await consumer.run({
                    eachMessage: async ({ message }) => {
                        const key = message.key?.toString();
                        if (key === targetKey) resolve(true);
                    },
                });

                ctx.log("Kafka produce", { topic: fullTopic, key: this.message.key, ref });
                await producer.send({
                    topic: fullTopic,
                    messages: [{ key: this.message.key, value: this.message.value }],
                });
            });

            return {
                status: got ? "PASS" : "FAIL",
                durationMs: Date.now() - t0,
                error: got ? undefined : "Did not consume matching message within timeout",
                details: { topic: fullTopic, ref },
            };
        } catch (e: any) {
            return { status: "FAIL", durationMs: Date.now() - t0, error: e?.message ?? String(e) };
        } finally {
            if (timer) clearTimeout(timer);
            await consumer.disconnect().catch(() => undefined);
            await producer.disconnect().catch(() => undefined);
        }
    }
}
