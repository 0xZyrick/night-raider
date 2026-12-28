# Night Raid

Night Raid is a browser-based stealth heist game with a user-built vault system and
testnet prizes backed by a Stellar smart contract. Players alternate between two
roles:

- **Builders** design a 17 x 15 vault, place loot and defenses, test every route,
  and publish the layout with a prize pot.
- **Raiders** enter other players' vaults, avoid or neutralize guards and traps,
  collect the loot, and escape through the exit.

The game combines a 3D React interface with on-chain settlement. TUSD is test
currency on Stellar Testnet; it has no real-world value.

## Why the contract matters

The [Night Raid vault pot contract](night-raid-pot/src/lib.rs) is the economic layer
of the game. It holds the builder's prize pot and each raider's entry fee, and only
the contract-controlled payment rules decide who receives those funds.

| Contract action | Who calls it | What it does |
|---|---|---|
| `create_vault` | Builder | Requires the builder's authorization, transfers the pot into the contract, and publishes the vault's fee and layout hash. |
| `start_raid` | Raider | Requires the raider's authorization, transfers the entry fee into the contract, and creates the single active raid for that vault. |
| `settle_raid` | Configured game server | Before the raid deadline, pays the pot plus entry fee to a winning raider or pays the entry fee to the builder after a loss. |
| `refund_raid` | Anyone | Refunds the raider's entry fee after the raid deadline, so a stalled raid cannot trap the fee. |
| `close_vault` | Builder | Returns the unopened pot to the builder while no raid is active. |
| `get_vault` | Anyone | Reads public vault state, including its pot, fee, status, and active raid. |

Each raid is tied to a specific vault and raid ID. A vault may have at most one active
raid, and only a builder can close or recover it. Winning closes the vault; losing leaves
it open for another attempt.

### Layout integrity

The builder submits a SHA-256 commitment of the form `salt || vault_layout`:

```text
layout_hash = SHA-256(random_32_byte_salt || encoded_layout)
```

The layout commitment is stored on-chain while the layout itself is kept off-chain.
After publication, the original layout and salt can be used to verify that the published
layout matches the commitment. This makes the layout immutable from the contract's point
of view and prevents the builder from changing a trap after raiders start paying.

### Trust and limitations

The contract does not execute or observe the 3D game. A configured server address is
authorized to call `settle_raid`, and the current demo server accepts the raider's
browser-reported result. A layout hash proves commitment integrity; it does **not**
cryptographically prove that a result was honest.

The server also stores the layout and raid metadata, creates contract transactions,
and rates vault activity. For production use, the result and builder verification rules
should be enforced independently of the browser and protected by an auditable backend
or a stronger game proof.

## How to play

### Practice and campaign

Choose **Practice** to play any available level for free. The campaign-style levels
introduce different buildings and layouts before players enter the vault board.
Practice is also the safest way to learn guard vision, lasers, tripwires, cameras,
loot collection, and dash timing.

### Build a vault

1. Open **Vault Builder** from the board.
2. Place one entrance and one exit.
3. Add walls, loot, ammunition, guards, horizontal lasers, vertical lasers, and
   tripwires.
4. Use **Test run** to complete the layout yourself. Builders must verify their own
   vault before it can be published.
5. Choose a pot of 5, 10, or 20 TUSD and an entry fee of 10%, 15%, or 20%.
6. Publish the vault. The fee must be within the server's 10-20% range, and the
   configured pot is locked by the contract.

The vault is a 17 x 15 grid and the exit and entrance must be connected through a
playable route.

### Raid a vault

1. Sign in or create a passkey-backed smart account.
2. Add test TUSD with the demo faucet.
3. Select an open vault and start a raid.
4. The raid fee is transferred to the contract before the vault layout is revealed.
5. Collect all required loot and reach the exit before the raid expires.
6. On success, the contract pays the pot and the raider's fee back to the raider.
   On failure, the fee is paid to the builder and the vault remains open.

Live raids have a 900-second contract timeout and a 90-second in-game attempt timer.
If the server cannot settle a raid before the deadline, anyone may call
`refund_raid` to return the fee to the raider.

### Core stealth rules

- **Loot:** collect every loot pickup before attempting the exit.
- **Sneaking:** move quietly and reduce the chance of drawing attention.
- **Dashing:** roll through lasers and tripwires and reduce exposure.
- **Firing:** use the suppressed pistol to neutralize guards, with limited ammunition.
- **Witnesses:** guards may be watched by another guard. Taking down a watched guard
  can trigger an immediate bust.
- **Facility status:** **Calm** means no active search, **Suspicious** means a guard is
  searching, and **Alarm** means the infiltration has failed.
- **Exit:** escaping with all loot completes the raid.

### Controls

| Action | Default keyboard / mouse | Touch / gamepad |
|---|---|---|
| Move | `W`, `A`, `S`, `D` or arrow keys | Left thumbstick / touch stick |
| Sneak | Hold `Shift` | Hold Sneak control or `LB` / `LT` |
| Dash | `Space` | Dash control or `A` / `RT` |
| Fire pistol | `F` or click | Fire control or `X` / `RB` |
| Tactical map | `M` | Map control or `Y` |
| Camera | `Z` or mouse wheel | Camera control or `B` |
| Pause / menu | `Escape` | Pause / `Start` / `Options` |
| Board: select vault | Arrow keys | Board controls |
| Board: raid / build / practice | `E` / `B` / `P` | On-screen buttons |

Keyboard bindings can be changed in Settings.

## Architecture

```text
React + Vite + Three.js
        |
        | REST / passkey smart-account signatures
        v
Node game server
        |  layout, raids, vault metadata, settlement
        v
Stellar Soroban vault-pot contract
```

- **`night-raid-ui-fixed/`**: React UI, Three.js game, vault builder, passkey wallet
  integration, demo server, and testnet interaction.
- **`night-raid-pot/`**: Rust/Soroban contract and unit tests.
- **Layout encoding**: a 255-tile 17 x 15 blueprint stored as a compact vault code.
- **Raid metadata**: Redis or a local fallback stores layout codes, raid tokens,
  deadlines, results, and vault leaderboard statistics.

## Run locally

Requirements:

- Node.js 22
- Rust with the `wasm32v1-none` target
- Stellar CLI
- Upstash Redis for the deployed/demo server, or a local-compatible Redis setup

### 1. Build and test the contract

```bash
cd night-raid-pot
cargo test
rustup target add wasm32v1-none
stellar contract build
```

The contract tests cover winning payouts, loss settlements, one-active-raid rules,
builder access, and post-deadline refunds.

### 2. Configure testnet

Set up the required Stellar identities and deploy TUSD plus the contract:

```bash
cd night-raid-ui-fixed
bash setup-token.sh
npm install
```

The script creates or expects `issuer`, `builder`, `server`, and `deployer` Stellar
keys and writes `CONTRACT_ID`, `TOKEN_ID`, `SERVER_SECRET`, `HOUSE_SECRET`, and
`ISSUER_SECRET` to `.env`. Never commit `.env` or real secret keys.

For a Vercel/Upstash deployment, add the contract and token environment variables
plus Redis's `KV_REST_API_URL` and `KV_REST_API_TOKEN`. Full testnet deployment notes
are in [night-raid-ui-fixed/TESTNET.md](night-raid-ui-fixed/TESTNET.md).

### 3. Seed and start

```bash
cd night-raid-ui-fixed
npm run seed
npm run server
```

In another terminal:

```bash
cd night-raid-ui-fixed
npm run dev
```

Open the Vite URL shown in the terminal. The UI proxies `/api` requests to the local
game server on port 8787.

## Safety and testnet status

Night Raid is an interactive testnet demo. It should not be deployed as real-money
gambling without independent result verification, authorization review, secure
secret management, and legal compliance.

The contract and server are public demonstration code. The layout commitment prevents
layout edits but does not by itself prevent a malicious server from reporting an
incorrect win or loss. Review the trust model before using this project with funds
of any value.
