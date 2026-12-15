// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20Like {
    function balanceOf(address owner) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
}

interface IERC721Like {
    function isApprovedForAll(address owner, address operator) external view returns (bool);
}

interface IPermit2Like {
    function allowance(address owner, address token, address spender)
        external
        view
        returns (uint160 amount, uint48 expiration, uint48 nonce);
}

/// Never deployed. The simulator places this code at a scratch address inside eth_simulateV1
/// and calls it just before and just after the simulated transaction, in the same block, to
/// read every balance and allowance in one call each.
contract BalanceReader {
    uint8 internal constant NATIVE = 0;
    uint8 internal constant BALANCE_OF = 1;
    uint8 internal constant ALLOWANCE = 2;
    uint8 internal constant APPROVED_FOR_ALL = 3;
    uint8 internal constant PERMIT2_ALLOWANCE = 4;

    /// Gas each external read may use, so a hostile token cannot starve the others.
    uint256 internal constant READ_GAS = 200_000;

    struct Query {
        uint8 kind;
        address target;
        address a;
        address b;
        address c;
    }

    function read(Query[] calldata queries) external view returns (bool[] memory ok, uint256[] memory values) {
        ok = new bool[](queries.length);
        values = new uint256[](queries.length);
        for (uint256 i = 0; i < queries.length; i++) {
            Query calldata q = queries[i];
            if (q.kind == NATIVE) {
                ok[i] = true;
                values[i] = q.a.balance;
                continue;
            }
            bytes memory data;
            if (q.kind == BALANCE_OF) {
                data = abi.encodeCall(IERC20Like.balanceOf, (q.a));
            } else if (q.kind == ALLOWANCE) {
                data = abi.encodeCall(IERC20Like.allowance, (q.a, q.b));
            } else if (q.kind == APPROVED_FOR_ALL) {
                data = abi.encodeCall(IERC721Like.isApprovedForAll, (q.a, q.b));
            } else if (q.kind == PERMIT2_ALLOWANCE) {
                data = abi.encodeCall(IPermit2Like.allowance, (q.a, q.b, q.c));
            } else {
                continue;
            }
            (bool success, bytes memory ret) = q.target.staticcall{gas: READ_GAS}(data);
            if (success && ret.length >= 32) {
                ok[i] = true;
                // The first word is the answer for every query kind (Permit2: the amount).
                values[i] = abi.decode(ret, (uint256));
            }
        }
    }
}
