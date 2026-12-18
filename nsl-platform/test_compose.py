from app.compose import compose

recent = [
    "[10:40] Sita (typed): Is your father coming to the meeting?",
    "[10:41] Ram (sign): Nurse",
]

print(compose(["Father", "Home"], "Ram", recent))
print(compose(["Medicine", "Water"], "Ram", []))
print(compose(["Sunday", "Play", "You"], "Sita", []))