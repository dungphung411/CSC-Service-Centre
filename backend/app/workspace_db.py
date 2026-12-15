import os
from hashlib import scrypt
from hmac import compare_digest

import psycopg
from psycopg.rows import dict_row


SCHEMA = """
CREATE TABLE IF NOT EXISTS pilot_tenants (
    slug text PRIMARY KEY,
    name text NOT NULL
);
CREATE TABLE IF NOT EXISTS pilot_users (
    email text PRIMARY KEY,
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('service', 'customer')),
    tenant_slug text REFERENCES pilot_tenants(slug),
    CHECK ((role = 'service' AND tenant_slug IS NULL)
        OR (role = 'customer' AND tenant_slug IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS pilot_sessions (
    digest bytea PRIMARY KEY,
    email text NOT NULL REFERENCES pilot_users(email) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '8 hours'
);
CREATE TABLE IF NOT EXISTS pilot_login_attempts (
    bucket bigint NOT NULL,
    subject text NOT NULL,
    attempts integer NOT NULL,
    PRIMARY KEY (bucket, subject)
);
CREATE TABLE IF NOT EXISTS pilot_zabbix_connections (
    tenant_slug text PRIMARY KEY REFERENCES pilot_tenants(slug),
    endpoint text NOT NULL,
    group_id text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE pilot_zabbix_connections ADD COLUMN IF NOT EXISTS encrypted_token bytea;
CREATE TABLE IF NOT EXISTS support_configuration (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    endpoint text NOT NULL,
    credential bytea NOT NULL,
    mappings jsonb NOT NULL,
    products jsonb NOT NULL,
    acknowledgement text NOT NULL,
    notifications boolean NOT NULL,
    revision integer NOT NULL
);
ALTER TABLE support_configuration ADD COLUMN IF NOT EXISTS catalog jsonb;
CREATE TABLE IF NOT EXISTS ticket_progress (
    endpoint text NOT NULL, ticket_id bigint NOT NULL, organization_id bigint NOT NULL,
    phase text NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(endpoint, ticket_id, organization_id)
);
"""


def connect(*, timeout: int = 3):
    return psycopg.connect(
        host=os.environ["CSC_DB_HOST"],
        password=os.environ["CSC_DB_PASSWORD"],
        port=os.getenv("CSC_DB_PORT", "5432"),
        dbname=os.getenv("CSC_DB_NAME", "csc"),
        user=os.getenv("CSC_DB_USER", "csc"),
        connect_timeout=timeout,
        row_factory=dict_row,
    )


def initialize():
    with connect() as db:
        db.execute("SELECT pg_advisory_xact_lock(734102)")
        db.execute(SCHEMA)


def derive_password(password: str, salt: bytes) -> bytes:
    return scrypt(password.encode(), salt=salt, n=2**16, r=8, p=1, maxmem=96 * 1024**2)


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    return salt.hex() + ":" + derive_password(password, salt).hex()


def verify_password(password: str, encoded: str | None) -> bool:
    salt, digest = (encoded or ("00" * 16 + ":" + "00" * 64)).split(":")
    valid = compare_digest(derive_password(password, bytes.fromhex(salt)), bytes.fromhex(digest))
    return valid and encoded is not None
