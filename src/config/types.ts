export type PostgresSslMode = "disable" | "require" | "verify-ca" | "verify-full";

export type PostgresConnectionConfig = {
    // Stand format: JDBC/PostgreSQL URL + credentials.
    url?: string;

    // Local/legacy format.
    host?: string;
    port?: number;
    database?: string;

    user: string;
    password: string;

    sslMode?: PostgresSslMode;
    caFile?: string;
};

export type KafkaSslConfig = {
    enabled: boolean;

    // PEM format.
    caFile?: string;
    certFile?: string;
    keyFile?: string;

    // Stand format. JKS is converted to PEM; PKCS#12/PFX keystores are passed to Node TLS.
    keystoreLocation?: string;
    keystorePassword?: string;
    truststoreLocation?: string;
    truststorePassword?: string;
    keyPassword?: string;

    rejectUnauthorized?: boolean;
};

export type KafkaConnectionConfig = {
    // Stand format: comma-separated bootstrap servers.
    bootstrapAddress?: string;

    // Local/legacy format.
    brokers?: string[];

    clientId: string;
    topicPrefix?: string;
    topics?: string[];

    ssl?: KafkaSslConfig;
};

export type ConnectionsConfig = {
    postgres?: Record<string, PostgresConnectionConfig>;
    kafka?: Record<string, KafkaConnectionConfig>;
};

export type AppConfig = {
    defaults?: { timeoutMs?: number; retries?: number };
    connections?: ConnectionsConfig;

    // LEGACY
    kafka?: KafkaConnectionConfig;
    postgres?: PostgresConnectionConfig;

    steps: any[];
};
