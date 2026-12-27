//! ChordPro importer/exporter. Inline chords (`[G]Sublime [D]gracia`) are kept verbatim in the
//! section lyrics, which is the representation the stage display and transposition use.
//!
//! Supported directives: `title|t`, `subtitle|st`, `artist|composer|lyricist|author`, `copyright`,
//! `ccli`, `key`, `tempo`, `keywords|tag`, `meta`, `start_of_verse|sov`, `start_of_chorus|soc`,
//! `start_of_bridge|sob`, `start_of_<anything>`, `end_of_*|eov|eoc|eob`, `comment|c|ci|cb`
//! (a recognised heading names the next block), `chorus` (replays the last chorus) and
//! `new_song|ns` (several songs per file), and Capo's `repeat` and `start_of_extend|soex`. Unknown directives and `#` comments are ignored.

use crate::chords::{prefers_flats, transpose_text};
use crate::common::{
    assemble, clean_input, non_empty, now_ms, parse_bpm, parse_label, parse_section_value, Meta,
    ParsedLabel, SectionBuilder, SectionValue,
};
use crate::{ImportError, SongImporter};
use hollyshow_core::text::fold;
use hollyshow_core::{SectionId, SectionKind, Song};
use std::collections::HashMap;

#[derive(Debug, Default, Clone)]
pub struct ChordProImporter {
    /// Timestamp for `created_at`/`updated_at` (defaults to the current time).
    pub now_ms: Option<i64>,
}

struct Open {
    kind: SectionKind,
    number: Option<u32>,
    label: Option<String>,
    lines: Vec<String>,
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
    /// Lyrics before the section's own transposition.
    source: String,
    transpose: i32,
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
    Extend { value: SectionValue, body: String },
}

#[derive(Default)]
struct Parser {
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
        let Some(o) = self.open.take() else { return };
        let source = o.lines.join("\n");
        if let Some(value) = o.extend {
            self.steps.push(Step::Extend {
                value,
                body: source,
            });
            return;
        }
        if source.trim().is_empty() {
            return;
        }
        let lyrics = self.transposed(&source, o.transpose);
        let id = self.builder.add(o.kind, o.number, lyrics, None, o.label);
        if o.kind == SectionKind::Chorus {
            self.last_chorus = Some(id.clone());
        }
        let block = Block {
            label: self
                .builder
                .section(&id)
                .map(|s| s.label.clone())
                .unwrap_or_default(),
            id: id.clone(),
            kind: o.kind,
            source,
            transpose: o.transpose,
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
        for _ in 0..o.count {
            self.steps.push(Step::Play(id.clone()));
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
        let mut variants: HashMap<(SectionId, i32), SectionId> = HashMap::new();
        for step in std::mem::take(&mut self.steps) {
            match step {
                Step::Play(id) => self.builder.play(&id),
                Step::Repeat(value) => {
                    let Some(named) = names.get(&fold(&value.name)) else {
                        self.warn_unknown(&value.name);
                        continue;
                    };
                    let mut ids = Vec::new();
                    for block in &named.blocks {
                        if value.transpose == block.transpose {
                            ids.push(block.id.clone());
                            continue;
                        }
                        let key = (block.id.clone(), value.transpose);
                        let id = match variants.get(&key) {
                            Some(id) => id.clone(),
                            None => {
                                let lyrics = self.transposed(&block.source, value.transpose);
                                let label = Some(block.label.clone());
                                let id = self.builder.add(block.kind, None, lyrics, None, label);
                                variants.insert(key, id.clone());
                                id
                            }
                        };
                        ids.push(id);
                    }
                    for _ in 0..value.count {
                        ids.iter().for_each(|id| self.builder.play(id));
                    }
                }
                Step::Extend { value, body } => {
                    let base = names.get(&fold(&value.name));
                    if base.is_none() {
                        self.warn_unknown(&value.name);
                    }
                    let blocks = base.map_or(&[][..], |n| n.blocks.as_slice());
                    let source = blocks
                        .iter()
                        .map(|b| b.source.as_str())
                        .chain([body.as_str()])
                        .filter(|part| !part.trim().is_empty())
                        .collect::<Vec<_>>()
                        .join("\n");
                    if source.is_empty() {
                        continue;
                    }
                    let kind = blocks.first().map_or(SectionKind::Other, |b| b.kind);
                    let label = value
                        .label
                        .clone()
                        .or_else(|| blocks.first().map(|b| b.label.clone()))
                        .or_else(|| non_empty(&value.name));
                    let lyrics = self.transposed(&source, value.transpose);
                    let id = self.builder.add(kind, None, lyrics, None, label);
                    for _ in 0..value.count {
                        self.builder.play(&id);
                    }
                }
            }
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
            o.lines.push(line.to_owned());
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
                    self.directive(k, rest);
                }
            }
            "comment" | "c" | "comment_italic" | "ci" | "comment_box" | "cb" => {
                // Only headings matter ("Verso 1", "Coro"); a blank line is not required before it.
                if let Some(l) = parse_label(v, false) {
                    self.close();
                    self.pending = Some(l);
                }
                if !self.open.as_ref().is_some_and(|o| o.explicit) {
                    self.close();
                    let name = fold(&parse_section_value(v).name);
                    // As in Capo, the first heading of a name wins.
                    self.comment =
                        Some(name).filter(|n| !n.is_empty() && !self.names.contains_key(n));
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
        let mut p = Parser::default();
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
                    skipping = false;
                    continue;
                }
                if skipping {
                    if lname.starts_with("end_of_") {
                        skipping = false;
                        p.open = None;
                    }
                    continue;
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
}
