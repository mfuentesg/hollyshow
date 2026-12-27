//! The follower: moves the projected lyrics with what a player (Holly Tracks) reports. Anything it
//! cannot resolve keeps the slide that is on screen.

use super::AppService;
use hollyshow_core::{
    occurrence, suggest_sections, suggest_song, target_slide, Command, FollowProblem, FollowState,
    FollowStatus, ItemContent, ItemId, PlaybackPhase, PlaybackState, Role, SectionLink, SessionId,
    Song, SongId, SongLink, Target,
};
use hollyshow_storage_api::SettingsRepo;

const LINKS_KEY: &str = "follow.links";
const ON_KEY: &str = "follow.on";

#[derive(Default)]
pub(super) struct Follower {
    state: FollowState,
    links: Vec<SongLink>,
    playback: Option<PlaybackState>,
    /// The connected player's session; `None` once it drops.
    source: Option<SessionId>,
    /// (song, section index, pass) already acted on: only a change moves the slide.
    applied: Option<(String, u32, u32)>,
}

impl Follower {
    pub(super) fn load(settings: &dyn SettingsRepo) -> Self {
        let read = |key| match settings.get(key) {
            Ok(value) => value,
            Err(e) => {
                log::warn!("follow settings: {e}");
                None
            }
        };
        let links = read(LINKS_KEY)
            .and_then(|json| match serde_json::from_str(&json) {
                Ok(links) => Some(links),
                Err(e) => {
                    log::warn!("saved song links are unreadable: {e}");
                    None
                }
            })
            .unwrap_or_default();
        let state = if read(ON_KEY).as_deref() == Some("1") {
            FollowState::Following
        } else {
            FollowState::Off
        };
        Self {
            state,
            links,
            ..Self::default()
        }
    }

    fn link(&self, tracks_song_id: &str) -> Option<&SongLink> {
        self.links
            .iter()
            .find(|l| l.tracks_song_id == tracks_song_id)
    }

    /// The operator put something else on screen: stop following until told to resume.
    pub(super) fn hold(&mut self) {
        if self.state == FollowState::Following {
            self.state = FollowState::Held;
        }
    }
}

/// Commands that change what the audience sees, so they take over from the player.
pub(super) fn takes_over(cmd: &Command, role: Role) -> bool {
    match cmd {
        Command::Next { .. } | Command::Prev { .. } | Command::TakePreview => true,
        Command::GoTo { target, .. } | Command::ShowItem { target, .. } => *target == Target::Live,
        Command::ShowBible { target, .. } => *target == Target::Live && role == Role::Operator,
        Command::Blackout { on } | Command::Clear { on } | Command::Logo { on } => *on,
        _ => false,
    }
}

enum Action {
    GoTo(ItemId, u32),
    Clear,
}

impl AppService {
    /// The player's full state, on connect and on every change.
    pub fn playback(&self, ctx: &super::ClientCtx, state: PlaybackState) {
        if ctx.role != Role::Source {
            return;
        }
        let mut follower = self.follower();
        follower.source = Some(ctx.session.clone());
        follower.playback = Some(state);
        self.apply_playback(&mut follower);
    }

    pub fn playback_disconnected(&self, session: &SessionId) {
        let mut follower = self.follower();
        if follower.source.as_ref() == Some(session) {
            follower.source = None;
        }
    }

    pub(super) fn set_follow(&self, state: FollowState) {
        let mut follower = self.follower();
        follower.state = state;
        let on = if state == FollowState::Off { "0" } else { "1" };
        if let Err(e) = self.repos.settings.set(ON_KEY, on) {
            log::warn!("follow settings: {e}");
        }
        follower.applied = None;
        self.apply_playback(&mut follower);
    }

    pub(super) fn save_song_link(&self, link: SongLink) -> Result<(), String> {
        let mut follower = self.follower();
        let mut links = follower.links.clone();
        links.retain(|l| l.tracks_song_id != link.tracks_song_id);
        links.push(link);
        let json = serde_json::to_string(&links).map_err(|e| e.to_string())?;
        self.repos
            .settings
            .set(LINKS_KEY, &json)
            .map_err(|e| e.to_string())?;
        follower.links = links;
        follower.applied = None;
        self.apply_playback(&mut follower);
        Ok(())
    }

    pub(super) fn follow_status(&self, picked: Option<&SongId>) -> FollowStatus {
        let follower = self.follower();
        let mut status = FollowStatus {
            state: follower.state,
            connected: follower.source.is_some(),
            playback: follower.playback.clone(),
            ..FollowStatus::default()
        };
        let Some(playback) = follower.playback.as_ref().filter(|p| !p.song_id.is_empty()) else {
            return status;
        };
        status.link = follower.link(&playback.song_id).cloned();
        if status.link.is_none() {
            status.suggested_song =
                self.repos
                    .songs
                    .search(&playback.title, 50)
                    .ok()
                    .and_then(|found| {
                        suggest_song(&playback.title, playback.artist.as_deref(), &found)
                    });
        }
        let song = picked
            .or(status.link.as_ref().map(|l| &l.song_id))
            .or(status.suggested_song.as_ref())
            .and_then(|id| self.song(id));
        if let Some(song) = &song {
            status.suggested_sections = suggest_sections(&playback.sections, song);
        }
        status.problem = self
            .plan(&follower, playback)
            .err()
            .or_else(|| self.stale_link(status.link.as_ref()));
        status
    }

    fn follower(&self) -> std::sync::MutexGuard<'_, Follower> {
        self.follow.lock().unwrap_or_else(|p| p.into_inner())
    }

    fn song(&self, id: &SongId) -> Option<Song> {
        self.repos.songs.get(id).unwrap_or_else(|e| {
            log::warn!("follow: could not read song {id}: {e}");
            None
        })
    }

    /// A link that names a section its song no longer has.
    fn stale_link(&self, link: Option<&SongLink>) -> Option<FollowProblem> {
        let link = link?;
        let song = self.song(&link.song_id);
        let missing = link.sections.values().any(|l| match l {
            SectionLink::Section { id } => song.as_ref().is_none_or(|s| s.section(id).is_none()),
            SectionLink::Hold | SectionLink::Clear => false,
        });
        missing.then_some(FollowProblem::NeedsReview)
    }

    /// What the current playback asks for; `Ok(None)` keeps the slide.
    fn plan(
        &self,
        follower: &Follower,
        playback: &PlaybackState,
    ) -> Result<Option<Action>, FollowProblem> {
        if playback.song_id.is_empty() {
            return Ok(None);
        }
        let link = follower
            .link(&playback.song_id)
            .ok_or(FollowProblem::Unlinked)?;
        let Some(index) = playback.section_index.map(|i| i as usize) else {
            return Ok(None);
        };
        let Some(section) = playback.sections.get(index) else {
            return Ok(None);
        };
        let id = match link.sections.get(&section.section_id) {
            None => return Err(FollowProblem::UnlinkedSection),
            Some(SectionLink::Hold) => return Ok(None),
            Some(SectionLink::Clear) => return Ok(Some(Action::Clear)),
            Some(SectionLink::Section { id }) => id,
        };
        let song = self
            .song(&link.song_id)
            .filter(|s| s.section(id).is_some())
            .ok_or(FollowProblem::NeedsReview)?;
        let (item, arrangement) = self
            .active_playlist()
            .and_then(|p| self.repos.playlists.get(&p).ok().flatten())
            .and_then(|p| {
                p.items.into_iter().find_map(|i| match i.content {
                    ItemContent::Song {
                        song_id,
                        arrangement_id,
                        ..
                    } if song_id == link.song_id => Some((i.id, arrangement_id)),
                    _ => None,
                })
            })
            .ok_or(FollowProblem::NotInService)?;
        let ordered: Vec<_> = song
            .ordered_sections(arrangement.as_ref())
            .iter()
            .map(|s| s.id.clone())
            .collect();
        let nth = occurrence(&playback.sections, &link.sections, index);
        let slide = self
            .engine
            .with_state(|s| {
                s.entry(&item)
                    .and_then(|e| target_slide(&e.slides, &ordered, id, nth))
            })
            .ok_or(FollowProblem::NeedsReview)?;
        Ok(Some(Action::GoTo(item, slide as u32)))
    }

    fn apply_playback(&self, follower: &mut Follower) {
        if follower.state != FollowState::Following {
            return;
        }
        let Some(playback) = follower.playback.as_ref() else {
            return;
        };
        // Paused or stopped: the slide stays, and a stopped transport's position means nothing.
        if playback.phase != PlaybackPhase::Playing {
            return;
        }
        let Some(index) = playback.section_index else {
            return;
        };
        let key = (playback.song_id.clone(), index, playback.pass);
        if follower.applied.as_ref() == Some(&key) {
            return;
        }
        let command = match self.plan(follower, playback) {
            Ok(Some(Action::GoTo(item_id, slide_index))) => Some(Command::GoTo {
                item_id,
                slide_index,
                target: Target::Live,
            }),
            Ok(Some(Action::Clear)) => Some(Command::Clear { on: true }),
            Ok(None) | Err(_) => None,
        };
        follower.applied = Some(key);
        if let Some(command) = command {
            // Straight to the engine: the follower's own moves must not hold it.
            let session = SessionId::new("follow");
            match self.engine.dispatch(&session, None, command.into()).result {
                Ok(_) => {
                    self.note_usage();
                    self.persist();
                }
                Err(e) => log::warn!("follow: {e}"),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::{AppService, ClientCtx};
    use hollyshow_core::*;
    use hollyshow_engine::Engine;
    use hollyshow_songs::DefaultSplitter;
    use hollyshow_storage_api::memory::MemoryStore;
    use hollyshow_storage_api::{PlaylistRepo, SongRepo};
    use std::collections::BTreeMap;
    use std::sync::Arc;

    fn section(id: &str, kind: SectionKind, label: &str, lyrics: &str) -> Section {
        Section {
            id: SectionId::new(id),
            kind,
            label: label.into(),
            lyrics: lyrics.into(),
            translation: None,
        }
    }

    fn song(id: &str) -> Song {
        Song {
            id: SongId::new(id),
            title: "Santo".into(),
            alt_title: None,
            author: None,
            copyright: None,
            ccli: None,
            key: None,
            bpm: None,
            tags: vec![],
            theme_id: None,
            sections: vec![
                section("v1", SectionKind::Verse, "Verso 1", "verso"),
                section("c", SectionKind::Chorus, "Coro", "coro"),
            ],
            arrangements: vec![],
            created_at: 0,
            updated_at: 0,
        }
    }

    fn store() -> Arc<MemoryStore> {
        let store = Arc::new(MemoryStore::new());
        SongRepo::save(&*store, &song("s1")).unwrap();
        let item = ServiceItem {
            id: ItemId::new("i1"),
            title: "Santo".into(),
            content: ItemContent::Song {
                song_id: "s1".into(),
                arrangement_id: None,
                transpose: 0,
            },
            duration_secs: None,
            theme_id: None,
            notes: None,
        };
        let playlist = Playlist {
            id: PlaylistId::new("p1"),
            name: "Domingo".into(),
            date: None,
            is_template: false,
            items: vec![item],
        };
        PlaylistRepo::save(&*store, &playlist).unwrap();
        store
    }

    fn app(store: &Arc<MemoryStore>) -> AppService {
        let app = AppService::new(
            MemoryStore::bundle(store.clone()),
            Arc::new(Engine::default()),
            Arc::new(DefaultSplitter),
        );
        app.set_active_playlist(&PlaylistId::new("p1")).unwrap();
        app
    }

    fn op() -> ClientCtx {
        ClientCtx::local_operator()
    }

    fn source() -> ClientCtx {
        ClientCtx::new(SessionId::new("dev-tracks"), Role::Source)
    }

    fn playing(index: Option<u32>) -> PlaybackState {
        let part = |id: &str, kind: &str| PlaybackSection {
            section_id: id.into(),
            name: kind.into(),
            kind: kind.into(),
            start_beat: 0.0,
            length_beats: 16.0,
        };
        PlaybackState {
            host_id: "h".into(),
            song_token: "t".into(),
            song_id: "T".into(),
            title: "santo".into(),
            artist: None,
            capo_song_id: None,
            phase: PlaybackPhase::Playing,
            setlist_index: None,
            sections: vec![part("V", "verse"), part("C", "chorus")],
            section_index: index,
            queued_index: None,
            beat: 0.0,
            bpm: 72.0,
            pass: 0,
        }
    }

    fn link(song: &str) -> SongLink {
        let to = |id: &str| SectionLink::Section {
            id: SectionId::new(id),
        };
        SongLink {
            tracks_song_id: "T".into(),
            song_id: SongId::new(song),
            sections: BTreeMap::from([("V".to_owned(), to("v1")), ("C".to_owned(), to("c"))]),
        }
    }

    fn run(app: &AppService, cmd: Command) {
        assert!(app.dispatch(&op(), None, cmd).ok);
    }

    fn follow(app: &AppService, song: &str) {
        run(app, Command::SaveSongLink { link: link(song) });
        run(
            app,
            Command::SetFollow {
                state: FollowState::Following,
            },
        );
    }

    fn status(app: &AppService) -> FollowStatus {
        match app.query(&op(), &QueryRequest::GetFollow { song_id: None }) {
            Ok(QueryResponse::Follow { status }) => *status,
            other => panic!("unexpected {other:?}"),
        }
    }

    fn live(app: &AppService) -> Option<String> {
        app.engine().view().live.map(|c| c.slide.lines.join(" "))
    }

    #[test]
    fn follows_section_changes_once_linked() {
        let app = app(&store());
        app.playback(&source(), playing(Some(0)));
        assert_eq!(live(&app), None, "a suggestion is never projected");
        assert_eq!(status(&app).suggested_song, Some(SongId::new("s1")));
        assert_eq!(status(&app).suggested_sections.len(), 2);
        follow(&app, "s1");
        assert_eq!(live(&app).as_deref(), Some("verso"));
        app.playback(&source(), playing(Some(1)));
        assert_eq!(live(&app).as_deref(), Some("coro"));
        assert_eq!(status(&app).problem, None);
    }

    #[test]
    fn the_operator_takes_over_until_resuming() {
        let app = app(&store());
        app.playback(&source(), playing(Some(0)));
        follow(&app, "s1");
        run(&app, Command::Blackout { on: true });
        assert_eq!(status(&app).state, FollowState::Held);
        app.playback(&source(), playing(Some(1)));
        assert_eq!(live(&app).as_deref(), Some("verso"));
        run(
            &app,
            Command::SetFollow {
                state: FollowState::Following,
            },
        );
        assert_eq!(live(&app).as_deref(), Some("coro"));
        assert!(
            app.engine().view().blackout,
            "following never lifts blackout"
        );
    }

    #[test]
    fn only_a_source_reports_playback() {
        let app = app(&store());
        follow(&app, "s1");
        app.playback(&op(), playing(Some(1)));
        assert_eq!(live(&app), None);
        assert!(!status(&app).connected);
    }

    #[test]
    fn anything_it_cannot_follow_keeps_the_slide() {
        let repos = store();
        let app = app(&repos);
        app.playback(&source(), playing(Some(0)));
        follow(&app, "s1");
        for state in [playing(None), playing(Some(9))] {
            app.playback(&source(), state);
            assert_eq!(live(&app).as_deref(), Some("verso"));
        }
        let mut other = playing(Some(1));
        other.song_id = "U".into();
        app.playback(&source(), other);
        assert_eq!(live(&app).as_deref(), Some("verso"));
        assert_eq!(status(&app).problem, Some(FollowProblem::Unlinked));

        SongRepo::save(&*repos, &song("s2")).unwrap();
        run(&app, Command::SaveSongLink { link: link("s2") });
        app.playback(&source(), playing(Some(1)));
        assert_eq!(status(&app).problem, Some(FollowProblem::NotInService));

        let mut edited = song("s1");
        edited.sections.truncate(1);
        SongRepo::save(&*repos, &edited).unwrap();
        run(&app, Command::SaveSongLink { link: link("s1") });
        app.playback(&source(), playing(Some(1)));
        assert_eq!(status(&app).problem, Some(FollowProblem::NeedsReview));
        assert_eq!(live(&app).as_deref(), Some("verso"));
    }

    #[test]
    fn a_stopped_or_paused_player_keeps_the_slide() {
        let app = app(&store());
        app.playback(&source(), playing(Some(1)));
        follow(&app, "s1");
        for phase in [PlaybackPhase::Stopped, PlaybackPhase::Paused] {
            let mut state = playing(Some(0));
            state.phase = phase;
            app.playback(&source(), state);
            assert_eq!(live(&app).as_deref(), Some("coro"));
        }
        app.playback(&source(), playing(Some(0)));
        assert_eq!(live(&app).as_deref(), Some("verso"));
    }

    #[test]
    fn a_reconnect_on_the_same_section_sends_nothing() {
        let app = app(&store());
        app.playback(&source(), playing(Some(1)));
        follow(&app, "s1");
        app.playback_disconnected(&source().session);
        assert!(!status(&app).connected);
        let version = app.engine().view().version;
        app.playback(&source(), playing(Some(1)));
        assert_eq!(app.engine().view().version, version);
        assert!(status(&app).connected);
    }

    #[test]
    fn links_and_following_survive_a_restart() {
        let repos = store();
        follow(&app(&repos), "s1");
        let again = app(&repos);
        assert_eq!(status(&again).state, FollowState::Following);
        again.playback(&source(), playing(Some(1)));
        assert_eq!(live(&again).as_deref(), Some("coro"));
    }
}
