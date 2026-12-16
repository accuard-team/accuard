// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {MockERC20} from "./MockERC20.sol";

/// Robinhood-Chain-shaped stock token for tests: ERC-20 plus the ERC-8056 multiplier views and
/// Robinhood's advisory `oraclePaused()`. The owner of the test can change both at will.
contract MockStockToken is MockERC20 {
    uint256 private _oldMultiplier = 1e18;
    uint256 private _newMultiplier = 1e18;
    uint256 private _effectiveAt;
    bool public oraclePaused;

    event UIMultiplierUpdated(uint256 oldMultiplier, uint256 newMultiplier, uint256 effectiveAtTimestamp);

    constructor(string memory name_, string memory symbol_) MockERC20(name_, symbol_, 18) {}

    /// The multiplier in force now: the new one once `effectiveAt` has passed.
    function uiMultiplier() public view returns (uint256) {
        return block.timestamp >= _effectiveAt ? _newMultiplier : _oldMultiplier;
    }

    function newUIMultiplier() external view returns (uint256) {
        return _newMultiplier;
    }

    function effectiveAt() external view returns (uint256) {
        return _effectiveAt;
    }

    function balanceOfUI(address account) external view returns (uint256) {
        return (balanceOf[account] * uiMultiplier()) / 1e18;
    }

    function setUIMultiplier(uint256 newMultiplier, uint256 effectiveAtTimestamp) external {
        uint256 current = uiMultiplier();
        _oldMultiplier = current;
        _newMultiplier = newMultiplier;
        _effectiveAt = effectiveAtTimestamp;
        emit UIMultiplierUpdated(current, newMultiplier, effectiveAtTimestamp);
    }

    function setOraclePaused(bool paused) external {
        oraclePaused = paused;
    }
}
