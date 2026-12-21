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