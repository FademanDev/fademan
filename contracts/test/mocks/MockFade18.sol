// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice TEST-ONLY 18-decimal ERC20 standing in for $FADE in unit tests and the LOCAL fork
/// rehearsal. Name and symbol say it is not $FADE on purpose. Never deployed to a real chain.
contract MockFade18 is ERC20 {
    constructor() ERC20("Mock FADE (TEST ONLY - not FADE)", "tFADE18") { }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
