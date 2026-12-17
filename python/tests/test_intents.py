import unittest

from accuard import (checksum_address, contract_call, erc20_approve, erc20_transfer, format_units,
                     native_transfer, normalize_address, parse_units)
from accuard._keccak import keccak256

ME = "0x" + "a1" * 20
TOKEN = "0x" + "11" * 20
GOOD = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed"


class Keccak(unittest.TestCase):
    def test_known_digests(self):
        self.assertEqual(keccak256(b"").hex(),
                         "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470")
        self.assertEqual(keccak256(b"transfer(address,uint256)").hex()[:8], "a9059cbb")
        self.assertEqual(keccak256(b"approve(address,uint256)").hex()[:8], "095ea7b3")


class Addresses(unittest.TestCase):
    def test_eip55_vectors(self):
        for a in (GOOD, "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
                  "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
                  "0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb"):
            self.assertEqual(checksum_address(a.lower()), a)
            self.assertEqual(normalize_address(a), a.lower())

    def test_a_changed_character_is_refused(self):
        with self.assertRaisesRegex(ValueError, "checksum"):
            normalize_address(GOOD[:-1] + "e")

    def test_malformed(self):
        for bad in ("", "0x", GOOD[2:], GOOD + "00", "0x" + "zz" * 20, None):
            with self.assertRaises(ValueError):
                normalize_address(bad)


class Units(unittest.TestCase):
    def test_exact(self):
        self.assertEqual(parse_units("1.5", 6), 1_500_000)
        self.assertEqual(parse_units(".1", 18), 10**17)
        self.assertEqual(parse_units("0.000000000000000001", 18), 1)
        self.assertEqual(parse_units("7", 0), 7)
        self.assertEqual(format_units(1_500_000, 6), "1.5")
        self.assertEqual(format_units(0, 18), "0")

    def test_refuses_anything_ambiguous(self):
        for bad in ("", ".", "1.", "-1", "1e3", "1,000", "1.2345678", "\u0661"):
            with self.assertRaises(ValueError, msg=bad):
                parse_units(bad, 6)
        with self.assertRaises(ValueError):
            parse_units(1.5, 6)

    def test_floats_negatives_and_overflow_never_become_money(self):
        for bad in (0.1, 1.0, True, -1, 2**256, "0x10", " 5"):
            with self.assertRaises(ValueError, msg=repr(bad)):
                native_transfer(chain_id=4663, sender=ME, to=GOOD, value=bad)


class Intents(unittest.TestCase):
    def test_native(self):
        i = native_transfer(chain_id=4663, sender=ME, to=GOOD, value=10**16, reason="rent")
        self.assertEqual(i, {"chainId": 4663, "from": ME, "to": GOOD.lower(),
                             "value": str(10**16), "data": "0x", "token": "native",
                             "amount": str(10**16), "reason": "rent"})

    def test_erc20_calldata(self):
        tail = GOOD[2:].lower().rjust(64, "0") + format(1_500_000, "064x")
        t = erc20_transfer(chain_id=4663, sender=ME, token=TOKEN, to=GOOD, amount=1_500_000)
        self.assertEqual((t["to"], t["value"], t["data"]), (TOKEN, "0", "0xa9059cbb" + tail))
        a = erc20_approve(chain_id=4663, sender=ME, token=TOKEN, spender=GOOD, amount="1500000")
        self.assertEqual(a["data"], "0x095ea7b3" + tail)

    def test_contract_call_needs_whole_hex_bytes(self):
        for bad in ("", "abcd", "0xabc", "0xzz"):
            with self.assertRaises(ValueError):
                contract_call(chain_id=1, sender=ME, to=TOKEN, data=bad)


if __name__ == "__main__":
    unittest.main()
