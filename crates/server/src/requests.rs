//! Pairing by approval: a phone that finds this computer on the network asks to pair, and the
//! operator allows or refuses it on screen. Both show the same short number so the operator can
//! tell the phone in their hand from anyone else's.

use crate::util::{random_below, random_hex};
use hollyshow_core::Role;
use std::net::IpAddr;
use std::sync::Mutex;
use std::time::{Duration, Instant};

pub const REQUEST_TTL: Duration = Duration::from_secs(60);
const MAX_REQUESTS: usize = 4;

/// One phone waiting for an answer, as the operator sees it.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingRequest {
    pub id: String,
    pub device_name: String,
    pub role: Role,
    pub code: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RequestError {
    /// This address already has a request, or was just refused one.
    Busy,
    /// Too many addresses are waiting.
    Full,
    NoEntropy,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Answer {
    Pending,
    Approved,
    Denied,
}

/// What a phone is told when it polls.
#[derive(Debug, PartialEq, Eq)]
pub enum Status {
    Pending,
    Denied,
    Expired,
    /// Handed out once; the request is forgotten.
    Approved {
        device_name: String,
        role: Role,
    },
    Unknown,
}

struct Stored {
    request: PairingRequest,
    ip: IpAddr,
    answer: Answer,
    expires: Instant,
}

#[derive(Default)]
pub struct PairingRequests {
    inner: Mutex<Vec<Stored>>,
}

impl PairingRequests {
    fn lock(&self) -> std::sync::MutexGuard<'_, Vec<Stored>> {
        self.inner.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn create(
        &self,
        device_name: String,
        role: Role,
        ip: IpAddr,
        now: Instant,
    ) -> Result<PairingRequest, RequestError> {
        let mut inner = self.lock();
        // Expired ones are kept a while longer so their phone hears "expired", not "unknown".
        inner.retain(|r| r.expires + REQUEST_TTL > now);
        let live = |r: &&Stored| r.expires > now;
        if inner.iter().filter(live).any(|r| r.ip == ip) {
            return Err(RequestError::Busy);
        }
        if inner.iter().filter(live).count() >= MAX_REQUESTS {
            return Err(RequestError::Full);
        }
        let request = PairingRequest {
            id: random_hex(16).ok_or(RequestError::NoEntropy)?,
            device_name,
            role,
            code: format!(
                "{:04}",
                random_below(10_000).ok_or(RequestError::NoEntropy)?
            ),
        };
        inner.push(Stored {
            request: request.clone(),
            ip,
            answer: Answer::Pending,
            expires: now + REQUEST_TTL,
        });
        Ok(request)
    }

    /// The ones still waiting for the operator.
    pub fn pending(&self, now: Instant) -> Vec<PairingRequest> {
        self.lock()
            .iter()
            .filter(|r| r.answer == Answer::Pending && r.expires > now)
            .map(|r| r.request.clone())
            .collect()
    }

    /// The operator's answer. `false` if there was nothing left to answer.
    pub fn answer(&self, id: &str, allow: bool, now: Instant) -> bool {
        let mut inner = self.lock();
        let Some(r) = inner
            .iter_mut()
            .find(|r| r.request.id == id && r.answer == Answer::Pending && r.expires > now)
        else {
            return false;
        };
        r.answer = if allow {
            Answer::Approved
        } else {
            Answer::Denied
        };
        true
    }

    pub fn poll(&self, id: &str, now: Instant) -> Status {
        let mut inner = self.lock();
        let Some(i) = inner.iter().position(|r| r.request.id == id) else {
            return Status::Unknown;
        };
        let r = &inner[i];
        match r.answer {
            Answer::Denied => Status::Denied,
            _ if r.expires <= now => Status::Expired,
            Answer::Pending => Status::Pending,
            Answer::Approved => {
                let r = inner.remove(i).request;
                Status::Approved {
                    device_name: r.device_name,
                    role: r.role,
                }
            }
        }
    }

    /// The phone gave up. `false` if it was not there.
    pub fn cancel(&self, id: &str) -> bool {
        let mut inner = self.lock();
        let before = inner.len();
        inner.retain(|r| r.request.id != id);
        inner.len() != before
    }

    pub fn clear(&self) {
        self.lock().clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ip(n: u8) -> IpAddr {
        IpAddr::from([192, 168, 1, n])
    }

    fn ask(all: &PairingRequests, n: u8, now: Instant) -> Result<PairingRequest, RequestError> {
        all.create("iPhone".into(), Role::Operator, ip(n), now)
    }

    #[test]
    fn a_request_nobody_answers_expires() {
        let all = PairingRequests::default();
        let t0 = Instant::now();
        let r = ask(&all, 1, t0).unwrap();
        let late = t0 + REQUEST_TTL;
        assert!(all.pending(late).is_empty());
        assert!(!all.answer(&r.id, true, late));
        assert_eq!(all.poll(&r.id, late), Status::Expired);
        assert!(ask(&all, 1, late).is_ok());
    }

    #[test]
    fn an_approval_not_collected_in_time_is_lost() {
        let all = PairingRequests::default();
        let t0 = Instant::now();
        let r = ask(&all, 1, t0).unwrap();
        assert!(all.answer(&r.id, true, t0));
        assert_eq!(all.poll(&r.id, t0 + REQUEST_TTL), Status::Expired);
    }

    #[test]
    fn only_a_few_can_wait_at_once() {
        let all = PairingRequests::default();
        let t0 = Instant::now();
        for n in 1..=4 {
            ask(&all, n, t0).unwrap();
        }
        assert_eq!(ask(&all, 5, t0), Err(RequestError::Full));
    }
}
