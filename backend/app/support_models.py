from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, SecretStr


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Credentials(Input):
    url: str = Field(max_length=512)
    token: SecretStr | None = None
    allowHttp: bool = False


class LineStyle(Input):
    label: str = Field(default="", max_length=80)
    color: int = Field(default=0, ge=0, le=4)
    icon: Literal["auto", "server", "cloud", "storage", "network", "desk"] = "auto"
    order: int = Field(default=0, ge=0, le=999)
    hidden: bool = False


class Settings(Credentials):
    styles: dict[int, LineStyle] = Field(default_factory=dict, max_length=500)
    name: str = Field(default="Zammad", min_length=1, max_length=100)
    enabled: bool = True
    revision: int = Field(ge=0)
    mappings: dict[str, int]
    products: list[int] = Field(min_length=1)
    acknowledgement: str = Field(max_length=1000)
    notifications: bool


class Routing(Input):
    group: int = Field(gt=0)
    priority: int = Field(gt=0)


class Upload(Input):
    filename: str = Field(min_length=1, max_length=180)
    data: str = Field(max_length=13981016)


class Create(Routing):
    notifyIncident: int | None = Field(default=None, gt=0)
    attachments: list[Upload] = Field(default_factory=list, max_length=5)
    title: str = Field(min_length=1, max_length=180)
    body: str = Field(min_length=1, max_length=16000)
    tenant: str | None = None
    email: str | None = Field(default=None, max_length=254)


class Reply(Input):
    attachments: list[Upload] = Field(default_factory=list, max_length=5)
    body: str = Field(min_length=1, max_length=16000)
    internal: bool = False
    cc: list[str] = Field(default_factory=list, max_length=100)
    recipient: str | None = Field(default=None, max_length=254)


class AccessChange(Input):
    email: str = Field(min_length=1, max_length=254)
    action: str = Field(pattern="^(grant|revoke|nominate)$")


class MappingChanges(Input):
    revision: int = Field(ge=1)
    mappings: dict[str, int]


class Phase(Input):
    phase: str = Field(pattern="^(unanswered|classified|automatic|forwarded|working|replied|resolved)$")
