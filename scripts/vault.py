"""Password-based encryption shared by the admin page scripts.

PBKDF2-SHA256 + AES-256-GCM. admin/admin.js decrypts the same format with WebCrypto.
"""
import base64
import json
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

ITERATIONS = 1_000_000
MIN_PASSWORD_LENGTH = 16


class WrongPassword(Exception):
    pass


def check_password(password):
    if len(password) < MIN_PASSWORD_LENGTH:
        raise SystemExit(f"비밀번호는 {MIN_PASSWORD_LENGTH}자 이상이어야 합니다.")


def _key(password, salt, iterations):
    kdf = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=iterations)
    return kdf.derive(password.encode("utf-8"))


def encrypt_file(path, name, payload, password):
    salt, iv = os.urandom(16), os.urandom(12)
    plain = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    data = AESGCM(_key(password, salt, ITERATIONS)).encrypt(iv, plain, name.encode())
    encode = lambda value: base64.b64encode(value).decode()
    with open(path, "w") as f:
        json.dump({"v": 1, "iterations": ITERATIONS, "salt": encode(salt), "iv": encode(iv), "data": encode(data)}, f)
        f.write("\n")


def decrypt_file(path, name, password):
    with open(path) as f:
        box = json.load(f)
    decode = base64.b64decode
    key = _key(password, decode(box["salt"]), box["iterations"])
    try:
        return json.loads(AESGCM(key).decrypt(decode(box["iv"]), decode(box["data"]), name.encode()))
    except InvalidTag:
        raise WrongPassword(path) from None
