// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

// Proves every third-party library in lib/ resolves through foundry.toml's remappings.
// MetaMask's delegation framework pins =0.8.23, so it is checked in DelegationImports.t.sol.
// If this stops compiling, re-run ./install-libs.sh.
import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ITransactionGuard} from "@safe-global/safe-smart-account/base/GuardManager.sol";
import {IModuleGuard} from "@safe-global/safe-smart-account/base/ModuleManager.sol";
import {AggregatorV3Interface} from "@chainlink/contracts/v0.8/shared/interfaces/AggregatorV3Interface.sol";
import {IAllowanceTransfer} from "permit2/interfaces/IAllowanceTransfer.sol";

contract LibImportsTest is Test {
    function test_interfaceIdsAreDistinct() public pure {
        assertTrue(type(ITransactionGuard).interfaceId != type(IModuleGuard).interfaceId);
        assertTrue(IERC20.transfer.selector == 0xa9059cbb);
        assertTrue(AggregatorV3Interface.latestRoundData.selector == 0xfeaf968c);
        assertTrue(IAllowanceTransfer.approve.selector != bytes4(0));
    }
}
