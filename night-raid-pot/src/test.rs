use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};

fn setup() -> (Env, VaultPotClient<'static>, token::Client<'static>, Address, Address) {
    let env = Env::default();
    env.mock_all_auths();
    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let (builder, raider) = (Address::generate(&env), Address::generate(&env));
    let mint = token::StellarAssetClient::new(&env, &sac.address());
    mint.mint(&builder, &1000);
    mint.mint(&raider, &100);
    let id = env.register(VaultPot, (Address::generate(&env), sac.address(), 600u64));
    let c = VaultPotClient::new(&env, &id);
    c.create_vault(&builder, &500, &10, &BytesN::from_array(&env, &[7; 32]));
    let t = token::Client::new(&env, &sac.address());
    (env, c, t, builder, raider)
}

#[test]
fn win_pays_pot_and_fee_back() {
    let (_e, c, t, _b, r) = setup();
    let raid = c.start_raid(&r, &0);
    c.settle_raid(&0, &raid, &true);
    assert_eq!(t.balance(&r), 600);
    assert!(c.try_close_vault(&0).is_err());
}

#[test]
fn loss_pays_builder_then_close() {
    let (_e, c, t, b, r) = setup();
    let raid = c.start_raid(&r, &0);
    assert!(c.try_start_raid(&r, &0).is_err());
    assert!(c.try_close_vault(&0).is_err());
    c.settle_raid(&0, &raid, &false);
    c.close_vault(&0);
    assert_eq!((t.balance(&b), t.balance(&r)), (1010, 90));
}

#[test]
fn refund_only_after_timeout() {
    let (e, c, t, _b, r) = setup();
    let raid = c.start_raid(&r, &0);
    assert!(c.try_refund_raid(&0, &raid).is_err());
    e.ledger().with_mut(|l| l.timestamp += 600);
    assert!(c.try_settle_raid(&0, &raid, &true).is_err());
    c.refund_raid(&0, &raid);
    assert_eq!(t.balance(&r), 100);
}
