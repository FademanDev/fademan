// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { FadeDistributor } from "./FadeDistributor.sol";

/// @title FademanDeployer
/// @notice One-time factory that reserves the address of `FadeDistributor` before $FADE exists,
/// then creates it -- with the token fixed forever -- in a single call once it does
/// (docs/deployment/DEPLOYMENT_PLAN.md; playbook ROBINHOOD_PRE_CA_MAINNET_DEPLOYMENT.md).
/// @dev A `CREATE` address depends only on the creator and its nonce. A new contract's nonce starts
/// at 1 (EIP-161) and the only code path here that creates a contract is `deploy()`, which creates
/// exactly one: the distributor at nonce 1. Its address is therefore fixed the moment this factory
/// exists and can be read on-chain through `predictedDistributor()`. A failed `deploy()` reverts as a
/// whole, nonce bump included, so a retry lands on the same address.
///
/// Security model (playbook §3.3):
///   - `admin` is immutable and must be a contract (the Safe). EOAs and EIP-7702-delegated EOAs are
///     rejected. There is no admin transfer.
///   - `deploy()` is admin-only and single-use; no other state-changing function, no ETH, no
///     selfdestruct.
///   - The distributor owner must be the admin Safe.
///   - The factory holds no role in, and no funds of, the distributor.
contract FademanDeployer {
    struct Roles {
        address operator; // FADEMAN server EOA
        address owner; // must equal `admin`
    }

    struct Caps {
        uint256 daily; // raw token units per UTC day
        uint256 perRecipient; // raw token units per payout
    }

    /// @notice Test ERC-20 used on Robinhood Chain Testnet during Phase 4B (PROGRESS 2026-11-07).
    /// Its deployer could produce the same address on mainnet, so it is refused forever.
    address public constant FADE_TEST_TOKEN = 0x30526E9499d518048A7BeA0D54d406B78dF73B9C;

    /// @notice The only account allowed to call `deploy()`: the FADEMAN Safe multisig.
    address public immutable admin;

    /// @notice True once `deploy()` succeeded. A reverted attempt leaves it false.
    bool public used;

    /// @notice Extra tokens refused at activation (e.g. a staging stand-in). Set once here.
    mapping(address => bool) public deniedToken;

    event FademanDeployerCreated(address indexed admin, address predictedDistributor);
    event FademanDeployed(
        address indexed distributor,
        address indexed token,
        uint8 decimals,
        address operator,
        address owner,
        uint256 dailyCap,
        uint256 perRecipientCap
    );

    error ZeroAddress();
    error AdminNotContract();
    error NotAdmin();
    error AlreadyUsed();
    error TokenNotAllowed();
    error TokenHasNoCode();
    error InvalidToken();
    error DecimalsMismatch();
    error OwnerNotAdmin();
    error RoleConflict();
    error InvalidRole();
    error InvalidCaps();
    error DeploymentMismatch();

    constructor(address _admin, address[] memory _deniedTokens) {
        if (_admin == address(0)) revert ZeroAddress();
        if (!_isContract(_admin)) revert AdminNotContract();
        admin = _admin;
        for (uint256 i; i < _deniedTokens.length; ++i) {
            deniedToken[_deniedTokens[i]] = true;
        }
        emit FademanDeployerCreated(_admin, predictedDistributor());
    }

    /// @notice Address the distributor gets when `deploy()` succeeds: CREATE(this, nonce 1).
    function predictedDistributor() public view returns (address) {
        return _createAddress(0x01);
    }

    /// @notice Creates the distributor at the predicted address, bound to `token` for good.
    /// Admin-only, once.
    /// @param expectedDecimals The decimals the signers confirmed for $FADE; anything else reverts.
    function deploy(IERC20 token, uint8 expectedDecimals, Roles calldata r, Caps calldata c)
        external
        returns (FadeDistributor distributor)
    {
        if (msg.sender != admin) revert NotAdmin();
        if (used) revert AlreadyUsed();
        // Rolled back together with everything else if any step below reverts.
        used = true;

        address predicted = predictedDistributor();
        _validateToken(address(token), expectedDecimals, predicted);
        _validateRoles(r, address(token), predicted);
        if (c.perRecipient == 0 || c.perRecipient > c.daily) revert InvalidCaps();

        distributor = new FadeDistributor(token, r.owner, r.operator, c.daily, c.perRecipient);

        if (
            address(distributor) != predicted || address(distributor.token()) != address(token)
                || distributor.owner() != admin || distributor.operator() != r.operator
                || distributor.dailyCap() != c.daily
                || distributor.perRecipientCap() != c.perRecipient || distributor.paused()
        ) revert DeploymentMismatch();

        // The only external calls before this are staticcalls to the token and view calls into
        // the distributor just created by this factory: nothing can re-enter.
        // forge-lint: disable-next-item(reentrancy-events)
        emit FademanDeployed(
            predicted,
            address(token),
            expectedDecimals,
            r.operator,
            r.owner,
            c.daily,
            c.perRecipient
        );
    }

    // ---------------------------------------------------------------------
    // Internal checks
    // ---------------------------------------------------------------------

    /// @dev Catches what can be caught on-chain: no token, a known wrong token, a non-ERC20, wrong
    /// decimals. A valid ERC20 that simply is not $FADE cannot be detected here -- that is the
    /// signers' independent check (TOKEN_VALIDATION.md) and the fork simulation.
    function _validateToken(address token, uint8 expectedDecimals, address predicted)
        private
        view
    {
        if (token == address(0)) revert ZeroAddress();
        if (
            token == FADE_TEST_TOKEN || deniedToken[token] || token == address(this)
                || token == admin || token == predicted
        ) revert TokenNotAllowed();
        if (token.code.length == 0) revert TokenHasNoCode();

        if (!_returnsWord(token, abi.encodeCall(IERC20.totalSupply, ()))) revert InvalidToken();
        if (!_returnsWord(token, abi.encodeCall(IERC20.balanceOf, (address(this))))) {
            revert InvalidToken();
        }

        (bool ok, bytes memory ret) = token.staticcall(abi.encodeWithSignature("decimals()"));
        if (!ok || ret.length < 32 || abi.decode(ret, (uint256)) != expectedDecimals) {
            revert DecimalsMismatch();
        }
    }

    function _validateRoles(Roles calldata r, address token, address predicted) private view {
        if (r.operator == address(0) || r.owner == address(0)) revert ZeroAddress();
        if (r.owner != admin) revert OwnerNotAdmin();
        if (r.operator == r.owner) revert RoleConflict();
        if (r.operator == token || r.operator == address(this) || r.operator == predicted) {
            revert InvalidRole();
        }
    }

    function _returnsWord(address target, bytes memory data) private view returns (bool) {
        (bool ok, bytes memory ret) = target.staticcall(data);
        return ok && ret.length >= 32;
    }

    /// @dev A contract account, and not an EIP-7702-delegated EOA (code `0xef0100 || address`).
    function _isContract(address a) private view returns (bool) {
        bytes memory code = a.code;
        if (code.length == 0) return false;
        if (code.length == 23 && code[0] == 0xef && code[1] == 0x01 && code[2] == 0x00) {
            return false;
        }
        return true;
    }

    /// @dev RLP([address(this), nonce]) for 1 <= nonce <= 0x7f.
    function _createAddress(bytes1 nonce) private view returns (address) {
        return address(
            uint160(
                uint256(
                    keccak256(abi.encodePacked(bytes1(0xd6), bytes1(0x94), address(this), nonce))
                )
            )
        );
    }
}
