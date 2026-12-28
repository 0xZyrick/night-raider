# Night Raid pot contract (Stellar testnet)

Holds a pot of test USDC and pays it out by fixed rules. The game runs off-chain.

| Function | Caller | Effect |
|---|---|---|
| `create_vault` | Builder | Locks the pot; stores entry fee and layout hash |
| `start_raid` | Raider | Holds the entry fee; returns a raid id. One raid per vault |
| `settle_raid` | Game server | Win: raider gets pot + fee, vault closes. Fail: builder gets fee |
| `refund_raid` | Anyone, after the time limit | Returns the fee to the raider |
| `close_vault` | Builder | Returns the pot if no raid is running |

## Trust
The contract cannot watch the game; it believes the server. The layout hash lets anyone check, after the
layout is revealed, that traps were not moved. **It does not prove the result was honest.**
"Beat your own vault first" is also enforced only by the server.

Hash `sha256(salt || layout)` with a random 32-byte salt, so the layout cannot be guessed from the hash.
Settling must happen before the deadline; after it, only a refund is possible.

## Game integration
A demo server and wallet buttons are in `night-raid-ui-fixed` (see TESTNET.md). The server trusts the browser for results.

## Build, test, deploy
    cargo test
    stellar contract build
    stellar contract deploy --wasm target/wasm32v1-none/release/night_raid_pot.wasm \
      --source deployer --network testnet -- --server <G...> --token <test USDC contract C...> --timeout 900

Testnet only. Charging real money to raid for a prize may count as gambling where you or your players live.
