import json
import os
from pathlib import Path

from fastapi import HTTPException


def cipher(create=False):
    try:
        from cryptography.fernet import Fernet
    except ImportError:
        raise HTTPException(503, "Install the updated backend requirements to save tokens.") from None
    directory = Path(os.getenv("CSC_KEY_DIR") or Path.home() / ".csc-service-center")
    path = directory / "connections.key"
    try:
        if create:
            directory.mkdir(mode=0o700, parents=True, exist_ok=True)
            try:
                fd = os.open(path, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600)
            except FileExistsError:
                pass
            else:
                with os.fdopen(fd, "wb") as output:
                    output.write(Fernet.generate_key())
        return Fernet(path.read_bytes())
    except (OSError, ValueError):
        raise HTTPException(503, "Check the backend connection key file.") from None


def protect(tenant, endpoint, group, token):
    return cipher(create=True).encrypt(json.dumps([tenant, endpoint, group, token]).encode())


def recover(tenant, endpoint, group, encrypted):
    key = cipher()
    from cryptography.fernet import InvalidToken

    try:
        record = json.loads(key.decrypt(bytes(encrypted)))
    except (InvalidToken, ValueError):
        raise HTTPException(503, "Restore the connection key or enter a new token.") from None
    if record[:3] != [tenant, endpoint, group]:
        raise HTTPException(503, "Connection credentials do not match this customer.")
    return record[3]
