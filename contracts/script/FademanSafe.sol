// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal Safe v1.4.1 interfaces used by the FADEMAN factory scripts and fork tests (adapted from Cognita, which runs the same pattern on 4663).
interface ISafe {
    function VERSION() external view returns (string memory);
    function getOwners() external view returns (address[] memory);
    function getThreshold() external view returns (uint256);
    function nonce() external view returns (uint256);
    function getStorageAt(uint256 offset, uint256 length) external view returns (bytes memory);
    function getModulesPaginated(address start, uint256 pageSize)
        external
        view
        returns (address[] memory array, address next);
    function enableModule(address module) external;
    function approveHash(bytes32 hashToApprove) external;
    function setup(
        address[] calldata owners,
        uint256 threshold,
        address to,
        bytes calldata data,
        address fallbackHandler,
        address paymentToken,
        uint256 payment,
        address payable paymentReceiver
    ) external;
    function getTransactionHash(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address refundReceiver,
        uint256 _nonce
    ) external view returns (bytes32);
    function execTransaction(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address payable refundReceiver,
        bytes memory signatures
    ) external payable returns (bool success);
}

interface ISafeProxyFactory {
    function createProxyWithNonce(address singleton, bytes memory initializer, uint256 saltNonce)
        external
        returns (address proxy);
    function proxyCreationCode() external pure returns (bytes memory);
}

/// @notice Shared checks for the FADEMAN Safe (admin of `FademanDeployer`, owner of `FadeDistributor`).
/// @dev Canonical Safe v1.4.1 addresses. Their runtime codehash on Robinhood Chain 4663 and 46630
/// was compared read-only with Ethereum mainnet on 3 Nov 2026 and is identical (see
/// the Cognita repo; re-checked for FADEMAN on 14 Nov 2026, docs/deployment/DEPLOYMENT_PLAN.md §2). `SAFE_*_CODEHASH` pin that result so a script refuses a chain where
/// the address holds something else.
library FademanSafe {
    address internal constant SAFE_L2_SINGLETON = 0x29fcB43b46531BcA003ddC8FCB67FFE91900C762;
    address internal constant SAFE_PROXY_FACTORY = 0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67;
    address internal constant SAFE_FALLBACK_HANDLER = 0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99;

    bytes32 internal constant SAFE_L2_SINGLETON_CODEHASH =
        0xb1f926978a0f44a2c0ec8fe822418ae969bd8c3f18d61e5103100339894f81ff;
    bytes32 internal constant SAFE_PROXY_FACTORY_CODEHASH =
        0x50c3cdc4074750a7a974204a716c999edd37482f907608d960b2b025ee0b3317;
    bytes32 internal constant SAFE_FALLBACK_HANDLER_CODEHASH =
        0x7c6007a5d711cea8dfd5d91f5940ec29c7f200fe511eb1fc1397b367af3c42f9;
    /// @dev Runtime of every proxy made by SafeProxyFactory 1.4.1 (171 bytes; the singleton lives
    /// in storage slot 0, not in the code). Derived read-only on Ethereum, 4663 and 46630 -- equal.
    /// Pinning it means `getStorageAt`/`VERSION`/`getOwners` below are answered by the genuine Safe
    /// code, not by a contract that merely imitates the interface.
    bytes32 internal constant SAFE_PROXY_RUNTIME_CODEHASH =
        0xd7d408ebcd99b2b70be43e20253d6d92a8ea8fab29bd3be7f55b10032331fb4c;

    address internal constant SENTINEL = address(0x1);
    /// @dev keccak256("guard_manager.guard.address"), Safe v1.4.1 GuardManager.
    uint256 internal constant GUARD_SLOT =
        0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8;

    function _word(address safe, uint256 slot) private view returns (bytes32) {
        bytes memory w = ISafe(safe).getStorageAt(slot, 1);
        require(w.length == 32, "safe: getStorageAt returned a malformed word");
        return bytes32(w);
    }

    /// @dev Safe proxies store the singleton at slot 0.
    function singletonOf(address safe) internal view returns (address) {
        return address(uint160(uint256(_word(safe, 0))));
    }

    /// @notice Public addresses of wallets whose keys are known to be exposed. They must never act
    /// for FADEMAN on mainnet (playbook §9.3 `isExposed`).
    ///   - 0x08df…22e2: Robinhood testnet dispenser (Phase 4B); its private key was exported from
    ///     MetaMask into the Vercel env (docs/PROGRESS.md, 2026-11-07).
    function isExposed(address a) internal pure returns (bool) {
        return a == 0x08df00EB69c045091A921C4519f91a4f066422e2;
    }

    /// @notice Reverts unless `safe` is a canonical Safe v1.4.1 proxy (pinned proxy codehash,
    /// pinned singleton) with `threshold >= minThreshold`, no module and no guard.
    /// With `strictOwners` (mainnet): no exposed owner, and every owner a plain EOA -- no contract
    /// and no EIP-7702 delegation (live on 4663). Safe accepts EIP-1271 signatures from owners with
    /// code, so a delegated owner's third-party code could approve a Safe transaction by itself.
    function check(address safe, uint256 minThreshold, bool strictOwners)
        internal
        view
        returns (address[] memory owners, uint256 threshold)
    {
        require(safe != address(0), "safe: zero address");
        require(safe.code.length > 0, "safe: no code at the Safe address");
        require(
            safe.codehash == SAFE_PROXY_RUNTIME_CODEHASH,
            "safe: code is not a canonical SafeProxy v1.4.1"
        );
        require(
            singletonOf(safe) == SAFE_L2_SINGLETON, "safe: not a proxy of canonical SafeL2 v1.4.1"
        );
        require(
            SAFE_L2_SINGLETON.codehash == SAFE_L2_SINGLETON_CODEHASH,
            "safe: SafeL2 singleton codehash differs from canonical"
        );
        require(
            keccak256(bytes(ISafe(safe).VERSION())) == keccak256("1.4.1"), "safe: VERSION != 1.4.1"
        );
        owners = ISafe(safe).getOwners();
        threshold = ISafe(safe).getThreshold();
        require(threshold >= minThreshold, "safe: threshold below the required minimum");
        require(owners.length >= threshold, "safe: fewer owners than threshold");
        // A module executes as the Safe without owner signatures (bypasses the threshold); a guard
        // can veto every transaction, including the one-time `deploy()`. Neither is allowed.
        (address[] memory modules,) = ISafe(safe).getModulesPaginated(SENTINEL, 10);
        require(modules.length == 0, "safe: a module is enabled (it bypasses the threshold)");
        require(_word(safe, GUARD_SLOT) == bytes32(0), "safe: a transaction guard is set");
        if (strictOwners) {
            for (uint256 i; i < owners.length; ++i) {
                require(!isExposed(owners[i]), "safe: an owner is a known exposed key");
                require(
                    owners[i].code.length == 0,
                    "safe: an owner has code (contract or EIP-7702 delegation)"
                );
            }
        }
    }

    /// @notice Recovers the signer of each 65-byte ECDSA signature over `safeTxHash` (as produced by
    /// `cast wallet sign --no-hash`), sorts them by signer address ascending -- the order
    /// `execTransaction` requires -- and concatenates them. Reverts on duplicates or malformed input.
    function sortSignatures(bytes32 safeTxHash, bytes[] memory sigs)
        internal
        pure
        returns (bytes memory packed, address[] memory signers)
    {
        uint256 n = sigs.length;
        signers = new address[](n);
        for (uint256 i; i < n; ++i) {
            require(sigs[i].length == 65, "sig: each signature must be 65 bytes");
            bytes memory s = sigs[i];
            bytes32 r_;
            bytes32 s_;
            uint8 v;
            assembly {
                r_ := mload(add(s, 32))
                s_ := mload(add(s, 64))
                v := byte(0, mload(add(s, 96)))
            }
            require(v == 27 || v == 28, "sig: v must be 27/28 (raw ECDSA over the Safe tx hash)");
            address signer = ecrecover(safeTxHash, v, r_, s_);
            require(signer != address(0), "sig: invalid signature");
            signers[i] = signer;
        }
        // Insertion sort (a handful of signers).
        for (uint256 i = 1; i < n; ++i) {
            address a = signers[i];
            bytes memory sa = sigs[i];
            uint256 j = i;
            while (j > 0 && signers[j - 1] > a) {
                signers[j] = signers[j - 1];
                sigs[j] = sigs[j - 1];
                --j;
            }
            signers[j] = a;
            sigs[j] = sa;
        }
        for (uint256 i; i < n; ++i) {
            if (i > 0) require(signers[i] != signers[i - 1], "sig: duplicate signer");
            packed = bytes.concat(packed, sigs[i]);
        }
    }
}
