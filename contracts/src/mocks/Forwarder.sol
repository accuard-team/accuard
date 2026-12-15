// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

contract Helper {
    uint256 public pings;

    function ping() external {
        pings++;
    }
}

/// Calls a second contract the caller never named. Used to test the unknown-callee rule.
contract Forwarder {
    Helper public immutable helper;

    constructor(Helper helper_) {
        helper = helper_;
    }

    function ping() external {
        helper.ping();
    }

    function fail() external pure {
        revert("always fails");
    }
}
