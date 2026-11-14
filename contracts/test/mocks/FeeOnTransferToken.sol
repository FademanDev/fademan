// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice TEST-ONLY token that skims 1% of every transfer. FadeDistributor must refuse it.
contract FeeOnTransferToken is ERC20 {
    address public constant FEE_SINK = address(0xFEE);

    constructor() ERC20("Fee Token (TEST ONLY)", "tFEE") { }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from == address(0) || to == address(0)) return super._update(from, to, value);
        uint256 fee = value / 100;
        super._update(from, FEE_SINK, fee);
        super._update(from, to, value - fee);
    }
}
