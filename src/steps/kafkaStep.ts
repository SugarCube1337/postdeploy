import fs from "fs";
import { Kafka, KafkaConfig } from "kafkajs";
import { Step, StepContext, StepResult } from "../core/step";
import { KafkaConnectionConfig } from "../config/types";

function readPem(path?: string): string | undefined {
    if (!path || !path.trim()) return undefined;
    return fs.readFileSync(path, "utf8");
}

function readBinary(path?: string): Buffer | undefined {
    if (!path || !path.trim()) return undefined;
    return fs.readFileSync(path);
}

function resolveBrokers(cfg: KafkaConnectionConfig): string[] {
    if (cfg.brokers?.length) return cfg.brokers;
    if (cfg.bootstrapAddress?.trim()) {
        return cfg.bootstrapAddress
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean);
    }
    return [];
}

function buildKafkaConfig(cfg: KafkaConnectionConfig): KafkaConfig {
    const brokers = resolveBrokers(cfg);
    const base: KafkaConfig = {
        clientId: cfg.clientId,
        brokers,
    };

    const ssl = cfg.ssl;
    if (!ssl || !ssl.enabled) return base;

    const ca = readPem(ssl.truststoreLocation ?? ssl.caFile);
    const cert = readPem(ssl.certFile);
    const key = readPem(ssl.keyFile);
    const pfx = readBinary(ssl.keystoreLocation);

    if (!ca && !cert && !key && !pfx) {
        throw new Error(
            "Kafka SSL enabled but no truststore/keystore or PEM certificate files were provided"
        );
    }

    return {
        ...base,
        ssl: {
            ...(ca ? { ca: [ca] } : {}),
            ...(cert ? { cert } : {}),
            ...(key ? { key } : {}),
            ...(pfx ? { pfx } : {}),
            ...((ssl.keyPassword || ssl.keystorePassword)
                ? { passphrase: ssl.keyPassword ?? ssl.keystorePassword }
                : {}),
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
        const brokers = cfg ? resolveBrokers(cfg) : [];

        if (!cfg || brokers.length === 0) {
            return { status: "FAIL", durationMs: 0, error: `Kafka connection missing (ref="${ref}")` };
        }

        const kafka = new Kafka(buildKafkaConfig(cfg));
        const producer = kafka.producer();
        const consumer = kafka.consumer({ groupId: this.expect.consume.groupId });
        const fullTopic = cfg.topicPrefix ? `${cfg.topicPrefix}.${this.topic}` : this.topic;

        let timer: NodeJS.Timeout | undefined;

        try {
            ctx.log("Kafka connect producer/consumer", { topic: fullTopic, ref, brokers });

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
