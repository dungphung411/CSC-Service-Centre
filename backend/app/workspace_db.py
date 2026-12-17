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
ALTER TABLE pilot_tenants ADD COLUMN IF NOT EXISTS logo bytea;
CREATE TABLE IF NOT EXISTS workspace_incidents (
    id serial PRIMARY KEY,
    tenant text REFERENCES pilot_tenants(slug) ON DELETE SET NULL,
    customer text NOT NULL,
    title text NOT NULL,
    severity smallint NOT NULL CHECK (severity BETWEEN 0 AND 5),
    status text NOT NULL DEFAULT 'New' CHECK (status IN ('New','Investigating','Resolved')),
    event text,
    ticket bigint,
    history jsonb NOT NULL,
    revision integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant,event)
);
ALTER TABLE workspace_incidents ADD COLUMN IF NOT EXISTS internal_ticket bigint;
ALTER TABLE workspace_incidents ADD COLUMN IF NOT EXISTS auto_state text;
ALTER TABLE workspace_incidents ADD COLUMN IF NOT EXISTS auto_source jsonb;
ALTER TABLE workspace_incidents ADD COLUMN IF NOT EXISTS binding jsonb;
ALTER TABLE workspace_incidents ADD COLUMN IF NOT EXISTS recovery_at timestamptz;
ALTER TABLE workspace_incidents ADD COLUMN IF NOT EXISTS trigger_ref text;
CREATE INDEX IF NOT EXISTS incident_internal_ticket ON workspace_incidents(internal_ticket);
CREATE TABLE IF NOT EXISTS incident_rules (
    tenant text PRIMARY KEY REFERENCES pilot_tenants(slug) ON DELETE CASCADE,
    policy jsonb NOT NULL, source jsonb, destination jsonb, editor text NOT NULL,
    last_run timestamptz, result text, revision integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS pilot_users (
    email text PRIMARY KEY,
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('service', 'customer')),
    tenant_slug text REFERENCES pilot_tenants(slug),
    CHECK ((role = 'service' AND tenant_slug IS NULL)
        OR (role = 'customer' AND tenant_slug IS NOT NULL))
);
ALTER TABLE pilot_users ADD COLUMN IF NOT EXISTS support_admin boolean NOT NULL DEFAULT false
    CHECK (NOT support_admin OR role='service');
DO $$
BEGIN
    IF NOT EXISTS (SELECT tenant_slug FROM pilot_users WHERE role='customer'
                   GROUP BY tenant_slug HAVING count(*) > 1) THEN
        CREATE UNIQUE INDEX IF NOT EXISTS pilot_one_customer_login
            ON pilot_users (tenant_slug) WHERE role='customer';
    END IF;
END $$;
CREATE TABLE IF NOT EXISTS support_admin_votes (
    voter text PRIMARY KEY REFERENCES pilot_users(email) ON DELETE CASCADE,
    candidate text NOT NULL REFERENCES pilot_users(email) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS support_access_audit (
    id bigserial PRIMARY KEY, actor text NOT NULL, target text NOT NULL,
    action text NOT NULL, changed_at timestamptz NOT NULL DEFAULT now()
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
ALTER TABLE support_configuration ADD COLUMN IF NOT EXISTS name text NOT NULL DEFAULT 'Zammad';
ALTER TABLE support_configuration ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT true;
ALTER TABLE support_configuration ADD COLUMN IF NOT EXISTS refresh_seconds integer NOT NULL DEFAULT 60;
ALTER TABLE support_configuration ADD COLUMN IF NOT EXISTS hook_key bytea;
ALTER TABLE support_configuration ADD COLUMN IF NOT EXISTS hook_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE support_configuration ADD COLUMN IF NOT EXISTS hook_generation bigint NOT NULL DEFAULT 0;
ALTER TABLE support_configuration ADD COLUMN IF NOT EXISTS line_styles jsonb NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS support_hook_events (
    id bigserial PRIMARY KEY, generation bigint NOT NULL, fingerprint bytea NOT NULL,
    ticket_id bigint NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(generation, fingerprint)
);
CREATE INDEX IF NOT EXISTS support_hook_recent ON support_hook_events(generation,id DESC);
CREATE TABLE IF NOT EXISTS support_mapping_audit (
    revision integer PRIMARY KEY, actor text NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(),
    old_endpoint text, new_endpoint text NOT NULL, previous jsonb NOT NULL, current_mappings jsonb NOT NULL
);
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


def initialize_support_admin(conn):
    conn.execute("LOCK TABLE pilot_users IN SHARE ROW EXCLUSIVE MODE")
    conn.execute(
        """WITH granted AS (
            UPDATE pilot_users SET support_admin=true
            WHERE role='service' AND NOT support_admin
              AND (SELECT count(*) FROM pilot_users WHERE role='service')=1
              AND NOT EXISTS (SELECT 1 FROM support_access_audit)
            RETURNING email
        ) INSERT INTO support_access_audit(actor,target,action)
          SELECT email,email,'sole_service_grant' FROM granted"""
    )


def initialize():
    with connect() as db:
        db.execute("SELECT pg_advisory_xact_lock(734102)")
        db.execute(SCHEMA)
        initialize_support_admin(db)


def derive_password(password: str, salt: bytes) -> bytes:
    return scrypt(password.encode(), salt=salt, n=2**16, r=8, p=1, maxmem=96 * 1024**2)


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    return salt.hex() + ":" + derive_password(password, salt).hex()


def verify_password(password: str, encoded: str | None) -> bool:
    salt, digest = (encoded or ("00" * 16 + ":" + "00" * 64)).split(":")
    valid = compare_digest(derive_password(password, bytes.fromhex(salt)), bytes.fromhex(digest))
    return valid and encoded is not None
