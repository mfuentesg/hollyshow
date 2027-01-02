//! The follower: moves the projected lyrics with what a player (Holly Tracks) reports. Anything it
//! cannot resolve keeps the slide that is on screen.

use super::AppService;
use crate::guard::contain;
use crate::show::TITLE_SLIDE_PREFIX;
use crate::usage::now_ms;
use hollyshow_core::{
    capo_links, is_sung, lead_in_ms, occurrence, page_turns, suggest_sections, suggest_song,
    target_slide, Ack, ArrangementId, CatalogReview, CatalogSong, Command, FollowProblem,
    FollowState, FollowStatus, ItemContent, ItemId, PartMarks, PlaybackPhase, PlaybackSection,
    PlaybackState, Role, Section, SectionId, SectionLink, SessionId, SlideKind, Song, SongId,
    SongLink, Target, DEFAULT_LEAD_MS, MAX_LEAD_MS,
};
use hollyshow_songs::strip_chords;
use hollyshow_storage_api::SettingsRepo;
use std::collections::{BTreeMap, BTreeSet};
use std::ops::Range;

const LINKS_KEY: &str = "follow.links";
const ON_KEY: &str = "follow.on";
const MARKS_KEY: &str = "follow.marks";
const HAND_KEY: &str = "follow.byHand";
const LEAD_KEY: &str = "follow.leadMs";
const CUES_KEY: &str = "follow.cues";
/// A loop reported within these beats of the part's start shows its first slide again.
const RESTART_BEATS: f64 = 2.0;
/// Told that a part starts this much later than the lead expected, the player went back in it.
const REWOUND_MS: i64 = 1000;

/// What each linked section read when it was linked: `tracks song → section id → mark`.
type Marks = BTreeMap<String, BTreeMap<String, String>>;

/// The links the operator chose themselves, `tracks song → player section ids`. The rest were
/// offered by HollyShow, and the player's Capo part names may replace them.
type ByHand = BTreeMap<String, BTreeSet<String>>;

/// The words of a [`mark`], without the kind of section they are in.
fn words(mark: &str) -> &str {
    mark.split_once('|').map_or(mark, |(_, words)| words)
}

/// Section ids are positional, so a re-sync can leave the same id on other words. Case, spacing
/// and punctuation may change without asking for the link to be checked.
fn mark(section: &Section) -> String {
    let words: String = section
        .lyrics
        .chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect();
    format!("{:?}|{words}", section.kind)
}

/// Saved for a pause that was asked for, which only «resume» ends.
const PAUSED: &str = "paused";

fn saved_state(state: FollowState, paused: bool) -> &'static str {
    match state {
        FollowState::Held if paused => PAUSED,
        FollowState::Off => "0",
        FollowState::Following => "1",
        FollowState::Held => "held",
    }
}

/// Rehearsed marks: `tracks song → player section id`.
type Cues = BTreeMap<String, BTreeMap<String, PartMarks>>;

/// A slide of the part playing, waiting for its beat.
struct Turn {
    at_ms: i64,
    item: ItemId,
    slides: Range<usize>,
    page: usize,
}

#[derive(Default)]
pub(super) struct Follower {
    state: FollowState,
    links: Vec<SongLink>,
    marks: Marks,
    by_hand: ByHand,
    playback: Option<PlaybackState>,
    /// The player's library, as it last listed it.
    catalog: Vec<CatalogSong>,
    /// The connected player's session; `None` once it drops.
    source: Option<SessionId>,
    /// (song, section index, pass) already acted on: only a change moves the slide.
    applied: Option<(String, u32, u32)>,
    /// The item and slides of the part the follower last put (or found) on screen.
    showing: Option<(ItemId, Range<usize>)>,
    /// How long before a part its slide goes up; 0 is never.
    lead_ms: u32,
    /// The next part, waiting for its moment.
    due: Option<Due>,
    /// The next part, already up.
    ahead: Option<Ahead>,
    /// Following is held only because the screen is covered: uncovering it resumes.
    covered: bool,
    /// Held because the operator paused following, not because they moved the screen.
    paused: bool,
    cues: Cues,
    /// When `playback` was received.
    received_ms: i64,
    turns: Vec<Turn>,
    /// (song, section index, pass) whose slides the operator is turning.
    paged: Option<(String, u32, u32)>,
    marking: bool,
    /// (section index, slide of the part) last shown by a rehearsal.
    cursor: Option<(u32, usize)>,
}

#[derive(Clone, Copy)]
struct Due {
    at_ms: i64,
    index: u32,
}

/// What leading a part changed, in case the player goes somewhere else after all.
struct Ahead {
    song_id: String,
    index: u32,
    from: Option<u32>,
    pass: u32,
    /// What puts the screen back as it was.
    back: Option<Command>,
    showing: Option<(ItemId, Range<usize>)>,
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
        let marks = read(MARKS_KEY)
            .and_then(|json| serde_json::from_str(&json).ok())
            .unwrap_or_default();
        let by_hand = read(HAND_KEY)
            .and_then(|json| serde_json::from_str(&json).ok())
            .unwrap_or_default();
        let cues = read(CUES_KEY)
            .and_then(|json| serde_json::from_str(&json).ok())
            .unwrap_or_default();
        let saved = read(ON_KEY);
        let paused = saved.as_deref() == Some(PAUSED);
        let state = match saved.as_deref() {
            Some("1") => FollowState::Following,
            Some("held" | PAUSED) => FollowState::Held,
            _ => FollowState::Off,
        };
        let lead_ms = read(LEAD_KEY)
            .and_then(|ms| ms.parse().ok())
            .map_or(DEFAULT_LEAD_MS, |ms: u32| ms.min(MAX_LEAD_MS));
        Self {
            state,
            paused,
            links,
            marks,
            by_hand,
            lead_ms,
            cues,
            ..Self::default()
        }
    }

    fn link(&self, tracks_song_id: &str) -> Option<&SongLink> {
        self.links
            .iter()
            .find(|l| l.tracks_song_id == tracks_song_id)
    }

    /// Forgets the part that was about to show, or that already did.
    fn drop_lead(&mut self) {
        self.due = None;
        self.ahead = None;
        self.turns.clear();
    }

    /// The operator turned a slide of the part playing: the rest of this pass is theirs.
    pub(super) fn paged_by_hand(&mut self) {
        self.turns.clear();
        self.paged = self.part_key();
    }

    fn part_key(&self) -> Option<(String, u32, u32)> {
        let p = self.playback.as_ref()?;
        Some((p.song_id.clone(), p.section_index?, p.pass))
    }

    fn marks_of(&self, playback: &PlaybackState, index: usize) -> Option<&PartMarks> {
        let section = playback.sections.get(index)?;
        self.cues.get(&playback.song_id)?.get(&section.section_id)
    }

    /// The operator put something else on screen: stop following until told to resume.
    fn hold(&mut self) -> bool {
        self.drop_lead();
        let following = self.state == FollowState::Following;
        if following {
            self.state = FollowState::Held;
        }
        following
    }

    fn changed_since_linked(&self, tracks_song_id: &str, song: &Song, id: &SectionId) -> bool {
        let saved = self
            .marks
            .get(tracks_song_id)
            .and_then(|m| m.get(id.as_str()));
        match (saved, song.section(id)) {
            (_, None) => true,
            (Some(saved), Some(section)) => *saved != mark(section),
            (None, Some(_)) => false,
        }
    }
}

/// Whether the player is at the start of the part it was already playing, having gone back.
fn starts_over(before: &PlaybackState, now: &PlaybackState) -> bool {
    let from_start = now
        .section_index
        .and_then(|i| now.sections.get(i as usize))
        .is_some_and(|s| now.beat - s.start_beat < RESTART_BEATS);
    from_start
        && before.song_id == now.song_id
        && before.section_index == now.section_index
        && (before.pass != now.pass || now.beat < before.beat)
}

/// Whether the player just began a song from the top: not a resume, nor news of one under way.
fn starts_song(before: Option<&PlaybackState>, now: &PlaybackState) -> bool {
    let top = now.phase == PlaybackPhase::Playing
        && now.section_index == Some(0)
        && now
            .sections
            .first()
            .is_some_and(|s| now.beat - s.start_beat < RESTART_BEATS);
    top && before.is_none_or(|b| {
        b.song_id != now.song_id || b.phase == PlaybackPhase::Stopped || b.section_index != Some(0)
    })
}

/// How long until the next part's slide is due: the rehearsed beat when it was marked to come in
/// early, never when it was marked to come in late, else the lead.
fn entry_wait(follower: &Follower, playback: &PlaybackState) -> Option<i64> {
    let lead = || lead_in_ms(playback, follower.lead_ms);
    let (Some(at), Some(next)) = (playback.section_index, playback.next_index) else {
        return lead();
    };
    let Some(mark) = follower
        .marks_of(playback, next as usize)
        .and_then(|m| m.at.get(&0).copied())
    else {
        return lead();
    };
    let part = playback.sections.get(at as usize)?;
    if mark >= 0.0
        || next == at
        || playback.phase != PlaybackPhase::Playing
        || !(playback.bpm > 0.0 && playback.bpm.is_finite())
    {
        return None;
    }
    let beats = part.start_beat + part.length_beats + mark - playback.beat;
    Some((beats / playback.bpm * 60_000.0).round() as i64)
}

/// A listed song as the matching reads one, with nothing playing.
fn as_playback(song: &CatalogSong) -> PlaybackState {
    PlaybackState {
        host_id: String::new(),
        song_token: String::new(),
        song_id: song.song_id.clone(),
        title: song.title.clone(),
        artist: None,
        capo_song_id: song.capo_song_id.clone(),
        phase: PlaybackPhase::Stopped,
        setlist_index: None,
        sections: song
            .sections
            .iter()
            .map(|s| PlaybackSection {
                section_id: s.section_id.clone(),
                name: s.name.clone(),
                kind: s.kind.clone(),
                start_beat: 0.0,
                length_beats: 0.0,
                capo_section: s.capo_section.clone(),
            })
            .collect(),
        section_index: None,
        queued_index: None,
        beat: 0.0,
        bpm: 0.0,
        pass: 0,
        next_index: None,
        lead_ms: None,
    }
}

/// Points the entries whose section is gone, or now reads differently, at the section that reads
/// the same. Failing that, the one offered for the part is used and the part is returned as
/// guessed, to be reviewed: a service cannot wait for that. A section the operator chose is kept
/// while it exists.
fn find_again(
    follower: &Follower,
    link: &mut SongLink,
    playback: &PlaybackState,
    song: &Song,
) -> BTreeSet<String> {
    let suggested = suggest_sections(&playback.sections, song);
    let marks = follower.marks.get(&link.tracks_song_id);
    let chosen = follower.by_hand.get(&link.tracks_song_id);
    let mut guessed = BTreeSet::new();
    for (part, to) in &mut link.sections {
        let SectionLink::Section { id } = to else {
            continue;
        };
        let read = marks.and_then(|m| m.get(id.as_str()));
        let current = song.section(id);
        if current.is_some_and(|s| read.is_none_or(|read| *read == mark(s))) {
            continue;
        }
        let guess = suggested.get(part).and_then(|id| song.section(id));
        let Some(read) = read else {
            if let Some(guess) = guess {
                *id = guess.id.clone();
            }
            continue;
        };
        let same = |s: &&Section| words(&mark(s)) == words(read);
        let found = guess
            .filter(same)
            .or_else(|| current.filter(same))
            .or_else(|| song.sections.iter().find(same));
        if let Some(found) = found {
            *id = found.id.clone();
            continue;
        }
        let kept = current.filter(|_| chosen.is_some_and(|c| c.contains(part)));
        if let Some(to) = kept.or(guess) {
            *id = to.id.clone();
            guessed.insert(part.clone());
        }
    }
    guessed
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

/// Commands that take a cover (black, clear, logo) off the screen.
pub(super) fn uncovers(cmd: &Command) -> bool {
    matches!(
        cmd,
        Command::Blackout { on: false }
            | Command::Clear { on: false }
            | Command::Logo { on: false }
    )
}

/// Covering the screen, as opposed to putting something else on it.
fn covers(cmd: &Command) -> bool {
    matches!(
        cmd,
        Command::Blackout { on: true } | Command::Clear { on: true } | Command::Logo { on: true }
    )
}

/// The link in force, and which of its sections the player's Capo part names settled.
struct Linked {
    link: SongLink,
    by_name: BTreeMap<String, SectionLink>,
    /// Parts whose section was worked out again, and is followed until reviewed.
    guessed: BTreeSet<String>,
}

enum Action {
    /// The item, and the slides the section spans.
    GoTo(ItemId, Range<usize>),
    Clear,
}

impl AppService {
    /// The player's full state, on connect and on every change.
    pub fn playback(&self, ctx: &super::ClientCtx, state: PlaybackState) {
        self.playback_at(ctx, state, now_ms());
    }

    /// [`Self::playback`] as of `now_ms`, the clock [`Self::follow_tick`] is read against.
    pub fn playback_at(&self, ctx: &super::ClientCtx, state: PlaybackState, now_ms: i64) {
        if ctx.role != Role::Source {
            return;
        }
        let mut follower = self.follower();
        // One player at a time: another one rehearsing must not take the screen.
        if follower.source.as_ref().is_some_and(|s| *s != ctx.session) {
            return;
        }
        follower.source = Some(ctx.session.clone());
        if follower.link(&state.song_id).is_none() {
            if let Some(link) = self.automatic_link(&state) {
                if let Err(e) = self.store_link(&mut follower, link, BTreeSet::new()) {
                    log::warn!("follow: could not link automatically: {e}");
                }
            }
        }
        let wait = entry_wait(&follower, &state);
        let next = state.next_index;
        let again = follower
            .playback
            .as_ref()
            .is_some_and(|before| starts_over(before, &state));
        let began = starts_song(follower.playback.as_ref(), &state);
        follower.playback = Some(state);
        follower.received_ms = now_ms;
        self.settle_lead(&mut follower, wait);
        if began {
            self.begin_song(&mut follower);
        }
        self.apply_playback(&mut follower);
        if again {
            self.first_slide(&mut follower);
        }
        self.plan_turns(&mut follower);
        follower.due = match (wait, next) {
            (Some(wait), Some(index)) if follower.ahead.is_none() => Some(Due {
                at_ms: now_ms.saturating_add(wait),
                index,
            }),
            _ => None,
        };
    }

    /// Shows the next part once its moment comes. The desktop calls it several times a second.
    pub fn follow_tick(&self, now_ms: i64) {
        contain("follow", || self.lead(now_ms));
    }

    fn lead(&self, now_ms: i64) {
        let mut follower = self.follower();
        self.turn_pages(&mut follower, now_ms);
        let Some(due) = follower.due.filter(|d| now_ms >= d.at_ms) else {
            return;
        };
        follower.due = None;
        if follower.state != FollowState::Following || follower.source.is_none() {
            return;
        }
        let Some(playback) = follower
            .playback
            .as_ref()
            .filter(|p| p.phase == PlaybackPhase::Playing)
        else {
            return;
        };
        let mut upcoming = playback.clone();
        upcoming.section_index = Some(due.index);
        let ahead = Ahead {
            song_id: playback.song_id.clone(),
            index: due.index,
            from: playback.section_index,
            pass: playback.pass,
            back: self.on_screen(),
            showing: follower.showing.clone(),
        };
        // A part with nothing to show is no reason to touch the screen.
        let plan = self.plan(&follower, &upcoming);
        if matches!(plan, Ok(Some(_))) && self.carry_out(&mut follower, plan) {
            follower.ahead = Some(ahead);
            follower.turns.clear();
        }
    }

    /// A song starting puts its first slide up, wherever the screen was left. A hold that came
    /// from moving through songs by hand ends here; a pause, a cover or anything else stays.
    fn begin_song(&self, follower: &mut Follower) {
        if follower.marking {
            return;
        }
        if follower.state == FollowState::Held && self.left_on_a_song(follower) {
            follower.state = FollowState::Following;
            self.save_follow_state(follower);
        }
        if follower.state != FollowState::Following {
            return;
        }
        let Some(item) = follower
            .playback
            .as_ref()
            .and_then(|p| self.effective_link(follower, p))
            .and_then(|l| self.item_of(&l.link.song_id))
            .map(|(item, _)| item)
        else {
            return;
        };
        follower.applied = None;
        follower.paged = None;
        follower.showing = None;
        follower.drop_lead();
        let opening = self.opening_slide(follower, &item);
        if let Some(first) = self.show_section(item, opening..opening + 1) {
            self.send(first);
        }
    }

    /// The slide a starting song goes to: that of its first part when there is one to show now,
    /// so the title does not flash by on a song that opens singing.
    fn opening_slide(&self, follower: &Follower, item: &ItemId) -> usize {
        let Some(playback) = follower.playback.as_ref() else {
            return 0;
        };
        if playback
            .section_index
            .is_some_and(|i| self.comes_in_later(follower, playback, i))
        {
            return 0;
        }
        match self.plan(follower, playback) {
            Ok(Some(Action::GoTo(to, slides))) if to == *item => slides.start,
            _ => 0,
        }
    }

    /// Rehearsed to come in after the part starts: the screen waits for its beat.
    fn comes_in_later(&self, follower: &Follower, playback: &PlaybackState, index: u32) -> bool {
        follower
            .marks_of(playback, index as usize)
            .and_then(|m| m.at.get(&0))
            .is_some_and(|at| {
                playback
                    .sections
                    .get(index as usize)
                    .is_some_and(|s| playback.beat - s.start_beat < *at)
            })
    }

    /// The operator only moved through lyrics: nothing they chose to keep is on screen.
    fn left_on_a_song(&self, follower: &Follower) -> bool {
        let view = self.engine.view();
        !follower.paused
            && !follower.covered
            && !(view.blackout || view.clear || view.logo)
            && view.live.is_some_and(|c| c.slide.kind == SlideKind::Lyrics)
    }

    /// The part playing began again (a loop, a rewind): back to its first slide.
    fn first_slide(&self, follower: &mut Follower) {
        if follower.state != FollowState::Following || follower.marking {
            return;
        }
        follower.paged = None;
        let (Some((item, slides)), Some(live)) = (&follower.showing, self.engine.view().live)
        else {
            return;
        };
        let at = live.slide_index as usize;
        if live.item_id.as_ref() == Some(item) && slides.contains(&at) && at > slides.start {
            self.send(Command::GoTo {
                item_id: item.clone(),
                slide_index: slides.start as u32,
                target: Target::Live,
            });
        }
    }

    /// Times the slides still to come of the part playing.
    fn plan_turns(&self, follower: &mut Follower) {
        follower.turns.clear();
        if follower.state != FollowState::Following
            || follower.source.is_none()
            || follower.marking
            || follower.ahead.is_some()
            || follower.paged == follower.part_key()
        {
            return;
        }
        let Some(playback) = follower.playback.as_ref() else {
            return;
        };
        let bpm = playback.bpm;
        if playback.phase != PlaybackPhase::Playing || !(bpm > 0.0 && bpm.is_finite()) {
            return;
        }
        let Some(index) = playback.section_index.map(|i| i as usize) else {
            return;
        };
        let Some(part) = playback.sections.get(index) else {
            return;
        };
        let Ok(Some(Action::GoTo(item, slides))) = self.plan(follower, playback) else {
            return;
        };
        let lead_ms = playback
            .lead_ms
            .map_or(follower.lead_ms, |own| own.min(MAX_LEAD_MS));
        let lead = f64::from(lead_ms) / 60_000.0 * bpm;
        let marks = follower.marks_of(playback, index);
        let turns = page_turns(
            part.length_beats,
            &self.letters(&item, slides.clone()),
            lead,
            marks,
        )
        .into_iter()
        .map(|(page, beat)| Turn {
            at_ms: follower.received_ms.saturating_add(
                ((part.start_beat + beat - playback.beat) / bpm * 60_000.0).round() as i64,
            ),
            item: item.clone(),
            slides: slides.clone(),
            page,
        })
        .collect();
        follower.turns = turns;
    }

    /// How many letters each of `slides` of `item` shows.
    fn letters(&self, item: &ItemId, slides: Range<usize>) -> Vec<usize> {
        self.engine.with_state(|s| {
            let entry = s.entry(item);
            let count = |i: usize| {
                let lines = &entry.as_ref()?.slides.get(i)?.lines;
                let letters = lines.iter().flat_map(|l| l.chars());
                Some(letters.filter(|c| c.is_alphanumeric()).count())
            };
            slides.map(|i| count(i).unwrap_or(0)).collect()
        })
    }

    /// Goes to the slides whose beat has come. A slide is only turned from the one before it, so
    /// the screen is never pulled from somewhere the operator took it.
    fn turn_pages(&self, follower: &mut Follower, now_ms: i64) {
        while follower.turns.first().is_some_and(|t| t.at_ms <= now_ms) {
            let turn = follower.turns.remove(0);
            let view = self.engine.view();
            let here = view
                .live
                .filter(|c| c.item_id.as_ref() == Some(&turn.item))
                .map(|c| c.slide_index as usize);
            let from_here = match turn.page {
                0 => here.is_none_or(|i| !turn.slides.contains(&i)),
                page => here == Some(turn.slides.start + page - 1) && !view.clear && !view.logo,
            };
            if !from_here {
                continue;
            }
            follower.showing = Some((turn.item.clone(), turn.slides.clone()));
            self.send(Command::GoTo {
                item_id: turn.item,
                slide_index: (turn.slides.start + turn.page) as u32,
                target: Target::Live,
            });
        }
    }

    pub(super) fn set_follow_marking(&self, on: bool) {
        {
            let mut follower = self.follower();
            follower.marking = on;
            follower.cursor = None;
            follower.due = None;
            follower.turns.clear();
        }
        if on {
            self.set_follow(FollowState::Following);
        }
    }

    pub(super) fn forget_follow_marks(&self, tracks_song_id: &str) {
        let mut follower = self.follower();
        follower.cues.remove(tracks_song_id);
        self.save_cues(&follower);
        self.plan_turns(&mut follower);
    }

    fn save_cues(&self, follower: &Follower) {
        let saved = serde_json::to_string(&follower.cues).map_err(|e| e.to_string());
        if let Err(e) = saved.and_then(|json| {
            self.repos
                .settings
                .set(CUES_KEY, &json)
                .map_err(|e| e.to_string())
        }) {
            log::warn!("follow settings: {e}");
        }
    }

    /// `Next` during a rehearsal: shows the following slide in the player's order and remembers
    /// the beat it was asked for. `None` when this is an ordinary command.
    pub(super) fn marking_step(&self, ctx: &super::ClientCtx, cmd: &Command) -> Option<Ack> {
        let Command::Next {
            expected_version, ..
        } = cmd
        else {
            return None;
        };
        let mut follower = self.follower();
        let version = self.engine.view().version;
        if !follower.marking
            || ctx.role != Role::Operator
            || follower.state != FollowState::Following
            || follower.source.is_none()
            || expected_version.is_some_and(|v| v != version)
        {
            return None;
        }
        let playback = follower.playback.clone()?;
        if playback.phase != PlaybackPhase::Playing || playback.bpm <= 0.0 {
            return None;
        }
        let playing = playback.section_index?;
        let beat = playback.beat
            + (now_ms() - follower.received_ms).max(0) as f64 * playback.bpm / 60_000.0;
        let next = playback.next_index.unwrap_or(playing + 1);
        let cursor = follower.cursor;
        let (mut index, mut page) = match cursor {
            Some((at, page)) if at == playing || at == next => (at, page + 1),
            Some(_) => (playing, 0),
            // Just started: after whatever slide of this part is already up.
            None => {
                let up = self.engine.view().live.and_then(|live| {
                    let Ok(Some(Action::GoTo(item, slides))) = self.plan(&follower, &playback)
                    else {
                        return None;
                    };
                    let at = live.slide_index as usize;
                    (live.item_id.as_ref() == Some(&item) && slides.contains(&at))
                        .then(|| at - slides.start)
                });
                (playing, up.map_or(0, |page| page + 1))
            }
        };
        // Past the last slide of a part comes the next one; parts with no words are passed over.
        for _ in 0..=playback.sections.len() {
            let mut upcoming = playback.clone();
            upcoming.section_index = Some(index);
            if let Ok(Some(Action::GoTo(item, slides))) = self.plan(&follower, &upcoming) {
                // Only the title starts at 0, and there is nothing to time on it.
                if slides.start > 0 && page < slides.len() {
                    let section = &playback.sections.get(index as usize)?;
                    let mut offset = beat - section.start_beat;
                    // Asking for a part again before it loops: the mark is before its start.
                    if index == playing && cursor.is_some_and(|(at, p)| at == index && p >= page) {
                        offset -= section.length_beats;
                    }
                    let (song, id) = (playback.song_id.clone(), section.section_id.clone());
                    let marks = follower
                        .cues
                        .entry(song)
                        .or_default()
                        .entry(id)
                        .or_default();
                    if marks.pages != slides.len() {
                        *marks = PartMarks {
                            pages: slides.len(),
                            ..PartMarks::default()
                        };
                    }
                    marks.at.insert(page, offset);
                    self.save_cues(&follower);
                    follower.cursor = Some((index, page));
                    follower.showing = Some((item.clone(), slides.clone()));
                    self.send(Command::GoTo {
                        item_id: item,
                        slide_index: (slides.start + page) as u32,
                        target: Target::Live,
                    });
                    return Some(Ack::ok(self.engine.view().version, false));
                }
            }
            index = if index == playing { next } else { index + 1 };
            page = 0;
            if index as usize >= playback.sections.len() {
                break;
            }
        }
        Some(Ack::ok(version, false))
    }

    /// The command that would bring back what is on screen now.
    fn on_screen(&self) -> Option<Command> {
        let view = self.engine.view();
        if view.clear {
            return Some(Command::Clear { on: true });
        }
        let live = view.live?;
        Some(Command::GoTo {
            item_id: live.item_id?,
            slide_index: live.slide_index,
            target: Target::Live,
        })
    }

    /// With a part already up, decides from the player's news whether it stays.
    fn settle_lead(&self, follower: &mut Follower, wait: Option<i64>) {
        let (Some(ahead), Some(now)) = (&follower.ahead, &follower.playback) else {
            return;
        };
        // Another song, or the part started: nothing left to watch.
        if now.song_id != ahead.song_id || now.section_index == Some(ahead.index) {
            follower.ahead = None;
            return;
        }
        let same_plans = now.next_index == Some(ahead.index)
            && now.section_index == ahead.from
            && now.pass == ahead.pass
            && wait.is_none_or(|ms| ms <= REWOUND_MS);
        if now.phase != PlaybackPhase::Playing || same_plans {
            return;
        }
        let playback = now.clone();
        if let Some(ahead) = follower.ahead.take() {
            self.go_back(follower, &playback, ahead);
        }
    }

    /// Shows the part being played again, on the page it was on if the screen was in it.
    fn go_back(&self, follower: &mut Follower, playback: &PlaybackState, ahead: Ahead) {
        let plan = self.plan(follower, playback);
        let keep_page = match (&plan, &ahead.back) {
            (
                Ok(Some(Action::GoTo(item, slides))),
                Some(Command::GoTo {
                    item_id,
                    slide_index,
                    ..
                }),
            ) => item == item_id && slides.contains(&(*slide_index as usize)),
            // A part that holds keeps what was there before the lead.
            (Ok(None) | Err(_), _) => true,
            _ => false,
        };
        follower.showing = ahead.showing;
        if keep_page {
            if let Ok(Some(Action::GoTo(item, slides))) = plan {
                follower.showing = Some((item, slides));
            }
            if let Some(back) = ahead.back {
                self.send(back);
            }
        } else {
            self.carry_out(follower, plan);
        }
        follower.applied = playback
            .section_index
            .map(|i| (playback.song_id.clone(), i, playback.pass));
    }

    /// The player's whole library, on connect and when it changes.
    pub fn catalog(&self, ctx: &super::ClientCtx, songs: Vec<CatalogSong>) {
        if ctx.role != Role::Source {
            return;
        }
        let mut follower = self.follower();
        if follower.source.as_ref().is_some_and(|s| *s != ctx.session) {
            return;
        }
        follower.catalog = songs;
    }

    /// How many songs the player listed, and those that would not follow as they are.
    pub(super) fn follow_catalog(&self) -> (u32, Vec<CatalogReview>) {
        let follower = self.follower();
        let mut review: Vec<CatalogReview> = follower
            .catalog
            .iter()
            .filter_map(|song| self.review(&follower, song))
            .collect();
        review.sort_by_cached_key(|r| r.title.to_lowercase());
        let total = u32::try_from(follower.catalog.len()).unwrap_or(u32::MAX);
        (total, review)
    }

    /// What is wrong with one of the player's songs, if anything, as if it were playing.
    fn review(&self, follower: &Follower, listed: &CatalogSong) -> Option<CatalogReview> {
        let playback = as_playback(listed);
        let linked = self.effective_link(follower, &playback);
        let song = match &linked {
            Some(l) => self.song(&l.link.song_id),
            None => self.library_song(&playback),
        };
        let mut found = CatalogReview {
            tracks_song_id: listed.song_id.clone(),
            title: listed.title.clone(),
            song_id: song.as_ref().map(|s| s.id.clone()),
            parts: Vec::new(),
        };
        let Some(song) = song else {
            return Some(found);
        };
        let suggested = suggest_sections(&playback.sections, &song);
        let chosen = follower.by_hand.get(&listed.song_id);
        let mut seen = BTreeSet::new();
        for part in &listed.sections {
            let id = part.section_id.as_str();
            if !seen.insert(id) {
                continue;
            }
            let to = linked.as_ref().and_then(|l| l.link.sections.get(id));
            let guessed = linked.as_ref().is_some_and(|l| l.guessed.contains(id));
            let fine = !guessed
                && match to {
                    Some(SectionLink::Section { id: to }) => {
                        song.section(to).is_some()
                            && (linked.as_ref().is_some_and(|l| l.by_name.contains_key(id))
                                || !follower.changed_since_linked(&listed.song_id, &song, to))
                    }
                    Some(SectionLink::Clear) => true,
                    // Holding is what parts without words do; on a sung one it has to be a choice.
                    Some(SectionLink::Hold) => {
                        !is_sung(&part.kind) || chosen.is_some_and(|c| c.contains(id))
                    }
                    None => !is_sung(&part.kind) || suggested.contains_key(id),
                };
            if !fine && !found.parts.contains(&part.name) {
                found.parts.push(part.name.clone());
            }
        }
        (!found.parts.is_empty()).then_some(found)
    }

    pub fn playback_disconnected(&self, session: &SessionId) {
        let mut follower = self.follower();
        if follower.source.as_ref() == Some(session) {
            follower.source = None;
            follower.drop_lead();
        }
    }

    /// Next or Prev that stays within the part being played: the operator is only turning its
    /// pages, so the follower goes on.
    pub(super) fn stays_in_part(&self, follower: &Follower, cmd: &Command) -> bool {
        let step: isize = match cmd {
            Command::Next { .. } => 1,
            Command::Prev { .. } => -1,
            _ => return false,
        };
        if follower.state != FollowState::Following {
            return false;
        }
        let (Some((item, slides)), Some(live)) = (&follower.showing, self.engine.view().live)
        else {
            return false;
        };
        let at = live.slide_index as usize;
        live.item_id.as_ref() == Some(item)
            && slides.contains(&at)
            && at
                .checked_add_signed(step)
                .is_some_and(|to| slides.contains(&to))
    }

    pub(super) fn set_follow(&self, state: FollowState) {
        let mut follower = self.follower();
        follower.state = state;
        follower.covered = false;
        follower.paused = state == FollowState::Held;
        self.save_follow_state(&follower);
        follower.applied = None;
        follower.ahead = None;
        follower.paged = None;
        if state != FollowState::Following {
            follower.due = None;
            follower.marking = false;
        }
        self.apply_playback(&mut follower);
        self.plan_turns(&mut follower);
    }

    pub(super) fn set_follow_lead(&self, ms: u32) {
        let mut follower = self.follower();
        follower.lead_ms = ms.min(MAX_LEAD_MS);
        let own = follower.playback.as_ref().and_then(|p| p.lead_ms);
        if follower.lead_ms == 0 && own.is_none() {
            follower.due = None;
        }
        let saved = follower.lead_ms.to_string();
        if let Err(e) = self.repos.settings.set(LEAD_KEY, &saved) {
            log::warn!("follow settings: {e}");
        }
    }

    /// The operator took over: remembered, so a restart does not move their screen.
    pub(super) fn hold_following(&self, follower: &mut Follower, cmd: &Command) {
        let held = follower.hold();
        follower.covered = covers(cmd) && (held || follower.covered);
        if held {
            self.save_follow_state(follower);
        }
    }

    /// Once nothing covers the screen, a hold that was only the cover's ends by itself.
    pub(super) fn resume_following_uncovered(&self) {
        let view = self.engine.view();
        if view.blackout || view.clear || view.logo {
            return;
        }
        let resume = {
            let follower = self.follower();
            follower.covered && follower.state == FollowState::Held
        };
        if resume {
            self.set_follow(FollowState::Following);
        }
    }

    fn save_follow_state(&self, follower: &Follower) {
        let saved = saved_state(follower.state, follower.paused);
        if let Err(e) = self.repos.settings.set(ON_KEY, saved) {
            log::warn!("follow settings: {e}");
        }
    }

    /// The library song with the player's Capo id, else the one with its title.
    fn library_song(&self, playback: &PlaybackState) -> Option<Song> {
        let from_capo = playback
            .capo_song_id
            .as_ref()
            .and_then(|id| self.song(&SongId::new(format!("capo:{id}"))));
        from_capo.or_else(|| {
            let found = self.repos.songs.search(&playback.title, 50).ok()?;
            let id = suggest_song(&playback.title, playback.artist.as_deref(), &found)?;
            self.song(&id)
        })
    }

    /// The library song the player's song is, when at least one of its sections matches.
    fn automatic_link(&self, playback: &PlaybackState) -> Option<SongLink> {
        if playback.song_id.is_empty() {
            return None;
        }
        let song = self.library_song(playback)?;
        let found = suggest_sections(&playback.sections, &song);
        if found.is_empty() {
            return None;
        }
        let sections = playback
            .sections
            .iter()
            .map(|s| {
                let to = match found.get(&s.section_id) {
                    Some(id) => SectionLink::Section { id: id.clone() },
                    // Intros, solos and the like have no words: the slide stays.
                    None => SectionLink::Hold,
                };
                (s.section_id.clone(), to)
            })
            .collect();
        Some(SongLink {
            tracks_song_id: playback.song_id.clone(),
            song_id: song.id,
            sections,
        })
    }

    pub(super) fn save_song_link(&self, link: SongLink) -> Result<(), String> {
        let mut follower = self.follower();
        let by_hand = self.chosen_by_hand(&follower, &link);
        self.store_link(&mut follower, link, by_hand)?;
        follower.applied = None;
        follower.ahead = None;
        self.apply_playback(&mut follower);
        self.plan_turns(&mut follower);
        Ok(())
    }

    /// Which entries of a link being saved are the operator's own: those that differ from what
    /// was offered, and those that already were.
    fn chosen_by_hand(&self, follower: &Follower, link: &SongLink) -> BTreeSet<String> {
        let track = link.tracks_song_id.as_str();
        let saved = follower.link(track).filter(|l| l.song_id == link.song_id);
        let playing = follower.playback.as_ref().filter(|p| p.song_id == track);
        let offered = match (playing, saved) {
            (Some(playback), Some(_)) => self
                .effective_link(follower, playback)
                .map(|l| l.link.sections),
            (Some(playback), None) => self.song(&link.song_id).map(|song| {
                suggest_sections(&playback.sections, &song)
                    .into_iter()
                    .map(|(part, id)| (part, SectionLink::Section { id }))
                    .collect()
            }),
            (None, saved) => saved.map(|l| l.sections.clone()),
        }
        .unwrap_or_default();
        let before = saved.and_then(|_| follower.by_hand.get(track));
        link.sections
            .iter()
            .filter(|(part, to)| {
                offered.get(*part) != Some(*to) || before.is_some_and(|b| b.contains(*part))
            })
            .map(|(part, _)| part.clone())
            .collect()
    }

    fn store_link(
        &self,
        follower: &mut Follower,
        link: SongLink,
        chosen: BTreeSet<String>,
    ) -> Result<(), String> {
        let mut by_hand = follower.by_hand.clone();
        by_hand.insert(link.tracks_song_id.clone(), chosen);
        let by_hand_json = serde_json::to_string(&by_hand).map_err(|e| e.to_string())?;
        self.repos
            .settings
            .set(HAND_KEY, &by_hand_json)
            .map_err(|e| e.to_string())?;
        let old = follower.marks.get(&link.tracks_song_id);
        let mut marks = follower.marks.clone();
        let song = self.song(&link.song_id);
        marks.insert(
            link.tracks_song_id.clone(),
            link.sections
                .values()
                .filter_map(|l| match l {
                    SectionLink::Section { id } => {
                        // A section that is gone keeps what it read, to be found again by it.
                        let now = song.as_ref().and_then(|s| s.section(id)).map(mark);
                        let read = now.or_else(|| old?.get(id.as_str()).cloned())?;
                        Some((id.as_str().to_owned(), read))
                    }
                    SectionLink::Hold | SectionLink::Clear => None,
                })
                .collect(),
        );
        let marks_json = serde_json::to_string(&marks).map_err(|e| e.to_string())?;
        self.repos
            .settings
            .set(MARKS_KEY, &marks_json)
            .map_err(|e| e.to_string())?;
        let mut links = follower.links.clone();
        links.retain(|l| l.tracks_song_id != link.tracks_song_id);
        links.push(link);
        let json = serde_json::to_string(&links).map_err(|e| e.to_string())?;
        self.repos
            .settings
            .set(LINKS_KEY, &json)
            .map_err(|e| e.to_string())?;
        follower.links = links;
        follower.marks = marks;
        follower.by_hand = by_hand;
        Ok(())
    }

    pub(super) fn follow_status(&self, picked: Option<&SongId>) -> FollowStatus {
        let follower = self.follower();
        let mut status = FollowStatus {
            state: follower.state,
            connected: follower.source.is_some(),
            lead_ms: follower.lead_ms,
            playback: follower.playback.clone(),
            marking: follower.marking,
            marked: follower
                .playback
                .as_ref()
                .is_some_and(|p| follower.cues.contains_key(&p.song_id)),
            ..FollowStatus::default()
        };
        let Some(playback) = follower.playback.as_ref().filter(|p| !p.song_id.is_empty()) else {
            return status;
        };
        let linked = self.effective_link(&follower, playback);
        status.link = linked.as_ref().map(|l| l.link.clone());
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
            .or_else(|| self.stale_link(&follower, linked.as_ref()));
        status
    }

    pub(super) fn follower(&self) -> std::sync::MutexGuard<'_, Follower> {
        self.follow.lock().unwrap_or_else(|p| p.into_inner())
    }

    fn song(&self, id: &SongId) -> Option<Song> {
        self.repos.songs.get(id).unwrap_or_else(|e| {
            log::warn!("follow: could not read song {id}: {e}");
            None
        })
    }

    /// The saved link as it applies now: sections that are gone are found again, and the
    /// player's Capo part names replace what the operator did not choose.
    fn effective_link(&self, follower: &Follower, playback: &PlaybackState) -> Option<Linked> {
        let mut link = follower.link(&playback.song_id)?.clone();
        let Some(song) = self.song(&link.song_id) else {
            return Some(Linked {
                link,
                by_name: BTreeMap::new(),
                guessed: BTreeSet::new(),
            });
        };
        let mut guessed = find_again(follower, &mut link, playback, &song);
        let mut by_name = capo_links(&playback.sections, &song);
        if let Some(chosen) = follower.by_hand.get(&playback.song_id) {
            by_name.retain(|part, _| !chosen.contains(part));
        }
        link.sections.extend(by_name.clone());
        guessed.retain(|part| !by_name.contains_key(part));
        Some(Linked {
            link,
            by_name,
            guessed,
        })
    }

    /// A link naming a section its song no longer has, or one that now reads differently.
    fn stale_link(&self, follower: &Follower, linked: Option<&Linked>) -> Option<FollowProblem> {
        let Linked {
            link,
            by_name,
            guessed,
        } = linked?;
        let song = self.song(&link.song_id);
        let saved = link
            .sections
            .iter()
            .filter(|(k, _)| !by_name.contains_key(*k));
        let stale = saved.map(|(_, l)| l).any(|l| match l {
            SectionLink::Section { id } => song
                .as_ref()
                .is_none_or(|s| follower.changed_since_linked(&link.tracks_song_id, s, id)),
            SectionLink::Hold | SectionLink::Clear => false,
        });
        (stale || !guessed.is_empty()).then_some(FollowProblem::NeedsReview)
    }

    /// The service's entry for a library song, with the arrangement it uses. A song listed
    /// twice: the live entry, else the next one ahead of it.
    fn item_of(&self, id: &SongId) -> Option<(ItemId, Option<ArrangementId>)> {
        let playlist = self
            .active_playlist()
            .and_then(|p| self.repos.playlists.get(&p).ok().flatten())?;
        let live = self.engine.view().live.and_then(|c| c.item_id);
        let from = playlist
            .items
            .iter()
            .position(|i| Some(&i.id) == live.as_ref())
            .unwrap_or(0);
        playlist.items[from..]
            .iter()
            .chain(&playlist.items[..from])
            .find_map(|i| match &i.content {
                ItemContent::Song {
                    song_id,
                    arrangement_id,
                    ..
                } if song_id == id => Some((i.id.clone(), arrangement_id.clone())),
                _ => None,
            })
    }

    /// What a part with nothing to sing shows: the song's title before the singing starts, and
    /// later nothing for an interlude or an ending. `None` leaves the part to its link: one the
    /// operator chose, or one with words.
    fn wordless_part(
        &self,
        follower: &Follower,
        playback: &PlaybackState,
        index: usize,
        link: &SongLink,
    ) -> Option<Action> {
        let part = &playback.sections[index];
        if is_sung(&part.kind) {
            return None;
        }
        let chosen = follower.by_hand.get(&link.tracks_song_id);
        if chosen.is_some_and(|c| c.contains(&part.section_id)) {
            return None;
        }
        if let Some(SectionLink::Section { id }) = link.sections.get(&part.section_id) {
            let song = self.song(&link.song_id)?;
            let words = |l: &str| l.trim() != "---" && !strip_chords(l).trim().is_empty();
            if song.section(id)?.lyrics.lines().any(words) {
                return None;
            }
        }
        if playback.sections[..index].iter().any(|s| is_sung(&s.kind)) {
            return matches!(part.kind.as_str(), "instrumental" | "outro" | "intro")
                .then_some(Action::Clear);
        }
        let (item, _) = self.item_of(&link.song_id)?;
        let titled = self.engine.with_state(|s| {
            let first = s.entry(&item)?.slides.first()?;
            Some(first.id.as_str().starts_with(TITLE_SLIDE_PREFIX))
        })?;
        titled.then_some(Action::GoTo(item, 0..1))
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
        let Linked {
            link,
            by_name,
            guessed,
        } = self
            .effective_link(follower, playback)
            .ok_or(FollowProblem::Unlinked)?;
        let Some(index) = playback.section_index.map(|i| i as usize) else {
            return Ok(None);
        };
        let Some(section) = playback.sections.get(index) else {
            return Ok(None);
        };
        if let Some(action) = self.wordless_part(follower, playback, index, &link) {
            return Ok(Some(action));
        }
        let id = match link.sections.get(&section.section_id) {
            None => return Err(FollowProblem::UnlinkedSection),
            Some(SectionLink::Hold) => return Ok(None),
            Some(SectionLink::Clear) => return Ok(Some(Action::Clear)),
            Some(SectionLink::Section { id }) => id,
        };
        // A part found by name is the right one however its words changed.
        // So is a guessed one, until it is reviewed.
        let trusted =
            by_name.contains_key(&section.section_id) || guessed.contains(&section.section_id);
        let song = self
            .song(&link.song_id)
            .filter(|s| trusted || !follower.changed_since_linked(&link.tracks_song_id, s, id))
            .ok_or(FollowProblem::NeedsReview)?;
        let (item, arrangement) = self
            .item_of(&link.song_id)
            .ok_or(FollowProblem::NotInService)?;
        let ordered: Vec<_> = song
            .ordered_sections(arrangement.as_ref())
            .iter()
            .map(|s| s.id.clone())
            .collect();
        let nth = occurrence(&playback.sections, &link.sections, index);
        let slides = self
            .engine
            .with_state(|s| {
                let entry = s.entry(&item)?;
                let start = target_slide(&entry.slides, &ordered, id, nth)?;
                let of = |i: usize| entry.slides[i].id.as_str().rsplit_once(':').map(|p| p.0);
                let end = (start..entry.slides.len())
                    .find(|&i| of(i) != of(start))
                    .unwrap_or(entry.slides.len());
                Some(start..end)
            })
            .ok_or(FollowProblem::NeedsReview)?;
        Ok(Some(Action::GoTo(item, slides)))
    }

    /// The command that shows `slides` of `item`; none if the screen is already there, so a
    /// resume or a loop never drags a section of several slides back to its first one.
    fn show_section(&self, item_id: ItemId, slides: Range<usize>) -> Option<Command> {
        let view = self.engine.view();
        let showing = view
            .live
            .filter(|c| c.item_id.as_ref() == Some(&item_id))
            .map(|c| c.slide_index)
            .filter(|i| slides.contains(&(*i as usize)));
        if showing.is_some() && !view.clear && !view.logo {
            return None;
        }
        Some(Command::GoTo {
            item_id,
            slide_index: showing.unwrap_or(slides.start as u32),
            target: Target::Live,
        })
    }

    fn apply_playback(&self, follower: &mut Follower) {
        if follower.state != FollowState::Following || follower.source.is_none() || follower.marking
        {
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
        let mut plan = self.plan(follower, playback);
        let waits = self.comes_in_later(follower, playback, index);
        if waits && matches!(plan, Ok(Some(Action::GoTo(..)))) {
            plan = Ok(None);
        }
        follower.applied = Some(key);
        self.carry_out(follower, plan);
    }

    /// Puts on screen what [`Self::plan`] asked for; true when the screen was told to change.
    fn carry_out(
        &self,
        follower: &mut Follower,
        plan: Result<Option<Action>, FollowProblem>,
    ) -> bool {
        let command = match plan {
            Ok(Some(Action::GoTo(item_id, slides))) => {
                follower.showing = Some((item_id.clone(), slides.clone()));
                self.show_section(item_id, slides)
            }
            Ok(Some(Action::Clear)) => {
                follower.showing = None;
                Some(Command::Clear { on: true })
            }
            // Holding the slide: it is still the part whose pages may be turned.
            Ok(None) => None,
            Err(_) => {
                follower.showing = None;
                None
            }
        };
        command.is_some_and(|c| self.send(c))
    }

    /// Straight to the engine: the follower's own moves must not hold it.
    fn send(&self, command: Command) -> bool {
        let session = SessionId::new("follow");
        match self.engine.dispatch(&session, None, command.into()).result {
            Ok(_) => {
                self.note_usage();
                self.persist();
                true
            }
            Err(e) => {
                log::warn!("follow: {e}");
                false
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
                section("v1", SectionKind::Verse, "Verso 1", "verso\n---\nverso dos"),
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
            capo_section: None,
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
            next_index: None,
            lead_ms: None,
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

    /// `playing` with an intro put before the verse.
    fn with_intro(index: Option<u32>) -> PlaybackState {
        let mut s = playing(index);
        let mut intro = s.sections[0].clone();
        intro.section_id = "I".into();
        intro.name = "intro".into();
        intro.kind = "intro".into();
        s.sections.insert(0, intro);
        s
    }

    fn with_intro_as(app: &AppService, to: SectionLink) {
        let mut link = link("s1");
        link.sections.insert("I".into(), to);
        run(app, Command::SaveSongLink { link });
        run(
            app,
            Command::SetFollow {
                state: FollowState::Following,
            },
        );
    }

    #[test]
    fn the_title_holds_the_intro() {
        let app = app(&store());
        app.playback(&source(), with_intro(Some(0)));
        follow(&app, "s1");
        assert_eq!(live(&app).as_deref(), Some("Santo"));
        app.playback(&source(), with_intro(Some(1)));
        assert_eq!(live(&app).as_deref(), Some("verso"));
    }

    #[test]
    fn a_song_that_opens_singing_goes_to_the_words() {
        let app = app(&store());
        app.playback(&source(), stopped());
        follow(&app, "s1");
        app.playback(&source(), playing(Some(0)));
        assert_eq!(live(&app).as_deref(), Some("verso"));
    }

    #[test]
    fn starting_in_the_middle_shows_no_title() {
        let app = app(&store());
        app.playback(&source(), with_intro(Some(2)));
        follow(&app, "s1");
        assert_eq!(live(&app).as_deref(), Some("coro"));
    }

    /// The verse, then a part of `kind` that has no words.
    fn verse_then(kind: &str) -> PlaybackState {
        let mut state = playing(Some(0));
        let mut part = state.sections[0].clone();
        part.section_id = "S".into();
        part.name = kind.into();
        part.kind = kind.into();
        state.sections.push(part);
        state
    }

    /// What following does on reaching that last part, linked as the suggestion left it.
    fn reaching_the_end_of(kind: &str, chosen: Option<SectionLink>) -> bool {
        let app = app(&store());
        let mut state = verse_then(kind);
        app.playback(&source(), state.clone());
        follow(&app, "s1");
        if let Some(to) = chosen {
            let mut link = link("s1");
            link.sections.insert("S".into(), to);
            run(&app, Command::SaveSongLink { link });
        }
        state.section_index = Some(2);
        app.playback(&source(), state);
        app.engine().view().clear
    }

    #[test]
    fn a_later_part_without_words_is_blank() {
        assert!(reaching_the_end_of("instrumental", None));
        assert!(reaching_the_end_of("outro", None));
    }

    #[test]
    fn a_later_part_held_by_hand_keeps_the_words() {
        assert!(!reaching_the_end_of("outro", Some(SectionLink::Hold)));
    }

    #[test]
    fn an_intro_cleared_by_hand_stays_blank() {
        let app = app(&store());
        app.playback(&source(), with_intro(Some(0)));
        with_intro_as(&app, SectionLink::Clear);
        assert!(app.engine().view().clear);
    }

    #[test]
    fn an_intro_with_words_shows_them() {
        let app = app(&store());
        app.playback(&source(), with_intro(Some(0)));
        with_intro_as(
            &app,
            SectionLink::Section {
                id: SectionId::new("c"),
            },
        );
        assert_eq!(live(&app).as_deref(), Some("coro"));
    }

    #[test]
    fn next_during_the_intro_goes_to_the_words_and_holds() {
        let app = app(&store());
        app.playback(&source(), with_intro(Some(0)));
        follow(&app, "s1");
        next(&app);
        assert_eq!(live(&app).as_deref(), Some("verso"));
        assert_eq!(status(&app).state, FollowState::Held);
    }

    #[test]
    fn follows_section_changes_once_linked() {
        let app = app(&store());
        app.playback(&source(), playing(Some(0)));
        assert_eq!(
            live(&app),
            None,
            "linking projects nothing until told to follow"
        );
        follow(&app, "s1");
        assert_eq!(live(&app).as_deref(), Some("verso"));
        app.playback(&source(), playing(Some(1)));
        assert_eq!(live(&app).as_deref(), Some("coro"));
        assert_eq!(status(&app).problem, None);
    }

    #[test]
    fn taking_off_black_goes_back_to_following_by_itself() {
        let app = app(&store());
        app.playback(&source(), playing(Some(0)));
        follow(&app, "s1");
        run(&app, Command::Blackout { on: true });
        run(&app, Command::Clear { on: true });
        app.playback(&source(), playing(Some(1)));
        run(&app, Command::Blackout { on: false });
        // Still covered: the words are hidden.
        assert_eq!(status(&app).state, FollowState::Held);
        run(&app, Command::Clear { on: false });
        assert_eq!(status(&app).state, FollowState::Following);
        assert_eq!(live(&app).as_deref(), Some("coro"));
    }

    #[test]
    fn choosing_a_slide_while_black_keeps_the_screen_in_the_operators_hands() {
        let app = app(&store());
        app.playback(&source(), playing(Some(0)));
        follow(&app, "s1");
        run(&app, Command::Blackout { on: true });
        run(
            &app,
            Command::Next {
                expected_version: None,
                epoch: None,
            },
        );
        run(&app, Command::Blackout { on: false });
        assert_eq!(status(&app).state, FollowState::Held);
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

    fn listed(id: &str, title: &str, parts: &[(&str, &str)]) -> CatalogSong {
        CatalogSong {
            song_id: id.into(),
            title: title.into(),
            capo_song_id: None,
            sections: parts
                .iter()
                .map(|(name, kind)| CatalogSection {
                    section_id: (*name).into(),
                    name: (*name).into(),
                    kind: (*kind).into(),
                    capo_section: None,
                })
                .collect(),
        }
    }

    fn review(app: &AppService) -> (u32, Vec<CatalogReview>) {
        match app.query(&op(), &QueryRequest::GetFollowCatalog) {
            Ok(QueryResponse::FollowCatalog { total, songs }) => (total, songs),
            other => panic!("unexpected {other:?}"),
        }
    }

    #[test]
    fn the_catalog_names_the_parts_that_would_not_follow() {
        let app = app(&store());
        let mut santo = listed(
            "A",
            "Santo",
            &[
                ("Verso 1", "verse"),
                ("Intro", "intro"),
                ("Puente", "bridge"),
            ],
        );
        let mut again = santo.sections[2].clone();
        again.section_id = "Puente 2".into();
        santo.sections.push(again);
        app.catalog(
            &source(),
            vec![
                santo,
                listed("B", "Santo", &[("Verso 1", "verse"), ("Coro", "chorus")]),
                listed("C", "Desconocida", &[("Verso 1", "verse")]),
            ],
        );
        let (total, songs) = review(&app);
        assert_eq!(total, 3);
        assert_eq!(
            songs,
            [
                CatalogReview {
                    tracks_song_id: "C".into(),
                    title: "Desconocida".into(),
                    song_id: None,
                    parts: vec![],
                },
                CatalogReview {
                    tracks_song_id: "A".into(),
                    title: "Santo".into(),
                    song_id: Some(SongId::new("s1")),
                    parts: vec!["Puente".into()],
                },
            ]
        );
    }

    #[test]
    fn a_part_the_operator_settled_is_not_named_and_a_new_catalog_replaces_the_old() {
        let app = app(&store());
        let song = listed("T", "Santo", &[("V", "verse"), ("B", "bridge")]);
        app.catalog(&source(), vec![song.clone()]);
        assert_eq!(review(&app).1[0].parts, ["B"]);

        let mut chosen = link("s1");
        chosen.sections.remove("C");
        chosen.sections.insert("B".into(), SectionLink::Hold);
        run(&app, Command::SaveSongLink { link: chosen });
        assert_eq!(review(&app), (1, vec![]));

        app.catalog(&source(), vec![]);
        assert_eq!(review(&app), (0, vec![]));
    }

    #[test]
    fn only_a_source_sends_a_catalog() {
        let app = app(&store());
        app.catalog(&op(), vec![listed("A", "Santo", &[])]);
        assert_eq!(review(&app), (0, vec![]));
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
        other.title = "Otra".into();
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

    fn next(app: &AppService) {
        run(
            app,
            Command::Next {
                expected_version: None,
                epoch: None,
            },
        );
    }

    fn resume(app: &AppService) {
        run(
            app,
            Command::SetFollow {
                state: FollowState::Following,
            },
        );
    }

    #[test]
    fn resuming_inside_the_section_being_sung_keeps_the_slide() {
        let app = app(&store());
        app.playback(&source(), playing(Some(0)));
        follow(&app, "s1");
        next(&app);
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        resume(&app);
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        run(&app, Command::Clear { on: true });
        resume(&app);
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        assert!(!app.engine().view().clear, "resume shows the lyrics again");
    }

    #[test]
    fn resuming_after_the_player_left_moves_nothing() {
        let app = app(&store());
        app.playback(&source(), playing(Some(0)));
        follow(&app, "s1");
        app.playback(&source(), playing(Some(1)));
        next(&app);
        run(
            &app,
            Command::Prev {
                expected_version: None,
                epoch: None,
            },
        );
        run(
            &app,
            Command::Prev {
                expected_version: None,
                epoch: None,
            },
        );
        let shown = live(&app);
        app.playback_disconnected(&source().session);
        resume(&app);
        assert_eq!(live(&app), shown);
    }

    #[test]
    fn a_hold_survives_a_restart() {
        let repos = store();
        let first = app(&repos);
        first.playback(&source(), playing(Some(0)));
        follow(&first, "s1");
        run(&first, Command::Blackout { on: true });
        assert_eq!(status(&app(&repos)).state, FollowState::Held);
    }

    #[test]
    fn edited_lyrics_ask_for_the_link_to_be_checked() {
        let repos = store();
        let app = app(&repos);
        app.playback(&source(), playing(Some(0)));
        follow(&app, "s1");
        let mut edited = song("s1");
        edited.sections[1].lyrics = "otra letra".into();
        SongRepo::save(&*repos, &edited).unwrap();
        app.library_changed(LibraryScope::Songs);
        app.playback(&source(), playing(Some(1)));
        assert_eq!(live(&app).as_deref(), Some("otra letra"));
        assert_eq!(status(&app).problem, Some(FollowProblem::NeedsReview));
        run(&app, Command::SaveSongLink { link: link("s1") });
        assert_eq!(status(&app).problem, None);
    }

    #[test]
    fn a_second_player_is_ignored_while_the_first_is_connected() {
        let app = app(&store());
        app.playback(&source(), playing(Some(0)));
        follow(&app, "s1");
        let other = ClientCtx::new(SessionId::new("dev-other"), Role::Source);
        app.playback(&other, playing(Some(1)));
        assert_eq!(live(&app).as_deref(), Some("verso"));
        app.playback_disconnected(&source().session);
        app.playback(&other, playing(Some(1)));
        assert_eq!(live(&app).as_deref(), Some("coro"));
    }

    #[test]
    fn a_reprise_follows_the_entry_ahead_of_the_live_one() {
        let repos = store();
        SongRepo::save(&*repos, &song("s2")).unwrap();
        let mut list = PlaylistRepo::get(&*repos, &PlaylistId::new("p1"))
            .unwrap()
            .unwrap();
        let entry = |id: &str, song: &str| {
            let mut item = list.items[0].clone();
            item.id = ItemId::new(id);
            item.content = ItemContent::Song {
                song_id: song.into(),
                arrangement_id: None,
                transpose: 0,
            };
            item
        };
        let extra = [entry("i2", "s2"), entry("i3", "s1")];
        list.items.extend(extra);
        PlaylistRepo::save(&*repos, &list).unwrap();
        let app = app(&repos);
        run(
            &app,
            Command::GoTo {
                item_id: ItemId::new("i2"),
                slide_index: 0,
                target: Target::Live,
            },
        );
        app.playback(&source(), playing(Some(1)));
        follow(&app, "s1");
        let item = app.engine().view().live.and_then(|c| c.item_id);
        assert_eq!(item, Some(ItemId::new("i3")));
    }

    #[test]
    fn a_takeover_waits_for_a_move_the_follower_is_making() {
        let app = Arc::new(app(&store()));
        let busy = app.follower();
        let other = app.clone();
        let operator = std::thread::spawn(move || run(&other, Command::Blackout { on: true }));
        std::thread::sleep(std::time::Duration::from_millis(150));
        assert!(!app.engine().view().blackout);
        drop(busy);
        operator.join().unwrap();
        assert!(app.engine().view().blackout);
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

    #[test]
    fn a_song_with_the_same_title_is_linked_by_itself() {
        let app = app(&store());
        app.playback(&source(), playing(Some(1)));
        let linked = status(&app).link.expect("linked");
        assert_eq!(linked.song_id, SongId::new("s1"));
        assert_eq!(linked.sections.len(), 2);
        run(
            &app,
            Command::SetFollow {
                state: FollowState::Following,
            },
        );
        assert_eq!(live(&app).as_deref(), Some("coro"));
    }

    #[test]
    fn nothing_is_linked_without_a_matching_section() {
        let app = app(&store());
        let mut state = playing(Some(0));
        for section in &mut state.sections {
            section.kind = "intro".into();
            section.name = "Intro".into();
        }
        app.playback(&source(), state);
        assert_eq!(status(&app).link, None);
    }

    /// The same player, now saying that its first part is Capo's "Coro".
    fn naming_coro() -> PlaybackState {
        let mut state = playing(Some(0));
        state.sections[0].capo_section = Some("coro".into());
        state
    }

    fn to(id: &str) -> SectionLink {
        SectionLink::Section {
            id: SectionId::new(id),
        }
    }

    fn start_following(app: &AppService) {
        run(
            app,
            Command::SetFollow {
                state: FollowState::Following,
            },
        );
    }

    #[test]
    fn the_players_capo_part_wins_over_an_automatic_link() {
        let app = app(&store());
        app.playback(&source(), playing(Some(0))); // linked automatically: V -> Verso 1
        app.playback(&source(), naming_coro());
        start_following(&app);
        assert_eq!(live(&app).as_deref(), Some("coro"));
        assert_eq!(status(&app).link.unwrap().sections["V"], to("c"));
        assert_eq!(status(&app).problem, None);
    }

    #[test]
    fn a_hold_or_clear_chosen_by_hand_sticks_on_a_capo_part() {
        for choice in [SectionLink::Hold, SectionLink::Clear, to("v1")] {
            let store = store();
            let app = app(&store);
            app.playback(&source(), naming_coro());
            let mut links = link("s1");
            links.sections.insert("V".into(), choice.clone());
            run(
                &app,
                Command::SaveSongLink {
                    link: links.clone(),
                },
            );
            // Saving the screen again as it is does not make the choice any less the operator's.
            run(&app, Command::SaveSongLink { link: links });
            assert_eq!(status(&app).link.unwrap().sections["V"], choice);
            let again = self::app(&store);
            again.playback(&source(), naming_coro());
            assert_eq!(status(&again).link.unwrap().sections["V"], choice);
        }
    }

    #[test]
    fn saving_what_was_offered_leaves_it_to_the_capo_names() {
        let app = app(&store());
        app.playback(&source(), playing(Some(0)));
        let offered = status(&app).link.unwrap();
        run(&app, Command::SaveSongLink { link: offered });
        app.playback(&source(), naming_coro());
        assert_eq!(status(&app).link.unwrap().sections["V"], to("c"));
    }

    /// Capo starts sending parts: every section of the song gets a new id.
    fn split_by_capo(app: &AppService, store: &Arc<MemoryStore>, verse: &str) {
        let mut parts = song("s1");
        parts.sections[0].id = SectionId::new("p:Verso 1");
        parts.sections[0].lyrics = verse.into();
        parts.sections[1].id = SectionId::new("p:Coro");
        SongRepo::save(&**store, &parts).unwrap();
        app.library_changed(LibraryScope::Songs);
    }

    #[test]
    fn a_link_to_ids_that_are_gone_finds_the_same_parts_again() {
        let store = store();
        let app = app(&store);
        app.playback(&source(), playing(Some(0)));
        // The player's verse shows the chorus: only the words can find that again.
        let mut links = link("s1");
        links.sections.insert("C".into(), to("v1"));
        links.sections.insert("V".into(), to("c"));
        run(&app, Command::SaveSongLink { link: links });
        split_by_capo(&app, &store, "Verso,\n---\nverso DOS");
        start_following(&app);
        assert_eq!(live(&app).as_deref(), Some("coro"));
        assert_eq!(status(&app).problem, None);
        let found = status(&app).link.unwrap().sections;
        assert_eq!(
            (&found["V"], &found["C"]),
            (&to("p:Coro"), &to("p:Verso 1"))
        );
    }

    #[test]
    fn a_part_that_is_gone_is_linked_again_on_its_own_and_asks_for_review() {
        let store = store();
        let app = app(&store);
        app.playback(&source(), playing(Some(0)));
        run(&app, Command::SaveSongLink { link: link("s1") });
        split_by_capo(&app, &store, "otra letra");
        start_following(&app);
        assert_eq!(live(&app).as_deref(), Some("otra letra"));
        assert_eq!(status(&app).problem, Some(FollowProblem::NeedsReview));
        let offered = status(&app).link.unwrap();
        run(&app, Command::SaveSongLink { link: offered });
        assert_eq!(status(&app).problem, None);
    }

    #[test]
    fn a_part_chosen_by_hand_stays_on_its_section_when_the_words_change() {
        let store = store();
        let app = app(&store);
        app.playback(&source(), playing(Some(0)));
        let mut chosen = link("s1");
        chosen.sections.insert("V".into(), to("c"));
        run(&app, Command::SaveSongLink { link: chosen });
        let mut edited = song("s1");
        edited.sections[1].lyrics = "coro nuevo".into();
        SongRepo::save(&*store, &edited).unwrap();
        app.library_changed(LibraryScope::Songs);
        start_following(&app);
        assert_eq!(live(&app).as_deref(), Some("coro nuevo"));
        assert_eq!(status(&app).problem, Some(FollowProblem::NeedsReview));
    }

    #[test]
    fn a_part_found_by_name_needs_no_review_when_its_words_change() {
        let store = store();
        let app = app(&store);
        let mut state = playing(Some(0));
        state.sections[0].capo_section = Some("Verso 1".into());
        app.playback(&source(), state);
        run(&app, Command::SaveSongLink { link: link("s1") });
        let mut edited = song("s1");
        edited.sections[0].lyrics = "otra letra".into();
        SongRepo::save(&*store, &edited).unwrap();
        app.library_changed(LibraryScope::Songs);
        run(
            &app,
            Command::SetFollow {
                state: FollowState::Following,
            },
        );
        assert_eq!(live(&app).as_deref(), Some("otra letra"));
        assert_eq!(status(&app).problem, None);
    }

    #[test]
    fn a_capo_name_the_song_lacks_leaves_the_saved_link() {
        let app = app(&store());
        let mut state = playing(Some(0));
        state.sections[0].capo_section = Some("Puente".into());
        app.playback(&source(), state);
        follow(&app, "s1");
        assert_eq!(live(&app).as_deref(), Some("verso"));
    }

    #[test]
    fn paging_inside_the_playing_part_keeps_following() {
        let app = app(&store());
        app.playback(&source(), playing(Some(0)));
        follow(&app, "s1");
        next(&app);
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        assert_eq!(status(&app).state, FollowState::Following);
        run(
            &app,
            Command::Prev {
                expected_version: None,
                epoch: None,
            },
        );
        assert_eq!(live(&app).as_deref(), Some("verso"));
        assert_eq!(status(&app).state, FollowState::Following);
        next(&app);
        next(&app); // leaves the part
        assert_eq!(status(&app).state, FollowState::Held);
    }

    #[test]
    fn stepping_back_out_of_the_part_or_hiding_it_still_pauses() {
        let prev = Command::Prev {
            expected_version: None,
            epoch: None,
        };
        for cmd in [
            prev,
            Command::Blackout { on: true },
            Command::Clear { on: true },
            Command::Logo { on: true },
        ] {
            let app = app(&store());
            app.playback(&source(), playing(Some(1)));
            follow(&app, "s1");
            run(&app, cmd.clone());
            assert_eq!(status(&app).state, FollowState::Held, "{cmd:?}");
        }
    }

    // ---- a song starting ------------------------------------------------------------------

    fn stopped() -> PlaybackState {
        let mut s = playing(None);
        s.phase = PlaybackPhase::Stopped;
        s
    }

    /// Parked on the second page of the verse, by hand, with the player stopped.
    fn parked(app: &AppService) {
        app.playback(&source(), stopped());
        follow(app, "s1");
        app.playback(&source(), playing(Some(0)));
        app.playback(&source(), stopped());
        run(
            app,
            Command::GoTo {
                item_id: ItemId::new("i1"),
                slide_index: 2,
                target: Target::Live,
            },
        );
        assert_eq!(live(app).as_deref(), Some("verso dos"));
    }

    #[test]
    fn a_song_that_starts_goes_back_to_its_first_slide() {
        let app = app(&store());
        parked(&app);
        app.playback(&source(), playing(Some(0)));
        assert_eq!(live(&app).as_deref(), Some("verso"));
        assert_eq!(status(&app).state, FollowState::Following);
    }

    #[test]
    fn a_song_that_starts_on_a_part_that_holds_goes_to_its_first_slide_too() {
        let app = app(&store());
        parked(&app);
        let mut held = link("s1");
        held.sections.insert("V".into(), SectionLink::Hold);
        run(&app, Command::SaveSongLink { link: held });
        app.playback(&source(), playing(Some(0)));
        assert_eq!(live(&app).as_deref(), Some("Santo"));
    }

    #[test]
    fn a_resume_or_a_paused_following_is_not_a_start() {
        let app = app(&store());
        parked(&app);
        run(
            &app,
            Command::SetFollow {
                state: FollowState::Off,
            },
        );
        app.playback(&source(), playing(Some(0)));
        assert_eq!(live(&app).as_deref(), Some("verso dos"), "off");
        let mut paused = playing(Some(0));
        paused.phase = PlaybackPhase::Paused;
        app.playback(&source(), paused);
        run(
            &app,
            Command::SetFollow {
                state: FollowState::Following,
            },
        );
        app.playback(&source(), playing(Some(0)));
        assert_eq!(live(&app).as_deref(), Some("verso dos"), "resumed");
    }

    /// A service with a second song, which the tracks know nothing about.
    fn two_songs() -> Arc<MemoryStore> {
        let store = store();
        SongRepo::save(&*store, &song("s2")).unwrap();
        let id = PlaylistId::new("p1");
        let mut playlist = PlaylistRepo::get(&*store, &id).unwrap().unwrap();
        let mut other = playlist.items[0].clone();
        other.id = ItemId::new("i2");
        other.content = ItemContent::Song {
            song_id: "s2".into(),
            arrangement_id: None,
            transpose: 0,
        };
        playlist.items.push(other);
        PlaylistRepo::save(&*store, &playlist).unwrap();
        store
    }

    /// Following "T", with the next song of the tracks, "T2", already linked.
    fn with_a_next_song(app: &AppService) {
        app.playback(&source(), playing(Some(0)));
        follow(app, "s1");
        let mut second = link("s1");
        second.tracks_song_id = "T2".into();
        run(app, Command::SaveSongLink { link: second });
    }

    fn by_hand(app: &AppService) {
        run(
            app,
            Command::GoTo {
                item_id: ItemId::new("i2"),
                slide_index: 1,
                target: Target::Live,
            },
        );
    }

    fn start_next_song(app: &AppService) {
        let mut state = playing(Some(0));
        state.song_id = "T2".into();
        app.playback(&source(), state);
    }

    #[test]
    fn the_next_song_takes_over_from_one_driven_by_hand() {
        let app = app(&two_songs());
        with_a_next_song(&app);
        by_hand(&app);
        assert_eq!(status(&app).state, FollowState::Held);
        start_next_song(&app);
        assert_eq!(status(&app).state, FollowState::Following);
        assert_eq!(live(&app).as_deref(), Some("verso"));
    }

    #[test]
    fn a_pause_stays_paused() {
        let store = two_songs();
        let first = app(&store);
        with_a_next_song(&first);
        run(
            &first,
            Command::SetFollow {
                state: FollowState::Held,
            },
        );
        first.flush_session();
        let again = app(&store);
        again.restore();
        start_next_song(&again);
        assert_eq!(status(&again).state, FollowState::Held);
    }

    #[test]
    fn a_song_not_yet_in_the_service_ends_the_hold_too() {
        let app = app(&two_songs());
        with_a_next_song(&app);
        by_hand(&app);
        let mut state = playing(Some(0));
        state.song_id = "T3".into();
        state.title = "nueva".into();
        app.playback(&source(), state);
        assert_eq!(status(&app).state, FollowState::Following);
    }

    #[test]
    fn a_step_that_moves_nothing_does_not_hold() {
        let app = app(&store());
        app.playback(&source(), playing(Some(1)));
        follow(&app, "s1");
        assert_eq!(live(&app).as_deref(), Some("coro"));
        next(&app); // already on the last slide
        assert_eq!(status(&app).state, FollowState::Following);
    }

    #[test]
    fn a_rehearsal_does_not_count_a_tap_on_the_title() {
        let app = app(&store());
        let mut state = with_intro(Some(0));
        state.bpm = 60.0;
        state.beat = 15.0;
        app.playback(&source(), stopped());
        follow(&app, "s1");
        marking(&app, true);
        app.playback(&source(), state);
        next(&app); // as the singing starts
        assert_eq!(live(&app).as_deref(), Some("verso"));
    }

    #[test]
    fn an_intro_of_chords_only_shows_the_title() {
        let store = store();
        let mut chords = song("s1");
        chords.sections.push(section(
            "i",
            SectionKind::Intro,
            "Intro",
            "[G] [D]\n---\n[Em]",
        ));
        SongRepo::save(&*store, &chords).unwrap();
        let app = app(&store);
        app.playback(&source(), with_intro(Some(0)));
        with_intro_as(
            &app,
            SectionLink::Section {
                id: SectionId::new("i"),
            },
        );
        assert_eq!(live(&app).as_deref(), Some("Santo"));
    }

    #[test]
    fn a_song_that_opens_singing_never_shows_its_title() {
        let app = app(&store());
        app.playback(&source(), stopped());
        follow(&app, "s1");
        let before = app.engine().view().version;
        app.playback(&source(), playing(Some(0)));
        assert_eq!(live(&app).as_deref(), Some("verso"));
        assert_eq!(app.engine().view().version, before + 1, "one change only");
    }

    #[test]
    fn black_stays_up() {
        let app = app(&two_songs());
        with_a_next_song(&app);
        run(&app, Command::Blackout { on: true });
        by_hand(&app);
        start_next_song(&app);
        assert_eq!(status(&app).state, FollowState::Held);
    }

    #[test]
    fn the_bible_stays_up() {
        let store = two_songs();
        store.install_version(
            BibleVersion {
                code: VersionCode("T".into()),
                name: "T".into(),
                language: "es".into(),
                license: "PD".into(),
                copyright_text: "PD".into(),
                is_public_domain: true,
                versification: "kjv".into(),
                sort_order: 0,
                is_enabled: true,
                is_default: true,
                is_secondary: false,
            },
            vec![Verse {
                reference: BibleRef::verse("John", 3, 16),
                text: "porque".into(),
                marks: vec![],
            }],
        );
        let app = app(&store);
        with_a_next_song(&app);
        run(
            &app,
            Command::ShowBible {
                passage: Passage::parse_osis("John.3.16").unwrap(),
                versions: vec![VersionCode("T".into())],
                layout: ParallelLayout::Columns,
                target: Target::Live,
            },
        );
        start_next_song(&app);
        assert_eq!(status(&app).state, FollowState::Held);
        assert_eq!(app.engine().view().live.unwrap().item_id, None);
    }

    // ---- lead time ------------------------------------------------------------------------

    /// 16 beats at 60 bpm: the second part starts at 16 s, so with 1.5 s of lead it is due at
    /// 14.5 s.
    fn looping_or_next(next: Option<u32>) -> PlaybackState {
        let mut s = playing(Some(0));
        s.bpm = 60.0;
        s.next_index = next;
        s
    }

    /// Following the first part, with the second one due at 14.5 s. The service has the song a
    /// second time, so there is another item to pick.
    fn leading() -> AppService {
        let store = store();
        let id = PlaylistId::new("p1");
        let mut playlist = PlaylistRepo::get(&*store, &id).unwrap().unwrap();
        let mut again = playlist.items[0].clone();
        again.id = ItemId::new("i2");
        playlist.items.push(again);
        PlaylistRepo::save(&*store, &playlist).unwrap();
        let app = app(&store);
        run(&app, Command::SetFollowLead { ms: 1500 });
        app.playback_at(&source(), looping_or_next(Some(1)), 0);
        follow(&app, "s1");
        app
    }

    fn cleared(app: &AppService) -> bool {
        app.engine().view().clear
    }

    fn set_state(app: &AppService, state: FollowState) {
        run(app, Command::SetFollow { state });
    }

    #[test]
    fn the_next_part_shows_before_it_starts() {
        let app = leading();
        app.follow_tick(14_400);
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        app.follow_tick(14_500);
        assert_eq!(live(&app).as_deref(), Some("coro"));
        assert_eq!(status(&app).state, FollowState::Following);
    }

    #[test]
    fn nothing_is_guessed() {
        // No word of what comes next, a loop, past the last part, and tempos that time nothing.
        let mut states = vec![
            looping_or_next(None),
            looping_or_next(Some(0)),
            looping_or_next(Some(2)),
        ];
        for bpm in [0.0, -60.0] {
            let mut s = looping_or_next(Some(1));
            s.bpm = bpm;
            states.push(s);
        }
        for state in states {
            let app = app(&store());
            app.playback_at(&source(), state.clone(), 0);
            follow(&app, "s1");
            app.follow_tick(60_000);
            // Without a tempo there is no time to share out between the pages.
            let page = if state.bpm > 0.0 {
                "verso dos"
            } else {
                "verso"
            };
            assert_eq!(live(&app).as_deref(), Some(page), "{state:?}");
        }
    }

    #[test]
    fn a_pending_change_is_dropped_when_the_operator_or_the_player_stops() {
        let held = |app: &AppService| set_state(app, FollowState::Held);
        let off = |app: &AppService| set_state(app, FollowState::Off);
        let black = |app: &AppService| run(app, Command::Blackout { on: true });
        let picked = |app: &AppService| {
            run(
                app,
                Command::ShowItem {
                    item_id: ItemId::new("i2"),
                    target: Target::Live,
                },
            )
        };
        let paused = |app: &AppService| {
            let mut state = looping_or_next(Some(1));
            state.phase = PlaybackPhase::Paused;
            app.playback_at(&source(), state, 5_000);
        };
        let gone = |app: &AppService| app.playback_disconnected(&source().session);
        type Stop<'a> = (&'a str, &'a dyn Fn(&AppService));
        let stops: [Stop; 6] = [
            ("held", &held),
            ("black", &black),
            ("picked", &picked),
            ("off", &off),
            ("paused", &paused),
            ("gone", &gone),
        ];
        for (name, stop) in stops {
            let app = leading();
            stop(&app);
            let before = live(&app);
            app.follow_tick(60_000);
            assert_eq!(live(&app), before, "{name}");
        }
        // Resuming does not bring back what was pending when the operator took over.
        let app = leading();
        black(&app);
        run(&app, Command::Blackout { on: false });
        set_state(&app, FollowState::Following);
        app.follow_tick(60_000);
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
    }

    #[test]
    fn the_part_that_was_led_is_kept_when_it_starts() {
        let app = leading();
        app.follow_tick(14_500);
        // A late message of the old part, same plans: nothing goes back.
        let mut late = looping_or_next(Some(1));
        late.beat = 15.0;
        app.playback_at(&source(), late, 15_000);
        app.follow_tick(15_100);
        assert_eq!(live(&app).as_deref(), Some("coro"));
        let mut started = playing(Some(1));
        started.bpm = 60.0;
        started.beat = 16.0;
        app.playback_at(&source(), started, 16_000);
        assert_eq!(live(&app).as_deref(), Some("coro"));
        assert_eq!(status(&app).state, FollowState::Following);
    }

    #[test]
    fn a_change_of_plans_after_leading_goes_back() {
        let app = leading();
        app.follow_tick(15_000);
        app.playback_at(&source(), looping_or_next(Some(0)), 15_100);
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
    }

    #[test]
    fn going_back_returns_to_the_page_that_was_up() {
        let app = leading();
        next(&app); // the second page of the verse
        app.follow_tick(15_000);
        assert_eq!(live(&app).as_deref(), Some("coro"));
        let mut looped = looping_or_next(Some(0));
        looped.beat = 15.1;
        app.playback_at(&source(), looped, 15_100);
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        next(&app); // past the last page of the playing part
        assert_eq!(status(&app).state, FollowState::Held);
    }

    #[test]
    fn going_back_to_a_part_that_holds_restores_what_it_held() {
        let app = leading();
        let mut links = link("s1");
        links.sections.insert("V".into(), SectionLink::Hold);
        run(&app, Command::SaveSongLink { link: links });
        let before = live(&app);
        app.follow_tick(15_000);
        assert_eq!(live(&app).as_deref(), Some("coro"));
        app.playback_at(&source(), looping_or_next(None), 15_100);
        assert_eq!(live(&app), before);
    }

    #[test]
    fn a_part_that_clears_the_screen_is_led_and_taken_back() {
        let app = leading();
        let mut links = link("s1");
        links.sections.insert("C".into(), SectionLink::Clear);
        run(&app, Command::SaveSongLink { link: links });
        app.follow_tick(15_000);
        assert!(cleared(&app));
        app.playback_at(&source(), looping_or_next(Some(0)), 15_100);
        assert!(!cleared(&app));
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
    }

    #[test]
    fn rewinding_inside_the_part_takes_the_lead_back_and_times_it_again() {
        let app = leading();
        app.follow_tick(15_000);
        app.playback_at(&source(), looping_or_next(Some(1)), 15_100); // back to beat 0
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        app.follow_tick(29_500);
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        app.follow_tick(29_600);
        assert_eq!(live(&app).as_deref(), Some("coro"));
    }

    #[test]
    fn a_next_part_with_nothing_linked_leaves_the_screen_and_the_paging() {
        let app = leading();
        let mut links = link("s1");
        links.sections.remove("C");
        run(&app, Command::SaveSongLink { link: links });
        app.follow_tick(15_000);
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        run(
            &app,
            Command::Prev {
                expected_version: None,
                epoch: None,
            },
        );
        assert_eq!(status(&app).state, FollowState::Following);
    }

    #[test]
    fn the_lead_time_is_a_setting() {
        let store = store();
        let app = app(&store);
        app.playback_at(&source(), looping_or_next(Some(1)), 0);
        follow(&app, "s1");
        assert_eq!(status(&app).lead_ms, 500);
        run(&app, Command::SetFollowLead { ms: 90_000 });
        assert_eq!(status(&app).lead_ms, 3000);
        run(&app, Command::SetFollowLead { ms: 0 });
        app.follow_tick(60_000);
        assert_eq!(
            live(&app).as_deref(),
            Some("verso dos"),
            "off drops the pending one"
        );
        app.playback_at(&source(), looping_or_next(Some(1)), 0);
        app.follow_tick(60_000);
        assert_eq!(live(&app).as_deref(), Some("verso dos"), "off");
        run(&app, Command::SetFollowLead { ms: 2000 });
        app.playback_at(&source(), looping_or_next(Some(1)), 0);
        app.follow_tick(14_000);
        assert_eq!(live(&app).as_deref(), Some("coro"));
        let again = self::app(&store);
        assert_eq!(status(&again).lead_ms, 2000, "kept after a restart");
    }

    #[test]
    fn a_songs_lead_is_used_even_when_the_setting_is_off() {
        let app = app(&store());
        run(&app, Command::SetFollowLead { ms: 0 });
        let mut state = looping_or_next(Some(1));
        state.lead_ms = Some(3000);
        app.playback_at(&source(), state, 0);
        follow(&app, "s1");
        run(&app, Command::SetFollowLead { ms: 0 }); // does not cancel what the song asked for
        app.follow_tick(12_900);
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        app.follow_tick(13_000);
        assert_eq!(live(&app).as_deref(), Some("coro"));
        assert_eq!(status(&app).lead_ms, 0, "the setting is what it was");
    }

    // ---- turning the pages of a part, and rehearsed marks ----------------------------------

    /// Following the verse (two pages, 16 beats at 60 bpm) from `beat`, reported at 0 ms.
    fn verse_at(app: &AppService, beat: f64, pass: u32) {
        run(app, Command::SetFollowLead { ms: 1500 });
        let mut state = looping_or_next(None);
        state.beat = beat;
        state.pass = pass;
        app.playback_at(&source(), state, 0);
    }

    #[test]
    fn the_pages_of_a_part_share_its_time() {
        let app = app(&store());
        verse_at(&app, 0.0, 0);
        follow(&app, "s1");
        app.follow_tick(4_600);
        assert_eq!(live(&app).as_deref(), Some("verso"));
        app.follow_tick(4_700); // 5 of the 13 letters of 16 s, less the 1.5 s of lead
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        assert_eq!(status(&app).state, FollowState::Following);
        verse_at(&app, 0.0, 1);
        assert_eq!(live(&app).as_deref(), Some("verso"), "a loop starts over");
    }

    #[test]
    fn a_page_with_more_words_stays_longer() {
        let store = store();
        let mut long = song("s1");
        long.sections[0].lyrics = "uno dos tres cuatro cinco seis\n---\nsiete".into();
        SongRepo::save(&*store, &long).unwrap();
        let app = app(&store);
        verse_at(&app, 0.0, 0);
        follow(&app, "s1");
        // 25 letters, then 5: the second page is due at 5/6 of 16 s, less 1.5 s of lead.
        app.follow_tick(11_800);
        assert_eq!(
            live(&app).as_deref(),
            Some("uno dos tres cuatro cinco seis")
        );
        app.follow_tick(11_900);
        assert_eq!(live(&app).as_deref(), Some("siete"));
    }

    #[test]
    fn a_page_turned_by_hand_is_not_turned_again() {
        let app = app(&store());
        verse_at(&app, 0.0, 0);
        follow(&app, "s1");
        app.follow_tick(6_500);
        run(
            &app,
            Command::Prev {
                expected_version: None,
                epoch: None,
            },
        );
        verse_at(&app, 10.0, 0);
        app.follow_tick(60_000);
        assert_eq!(live(&app).as_deref(), Some("verso"));
        assert_eq!(status(&app).state, FollowState::Following);
    }

    /// The player at `beat` of the song, with the chorus (beats 16 to 32) after the verse.
    fn song_at(index: u32, beat: f64) -> PlaybackState {
        let mut state = playing(Some(index));
        state.sections[1].start_beat = 16.0;
        state.bpm = 60.0;
        state.beat = beat;
        state.next_index = (index == 0).then_some(1);
        state
    }

    fn marking(app: &AppService, on: bool) {
        run(app, Command::SetFollowMarking { on });
    }

    #[test]
    fn rehearsed_marks_are_repeated() {
        let repos = store();
        let first = app(&repos);
        first.playback(&source(), song_at(0, 0.0));
        follow(&first, "s1");
        marking(&first, true);
        assert!(status(&first).marking);
        first.follow_tick(i64::MAX);
        assert_eq!(
            live(&first).as_deref(),
            Some("verso"),
            "marking moves nothing by itself"
        );
        first.playback(&source(), song_at(0, 11.0));
        next(&first); // second page of the verse at beat 11
        assert_eq!(live(&first).as_deref(), Some("verso dos"));
        first.playback(&source(), song_at(0, 13.0));
        next(&first); // the chorus, three beats early
        assert_eq!(live(&first).as_deref(), Some("coro"));
        assert_eq!(status(&first).state, FollowState::Following);
        marking(&first, false);
        assert!(status(&first).marked);

        let again = app(&repos);
        again.playback_at(&source(), song_at(0, 0.0), 0);
        start_following(&again);
        again.follow_tick(10_800);
        assert_eq!(live(&again).as_deref(), Some("verso"));
        again.follow_tick(11_200);
        assert_eq!(live(&again).as_deref(), Some("verso dos"));
        again.follow_tick(12_800);
        assert_eq!(live(&again).as_deref(), Some("verso dos"));
        again.follow_tick(13_200);
        assert_eq!(live(&again).as_deref(), Some("coro"));

        run(
            &again,
            Command::ForgetFollowMarks {
                tracks_song_id: "T".into(),
            },
        );
        assert!(!status(&again).marked);
    }

    #[test]
    fn words_that_come_in_late_wait_for_their_beat() {
        let app = app(&store());
        app.playback(&source(), song_at(0, 0.0));
        follow(&app, "s1");
        marking(&app, true);
        app.playback(&source(), song_at(1, 20.0));
        assert_eq!(live(&app).as_deref(), Some("verso"));
        next(&app); // the chorus comes in four beats late
        assert_eq!(live(&app).as_deref(), Some("coro"));
        marking(&app, false);

        app.playback_at(&source(), song_at(0, 0.0), 0);
        app.follow_tick(15_000); // the lead would have shown the chorus here
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        app.playback_at(&source(), song_at(1, 16.0), 16_000);
        app.follow_tick(19_800);
        assert_eq!(live(&app).as_deref(), Some("verso dos"));
        app.follow_tick(20_200);
        assert_eq!(live(&app).as_deref(), Some("coro"));
    }
}
