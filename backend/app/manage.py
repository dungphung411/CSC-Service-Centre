import argparse
import os
import re
from getpass import getpass

from .workspace_db import connect, hash_password, initialize, initialize_support_admin


def main():
    if os.getenv("CSC_ENV", "development") != "development":
        raise SystemExit("User management requires CSC_ENV=development.")

    parser = argparse.ArgumentParser(description="Manage CSC workspace accounts")
    commands = parser.add_subparsers(dest="command", required=True)
    tenant = commands.add_parser("add-tenant")
    tenant.add_argument("slug")
    tenant.add_argument("name")
    user = commands.add_parser("add-user")
    user.add_argument("role", choices=["service", "customer"])
    user.add_argument("email")
    user.add_argument("--tenant")
    args = parser.parse_args()

    initialize()
    if args.command == "add-tenant":
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", args.slug) or not args.name.strip():
            parser.error("Specify a lowercase tenant slug and a display name.")
        with connect() as db:
            created = db.execute(
                "INSERT INTO pilot_tenants VALUES (%s, %s) ON CONFLICT DO NOTHING",
                (args.slug, args.name.strip()),
            ).rowcount
        if not created:
            raise SystemExit("Tenant already exists.")
        print("Tenant created.")
        return

    if (args.role == "customer") != bool(args.tenant):
        parser.error("Customer accounts require --tenant. Service accounts have platform scope.")
    email = args.email.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+", email):
        parser.error("Enter a valid email address.")
    with connect() as db:
        if args.tenant and not db.execute(
            "SELECT 1 FROM pilot_tenants WHERE slug = %s", (args.tenant,)
        ).fetchone():
            raise SystemExit("Create the tenant first.")
    password = getpass("Password (8–128 characters): ")
    if not 8 <= len(password) <= 128 or password != getpass("Repeat password: "):
        raise SystemExit("Passwords must match and be 8–128 characters.")
    with connect() as db:
        db.execute("SELECT pg_advisory_xact_lock(734104)")
        if args.role == "customer" and db.execute(
            "SELECT 1 FROM pilot_users WHERE tenant_slug=%s", (args.tenant,)
        ).fetchone():
            raise SystemExit("Use User Login Management to replace the existing customer login.")
        created = db.execute(
            """INSERT INTO pilot_users (email, password_hash, role, tenant_slug)
               VALUES (%s, %s, %s, %s) ON CONFLICT DO NOTHING""",
            (email, hash_password(password), args.role, args.tenant),
        ).rowcount
        if created and args.role == "service":
            initialize_support_admin(db)
    if not created:
        raise SystemExit("Account already exists.")
    print("Account created.")


if __name__ == "__main__":
    main()
