import base64
import io
import re
import zipfile
from email.utils import getaddresses
from html.parser import HTMLParser

from fastapi import HTTPException


SIGNATURES = {
    "png": ("image/png", (b"\x89PNG\r\n\x1a\n",)),
    "jpg": ("image/jpeg", (b"\xff\xd8\xff",)),
    "gif": ("image/gif", (b"GIF87a", b"GIF89a")),
    "pdf": ("application/pdf", (b"%PDF-",)),
}
OFFICE = {
    "docx": ("word/document.xml", "wordprocessingml.document"),
    "pptx": ("ppt/presentation.xml", "presentationml.presentation"),
    "xlsx": ("xl/workbook.xml", "spreadsheetml.sheet"),
}


def attachment_type(ext, raw):
    """Derive MIME from the allowed extension and check the corresponding content."""
    if ext in SIGNATURES:
        mime, signatures = SIGNATURES[ext]
        if raw.startswith(signatures):
            return mime
    elif ext == "webp" and raw.startswith(b"RIFF") and raw[8:12] == b"WEBP":
        return "image/webp"
    elif ext in ("txt", "csv", "log"):
        if b"\0" not in raw:
            try:
                raw.decode("utf-8")
                return "text/csv" if ext == "csv" else "text/plain"
            except UnicodeDecodeError:
                pass
    elif ext == "zip" or ext in OFFICE:
        try:
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                if ext == "zip":
                    return "application/zip"
                path, subtype = OFFICE[ext]
                if path in archive.NameToInfo and "[Content_Types].xml" in archive.NameToInfo:
                    return "application/vnd.openxmlformats-officedocument." + subtype
        except (zipfile.BadZipFile, ValueError):
            pass
    raise HTTPException(422, "File content does not match its type. Use UTF-8 for text files.")


def ticket_files(files):
    result = []
    remaining = 10 * 1024 * 1024
    for item in files:
        if re.search(r"[\\/\x00-\x1f\x7f:\u202a-\u202e]", item.filename) or not re.search(
                r"\.(png|jpe?g|webp|gif|pdf|txt|log|csv|zip|docx|xlsx|pptx)$", item.filename, re.I):
            raise HTTPException(422, "Unsupported attachment name or extension.")
        try:
            raw = base64.b64decode(item.data, validate=True)
        except ValueError:
            raise HTTPException(422, "Invalid attachment encoding.") from None
        remaining -= len(raw)
        if not raw or remaining < 0:
            raise HTTPException(422, "Use nonempty files totaling up to 10 MB.")
        ext = item.filename.rsplit(".", 1)[1].lower()
        result.append({"filename": item.filename, "data": item.data,
                       "mime-type": attachment_type("jpg" if ext == "jpeg" else ext, raw)})
    return result


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)

    def handle_starttag(self, tag, attrs):
        if tag in ("br", "p", "div", "li"):
            self.parts.append("\n")


def attachments(article):
    return [{"id": item["id"], "name": item.get("filename") or "attachment"}
            for item in article.get("attachments") or []
            if isinstance(item, dict) and type(item.get("id")) is int]


def requester_email(api, ticket):
    uid = ticket.get("customer_id")
    if not isinstance(uid, int) or uid <= 0:
        return None
    try:
        contact = api.call(f"users/{uid}")
    except HTTPException:
        return None  # Keep the conversation and internal notes available.
    if not isinstance(contact, dict) or contact.get("id") != uid or not contact.get("active"):
        return None
    email = contact.get("email") or ""
    if len(email) <= 254 and re.fullmatch(r"[\w.+-]+@[\w.-]+", email):
        return email
    return None


def customer_cc(articles, ticket_id, recipient, *, portal=False):
    # Only the latest customer email can authorize copies. Never revive removed recipients.
    if not recipient or len(articles) >= 100:
        return []
    senders = ("Customer", "Agent") if portal else ("Customer",)
    latest = max((a for a in articles if a.get("ticket_id") == ticket_id
                  and a.get("internal") is False and a.get("sender") in senders
                  and a.get("type") == "email"), key=lambda a: a["id"], default=None)
    if not latest:
        return []

    def addresses(field):
        raw = latest.get(field)
        if not isinstance(raw, str) or "\r" in raw or "\n" in raw:
            return []
        return [addr.lower() for _, addr in getaddresses([raw])
                if len(addr) <= 254 and re.fullmatch(r"[\w.+-]+@[\w.-]+", addr)]

    exclude = {recipient.lower(), *addresses("to"), *addresses("from")}
    return [address for address in dict.fromkeys(addresses("cc")) if address not in exclude]
