// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title FadeDistributor
/// @notice Holds the FADEMAN daily airdrop pool ($FADE) and pays the daily top 10 under on-chain
/// limits. Ranking is computed off-chain by the FADEMAN server (`snapshot_day`); this contract only
/// bounds what the server key can move.
/// @dev Created once by `FademanDeployer.deploy()` at a pre-reserved address (docs/deployment).
///
/// Security model:
///   - `token` and `owner` are immutable. `owner` is the FADEMAN Safe (2-of-3); there is no
///     ownership transfer (the Safe rotates its own signers).
///   - `operator` is the server EOA. It can only call `payout` (and `pause`). A leaked operator key
///     can move at most `dailyCap` per UTC day, and the Safe can pause and rotate it.
///   - Each `(day, recipient)` is paid at most once, whatever happens to transaction nonces.
///   - The daily cap counts the UTC day of EXECUTION (`block.timestamp`), not the `day` argument,
///     so an operator cannot spread payouts over many `day` values to exceed it.
///   - Fee-on-transfer / rebasing behaviour is refused: the recipient must receive exactly `amount`.
///   - No upgrade, no `receive`/`fallback`, no `selfdestruct`, no `delegatecall`.
contract FadeDistributor is ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice Oldest `day` (in days before today, UTC) the operator may still pay.
    uint32 public constant MAX_DAY_LAG = 7;

    IERC20 public immutable token;
    address public immutable owner;

    address public operator;
    /// @notice Max raw token units paid per UTC execution day.
    uint256 public dailyCap;
    /// @notice Max raw token units per single payout.
    uint256 public perRecipientCap;
    bool public paused;

    /// @notice day (UTC days since epoch, as computed by the app) => recipient => paid.
    mapping(uint32 => mapping(address => bool)) public paid;
    /// @notice UTC execution day => raw units paid that day.
    mapping(uint32 => uint256) public spentOn;

    event Paid(uint32 indexed day, address indexed to, uint256 amount, address indexed operator);
    event OperatorChanged(address indexed previous, address indexed next);
    event CapsChanged(uint256 dailyCap, uint256 perRecipientCap);
    event Paused(address indexed by);
    event Unpaused(address indexed by);
    event Withdrawn(address indexed asset, address indexed to, uint256 amount);

    error ZeroAddress();
    error NotOwner();
    error NotOperator();
    error NotOwnerOrOperator();
    error IsPaused();
    error InvalidOperator();
    error InvalidCaps();
    error InvalidDay();
    error InvalidRecipient();
    error ZeroAmount();
    error AlreadyPaid();
    error AboveRecipientCap();
    error AboveDailyCap();
    error TransferMismatch();

    constructor(
        IERC20 _token,
        address _owner,
        address _operator,
        uint256 _dailyCap,
        uint256 _perRecipientCap
    ) {
        if (address(_token) == address(0) || _owner == address(0)) revert ZeroAddress();
        token = _token;
        owner = _owner;
        _setOperator(_operator);
        _setCaps(_dailyCap, _perRecipientCap);
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    // ---------------------------------------------------------------------
    // Operator
    // ---------------------------------------------------------------------

    /// @notice Pays `amount` raw units of `token` to `to` for the app day `day`.
    /// @param day UTC days since the Unix epoch of the ranking day (`daily_results.day`); must be
    /// strictly before today and at most `MAX_DAY_LAG` days old.
    function payout(uint32 day, address to, uint256 amount) external nonReentrant {
        if (msg.sender != operator) revert NotOperator();
        if (paused) revert IsPaused();

        uint32 today = currentDay();
        if (day >= today || today - day > MAX_DAY_LAG) revert InvalidDay();
        if (
            to == address(0) || to == address(this) || to == address(token) || to == owner
                || to == operator
        ) revert InvalidRecipient();
        if (amount == 0) revert ZeroAmount();
        if (amount > perRecipientCap) revert AboveRecipientCap();
        if (paid[day][to]) revert AlreadyPaid();
        uint256 spent = spentOn[today] + amount;
        if (spent > dailyCap) revert AboveDailyCap();

        paid[day][to] = true;
        spentOn[today] = spent;

        uint256 before = token.balanceOf(to);
        token.safeTransfer(to, amount);
        // Exact equality is the point: anything else is a fee-on-transfer or rebasing token.
        // forge-lint: disable-next-line(incorrect-strict-equality)
        if (token.balanceOf(to) != before + amount) revert TransferMismatch();

        emit Paid(day, to, amount, msg.sender);
    }

    // ---------------------------------------------------------------------
    // Emergency brake (owner or operator) and owner administration
    // ---------------------------------------------------------------------

    /// @notice Stops `payout`. The operator may pull the brake too; only the Safe releases it.
    function pause() external {
        if (msg.sender != owner && msg.sender != operator) revert NotOwnerOrOperator();
        paused = true;
        emit Paused(msg.sender);
    }

    function unpause() external onlyOwner {
        paused = false;
        emit Unpaused(msg.sender);
    }

    function setOperator(address next) external onlyOwner {
        _setOperator(next);
    }

    function setCaps(uint256 _dailyCap, uint256 _perRecipientCap) external onlyOwner {
        _setCaps(_dailyCap, _perRecipientCap);
    }

    /// @notice Moves any ERC-20 held here (the unused pool, or a token sent by mistake). Works while
    /// paused.
    function withdraw(IERC20 asset, address to, uint256 amount) external nonReentrant onlyOwner {
        if (to == address(0) || to == address(this)) revert InvalidRecipient();
        if (amount == 0) revert ZeroAmount();
        asset.safeTransfer(to, amount);
        emit Withdrawn(address(asset), to, amount);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    function currentDay() public view returns (uint32) {
        // casting to 'uint32' is safe because days since 1970 stay below 2^32 for ~11 million years
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint32(block.timestamp / 1 days);
    }

    function remainingToday() external view returns (uint256) {
        uint256 spent = spentOn[currentDay()];
        return spent >= dailyCap ? 0 : dailyCap - spent;
    }

    // ---------------------------------------------------------------------
    // Internal
    // ---------------------------------------------------------------------

    function _setOperator(address next) private {
        if (next == address(0)) revert ZeroAddress();
        if (next == owner || next == address(token) || next == address(this)) {
            revert InvalidOperator();
        }
        address previous = operator;
        operator = next;
        emit OperatorChanged(previous, next);
    }

    function _setCaps(uint256 _dailyCap, uint256 _perRecipientCap) private {
        if (_perRecipientCap == 0 || _perRecipientCap > _dailyCap) revert InvalidCaps();
        dailyCap = _dailyCap;
        perRecipientCap = _perRecipientCap;
        emit CapsChanged(_dailyCap, _perRecipientCap);
    }
}
