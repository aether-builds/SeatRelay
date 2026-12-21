from pydantic import BaseModel
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="SeatRelay API")

# frontend ko backend se baat karne ki permission
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# 12 demo desks, abhi memory mein hain, baad mein database aayega
desks = [
    {"id": i, "name": f"Desk {i}", "status": "free", "student": None}
    for i in range(1, 13)
]

@app.get("/")
def home():
    return {"message": "SeatRelay backend chal raha hai"}

@app.get("/api/desks")
def get_desks():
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