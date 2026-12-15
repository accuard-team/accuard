// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20 {
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
}

/// Uniswap-V2-shaped router for tests. Pays out `amountIn * rate / 1e18` of the last path token.
/// With `honest == false` it takes the input and pays nothing (a honeypot).
contract MockRouter {
    uint256 public immutable rate;
    bool public immutable honest;

    constructor(uint256 rate_, bool honest_) {
        rate = rate_;
        honest = honest_;
    }

    function swapExactTokensForTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external returns (uint256[] memory amounts) {
        require(block.timestamp <= deadline, "expired");
        IERC20(path[0]).transferFrom(msg.sender, address(this), amountIn);
        uint256 out = honest ? (amountIn * rate) / 1e18 : 0;
        require(out >= amountOutMin, "slippage");
        if (out > 0) IERC20(path[path.length - 1]).transfer(to, out);
        amounts = new uint256[](2);
        amounts[0] = amountIn;
        amounts[1] = out;
    }
}
