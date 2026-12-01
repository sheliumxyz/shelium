// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title SheliumTrancheMath
/// @notice Leaf and Merkle rules of a sealed order sheet. A sheet is a list of tranche slots; each slot is
///         (index, baseAmount, quoteLimit, salt). The trader publishes only the Merkle root of the slots. A fill opens
///         exactly one slot with its proof, so every other slot (its size, its limit, and whether it is real or padding)
///         stays unknown until it is filled.
/// @dev Leaves are hashed twice (keccak of keccak of the ABI encoding) so a 64-byte inner node can never be presented as a
///      leaf. Inner nodes hash the sorted pair, so proofs carry no left/right flags. The browser code in
///      src/lib/seal/merkle.ts follows the same rules; a parity test pins one root in both languages.
library SheliumTrancheMath {
    /// @notice The leaf of one tranche slot.
    function leaf(uint256 index, uint256 baseAmount, uint256 quoteLimit, bytes32 salt) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(index, baseAmount, quoteLimit, salt))));
    }

    /// @notice Hash of two nodes in sorted order.
    function parent(bytes32 a, bytes32 b) internal pure returns (bytes32) {
        return a < b ? keccak256(abi.encodePacked(a, b)) : keccak256(abi.encodePacked(b, a));
    }

    /// @notice Root rebuilt from a leaf and its proof.
    function rootOf(bytes32 node, bytes32[] calldata proof) internal pure returns (bytes32) {
        for (uint256 i = 0; i < proof.length; i++) node = parent(node, proof[i]);
        return node;
    }

    /// @notice Same as rootOf, for proofs held in memory (views and tests).
    function rootOfMemory(bytes32 node, bytes32[] memory proof) internal pure returns (bytes32) {
        for (uint256 i = 0; i < proof.length; i++) node = parent(node, proof[i]);
        return node;
    }

    /// @notice Quote paid for a buy tranche must not exceed its limit; quote received for a sell tranche must reach it.
    function priceHolds(bool isBuy, uint256 quoteAmount, uint256 quoteLimit) internal pure returns (bool) {
        return isBuy ? quoteAmount <= quoteLimit : quoteAmount >= quoteLimit;
    }
}
