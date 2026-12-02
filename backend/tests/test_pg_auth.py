import os
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.pg_auth import hash_password, verify_password
from app.security import decode_token, encode_token


class PostgresAuthTests(unittest.TestCase):
    def test_hash_and_token(self):
        old = os.environ.get("TOKEN_SECRET")
        os.environ["TOKEN_SECRET"] = "offline-test-secret-with-at-least-32-characters"
        try:
            hashed = hash_password("secret for test")
            self.assertTrue(verify_password("secret for test", hashed))
            self.assertFalse(verify_password("another secret", hashed))
            self.assertEqual(decode_token(encode_token("egor", "agronomist", 17))["uid"], 17)
            self.assertEqual(decode_token(encode_token("operator", "operator"))["iss"], "agrodrone-demo")
        finally:
            if old is None:
                os.environ.pop("TOKEN_SECRET", None)
            else:
                os.environ["TOKEN_SECRET"] = old


if __name__ == "__main__":
    unittest.main()
