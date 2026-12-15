// SPDX-License-Identifier: MIT
// MetaMask's delegation framework pins solc =0.8.23, so anything importing it (our future
// ERC-7710 caveat enforcers included) must use the same version.
pragma solidity 0.8.23;

import {Test} from "forge-std/Test.sol";
import {ICaveatEnforcer} from "@metamask/delegation-framework/interfaces/ICaveatEnforcer.sol";

contract DelegationImportsTest is Test {
    function test_caveatEnforcerInterfaceResolves() public pure {
        assertTrue(ICaveatEnforcer.beforeHook.selector != bytes4(0));
    }
}
