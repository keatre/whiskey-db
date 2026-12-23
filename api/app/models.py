from datetime import datetime, date, timezone
from typing import Optional, List
from sqlalchemy import CheckConstraint, UniqueConstraint
from sqlmodel import SQLModel, Field, Relationship


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


# --- Link table FIRST ---
class BottleTag(SQLModel, table=True):
    bottle_id: int = Field(foreign_key="bottle.bottle_id", primary_key=True)
    tag_id: int = Field(foreign_key="tag.tag_id", primary_key=True)

class Retailer(SQLModel, table=True):
    retailer_id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    type: Optional[str] = None            # store/auction/private
    website: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    notes: Optional[str] = None

class Tag(SQLModel, table=True):
    tag_id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    bottles: List["Bottle"] = Relationship(back_populates="tags", link_model=BottleTag)

class BottleBase(SQLModel):
    brand: str
    expression: Optional[str] = None
    distillery: Optional[str] = None
    style: Optional[str] = None
    region: Optional[str] = None
    age: Optional[int] = None
    proof: Optional[float] = None
    abv: Optional[float] = None
    size_ml: Optional[int] = None
    release_year: Optional[int] = None
    barcode_upc: Optional[str] = None
    mashbill_markdown: Optional[str] = None
    notes_markdown: Optional[str] = None
    image_url: Optional[str] = None
    is_rare: bool = Field(default=False)

class BottleAudit(SQLModel, table=True):
    audit_id: Optional[int] = Field(default=None, primary_key=True)
    bottle_id: int
    changed_by: Optional[str] = None        # future: user id/subject
    changed_at: datetime = Field(default_factory=_utcnow)
    # store as JSON string (SQLite TEXT)
    changes_json: str

class Bottle(BottleBase, table=True):
    bottle_id: Optional[int] = Field(default=None, primary_key=True)
    created_utc: datetime = Field(default_factory=_utcnow)
    updated_utc: datetime = Field(default_factory=_utcnow)

    purchases: List["Purchase"] = Relationship(back_populates="bottle")
    tags: List[Tag] = Relationship(back_populates="bottles", link_model=BottleTag)

class Purchase(SQLModel, table=True):
    purchase_id: Optional[int] = Field(default=None, primary_key=True)
    bottle_id: int = Field(foreign_key="bottle.bottle_id")
    purchase_date: Optional[date] = None
    retailer_id: Optional[int] = Field(default=None, foreign_key="retailer.retailer_id")
    price_paid: Optional[float] = None
    tax_paid: Optional[float] = None
    location: Optional[str] = None
    quantity: int = 1
    storage_location: Optional[str] = None
    opened_dt: Optional[datetime] = None
    killed_dt: Optional[datetime] = None
    status: Optional[str] = None          # sealed/open/finished
    created_utc: datetime = Field(default_factory=_utcnow)
    updated_utc: datetime = Field(default_factory=_utcnow)

    bottle: "Bottle" = Relationship(back_populates="purchases")


class PurchasePublic(SQLModel):
    """Purchase fields safe to show on public bottle pages."""

    purchase_id: int
    bottle_id: int
    purchase_date: Optional[date] = None
    price_paid: Optional[float] = None
    quantity: int = 1
    status: Optional[str] = None


class TastingNote(SQLModel, table=True):
    note_id: Optional[int] = Field(default=None, primary_key=True)
    purchase_id: int = Field(foreign_key="purchase.purchase_id")
    tasted_dt: Optional[datetime] = None
    nose: Optional[str] = None
    palate: Optional[str] = None
    finish: Optional[str] = None
    rating_100: Optional[int] = None
    notes_markdown: Optional[str] = None
    created_utc: datetime = Field(default_factory=_utcnow)
    updated_utc: datetime = Field(default_factory=_utcnow)

class PurchaseUpdate(SQLModel):
    bottle_id: Optional[int] = None
    purchase_date: Optional[str] = None   # accept ISO string; we’ll coerce
    retailer_id: Optional[int] = None
    price_paid: Optional[float] = None
    tax_paid: Optional[float] = None
    location: Optional[str] = None
    quantity: Optional[int] = None
    storage_location: Optional[str] = None
    opened_dt: Optional[str] = None       # accept ISO string; we’ll coerce
    killed_dt: Optional[str] = None
    status: Optional[str] = None

class User(SQLModel, table=True):
    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("username"),
        CheckConstraint("role IN ('admin','user')"),
    )
    id: Optional[int] = Field(default=None, primary_key=True)
    username: str = Field(index=True)
    email: Optional[str] = Field(default=None)
    password_hash: str
    role: str  # 'admin' or 'user'
    is_active: bool = True
    created_at: Optional[datetime] = Field(default_factory=_utcnow)


class PasskeyCredential(SQLModel, table=True):
    __tablename__ = "passkey_credential"
    __table_args__ = (
        UniqueConstraint("credential_id"),
    )
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    credential_id: str = Field(index=True)
    public_key: str
    sign_count: int = 0
    transports: Optional[str] = None
    created_at: datetime = Field(default_factory=_utcnow)
    last_used_at: Optional[datetime] = None


class ModuleSetting(SQLModel, table=True):
    __tablename__ = "module_setting"
    __table_args__ = (UniqueConstraint("key"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    key: str = Field(index=True)
    enabled: bool = Field(default=False)
    updated_at: datetime = Field(default_factory=_utcnow)


class MarketPrice(SQLModel, table=True):
    __tablename__ = "market_price"
    __table_args__ = (
        CheckConstraint("ingest_type IN ('manual','provider','csv')"),
    )

    price_id: Optional[int] = Field(default=None, primary_key=True)
    barcode_upc: str = Field(index=True)
    price: Optional[float] = None
    currency: str = Field(default="USD")
    source: Optional[str] = None
    provider: Optional[str] = None
    as_of: Optional[datetime] = None
    fetched_at: datetime = Field(default_factory=_utcnow)
    notes: Optional[str] = None
    ingest_type: str = Field(default="manual")
    created_by: Optional[str] = None


class RetailPriceLink(SQLModel, table=True):
    bottle_id: int = Field(foreign_key="bottle.bottle_id", primary_key=True)
    product_url: str
    variant_id: str
    product_title: str
    barcode: Optional[str] = None
    last_attempt_at: Optional[datetime] = None
    last_error: Optional[str] = None


class RetailPriceObservation(SQLModel, table=True):
    observation_id: Optional[int] = Field(default=None, primary_key=True)
    bottle_id: int = Field(foreign_key="bottle.bottle_id", index=True)
    product_url: str
    variant_id: str
    product_title: str
    price_cents: int
    currency: str = "USD"
    available: bool
    checked_at: datetime = Field(default_factory=_utcnow)


class RetailCatalogCache(SQLModel, table=True):
    provider: str = Field(primary_key=True)
    candidates_json: str
    fetched_at: datetime = Field(default_factory=_utcnow)


class RetailMatchState(SQLModel, table=True):
    bottle_id: int = Field(foreign_key="bottle.bottle_id", primary_key=True)
    status: str
    message: str
    updated_at: datetime = Field(default_factory=_utcnow)


class RetailPriceBatch(SQLModel, table=True):
    batch_id: Optional[int] = Field(default=None, primary_key=True)
    source: str = "lovescotch"
    status: str = "queued"
    total: int = 0
    bottle_ids_json: str = "[]"
    results_json: str = "[]"
    current_bottle: Optional[str] = None
    created_at: datetime = Field(default_factory=_utcnow)
    finished_at: Optional[datetime] = None
