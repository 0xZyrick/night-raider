#![no_std]
use soroban_sdk::{contract, contracterror, contractimpl, contracttype, panic_with_error, token, Address, BytesN, Env, Vec};

#[cfg(test)]
mod test;

const BUMP_BELOW: u32 = 100_000;
const BUMP_TO: u32 = 500_000;

#[contracterror]
#[derive(Copy, Clone, Debug, PartialEq)]
pub enum Error {
    BadAmount = 1,
    NotFound = 2,
    Closed = 3,
    RaidRunning = 4,
    NoSuchRaid = 5,
    TooEarly = 6,
    TooLate = 7,
    OwnVault = 8,
}

#[contracttype]
#[derive(Clone)]
pub struct Config {
    pub server: Address,
    pub token: Address,
    pub timeout: u64,
}

#[contracttype]
#[derive(Clone)]
pub struct Raid {
    pub id: u32,
    pub raider: Address,
    pub deadline: u64,
}

#[contracttype]
#[derive(Clone)]
pub struct Vault {
    pub builder: Address,
    pub pot: i128,
    pub fee: i128,
    pub layout_hash: BytesN<32>,
    pub open: bool,
    pub raids: u32,
    /// Empty, or the one running raid.
    pub raid: Vec<Raid>,
}

#[contracttype]
pub enum Key {
    Config,
    NextId,
    Vault(u32),
}

#[contract]
pub struct VaultPot;

#[contractimpl]
impl VaultPot {
    pub fn __constructor(env: Env, server: Address, token: Address, timeout: u64) {
        if timeout == 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        env.storage().instance().set(&Key::Config, &Config { server, token, timeout });
    }

    pub fn create_vault(env: Env, builder: Address, pot: i128, fee: i128, layout_hash: BytesN<32>) -> Result<u32, Error> {
        builder.require_auth();
        if pot <= 0 || fee <= 0 {
            return Err(Error::BadAmount);
        }
        let id: u32 = env.storage().instance().get(&Key::NextId).unwrap_or(0);
        env.storage().instance().set(&Key::NextId, &(id + 1));
        Self::pay(&env, &builder, &env.current_contract_address(), pot);
        Self::save(&env, id, &Vault { builder, pot, fee, layout_hash, open: true, raids: 0, raid: Vec::new(&env) });
        Ok(id)
    }

    /// Returns the raid id, which settle and refund must quote.
    pub fn start_raid(env: Env, raider: Address, vault_id: u32) -> Result<u32, Error> {
        raider.require_auth();
        let mut v = Self::load(&env, vault_id)?;
        if !v.open {
            return Err(Error::Closed);
        }
        if !v.raid.is_empty() {
            return Err(Error::RaidRunning);
        }
        if raider == v.builder {
            return Err(Error::OwnVault);
        }
        Self::pay(&env, &raider, &env.current_contract_address(), v.fee);
        v.raids += 1;
        let deadline = env.ledger().timestamp() + Self::config(&env).timeout;
        v.raid.push_back(Raid { id: v.raids, raider, deadline });
        Self::save(&env, vault_id, &v);
        Ok(v.raids)
    }

    pub fn settle_raid(env: Env, vault_id: u32, raid_id: u32, won: bool) -> Result<(), Error> {
        let cfg = Self::config(&env);
        cfg.server.require_auth();
        let mut v = Self::load(&env, vault_id)?;
        let raid = Self::running(&v, raid_id)?;
        if env.ledger().timestamp() >= raid.deadline {
            return Err(Error::TooLate);
        }
        let me = env.current_contract_address();
        v.raid = Vec::new(&env);
        if won {
            v.open = false;
            Self::pay(&env, &me, &raid.raider, v.pot + v.fee);
            v.pot = 0;
        } else {
            Self::pay(&env, &me, &v.builder, v.fee);
        }
        Self::save(&env, vault_id, &v);
        Ok(())
    }

    /// Anyone may call once the deadline passes; the money only goes to the raider.
    pub fn refund_raid(env: Env, vault_id: u32, raid_id: u32) -> Result<(), Error> {
        let mut v = Self::load(&env, vault_id)?;
        let raid = Self::running(&v, raid_id)?;
        if env.ledger().timestamp() < raid.deadline {
            return Err(Error::TooEarly);
        }
        v.raid = Vec::new(&env);
        Self::pay(&env, &env.current_contract_address(), &raid.raider, v.fee);
        Self::save(&env, vault_id, &v);
        Ok(())
    }

    pub fn close_vault(env: Env, vault_id: u32) -> Result<(), Error> {
        let mut v = Self::load(&env, vault_id)?;
        v.builder.require_auth();
        if !v.open {
            return Err(Error::Closed);
        }
        if !v.raid.is_empty() {
            return Err(Error::RaidRunning);
        }
        Self::pay(&env, &env.current_contract_address(), &v.builder, v.pot);
        v.pot = 0;
        v.open = false;
        Self::save(&env, vault_id, &v);
        Ok(())
    }

    pub fn get_vault(env: Env, vault_id: u32) -> Result<Vault, Error> {
        Self::load(&env, vault_id)
    }
}

impl VaultPot {
    fn config(env: &Env) -> Config {
        env.storage().instance().get(&Key::Config).unwrap()
    }
    fn load(env: &Env, id: u32) -> Result<Vault, Error> {
        env.storage().persistent().get(&Key::Vault(id)).ok_or(Error::NotFound)
    }
    fn save(env: &Env, id: u32, v: &Vault) {
        let key = Key::Vault(id);
        env.storage().persistent().set(&key, v);
        env.storage().persistent().extend_ttl(&key, BUMP_BELOW, BUMP_TO);
        env.storage().instance().extend_ttl(BUMP_BELOW, BUMP_TO);
    }
    fn running(v: &Vault, raid_id: u32) -> Result<Raid, Error> {
        v.raid.first().filter(|r| r.id == raid_id).ok_or(Error::NoSuchRaid)
    }
    fn pay(env: &Env, from: &Address, to: &Address, amount: i128) {
        token::Client::new(env, &Self::config(env).token).transfer(from, to, &amount);
    }
}
