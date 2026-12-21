from pydantic import BaseModel
import time
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="SeatRelay API")

# allow frontend to talk to backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# 12 demo desks in memory for now, database comes later
desks = [
    {"id": i, "name": f"Desk {i}", "status": "free", "student": None}
    for i in range(1, 13)
]

@app.get("/")
def home():
    return {"message": "SeatRelay backend is running"}

@app.get("/api/desks")
def get_desks():
    # auto-release desks whose break time is over
    now = int(time.time())
    for desk in desks:
        if desk["status"] == "break" and desk.get("break_until") and desk["break_until"] < now:
            desk["status"] = "free"
            desk["student"] = None
            desk["break_until"] = None
    return desks

# student name comes with booking request
class Booking(BaseModel):
    student: str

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
    desk["status"] = "occupied"
    desk["student"] = data.student
    return {"ok": True, "message": "Desk booked", "desk": desk}

@app.post("/api/desks/{desk_id}/break")
def break_desk(desk_id: int):
    desk = find_desk(desk_id)
    if desk is None or desk["status"] != "occupied":
        return {"ok": False, "message": "Desk is not occupied"}
    desk["status"] = "break"
    return {"ok": True, "message": "Break started", "desk": desk}

@app.post("/api/desks/{desk_id}/release")
def release_desk(desk_id: int):
    desk = find_desk(desk_id)
    if desk is None:
        return {"ok": False, "message": "Desk not found"}
    desk["status"] = "free"
    desk["student"] = None
    return {"ok": True, "message": "Desk released", "desk": desk}

# relay tokens and waitlist live in memory for now
relay_tokens = {}
waitlist = []

@app.post("/api/desks/{desk_id}/relay")
def relay_desk(desk_id: int):
    desk = find_desk(desk_id)
    if desk is None or desk["status"] == "free":
        return {"ok": False, "message": "Desk is already free"}
    token = "relay-" + str(desk_id) + "-" + str(len(relay_tokens) + 1)
    relay_tokens[token] = desk_id
    desk["status"] = "relay"
    return {"ok": True, "message": "Relay ready", "token": token, "desk": desk}

@app.post("/api/relay/{token}/claim")
def claim_relay(token: str, data: Booking):
    if token not in relay_tokens:
        return {"ok": False, "message": "Invalid relay token"}
    desk = find_desk(relay_tokens.pop(token))
    desk["status"] = "occupied"
    desk["student"] = data.student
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
    return {"ok": True, "message": "Break started for 20 minutes", "desk": desk}

@app.post("/api/desks/{desk_id}/resume")
def resume_desk(desk_id: int):
    desk = find_desk(desk_id)
    if desk is None or desk["status"] != "break":
        return {"ok": False, "message": "Desk is not on break"}
    desk["status"] = "occupied"
    desk["break_until"] = None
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

# test wallet, real payment comes later
wallets = {}

@app.post("/api/wallet/{student}/topup")
def wallet_topup(student: str, data: Booking):
    amount = 100
    wallets[student] = wallets.get(student, 0) + amount
    return {"ok": True, "message": "Test money added", "balance": wallets[student]}

@app.get("/api/wallet/{student}")
def wallet_balance(student: str):
    return {"student": student, "balance": wallets.get(student, 0)}

# owner settings, free or paid mode
settings = {"mode": "paid", "price_per_hour": 20, "deposit": 20}

@app.get("/api/owner/settings")
def get_settings():
    return settings

@app.post("/api/owner/settings/mode/{mode}")
def set_mode(mode: str):
    if mode not in ["free", "paid"]:
        return {"ok": False, "message": "Mode must be free or paid"}
    settings["mode"] = mode
    return {"ok": True, "message": "Mode changed", "settings": settings}