// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Has code but is not an ERC20 (no totalSupply/balanceOf/decimals).
contract NotAToken {
    function ping() external pure returns (uint256) {
        return 1;
    }
}

/// @notice A contract admin stand-in for unit tests (the real admin is a Safe; see test/fork).
contract ContractAdmin {
    function call(address target, bytes calldata data) external returns (bytes memory) {
        (bool ok, bytes memory ret) = target.call(data);
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
        return ret;
    }
}

/// @notice Answers totalSupply() but not balanceOf(): not an ERC20, must be refused.
contract OnlySupply {
    function totalSupply() external pure returns (uint256) {
        return 1;
    }
}
