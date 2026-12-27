//! ChordPro importer/exporter. Inline chords (`[G]Sublime [D]gracia`) are kept verbatim in the
//! section lyrics, which is the representation the stage display and transposition use.
//!
//! Supported directives: `title|t`, `subtitle|st`, `artist|composer|lyricist|author`, `copyright`,
//! `ccli`, `key`, `tempo`, `keywords|tag`, `meta`, `start_of_verse|sov`, `start_of_chorus|soc`,
//! `start_of_bridge|sob`, `start_of_<anything>`, `end_of_*|eov|eoc|eob`, `comment|c|ci|cb`
//! (a recognised heading names the next block), `chorus` (replays the last chorus) and
//! `new_song|ns` (several songs per file), and Capo's `repeat`, `start_of_extend|soex`, `start_of_volta|sovt` (by pass number) and
//! `start_of_box|sbox` (markers ignored). Unknown directives and `#` comments are ignored.

use crate::chords::{is_chord, prefers_flats, transpose_text};
use crate::common::{
    assemble, clean_input, non_empty, now_ms, parse_bpm, parse_label, parse_section_value, Meta,
    ParsedLabel, SectionBuilder, SectionValue, MAX_REPEAT,
};
use crate::{ImportError, SongImporter};
use hollyshow_core::text::fold;
use hollyshow_core::{SectionId, SectionKind, Song};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Default, Clone)]
pub struct ChordProImporter {
    /// Timestamp for `created_at`/`updated_at` (defaults to the current time).
    pub now_ms: Option<i64>,
}

struct Open {
    kind: SectionKind,
    number: Option<u32>,
    label: Option<String>,
    /// Lines with the volta pass they belong to (`None`: every pass).
    lines: Vec<(Option<u32>, String)>,
    /// An `inline` intro, outro or interlude: instrument notes, of which only chords are kept.
    chords_only: bool,
    /// Times the section is played.
    count: u32,
    /// Semitones applied to this section's chords.
    transpose: i32,
    /// Closed by `end_of_*` (blank lines stay inside) rather than by a blank line.
    explicit: bool,
    /// Folded name a `repeat` can refer to.
    name: Option<String>,
    /// Set for `start_of_extend`: the lines are appended to the named section.
    extend: Option<SectionValue>,
}

/// A section as written, kept so a `repeat` or an extend can replay it.
struct Block {
    id: SectionId,
    kind: SectionKind,
    label: String,
    /// Lines before the section's own transposition.
    lines: Vec<(Option<u32>, String)>,
    transpose: i32,
    /// Sections already made from this block, by their untransposed lyrics.
    played: Vec<(String, SectionId)>,
}

/// The lyrics of volta pass `pass`: the common lines plus that pass's own.
fn pass_lyrics(lines: &[(Option<u32>, String)], pass: u32) -> String {
    lines
        .iter()
        .filter(|(p, _)| p.is_none_or(|p| p == pass))
        .map(|(_, l)| l.as_str())
        .collect::<Vec<_>>()
        .join("\n")
}

fn last_pass(lines: &[(Option<u32>, String)]) -> u32 {
    lines.iter().filter_map(|(p, _)| *p).max().unwrap_or(0)
}

/// "1st time", "2a vez" or "2" select a pass; anything else ("D.C.", "8 bars", "1, 2") applies
/// to every pass.
fn volta_pass(label: &str) -> Option<u32> {
    let label = label.trim().to_lowercase();
    let digits = label.len() - label.trim_start_matches(|c: char| c.is_ascii_digit()).len();
    let (number, mut rest) = label.split_at(digits);
    for suffix in [
        "st", "nd", "rd", "th", "era", "da", "ra", "ta", "a", "\u{aa}", "\u{ba}", "\u{b0}",
    ] {
        if let Some(r) = rest.strip_prefix(suffix) {
            rest = r;
            break;
        }
    }
    if number.is_empty() || !matches!(rest.trim(), "" | "time" | "vez") {
        return None;
    }
    let n = number.parse().unwrap_or(MAX_REPEAT);
    (n > 0).then_some(n.min(MAX_REPEAT))
}

/// `Bass: [Gm][Bb] x2` becomes `[Gm] [Bb]`.
fn chords_of(line: &str) -> String {
    line.split('[')
        .skip(1)
        .filter_map(|part| part.split_once(']').map(|(chord, _)| chord))
        .filter(|chord| is_chord(chord))
        .map(|chord| format!("[{chord}]"))
        .collect::<Vec<_>>()
        .join(" ")
}

struct Named {
    /// Defined by a `start_of_*` block, which wins over a comment heading.
    explicit: bool,
    blocks: Vec<Block>,
}

/// What is played, in order. Names resolve once the whole song is read.
enum Step {
    Play(SectionId),
    Repeat(SectionValue),
    Extend {
        value: SectionValue,
        body: Vec<(Option<u32>, String)>,
    },
}

/// Longest play order one song may expand to.
const MAX_PLAYS: usize = 500;
/// Most lyric text all the extends of one song may add, in bytes.
const MAX_EXTENDED: usize = 256 * 1024;

fn instrumental(kind: SectionKind) -> bool {
    matches!(
        kind,
        SectionKind::Intro | SectionKind::Outro | SectionKind::Interlude
    )
}

/// The lines of pass `pass`, keeping only chords when `chords_only`.
fn source_of(lines: &[(Option<u32>, String)], pass: u32, chords_only: bool) -> String {
    let source = pass_lyrics(lines, pass);
    if !chords_only {
        return source;
    }
    source
        .lines()
        .map(chords_of)
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

/// Names a `repeat` or an extend refers to anywhere in the input.
fn referenced_names(input: &str) -> HashSet<String> {
    input
        .lines()
        .filter_map(|l| l.trim().strip_prefix('{')?.strip_suffix('}'))
        .filter_map(|inner| {
            let (name, value) = inner
                .split_once(':')
                .or_else(|| inner.split_once(char::is_whitespace))?;
            matches!(
                name.trim().to_ascii_lowercase().as_str(),
                "repeat" | "soex" | "start_of_extend"
            )
            .then(|| fold(&parse_section_value(value).name))
        })
        .collect()
}

#[derive(Default)]
struct Parser {
    /// Comment headings only start a new block when something refers to them.
    referenced: HashSet<String>,
    /// Volta pass of the lines being read.
    pass: Option<u32>,
    /// Name given by the last comment heading outside a block.
    comment: Option<String>,
    names: HashMap<String, Named>,
    steps: Vec<Step>,
    warnings: Vec<String>,
    meta: Meta,
    builder: SectionBuilder,
    open: Option<Open>,
    pending: Option<ParsedLabel>,
    last_chorus: Option<SectionId>,
    saw_content: bool,
}

impl Parser {
    fn close(&mut self) {
        self.pass = None;
        let Some(o) = self.open.take() else { return };
        if let Some(value) = o.extend {
            self.steps.push(Step::Extend {
                value,
                body: o.lines,
            });
            return;
        }
        // One section per distinct pass; without volta lines, one section played `count` times.
        let mut played: Vec<(String, SectionId)> = Vec::new();
        let mut label = o.label;
        let mut number = o.number;
        for pass in 1..=o.count.max(last_pass(&o.lines)) {
            let source = pass_lyrics(&o.lines, pass);
            if source.trim().is_empty() {
                continue;
            }
            let id = match played.iter().find(|(s, _)| *s == source) {
                Some((_, id)) => id.clone(),
                None => {
                    let lyrics = self.transposed(&source, o.transpose);
                    let id = self
                        .builder
                        .add(o.kind, number.take(), lyrics, None, label.clone());
                    // Later passes are the same section to the reader: same label.
                    label = self.builder.section(&id).map(|s| s.label.clone());
                    played.push((source, id.clone()));
                    id
                }
            };
            self.steps.push(Step::Play(id));
        }
        let Some((_, id)) = played.first().cloned() else {
            return;
        };
        if o.kind == SectionKind::Chorus {
            self.last_chorus = Some(id.clone());
        }
        let block = Block {
            id,
            kind: o.kind,
            label: label.unwrap_or_default(),
            lines: o.lines,
            transpose: o.transpose,
            played,
        };
        if let Some(name) = o.name {
            self.names.insert(
                name,
                Named {
                    explicit: true,
                    blocks: vec![block],
                },
            );
        } else if let Some(name) = self.comment.clone().filter(|_| !o.explicit) {
            let named = self.names.entry(name).or_insert(Named {
                explicit: false,
                blocks: vec![],
            });
            if !named.explicit {
                named.blocks.push(block);
            }
        }
    }

    fn transposed(&self, lyrics: &str, semitones: i32) -> String {
        if semitones == 0 {
            return lyrics.to_owned();
        }
        let flats = prefers_flats(self.meta.key.as_deref(), lyrics, semitones);
        transpose_text(lyrics, semitones, flats)
    }

    /// Turns the steps into the play sequence, adding the sections repeats and extends need.
    fn resolve_steps(&mut self) {
        let names = std::mem::take(&mut self.names);
        let mut variants: HashMap<(SectionId, i32, String), SectionId> = HashMap::new();
        let mut extended = 0;
        let mut truncated = false;
        'steps: for step in std::mem::take(&mut self.steps) {
            if self.builder.sequence.len() >= MAX_PLAYS {
                truncated = true;
                break;
            }
            match step {
                Step::Play(id) => self.builder.play(&id),
                Step::Repeat(value) => {
                    let Some(named) = names.get(&fold(&value.name)) else {
                        self.warn_unknown(&value.name);
                        continue;
                    };
                    let passes = named
                        .blocks
                        .iter()
                        .map(|b| last_pass(&b.lines))
                        .fold(value.count, u32::max);
                    for pass in 1..=passes {
                        for block in &named.blocks {
                            let chords_only = value.inline && instrumental(block.kind);
                            let source = source_of(&block.lines, pass, chords_only);
                            if source.trim().is_empty() {
                                continue;
                            }
                            if self.builder.sequence.len() >= MAX_PLAYS {
                                truncated = true;
                                break 'steps;
                            }
                            let original = (value.transpose == block.transpose)
                                .then(|| block.played.iter().find(|(s, _)| *s == source))
                                .flatten();
                            let id = match original {
                                Some((_, id)) => id.clone(),
                                None => {
                                    let key = (block.id.clone(), value.transpose, source);
                                    match variants.get(&key) {
                                        Some(id) => id.clone(),
                                        None => {
                                            let lyrics = self.transposed(&key.2, value.transpose);
                                            let label = Some(block.label.clone());
                                            let id = self
                                                .builder
                                                .add(block.kind, None, lyrics, None, label);
                                            variants.insert(key, id.clone());
                                            id
                                        }
                                    }
                                }
                            };
                            self.builder.play(&id);
                        }
                    }
                }
                Step::Extend { value, body } => {
                    let base = names.get(&fold(&value.name));
                    if base.is_none() {
                        self.warn_unknown(&value.name);
                    }
                    let blocks = base.map_or(&[][..], |n| n.blocks.as_slice());
                    let kind = blocks.first().map_or(SectionKind::Other, |b| b.kind);
                    let lines: Vec<(Option<u32>, String)> = blocks
                        .iter()
                        .map(|b| (None, pass_lyrics(&b.lines, 1)))
                        .chain(body)
                        .filter(|(_, l)| !l.trim().is_empty())
                        .collect();
                    let label = value
                        .label
                        .clone()
                        .or_else(|| blocks.first().map(|b| b.label.clone()))
                        .or_else(|| non_empty(&value.name));
                    let chords_only = value.inline && instrumental(kind);
                    let mut made: Vec<(String, SectionId)> = Vec::new();
                    for pass in 1..=value.count.max(last_pass(&lines)) {
                        let source = source_of(&lines, pass, chords_only);
                        if source.trim().is_empty() {
                            continue;
                        }
                        if self.builder.sequence.len() >= MAX_PLAYS {
                            truncated = true;
                            break 'steps;
                        }
                        let id = match made.iter().find(|(s, _)| *s == source) {
                            Some((_, id)) => id.clone(),
                            None => {
                                extended += source.len();
                                if extended > MAX_EXTENDED {
                                    truncated = true;
                                    break 'steps;
                                }
                                let lyrics = self.transposed(&source, value.transpose);
                                let id = self.builder.add(kind, None, lyrics, None, label.clone());
                                made.push((source, id.clone()));
                                id
                            }
                        };
                        self.builder.play(&id);
                    }
                }
            }
        }
        if truncated {
            self.warnings
                .push("la cancion tiene demasiadas repeticiones: se corto el orden".into());
        }
    }

    fn warn_unknown(&mut self, name: &str) {
        self.warnings
            .push(format!("repeticion de una seccion desconocida: {name}"));
    }

    fn begin(
        &mut self,
        kind: SectionKind,
        number: Option<u32>,
        label: Option<String>,
        explicit: bool,
    ) {
        self.close();
        self.open = Some(Open {
            kind,
            number,
            label,
            lines: vec![],
            count: 1,
            transpose: 0,
            chords_only: false,
            explicit,
            name: None,
            extend: None,
        });
    }

    fn lyric_line(&mut self, line: &str) {
        self.saw_content = true;
        if self.open.is_none() {
            let (kind, number) = match self.pending.take() {
                Some(l) => (l.kind, l.number),
                None => (SectionKind::Verse, None),
            };
            self.begin(kind, number, None, false);
        }
        if let Some(o) = &mut self.open {
            // A volta outside a block is printed once, in place.
            let pass = self.pass.filter(|_| o.explicit);
            if !o.chords_only {
                o.lines.push((pass, line.to_owned()));
                return;
            }
            let chords = chords_of(line);
            if !chords.is_empty() {
                o.lines.push((pass, chords));
            }
        }
    }

    fn finish(mut self, now: i64, warnings: &mut Vec<String>) -> Option<Song> {
        self.close();
        self.resolve_steps();
        warnings.append(&mut self.warnings);
        if self.builder.is_empty() {
            return None;
        }
        Some(assemble(self.meta, self.builder, now))
    }

    fn directive(&mut self, name: &str, value: &str) {
        let n = name.to_ascii_lowercase();
        let v = value.trim();
        match n.as_str() {
            "title" | "t" => self.meta.title = non_empty(v),
            "subtitle" | "st" | "sorttitle" => {
                if self.meta.alt_title.is_none() {
                    self.meta.alt_title = non_empty(v);
                }
            }
            "artist" | "composer" | "lyricist" | "author" | "words" | "music" => {
                if let Some(x) = non_empty(v) {
                    self.meta.author = Some(match self.meta.author.take() {
                        Some(prev) if !prev.contains(&x) => format!("{prev}, {x}"),
                        Some(prev) => prev,
                        None => x,
                    });
                }
            }
            "copyright" => self.meta.copyright = non_empty(v),
            "ccli" | "ccli_number" => self.meta.ccli = non_empty(v),
            "key" => self.meta.key = non_empty(v),
            "tempo" | "bpm" => self.meta.bpm = parse_bpm(v),
            "keywords" | "tag" | "tags" => {
                self.meta.tags.extend(v.split(',').filter_map(non_empty));
            }
            "meta" => {
                if let Some((k, rest)) = v.split_once(char::is_whitespace) {
                    // Never recurses twice: `{meta: meta meta ...}` would overflow the stack.
                    if !k.eq_ignore_ascii_case("meta") {
                        self.directive(k, rest);
                    }
                }
            }
            "comment" | "c" | "comment_italic" | "ci" | "comment_box" | "cb" => {
                // Only headings matter ("Verso 1", "Coro"); a blank line is not required before it.
                // "Verse 2, label" is Capo's compact heading chip.
                let v = v.strip_suffix("label").map_or(v, |head| {
                    head.trim_end().strip_suffix(',').unwrap_or(v).trim_end()
                });
                let heading = parse_label(v, false);
                if let Some(l) = heading {
                    self.close();
                    self.pending = Some(l);
                }
                if !self.open.as_ref().is_some_and(|o| o.explicit) {
                    let name = fold(&parse_section_value(v).name);
                    if self.referenced.contains(&name) {
                        self.close();
                        // As in Capo, the first heading of a name wins.
                        self.comment = Some(name).filter(|n| !self.names.contains_key(n));
                    } else if heading.is_some() {
                        self.comment = None;
                    }
                }
            }
            "chorus" => {
                self.close();
                if let Some(id) = self.last_chorus.clone() {
                    self.steps.push(Step::Play(id));
                }
            }
            "repeat" => {
                self.close();
                self.comment = None;
                let value = parse_section_value(v);
                if !value.name.is_empty() {
                    self.steps.push(Step::Repeat(value));
                }
            }
            "start_of_extend" | "soex" => {
                self.comment = None;
                self.begin(SectionKind::Other, None, None, true);
                if let Some(o) = &mut self.open {
                    o.extend = Some(parse_section_value(v));
                }
            }
            // Volta brackets and boxes live inside a section and never split it.
            "start_of_volta" | "sovt" => self.pass = volta_pass(v),
            "end_of_volta" | "eovt" => self.pass = None,
            "start_of_box" | "sbox" | "end_of_box" | "ebox" => {}
            "new_song" | "ns" => {}
            "eov" | "eoc" | "eob" | "eoi" | "eoo" | "eopc" | "eoex" | "eot" | "eog" => self.close(),
            _ => {
                if n.starts_with("end_of_") {
                    self.close();
                } else if let Some(rest) = n.strip_prefix("start_of_") {
                    self.start_env(rest, v);
                } else {
                    match n.as_str() {
                        "sov" => self.start_env("verse", v),
                        "soc" => self.start_env("chorus", v),
                        "sob" => self.start_env("bridge", v),
                        "soi" => self.start_env("intro", v),
                        "soo" => self.start_env("outro", v),
                        "sopc" => self.start_env("pre_chorus", v),
                        _ => {}
                    }
                }
            }
        }
    }

    fn start_env(&mut self, env: &str, value: &str) {
        let value = parse_section_value(value);
        let from_env = parse_label(&env.replace('_', " "), true);
        let from_value = parse_label(&value.name, false);
        let kind = from_env
            .or(from_value)
            .map_or(SectionKind::Other, |l| l.kind);
        // A label like "Verso 2" supplies the number; free text becomes the display label.
        let number = from_value.filter(|l| l.kind == kind).and_then(|l| l.number);
        let label = value.label.or_else(|| {
            if from_value.is_none() {
                non_empty(&value.name)
            } else {
                None
            }
        });
        self.begin(kind, number, label, true);
        self.comment = None;
        if let Some(o) = &mut self.open {
            o.name = non_empty(&fold(&value.name));
            o.chords_only = value.inline && instrumental(kind);
            o.count = value.count;
            o.transpose = value.transpose;
        }
    }
}

impl SongImporter for ChordProImporter {
    fn format(&self) -> &'static str {
        "chordpro"
    }

    fn import(&self, input: &str) -> Result<Vec<Song>, ImportError> {
        self.import_with_warnings(input).map(|(songs, _)| songs)
    }
}

impl ChordProImporter {
    /// Like [`SongImporter::import`], also reporting what could not be honoured.
    pub fn import_with_warnings(
        &self,
        input: &str,
    ) -> Result<(Vec<Song>, Vec<String>), ImportError> {
        let now = self.now_ms.unwrap_or_else(now_ms);
        let cleaned = clean_input(input);
        let mut songs = Vec::new();
        let mut warnings = Vec::new();
        let referenced = referenced_names(&cleaned);
        let mut p = Parser {
            referenced: referenced.clone(),
            ..Parser::default()
        };
        let mut skipping = false;
        for raw in cleaned.lines() {
            let line = raw.trim_end();
            let t = line.trim();
            if t.starts_with('#') {
                continue;
            }
            if t.starts_with('{') && t.ends_with('}') {
                let inner = t[1..t.len() - 1].trim();
                let (name, value) = inner
                    .split_once(':')
                    .or_else(|| inner.split_once(char::is_whitespace))
                    .unwrap_or((inner, ""));
                let lname = name.trim().to_ascii_lowercase();
                if matches!(lname.as_str(), "new_song" | "ns") {
                    if let Some(s) = std::mem::take(&mut p).finish(now, &mut warnings) {
                        songs.push(s);
                    }
                    p.referenced = referenced.clone();
                    skipping = false;
                    continue;
                }
                if skipping {
                    let ends =
                        matches!(lname.as_str(), "eot" | "eog") || lname.starts_with("end_of_");
                    // An unterminated tab ends where the next section starts.
                    let starts = matches!(
                        lname.as_str(),
                        "soc" | "sov" | "sob" | "soi" | "soo" | "sopc" | "soex" | "repeat"
                    ) || (lname.starts_with("start_of_")
                        && !matches!(lname.as_str(), "start_of_tab" | "start_of_grid"));
                    if ends || starts {
                        skipping = false;
                        p.open = None;
                    }
                    if !starts {
                        continue;
                    }
                }
                if matches!(
                    lname.as_str(),
                    "start_of_tab" | "sot" | "start_of_grid" | "sog"
                ) {
                    skipping = true;
                    p.close();
                    continue;
                }
                p.directive(name.trim(), value);
                continue;
            }
            if skipping {
                continue;
            }
            if t.is_empty() {
                if p.open.as_ref().is_some_and(|o| !o.explicit) {
                    p.close();
                }
                continue;
            }
            p.lyric_line(line);
        }
        if let Some(s) = p.finish(now, &mut warnings) {
            songs.push(s);
        }
        if songs.is_empty() {
            return Err(ImportError::Malformed("ChordPro: no lyrics found".into()));
        }
        Ok((songs, warnings))
    }
}

/// Serialises a song to ChordPro (chords inline, sections as `start_of_*` environments).
pub fn export_chordpro(song: &Song) -> String {
    let mut out = String::new();
    let mut push = |k: &str, v: &str| {
        out.push_str(&format!("{{{k}: {v}}}\n"));
    };
    push("title", &song.title);
    if let Some(v) = &song.alt_title {
        push("subtitle", v);
    }
    if let Some(v) = &song.author {
        push("artist", v);
    }
    if let Some(v) = &song.copyright {
        push("copyright", v);
    }
    if let Some(v) = &song.ccli {
        push("ccli", v);
    }
    if let Some(v) = &song.key {
        push("key", v);
    }
    if let Some(v) = song.bpm {
        push("tempo", &v.to_string());
    }
    for s in &song.sections {
        let env = match s.kind {
            SectionKind::Chorus => "chorus",
            SectionKind::Bridge => "bridge",
            _ => "verse",
        };
        out.push_str(&format!("\n{{start_of_{env}: {}}}\n", s.label));
        out.push_str(&s.lyrics);
        out.push_str(&format!("\n{{end_of_{env}}}\n"));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use SectionKind::*;

    fn import(text: &str) -> Vec<Song> {
        ChordProImporter { now_ms: Some(1) }.import(text).unwrap()
    }

    const SONG: &str = "{title: Amazing Grace}
{subtitle: Gracia asombrosa}
{artist: John Newton}
{key: G}
{tempo: 72}
{copyright: Dominio público}
# a comment
{start_of_verse: Verso 1}
[G]Amazing [C]grace, how [G]sweet the [Em]sound
That [G]saved a [D]wretch like [G]me
{end_of_verse}

{start_of_chorus}
[C]Praise [G]God
{end_of_chorus}

{comment: Verso 2}
'Twas [G]grace that [C]taught my [G]heart to fear

{chorus}
";

    #[test]
    fn parses_metadata_sections_and_chord_retention() {
        let s = &import(SONG)[0];
        assert_eq!(s.title, "Amazing Grace");
        assert_eq!(s.alt_title.as_deref(), Some("Gracia asombrosa"));
        assert_eq!(s.author.as_deref(), Some("John Newton"));
        assert_eq!(s.key.as_deref(), Some("G"));
        assert_eq!(s.bpm, Some(72));
        let kinds: Vec<_> = s.sections.iter().map(|x| x.kind).collect();
        assert_eq!(kinds, [Verse, Chorus, Verse]);
        assert!(s.sections[0].lyrics.contains("[G]Amazing [C]grace"));
        assert_eq!(s.sections[0].label, "Verso 1");
        assert_eq!(s.sections[2].label, "Verso 2");
        let seq: Vec<_> = s.arrangements[0]
            .sequence
            .iter()
            .map(|i| i.as_str())
            .collect();
        assert_eq!(seq, ["v1", "c", "v2", "c"]);
    }

    #[test]
    fn short_directives_and_blank_line_blocks() {
        let s = &import("{t: Dos bloques}\n{sov}\n[A]uno\n\ndos\n{eov}\n\ntres\n\ncuatro")[0];
        // Inside an explicit environment a blank line does not split (and is dropped).
        assert_eq!(s.sections[0].lyrics, "[A]uno\ndos");
        assert_eq!(s.sections.len(), 3);
    }

    #[test]
    fn new_song_splits_files() {
        let songs = import("{title: A}\nuno\n{new_song}\n{title: B}\ndos\n");
        assert_eq!(songs.len(), 2);
        assert_eq!(songs[1].title, "B");
    }

    #[test]
    fn tabs_are_skipped_and_garbage_errors() {
        let s = &import("{t: T}\n{start_of_tab}\ne|---0---|\n{end_of_tab}\nletra\n")[0];
        assert_eq!(s.sections.len(), 1);
        assert_eq!(s.sections[0].lyrics, "letra");
        assert!(ChordProImporter::default()
            .import("{title: Solo título}")
            .is_err());
    }

    #[test]
    fn export_round_trips() {
        let s = import(SONG).remove(0);
        let again = import(&export_chordpro(&s)).remove(0);
        assert_eq!(again.title, s.title);
        assert_eq!(again.sections.len(), s.sections.len());
        assert_eq!(again.sections[0].lyrics, s.sections[0].lyrics);
        assert_eq!(again.key, s.key);
    }

    fn seq(s: &Song) -> Vec<String> {
        s.arrangements.first().map_or_else(
            || {
                s.sections
                    .iter()
                    .map(|x| x.id.as_str().to_owned())
                    .collect()
            },
            |a| a.sequence.iter().map(|i| i.as_str().to_owned()).collect(),
        )
    }

    #[test]
    fn capo_shorthands_make_typed_sections() {
        let s = &import("{soi}\na\n{eoi}\n{sopc}\nb\n{eopc}\n{start_of_pre_chorus}\nc\n{end_of_pre_chorus}\n{soo}\nd\n{eoo}\n")[0];
        let kinds: Vec<_> = s.sections.iter().map(|x| x.kind).collect();
        assert_eq!(kinds, [Intro, PreChorus, PreChorus, Outro]);
    }

    #[test]
    fn values_carry_name_count_label_and_transpose() {
        let s = &import("{sov: \"Verse 2\", 2, forte}\n[G]a\n{eov}\n{soc: Coro, label: Gran coro}\nb\n{eoc}\n{sov: Vamp, vamp, transpose: 2}\n[G]c\n{eov}\n")[0];
        let labels: Vec<_> = s.sections.iter().map(|x| x.label.as_str()).collect();
        assert_eq!(labels, ["Verso 2", "Gran coro", "Vamp"]);
        assert_eq!(s.sections[2].lyrics, "[A]c");
        assert_eq!(seq(s)[..2], ["v2", "v2"]);
    }

    #[test]
    fn unterminated_and_unknown_directives_keep_the_text() {
        let s = &import(
            "{sov}\na\n{define: G base-fret 1 frets 3 2 0 0}\n{note: suave}\nb\n{soc}\nc\n",
        )[0];
        assert_eq!(s.sections.len(), 2);
        assert_eq!(s.sections[0].lyrics, "a\nb");
        assert_eq!(s.sections[1].lyrics, "c");
    }

    #[test]
    fn repeat_replays_by_name_even_before_the_definition() {
        let s = &import(
            "{repeat: \"CORO\"}\n{sov}\nv\n{eov}\n{soc: Coro}\nc\n{eoc}\n{repeat: coro, 2}\n",
        )[0];
        assert_eq!(seq(s), ["c", "v1", "c", "c", "c"]);
        assert_eq!(s.sections.len(), 2);
    }

    #[test]
    fn repeat_of_a_comment_block_replays_all_of_it() {
        let s = &import("{c: Final riff}\nuno\n\ndos\n{sov}\nv\n{eov}\n{repeat: Final riff}\n")[0];
        let order = seq(s);
        assert_eq!(order.len(), 5);
        assert_eq!(order[3..], order[..2]);
    }

    #[test]
    fn repeat_with_transpose_makes_a_variant_and_unknown_warns() {
        let (songs, warnings) = ChordProImporter { now_ms: Some(1) }
            .import_with_warnings("{soc: Coro}\n[G]c\n{eoc}\n{repeat: Coro, transpose: 2}\n{repeat: Puente}\n{repeat: Coro, 999999, transpose: 99999999999}\n")
            .unwrap();
        assert_eq!(songs[0].sections[1].lyrics, "[A]c");
        assert_eq!(seq(&songs[0]).len(), 2 + 16);
        assert_eq!(warnings, ["repeticion de una seccion desconocida: Puente"]);
    }

    #[test]
    fn extend_is_the_base_followed_by_the_body() {
        let s = &import("{soi: Intro}\n[D][A]\n{eoi}\n{start_of_extend: Intro, label: Intro larga}\n[G][Bm]\n{end_of_extend}\n")[0];
        assert_eq!(s.sections[1].kind, Intro);
        assert_eq!(s.sections[1].label, "Intro larga");
        assert_eq!(s.sections[1].lyrics, "[D][A]\n[G][Bm]");
    }

    #[test]
    fn inline_sections_keep_only_chords() {
        let s = &import("{soi: Intro, inline}\nBass: [Gm][Bb][Dm] x2\nsolo bateria\n{eoi}\n")[0];
        assert_eq!(s.sections[0].lyrics, "[Gm] [Bb] [Dm]");
    }

    #[test]
    fn inline_never_drops_sung_lyrics() {
        let s = &import("{soc: Coro, inline}\n[C]Santo\n{eoc}\n")[0];
        assert_eq!(s.sections[0].lyrics, "[C]Santo");
    }

    #[test]
    fn volta_lines_follow_the_pass() {
        let s = &import("{sov: Verse, 2}\nbase\n{sovt: 1st time}\nuno\n{eovt}\n{sovt: 2nd time}\ndos\n{eovt}\n{eov}\n")[0];
        let lyrics: Vec<_> = s.sections.iter().map(|x| x.lyrics.as_str()).collect();
        assert_eq!(lyrics, ["base\nuno", "base\ndos"]);
        assert_eq!(seq(s).len(), 2);
    }

    #[test]
    fn unnumbered_volta_and_boxes_do_not_split_sections() {
        let s = &import("{sov}\na\n{sovt: D.C.}\nb\n{eovt}\n{sbox: NOTA}\nc\n{ebox}\n{start_of_box}\nd\n{eov}\n")[0];
        assert_eq!(s.sections.len(), 1);
        assert_eq!(s.sections[0].lyrics, "a\nb\nc\nd");
    }

    #[test]
    fn a_label_chip_comment_is_a_heading() {
        let s = &import("{c: VERSE 2, label}\nx\n")[0];
        assert_eq!(s.sections[0].label, "Verso 2");
    }

    #[test]
    fn crlf_input_imports_like_lf() {
        let lf = "{soc: Coro, 2}\nuno\n{eoc}\n{repeat: Coro}\n";
        let (a, b) = (
            import(lf).remove(0),
            import(&lf.replace('\n', "\r\n")).remove(0),
        );
        assert_eq!(a.sections, b.sections);
        assert_eq!(a.arrangements, b.arrangements);
    }

    fn lyrics_in_order(s: &Song) -> Vec<String> {
        seq(s)
            .iter()
            .map(|id| {
                let found = s.sections.iter().find(|x| x.id.as_str() == id);
                found.map(|x| x.lyrics.clone()).unwrap_or_default()
            })
            .collect()
    }

    #[test]
    fn a_tab_or_grid_never_swallows_the_rest_of_the_song() {
        for text in [
            "{sov}\na\n{eov}\n{sot}\ne|--\n{eot}\n{soc}\ncoro\n{eoc}\n",
            "{sov}\na\n{eov}\n{sog}\n| C |\n{eog}\ncoro\n",
            "{sov}\na\n{eov}\n{sot}\ne|--\n{soc}\ncoro\n{eoc}\n",
        ] {
            assert_eq!(lyrics_in_order(&import(text)[0]), ["a", "coro"], "{text}");
        }
    }

    #[test]
    fn only_an_ordinal_volta_label_selects_a_pass() {
        for label in ["1st and 2nd time", "1, 2", "8 bars", "2x"] {
            let text = format!("{{soc: Coro, 2}}\nbase\n{{sovt: {label}}}\nx\n{{eovt}}\n{{eoc}}\n");
            assert_eq!(
                lyrics_in_order(&import(&text)[0]),
                ["base\nx", "base\nx"],
                "{label}"
            );
        }
        for label in ["2", "2nd", "2nd time", "2a vez", "2\u{aa} Vez"] {
            let text = format!("{{soc: Coro, 2}}\nbase\n{{sovt: {label}}}\nx\n{{eovt}}\n{{eoc}}\n");
            assert_eq!(
                lyrics_in_order(&import(&text)[0]),
                ["base", "base\nx"],
                "{label}"
            );
        }
    }

    #[test]
    fn an_extend_body_keeps_its_volta_passes() {
        let s = &import("{soc: Coro}\nbase\n{eoc}\n{soex: Coro, 2}\n{sovt: 1st time}\nuno\n{eovt}\n{sovt: 2nd time}\ndos\n{eovt}\n{eoex}\n")[0];
        assert_eq!(lyrics_in_order(s), ["base", "base\nuno", "base\ndos"]);
    }

    #[test]
    fn repeats_cannot_blow_up_the_play_order() {
        let text = format!(
            "{{c: A}}\n{}{}",
            "x\n\n".repeat(1000),
            "{repeat: A, 16}\n".repeat(1000)
        );
        let (songs, warnings) = ChordProImporter { now_ms: Some(1) }
            .import_with_warnings(&text)
            .unwrap();
        assert!(seq(&songs[0]).len() <= MAX_PLAYS);
        assert_eq!(warnings.len(), 1);
    }

    #[test]
    fn nested_meta_does_not_overflow_the_stack() {
        let text = format!("{{meta: {}title x}}\nletra\n", "meta ".repeat(200_000));
        assert_eq!(import(&text)[0].sections[0].lyrics, "letra");
    }

    #[test]
    fn an_annotation_nobody_repeats_does_not_split_or_renumber() {
        let s = &import("{c: Verso 1}\nuno\n{c: suave}\ndos\n{c: Verso 2}\ntres\n")[0];
        let labels: Vec<_> = s.sections.iter().map(|x| x.label.as_str()).collect();
        assert_eq!(labels, ["Verso 1", "Verso 2"]);
        assert_eq!(s.sections[0].lyrics, "uno\ndos");
    }

    #[test]
    fn an_inline_repeat_of_an_intro_drops_instrument_notes() {
        let s = &import("{soi: Intro}\nBass: [Gm][Bb] x2\n{eoi}\n{repeat: Intro, inline}\n")[0];
        assert_eq!(lyrics_in_order(s)[1], "[Gm] [Bb]");
        let s =
            &import("{soi: Intro}\n[D]\n{eoi}\n{soex: Intro, inline}\nBateria sola\n{eoex}\n")[0];
        assert_eq!(lyrics_in_order(s)[1], "[D]");
    }
}
