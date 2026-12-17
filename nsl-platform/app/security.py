import hashlib
import hmac


def hash_pin(pin: str) -> str:
    return hashlib.sha256(pin.encode()).hexdigest()


def check_pin(pin: str, pin_hash: str) -> bool:
    return hmac.compare_digest(hash_pin(pin), pin_hash)