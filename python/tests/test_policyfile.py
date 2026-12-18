import json
import tempfile
import unittest
from pathlib import Path

from accuard import policyfile
from accuard.client import AccuardError

TOKEN = "0x" + "af" * 20
IMPL_SLOT, BEACON_SLOT = policyfile.IMPLEMENTATION_SLOT, policyfile.BEACON_SLOT


def word(address):
    return "0x" + "0" * 24 + address[2:]


def abi_string(text):
    raw = text.encode()
    return "0x" + (32).to_bytes(32, "big").hex() + len(raw).to_bytes(32, "big").hex() + \
        raw.ljust(32, b"\0").hex()


class FakeChain:
    """Answers the few calls `token add` makes, for a beacon proxy token."""

    def __init__(self, implementation):
        self.implementation = implementation
        self.beacon = "0x" + "be" * 20

    def __call__(self, method, params):
        if method == "eth_getCode":
            return "0x6000"
        if method == "eth_getStorageAt":
            return word(self.beacon) if params[1] == BEACON_SLOT else "0x" + "0" * 64
        call = params[0]
        if call["to"] == self.beacon:
            return word(self.implementation)
        return {"0x95d89b41": abi_string("AAPL"), "0x313ce567": "0x" + "0" * 62 + "12"}[call["data"]]


class PolicyFileTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.policy = self.dir / "policy.json"
        self.policy.write_text(json.dumps({
            "tokens": [{"address": "native", "symbol": "ETH", "decimals": 18}],
            "addressAllowlist": {"enabled": False, "addresses": []},
            "simulation": {"allowedCallees": []}}))
        self.policy.chmod(0o600)

    def read(self):
        return json.loads(self.policy.read_text())

    def test_token_add_reads_the_chain_and_lists_the_proxy_code(self):
        chain = FakeChain("0x" + "11" * 20)
        done = policyfile.add_token(self.dir, TOKEN, max_per_tx="0.5", daily_cap="2", rpc=chain)
        self.assertEqual((done["symbol"], done["decimals"], done["runs"]),
                         ("AAPL", 18, ["0x" + "11" * 20]))
        token = self.read()["tokens"][-1]
        self.assertEqual((token["maxPerTx"], token["dailyCap"], token["untrustedMaxPerTx"]),
                         (str(5 * 10**17), str(2 * 10**18), str(5 * 10**17)))
        self.assertEqual(self.read()["simulation"]["allowedCallees"], ["0x" + "11" * 20])
        self.assertEqual(self.policy.stat().st_mode & 0o777, 0o600)
        with self.assertRaises(AccuardError):  # nothing new: refused, not doubled
            policyfile.add_token(self.dir, TOKEN, max_per_tx="9", daily_cap="9", rpc=chain)

    def test_after_an_upgrade_only_the_new_code_is_added(self):
        policyfile.add_token(self.dir, TOKEN, max_per_tx="0.5", daily_cap="2",
                             rpc=FakeChain("0x" + "11" * 20))
        done = policyfile.add_token(self.dir, TOKEN, max_per_tx="9", daily_cap="9",
                                    rpc=FakeChain("0x" + "22" * 20))
        self.assertTrue(done["updated"])
        policy = self.read()
        self.assertEqual(policy["simulation"]["allowedCallees"],
                         ["0x" + "11" * 20, "0x" + "22" * 20])
        self.assertEqual(len(policy["tokens"]), 2)
        self.assertEqual(policy["tokens"][-1]["maxPerTx"], str(5 * 10**17))  # limits kept

    def test_bad_limits_are_refused(self):
        chain = FakeChain("0x" + "11" * 20)
        for per_tx, per_day, untrusted in (("0", "1", None), ("2", "1", None), ("1", "2", "1.5")):
            with self.assertRaises(AccuardError):
                policyfile.add_token(self.dir, TOKEN, max_per_tx=per_tx, daily_cap=per_day,
                                     untrusted_max=untrusted, rpc=chain)
        self.assertEqual(len(self.read()["tokens"]), 1)

    def test_allow_adds_once(self):
        address = "0x" + "AB" * 20
        self.assertTrue(policyfile.allow_address(self.dir, address, "friend")["added"])
        self.assertFalse(policyfile.allow_address(self.dir, address.lower(), "x")["added"])
        self.assertEqual(self.read()["addressAllowlist"]["addresses"],
                         [{"address": "0x" + "ab" * 20, "label": "friend"}])

    def test_no_policy_is_a_clear_error(self):
        with self.assertRaises(AccuardError):
            policyfile.allow_address(self.dir / "missing", "0x" + "ab" * 20, "x")


if __name__ == "__main__":
    unittest.main()
