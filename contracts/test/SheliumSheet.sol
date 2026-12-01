// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SheliumSealBook} from "../src/SheliumSealBook.sol";
import {SheliumTrancheMath} from "../src/SheliumTrancheMath.sol";

/// Builds sheets (power-of-two slot count) and proofs in tests, with the same rules as src/lib/seal/merkle.ts.
library SheliumSheet {
    function leaves(SheliumSealBook.Tranche[] memory slots) internal pure returns (bytes32[] memory out) {
        out = new bytes32[](slots.length);
        for (uint256 i = 0; i < slots.length; i++) out[i] = SheliumTrancheMath.leaf(slots[i].index, slots[i].baseAmount, slots[i].quoteLimit, slots[i].salt);
    }

    function root(SheliumSealBook.Tranche[] memory slots) internal pure returns (bytes32) {
        bytes32[] memory layer = leaves(slots);
        while (layer.length > 1) {
            bytes32[] memory next = new bytes32[](layer.length / 2);
            for (uint256 i = 0; i < next.length; i++) next[i] = SheliumTrancheMath.parent(layer[2 * i], layer[2 * i + 1]);
            layer = next;
        }
        return layer[0];
    }

    function proof(SheliumSealBook.Tranche[] memory slots, uint256 at) internal pure returns (bytes32[] memory p) {
        bytes32[] memory layer = leaves(slots);
        uint256 depth;
        for (uint256 n = layer.length; n > 1; n /= 2) depth++;
        p = new bytes32[](depth);
        uint256 k;
        while (layer.length > 1) {
            p[k++] = layer[at ^ 1];
            bytes32[] memory next = new bytes32[](layer.length / 2);
            for (uint256 i = 0; i < next.length; i++) next[i] = SheliumTrancheMath.parent(layer[2 * i], layer[2 * i + 1]);
            layer = next;
            at /= 2;
        }
    }

    /// `n` slots (power of two): the first `real.length` are the given (baseAmount, quoteLimit) pairs, the rest padding.
    function make(uint256 n, uint256[2][] memory real, bytes32 seed) internal pure returns (SheliumSealBook.Tranche[] memory s) {
        s = new SheliumSealBook.Tranche[](n);
        for (uint256 i = 0; i < n; i++) {
            bytes32 salt = keccak256(abi.encode(seed, i));
            if (i < real.length) s[i] = SheliumSealBook.Tranche(i, real[i][0], real[i][1], salt);
            else s[i] = SheliumSealBook.Tranche(i, 0, 0, salt);
        }
    }
}
