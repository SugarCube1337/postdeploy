export type PostgresSslMode = "disable" | "require" | "verify-ca" | "verify-full";

export type PostgresConnectionConfig = {
    host: string;
    port?: number;
    database: string;

    user: string;
    password: string;

    // опционально (для контуров с TLS)
    sslMode?: PostgresSslMode;

    // опционально: CA файл, если verify-* (обычно приходит через Secret + volume)
    caFile?: string;
};


export type KafkaSslConfig = {
    enabled: boolean;

    // пути к PEM-файлам (обычно из Secret volume)
    caFile?: string;     // CA bundle (может быть один файл)
    certFile?: string;   // client cert
    keyFile?: string;    // client key

    // по умолчанию true в проде
    rejectUnauthorized?: boolean;
};

export type KafkaConnectionConfig = {
    brokers: string[];
    clientId: string;
    topicPrefix?: string;

    ssl?: KafkaSslConfig;
};


export type ConnectionsConfig = {
    postgres?: Record<string, PostgresConnectionConfig>;
    kafka?: Record<string, KafkaConnectionConfig>;
};

export type AppConfig = {
    defaults?: { timeoutMs?: number; retries?: number };

    // NEW
    connections?: ConnectionsConfig;

    // LEGACY (оставляем на время миграции)
    kafka?: KafkaConnectionConfig;
    postgres?: PostgresConnectionConfig;

    steps: any[];
};
