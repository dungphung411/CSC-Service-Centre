import base64
import binascii
import struct
import zlib

from fastapi import HTTPException
from pydantic import BaseModel, Field


# The browser sends a 192x192 RGBA raster. Never serve user-supplied file bytes.
LOGO_SIZE = 192


class LogoInput(BaseModel):
    logo: str = Field(max_length=196608)


def encode_logo(value: str) -> bytes:
    try:
        pixels = base64.b64decode(value, validate=True)
    except (ValueError, binascii.Error):
        raise HTTPException(422, "Invalid logo data.") from None
    stride = LOGO_SIZE * 4
    if len(pixels) != stride * LOGO_SIZE:
        raise HTTPException(422, "Invalid logo size.")

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    header = struct.pack(">IIBBBBB", LOGO_SIZE, LOGO_SIZE, 8, 6, 0, 0, 0)
    rows = b"".join(b"\0" + pixels[i:i+stride] for i in range(0, len(pixels), stride))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))
