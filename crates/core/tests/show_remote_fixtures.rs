//! The wire messages the HollyShow tab of Holly Tracks reads and writes, kept as JSON files that
//! its Swift tests copy. Run with `UPDATE_FIXTURES=1` to rewrite them after a protocol change.

use hollyshow_core::*;

fn check<T: serde::Serialize>(name: &str, value: &T) {
    let path = format!(
        "{}/tests/fixtures/show/{name}.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let text = serde_json::to_string_pretty(value).unwrap() + "\n";
    if std::env::var_os("UPDATE_FIXTURES").is_some() {
        std::fs::write(&path, &text).unwrap();
    }
    let stored = std::fs::read_to_string(&path).unwrap_or_default();
    assert_eq!(
        stored, text,
        "{name}: run with UPDATE_FIXTURES=1 and copy to Holly Tracks"
    );
}

fn client(name: &str, msg: ClientMsg) {
    check(name, &msg);
    let back: ClientMsg = serde_json::from_str(&serde_json::to_string(&msg).unwrap()).unwrap();
    assert_eq!(back, msg);
}

fn state() -> PresentationState {
    let slides = vec![
        Slide::lyrics("s1", Some("Coro"), &["Sublime gracia", "del Señor"]),
        Slide::lyrics("s2", Some("Puente"), &["Mis cadenas rotas son"]),
    ];
    let mut state = PresentationState {
        epoch: 1_800_000_000_000,
        version: 7,
        show_revision: 2,
        show: vec![ShowEntry {
            item_id: ItemId::new("item-1"),
            title: "Sublime gracia".into(),
            slides: slides.clone(),
            duration_secs: None,
        }],
        ..PresentationState::default()
    };
    state.live = Some(Cue {
        item_id: Some(ItemId::new("item-1")),
        slide_index: 0,
        slide: slides[0].clone(),
    });
    state
}

fn command(name: &str, cmd: Command) {
    client(
        name,
        ClientMsg::Command {
            id: CommandId::new("c1"),
            cmd,
        },
    );
}

#[test]
fn server_messages() {
    let state = state();
    check(
        "welcome",
        &ServerMsg::Welcome {
            protocol: 1,
            role: Role::Operator,
            token: Some("session-token".into()),
            server_name: "Sala principal".into(),
            heartbeat_ms: 5000,
            capabilities: vec![],
            epoch: state.epoch,
            now_ms: 1_800_000_000_000,
        },
    );
    check(
        "snapshot",
        &ServerMsg::Snapshot {
            snapshot: project(&state, Role::Operator),
            now_ms: 1_800_000_000_000,
        },
    );
    let mut next = state.clone();
    next.version = 8;
    next.blackout = true;
    check(
        "state",
        &ServerMsg::State {
            view: project_view(&next.view(), Role::Operator),
            now_ms: 1_800_000_000_000,
        },
    );
    check(
        "ack",
        &ServerMsg::ack(
            CommandId::new("c1"),
            Ack {
                ok: false,
                version: 8,
                error: Some(WireError {
                    code: "stale".into(),
                    message: "The show moved on".into(),
                }),
                duplicate: false,
            },
        ),
    );
    check(
        "follow",
        &ServerMsg::QueryResult {
            id: QueryId::new("q1"),
            result: Some(QueryResponse::Follow {
                status: Box::new(FollowStatus {
                    state: FollowState::Held,
                    connected: true,
                    lead_ms: DEFAULT_LEAD_MS,
                    ..FollowStatus::default()
                }),
            }),
            error: None,
        },
    );
    check(
        "reject",
        &ServerMsg::Reject {
            error: WireError {
                code: "unauthorized".into(),
                message: "Pair this device again".into(),
            },
        },
    );
}

#[test]
fn client_messages() {
    client(
        "hello",
        ClientMsg::Hello {
            protocol_min: 1,
            protocol_max: 1,
            role: Role::Operator,
            device_name: "iPhone".into(),
            token: Some("session-token".into()),
            pin: None,
            capabilities: vec![],
        },
    );
    client("resync", ClientMsg::Resync);
    client("ping", ClientMsg::Ping { t: 42 });
    client(
        "getFollow",
        ClientMsg::Query {
            id: QueryId::new("q1"),
            query: QueryRequest::GetFollow { song_id: None },
        },
    );
    let (expected_version, epoch) = (Some(7), Some(1_800_000_000_000));
    command(
        "next",
        Command::Next {
            expected_version,
            epoch,
        },
    );
    command(
        "prev",
        Command::Prev {
            expected_version,
            epoch,
        },
    );
    let item_id = ItemId::new("item-1");
    command(
        "goTo",
        Command::GoTo {
            item_id: item_id.clone(),
            slide_index: 1,
            target: Target::Live,
        },
    );
    command(
        "showItem",
        Command::ShowItem {
            item_id,
            target: Target::Live,
        },
    );
    command("blackout", Command::Blackout { on: true });
    command(
        "setFollow",
        Command::SetFollow {
            state: FollowState::Held,
        },
    );
}
