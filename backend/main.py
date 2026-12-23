from pydantic import BaseModel
import time
import sqlite3
import json
import hashlib
import re
import secrets
import math
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
import qrcode
import io
import os
import smtplib
from email.message import EmailMessage

app = FastAPI(title="SeatRelay API")

# allow frontend to talk to backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# 12 demo desks, saved in a small database file
desks = [
    {
        "id": i,
        "name": f"Desk {i}",
        "status": "free",
        "student": None,
        "library_id": "ddu-central",
        "booked_at": None,
        "paid_amount": 0,
        "deposit_held": 0,
        "price": 20,
        "mode": "free",
    }
    for i in range(1, 13)
]

PILOT_LIBRARIES = [
    {"id": "ddu-central", "name": "DDU Central Library", "type": "Government / campus", "area": "DDU Gorakhpur University campus", "seats": 120, "pilot_desks": 12, "timing": "8 AM - 8 PM", "mode": "free", "price": 0, "deposit": 20, "detail": "Free booking with student ID check-in.", "lat": 26.744, "lng": 83.384},
    {"id": "ddu-gate-reading-room", "name": "DDU Gate Reading Room", "type": "Private reading room", "area": "Near DDU main gate, Gorakhpur", "seats": 50, "pilot_desks": 12, "timing": "6 AM - 11 PM", "mode": "paid", "price": 20, "deposit": 20, "detail": "Paid seat-hours for students.", "lat": 26.7405, "lng": 83.3795},
    {"id": "university-road-study-point", "name": "University Road Study Point", "type": "Private reading room", "area": "University Road, near coaching area", "seats": 40, "pilot_desks": 12, "timing": "7 AM - 10 PM", "mode": "paid", "price": 20, "deposit": 20, "detail": "Quiet paid desks with live floor map.", "lat": 26.738, "lng": 83.374},
    {"id": "civil-lines-reading-room", "name": "Civil Lines Reading Room", "type": "Private reading room", "area": "Civil Lines, Gorakhpur", "seats": 60, "pilot_desks": 12, "timing": "6 AM - 10 PM", "mode": "paid", "price": 20, "deposit": 20, "detail": "Monthly members and hourly students on one live seat map.", "lat": 26.758, "lng": 83.37},
]


def db():
    conn = sqlite3.connect("seatrelay.db")
    conn.execute(
        "CREATE TABLE IF NOT EXISTS desks (id INTEGER PRIMARY KEY, data TEXT)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, name TEXT, password TEXT, role TEXT)"
    )
    cols = [row[1] for row in conn.execute("PRAGMA table_info(users)").fetchall()]
    if "role" not in cols:
        conn.execute("ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'student'")
    conn.execute(
        "CREATE TABLE IF NOT EXISTS wallets (user_key TEXT PRIMARY KEY, balance INTEGER)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_key TEXT, amount INTEGER, note TEXT, created_at INTEGER)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS payment_orders (order_id TEXT PRIMARY KEY, user_key TEXT, amount INTEGER, confirm_token TEXT, status TEXT, created_at INTEGER)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, data TEXT)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS libraries (id TEXT PRIMARY KEY, name TEXT, type TEXT, area TEXT, seats INTEGER, pilot_desks INTEGER, timing TEXT, mode TEXT, price INTEGER, deposit INTEGER, detail TEXT, lat REAL, lng REAL, owner_email TEXT, status TEXT)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS password_resets (email TEXT PRIMARY KEY, code_hash TEXT, expires_at INTEGER)"
    )
    for lib in PILOT_LIBRARIES:
        conn.execute(
            "INSERT OR IGNORE INTO libraries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (lib["id"], lib["name"], lib["type"], lib["area"], lib["seats"], lib["pilot_desks"], lib["timing"], lib["mode"], lib["price"], lib["deposit"], lib["detail"], lib["lat"], lib["lng"], "", "approved"),
        )
    conn.commit()
    return conn


def wallet_key(student, email=None):
    return (email or student or "guest").strip().lower()


def get_balance(key):
    conn = db()
    row = conn.execute("SELECT balance FROM wallets WHERE user_key = ?", (key,)).fetchone()
    conn.close()
    return row[0] if row else 0


def change_balance(key, amount, note):
    conn = db()
    row = conn.execute("SELECT balance FROM wallets WHERE user_key = ?", (key,)).fetchone()
    balance = (row[0] if row else 0) + amount
    if balance < 0:
        conn.close()
        return None
    conn.execute(
        "INSERT OR REPLACE INTO wallets VALUES (?, ?)", (key, balance)
    )
    conn.execute(
        "INSERT INTO transactions (user_key, amount, note, created_at) VALUES (?, ?, ?, ?)",
        (key, amount, note, int(time.time())),
    )
    conn.commit()
    conn.close()
    return balance



def save_desks():
    conn = db()
    for desk in desks:
        conn.execute(
            "INSERT OR REPLACE INTO desks VALUES (?, ?)",
            (desk["id"], json.dumps(desk)),
        )
    conn.commit()
    conn.close()


def load_desks():
    conn = db()
    rows = conn.execute("SELECT data FROM desks ORDER BY id").fetchall()
    conn.close()
    if rows:
        return [json.loads(row[0]) for row in rows]
    return desks


desks = load_desks()


@app.get("/")
def home():
    return {"message": "SeatRelay backend is running"}


@app.get("/api/desks")
def get_desks():
    # auto-release desks whose break time is over
    now = int(time.time())
    changed = False
    for desk in desks:
        if desk["status"] == "break" and desk.get("break_until") and desk["break_until"] < now:
            desk["status"] = "free"
            desk["student"] = None
            desk["break_until"] = None
            changed = True
    if changed:
        save_desks()
    return desks


# student name comes with booking request
class Booking(BaseModel):
    student: str
    email: str = ""
    library_id: str = "ddu-central"
    mode: str = "free"
    price: int = 20
    deposit: int = 20
    amount: int = 0
    order_id: str = ""
    confirm_token: str = ""


def start_billing(desk, data):
    key = wallet_key(data.student, data.email)
    desk["library_id"] = data.library_id
    desk["mode"] = data.mode
    desk["price"] = data.price
    desk["booked_at"] = int(time.time())
    desk["paid_amount"] = 0
    desk["deposit_held"] = 0
    if data.mode == "paid":
        balance = change_balance(key, -data.price, "Seat charge first hour - " + desk["name"])
        if balance is None:
            return False
        desk["paid_amount"] = data.price
    elif data.deposit and get_balance(key) >= data.deposit:
        change_balance(key, -data.deposit, "Refundable deposit held - " + desk["name"])
        desk["deposit_held"] = data.deposit
    return True


def finish_billing(desk, data=None):
    key = wallet_key((data.student if data else desk.get("student")), data.email if data else "")
    started = desk.get("booked_at") or int(time.time())
    hours = max(1, math.ceil((time.time() - started) / 3600))
    charged = desk.get("paid_amount", 0)
    if desk.get("mode") == "paid" and hours > 1:
        extra = (hours - 1) * desk.get("price", 20)
        balance = change_balance(key, -extra, "Seat extra hours - " + desk["name"])
        if balance is not None:
            charged += extra
    refunded = desk.get("deposit_held", 0)
    if refunded:
        change_balance(key, refunded, "Deposit returned - " + desk["name"])
    desk["booked_at"] = None
    desk["paid_amount"] = 0
    desk["deposit_held"] = 0
    return {"hours": hours, "charged": charged, "deposit_refunded": refunded}


def find_desk(desk_id):
    for desk in desks:
        if desk["id"] == desk_id:
            return desk
    return None


@app.post("/api/desks/{desk_id}/book")
def book_desk(desk_id: int, data: Booking):
    desk = find_desk(desk_id)
    if desk is None:
        return {"ok": False, "message": "Desk not found"}
    if desk["status"] != "free":
        return {"ok": False, "message": "Desk is not free"}
    if not start_billing(desk, data):
        return {"ok": False, "message": "Wallet balance is low. Add money from Wallet first."}
    desk["status"] = "occupied"
    desk["student"] = data.student
    save_desks()
    return {"ok": True, "message": "Desk booked", "desk": desk, "balance": get_balance(wallet_key(data.student, data.email))}


@app.post("/api/desks/{desk_id}/break")
def break_desk(desk_id: int):
    desk = find_desk(desk_id)
    if desk is None or desk["status"] != "occupied":
        return {"ok": False, "message": "Desk is not occupied"}
    desk["status"] = "break"
    desk["break_until"] = int(time.time()) + 20 * 60
    save_desks()
    return {"ok": True, "message": "Break started", "desk": desk}


@app.post("/api/desks/{desk_id}/release")
def release_desk(desk_id: int, data: Booking = None):
    desk = find_desk(desk_id)
    if desk is None:
        return {"ok": False, "message": "Desk not found"}
    billing = finish_billing(desk, data)
    desk["status"] = "free"
    desk["student"] = None
    desk["break_until"] = None
    save_desks()
    return {"ok": True, "message": "Desk released", "desk": desk, "billing": billing}


# relay tokens and waitlist live in memory for now
relay_tokens = {}
waitlist = []


@app.post("/api/desks/{desk_id}/relay")
def relay_desk(desk_id: int, data: Booking = None):
    desk = find_desk(desk_id)
    if desk is None or desk["status"] == "free":
        return {"ok": False, "message": "Desk is already free"}
    token = "relay-" + str(desk_id) + "-" + str(int(time.time()))
    relay_tokens[token] = desk_id
    billing = finish_billing(desk, data)
    desk["status"] = "relay"
    save_desks()
    return {"ok": True, "message": "Relay ready", "token": token, "desk": desk, "billing": billing}


@app.post("/api/relay/{token}/claim")
def claim_relay(token: str, data: Booking):
    if token not in relay_tokens:
        return {"ok": False, "message": "Invalid relay token"}
    desk = find_desk(relay_tokens.pop(token))
    if not start_billing(desk, data):
        relay_tokens[token] = desk["id"]
        return {"ok": False, "message": "Wallet balance is low. Add money from Wallet first."}
    desk["status"] = "occupied"
    desk["student"] = data.student
    desk["break_until"] = None
    save_desks()
    return {"ok": True, "message": "Seat relayed", "desk": desk}


@app.post("/api/waitlist")
def join_waitlist(data: Booking):
    if data.student in waitlist:
        return {"ok": False, "message": "Already in waitlist"}
    waitlist.append(data.student)
    return {"ok": True, "message": "Added to waitlist", "position": len(waitlist)}


@app.get("/api/waitlist")
def get_waitlist():
    return {"waitlist": waitlist}


# break end time is saved on the desk
@app.post("/api/desks/{desk_id}/break-start")
def break_start(desk_id: int):
    desk = find_desk(desk_id)
    if desk is None or desk["status"] != "occupied":
        return {"ok": False, "message": "Desk is not occupied"}
    desk["status"] = "break"
    desk["break_until"] = int(time.time()) + 20 * 60
    save_desks()
    return {"ok": True, "message": "Break started for 20 minutes", "desk": desk}


@app.post("/api/desks/{desk_id}/resume")
def resume_desk(desk_id: int):
    desk = find_desk(desk_id)
    if desk is None or desk["status"] != "break":
        return {"ok": False, "message": "Desk is not on break"}
    desk["status"] = "occupied"
    desk["break_until"] = None
    save_desks()
    return {"ok": True, "message": "Welcome back", "desk": desk}


@app.get("/api/owner/dashboard")
def owner_dashboard():
    total = len(desks)
    free = sum(1 for d in desks if d["status"] == "free")
    occupied = sum(1 for d in desks if d["status"] == "occupied")
    on_break = sum(1 for d in desks if d["status"] == "break")
    relay = sum(1 for d in desks if d["status"] == "relay")
    return {
        "total_desks": total,
        "free": free,
        "occupied": occupied,
        "on_break": on_break,
        "relay_available": relay,
        "waitlist_count": len(waitlist),
    }


# Test wallet checkout. Balance changes only after payment confirmation.
@app.post("/api/wallet/{student}/order")
def wallet_order(student: str, data: Booking):
    if data.amount < 10 or data.amount > 2000:
        return {"ok": False, "message": "Enter amount between Rs 10 and Rs 2000"}
    key = wallet_key(student, data.email)
    order_id = "order-" + secrets.token_hex(5)
    token = secrets.token_hex(8)
    conn = db()
    conn.execute(
        "INSERT INTO payment_orders VALUES (?, ?, ?, ?, ?, ?)",
        (order_id, key, data.amount, token, "created", int(time.time())),
    )
    conn.commit()
    conn.close()
    upi_text = (
        "upi://pay?pa=seatrelay.test@upi&pn=SeatRelay&am="
        + str(data.amount)
        + "&cu=INR&tn=SeatRelay test wallet "
        + order_id
    )
    return {
        "ok": True,
        "message": "Test checkout created. Balance will change only after payment succeeds.",
        "order_id": order_id,
        "confirm_token": token,
        "amount": data.amount,
        "upi_text": upi_text,
        "balance": get_balance(key),
    }


@app.post("/api/wallet/{student}/confirm")
def wallet_confirm(student: str, data: Booking):
    key = wallet_key(student, data.email)
    conn = db()
    row = conn.execute(
        "SELECT amount, confirm_token, status FROM payment_orders WHERE order_id = ? AND user_key = ?",
        (data.order_id, key),
    ).fetchone()
    if row is None or row[1] != data.confirm_token:
        conn.close()
        return {"ok": False, "message": "Payment order not found or token mismatch"}
    if row[2] == "paid":
        conn.close()
        return {"ok": True, "message": "Payment already confirmed", "balance": get_balance(key)}
    if row[2] != "created":
        conn.close()
        return {"ok": False, "message": "Payment order is " + row[2]}
    conn.execute("UPDATE payment_orders SET status = 'paid' WHERE order_id = ?", (data.order_id,))
    conn.commit()
    conn.close()
    balance = change_balance(key, row[0], "Wallet top-up test payment " + data.order_id)
    return {"ok": True, "message": "Payment successful", "balance": balance}


@app.post("/api/wallet/{student}/fail")
def wallet_fail(student: str, data: Booking):
    key = wallet_key(student, data.email)
    conn = db()
    conn.execute(
        "UPDATE payment_orders SET status = 'failed' WHERE order_id = ? AND user_key = ? AND confirm_token = ? AND status = 'created'",
        (data.order_id, key, data.confirm_token),
    )
    conn.commit()
    conn.close()
    return {"ok": True, "message": "Payment failed. Balance did not change.", "balance": get_balance(key)}


@app.post("/api/wallet/{student}/topup")
def wallet_topup(student: str, data: Booking):
    # Old direct top-up is closed on purpose. Checkout confirmation is required.
    return {
        "ok": False,
        "message": "Direct top-up is disabled. Create a checkout order and confirm payment first.",
        "balance": get_balance(wallet_key(student, data.email)),
    }


@app.get("/api/wallet/{student}")
def wallet_balance(student: str):
    return {"student": student, "balance": get_balance(wallet_key(student))}


@app.get("/api/wallet/{student}/transactions")
def wallet_transactions(student: str):
    conn = db()
    rows = conn.execute(
        "SELECT amount, note, created_at FROM transactions WHERE user_key = ? ORDER BY id DESC LIMIT 20",
        (wallet_key(student),),
    ).fetchall()
    conn.close()
    return {
        "transactions": [
            {"amount": row[0], "note": row[1], "created_at": row[2]} for row in rows
        ]
    }

# owner settings, free or paid mode
settings = {"mode": "free", "price_per_hour": 20, "deposit": 20, "library_id": "ddu-central"}


def load_settings():
    conn = db()
    row = conn.execute("SELECT data FROM settings WHERE id = 1").fetchone()
    conn.close()
    if row:
        settings.update(json.loads(row[0]))


def save_settings():
    conn = db()
    conn.execute("INSERT OR REPLACE INTO settings VALUES (1, ?)", (json.dumps(settings),))
    conn.commit()
    conn.close()


load_settings()


class SettingsData(BaseModel):
    mode: str = "free"
    price_per_hour: int = 20
    deposit: int = 20
    library_id: str = "ddu-central"


@app.post("/api/owner/settings")
def update_settings(data: SettingsData):
    if data.mode not in ["free", "paid"]:
        return {"ok": False, "message": "Mode must be free or paid"}
    if data.price_per_hour < 0 or data.deposit < 0:
        return {"ok": False, "message": "Price and deposit cannot be negative"}
    settings.update(data.dict())
    save_settings()
    return {"ok": True, "message": "Settings saved", "settings": settings}


@app.get("/api/owner/settings")
def get_settings():
    return settings


@app.post("/api/owner/settings/mode/{mode}")
def set_mode(mode: str):
    if mode not in ["free", "paid"]:
        return {"ok": False, "message": "Mode must be free or paid"}
    settings["mode"] = mode
    save_settings()
    return {"ok": True, "message": "Mode changed", "settings": settings}


# simple signup and login, password is saved as a hash
class UserData(BaseModel):
    name: str
    email: str
    password: str
    role: str = "student"


def hash_password(password):
    return hashlib.sha256(password.encode()).hexdigest()


@app.post("/api/signup")
def signup(data: UserData):
    email = data.email.strip().lower()
    if not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$", email):
        return {"ok": False, "message": "Enter a valid email"}
    if len(data.name.strip()) < 3:
        return {"ok": False, "message": "Enter your full name"}
    if len(data.password) < 6:
        return {"ok": False, "message": "Password must be at least 6 characters"}
    if data.role not in ["student", "owner", "admin"]:
        return {"ok": False, "message": "Choose student, owner or admin role"}
    conn = db()
    old = conn.execute("SELECT email FROM users WHERE email = ?", (email,)).fetchone()
    if old:
        conn.close()
        return {"ok": False, "message": "Email already registered, please login"}
    conn.execute(
        "INSERT INTO users VALUES (?, ?, ?, ?)",
        (email, data.name.strip(), hash_password(data.password), data.role),
    )
    conn.commit()
    conn.close()
    return {"ok": True, "message": "Signup done", "name": data.name.strip(), "email": email, "role": data.role}


@app.post("/api/login")
def login(data: UserData):
    email = data.email.strip().lower()
    if not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$", email):
        return {"ok": False, "message": "Enter a valid email"}
    conn = db()
    row = conn.execute(
        "SELECT name, password, role FROM users WHERE email = ?", (email,)
    ).fetchone()
    conn.close()
    if row is None:
        return {"ok": False, "message": "Email not found, please signup first"}
    if row[1] != hash_password(data.password):
        return {"ok": False, "message": "Wrong password"}
    return {"ok": True, "message": "Login done", "name": row[0], "email": email, "role": row[2] or "student"}


@app.get("/api/admin/users")
def admin_users():
    conn = db()
    rows = conn.execute("SELECT name, email, role FROM users ORDER BY role, name").fetchall()
    conn.close()
    return {
        "users": [
            {"name": row[0], "email": row[1], "role": row[2] or "student"} for row in rows
        ],
        "note": "Demo admin list. Production needs signed auth tokens and admin invite control.",
    }


def library_row(row):
    keys = ["id", "name", "type", "area", "seats", "pilot_desks", "timing", "mode", "price", "deposit", "detail", "lat", "lng", "owner_email", "status"]
    lib = dict(zip(keys, row))
    lib["pilotDesks"] = lib.pop("pilot_desks")
    return lib


@app.get("/api/libraries")
def libraries():
    conn = db()
    rows = conn.execute("SELECT * FROM libraries WHERE status = 'approved' ORDER BY name").fetchall()
    conn.close()
    return {"libraries": [library_row(row) for row in rows]}


class LibraryRegister(BaseModel):
    owner_name: str
    email: str
    password: str
    library_name: str
    area: str
    seats: int
    mode: str = "paid"
    price: int = 20
    timing: str = "8 AM - 8 PM"
    lat: float = 26.744
    lng: float = 83.384


@app.post("/api/libraries/register")
def register_library(data: LibraryRegister):
    email = data.email.strip().lower()
    if not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$", email):
        return {"ok": False, "message": "Enter a valid owner email"}
    if len(data.owner_name.strip()) < 3 or len(data.library_name.strip()) < 3:
        return {"ok": False, "message": "Enter owner name and library name"}
    if len(data.password) < 6:
        return {"ok": False, "message": "Password must be at least 6 characters"}
    if data.mode not in ["free", "paid"]:
        return {"ok": False, "message": "Mode must be free or paid"}
    if data.seats < 1 or data.seats > 5000:
        return {"ok": False, "message": "Enter total seats between 1 and 5000"}
    if data.mode == "paid" and (data.price < 1 or data.price > 1000):
        return {"ok": False, "message": "Enter fee per hour between Rs 1 and Rs 1000"}
    slug = re.sub(r"[^a-z0-9]+", "-", data.library_name.strip().lower()).strip("-") or "library"
    library_id = slug + "-" + secrets.token_hex(3)
    conn = db()
    old = conn.execute("SELECT role FROM users WHERE email = ?", (email,)).fetchone()
    if old and old[0] != "owner":
        conn.close()
        return {"ok": False, "message": "This email already has a non-owner account. Use an owner email."}
    if not old:
        conn.execute("INSERT INTO users VALUES (?, ?, ?, 'owner')", (email, data.owner_name.strip(), hash_password(data.password)))
    price = data.price if data.mode == "paid" else 0
    lib_type = "Private reading room" if data.mode == "paid" else "Free library"
    conn.execute(
        "INSERT INTO libraries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')",
        (library_id, data.library_name.strip(), lib_type, data.area.strip(), data.seats, min(12, data.seats), data.timing.strip(), data.mode, price, 20, "Registered by owner. SeatRelay smart seats with QR check-in, break mode and relay.", data.lat, data.lng, email),
    )
    conn.commit()
    conn.close()
    return {"ok": True, "message": "Library submitted for approval", "library_id": library_id, "status": "pending", "role": "owner", "email": email}


@app.get("/api/admin/libraries")
def admin_libraries():
    conn = db()
    rows = conn.execute("SELECT * FROM libraries ORDER BY status, name").fetchall()
    conn.close()
    return {"libraries": [library_row(row) for row in rows]}


@app.post("/api/admin/libraries/{library_id}/approve")
def approve_library(library_id: str):
    conn = db()
    cur = conn.execute("UPDATE libraries SET status = 'approved' WHERE id = ?", (library_id,))
    conn.commit(); conn.close()
    if cur.rowcount == 0:
        return {"ok": False, "message": "Library not found"}
    return {"ok": True, "message": "Library approved", "library_id": library_id, "status": "approved"}


@app.post("/api/admin/libraries/{library_id}/reject")
def reject_library(library_id: str):
    conn = db()
    cur = conn.execute("UPDATE libraries SET status = 'rejected' WHERE id = ?", (library_id,))
    conn.commit(); conn.close()
    if cur.rowcount == 0:
        return {"ok": False, "message": "Library not found"}
    return {"ok": True, "message": "Library rejected", "library_id": library_id, "status": "rejected"}


class ForgotData(BaseModel):
    email: str
    code: str = ""
    new_password: str = ""


def send_reset_email(email, code):
    host = os.getenv("SMTP_HOST"); user = os.getenv("SMTP_USER"); password = os.getenv("SMTP_PASS")
    if not host or not user or not password:
        return False
    msg = EmailMessage()
    msg["Subject"] = "SeatRelay password reset code"
    msg["From"] = user
    msg["To"] = email
    msg.set_content("Your SeatRelay password reset code is " + code + ". It is valid for 10 minutes.")
    port = int(os.getenv("SMTP_PORT", "587"))
    with smtplib.SMTP(host, port, timeout=10) as server:
        server.starttls()
        server.login(user, password)
        server.send_message(msg)
    return True


@app.post("/api/forgot-password")
def forgot_password(data: ForgotData):
    email = data.email.strip().lower()
    if not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$", email):
        return {"ok": False, "message": "Enter a valid email"}
    conn = db()
    user = conn.execute("SELECT email FROM users WHERE email = ?", (email,)).fetchone()
    if not user:
        conn.close()
        return {"ok": False, "message": "Email not found, please signup first"}
    code = str(secrets.randbelow(900000) + 100000)
    conn.execute("INSERT OR REPLACE INTO password_resets VALUES (?, ?, ?)", (email, hash_password(code), int(time.time()) + 600))
    conn.commit(); conn.close()
    try:
        sent = send_reset_email(email, code)
    except Exception:
        sent = False
    if sent:
        return {"ok": True, "message": "Reset code sent to your email", "test_mode": False}
    return {"ok": True, "message": "Test mode: email service is not configured, use the code shown in the app", "test_mode": True, "demo_code": code}


@app.post("/api/reset-password")
def reset_password(data: ForgotData):
    email = data.email.strip().lower()
    if len(data.new_password) < 6:
        return {"ok": False, "message": "New password must be at least 6 characters"}
    conn = db()
    row = conn.execute("SELECT code_hash, expires_at FROM password_resets WHERE email = ?", (email,)).fetchone()
    if not row:
        conn.close(); return {"ok": False, "message": "No reset code found. Request a new code."}
    if row[1] < int(time.time()):
        conn.execute("DELETE FROM password_resets WHERE email = ?", (email,)); conn.commit(); conn.close()
        return {"ok": False, "message": "Reset code expired. Request a new code."}
    if row[0] != hash_password(data.code.strip()):
        conn.close(); return {"ok": False, "message": "Wrong reset code"}
    conn.execute("UPDATE users SET password = ? WHERE email = ?", (hash_password(data.new_password), email))
    conn.execute("DELETE FROM password_resets WHERE email = ?", (email,))
    conn.commit(); conn.close()
    return {"ok": True, "message": "Password changed. Login with your new password."}

# printable QR code for each desk
@app.get("/api/desks/{desk_id}/qr")
def desk_qr(desk_id: int):
    desk = find_desk(desk_id)
    if desk is None:
        return {"ok": False, "message": "Desk not found"}
    text = "https://seatrelay-rho.vercel.app/?desk=" + str(desk_id)
    img = qrcode.make(text)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png")
