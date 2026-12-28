//! Freely licensed Bibles that are not shipped with the app but can be downloaded from
//! eBible.org on request. Only texts whose license allows free copying belong here; the
//! `copyright` line is what ends up under the slides.

use crate::books::{book_by_usfm, Testament};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Downloadable {
    pub code: &'static str,
    pub name: &'static str,
    pub language: &'static str,
    /// eBible.org translation id.
    pub id: &'static str,
    pub license: &'static str,
    pub public_domain: bool,
    pub copyright: &'static str,
}

impl Downloadable {
    /// Zip with one USFM file per book.
    #[must_use]
    pub fn url(&self) -> String {
        format!("https://ebible.org/Scriptures/{}_usfm.zip", self.id)
    }
}

const PD: &str = "Public Domain";

macro_rules! entry {
    ($code:literal, $name:literal, $lang:literal, $id:literal, $license:expr, $pd:literal, $copy:literal) => {
        Downloadable {
            code: $code,
            name: $name,
            language: $lang,
            id: $id,
            license: $license,
            public_domain: $pd,
            copyright: $copy,
        }
    };
}

pub const DOWNLOADABLE: &[Downloadable] = &[
    entry!(
        "NBV",
        "Nueva Biblia Viva (Biblica Open)",
        "es",
        "spaonbv",
        "CC BY-SA 4.0",
        false,
        "Biblica® Open Nueva Biblia Viva™ © 2006, 2008 Biblica, Inc. CC BY-SA 4.0."
    ),
    entry!(
        "VBL",
        "Versión Biblia Libre",
        "es",
        "spavbl",
        "CC BY-SA 4.0",
        false,
        "Versión Biblia Libre © 2025 Jonathan Gallagher. CC BY-SA 4.0."
    ),
    entry!(
        "PDPT",
        "Palabra de Dios para ti",
        "es",
        "spapddpt",
        "CC BY 4.0",
        false,
        "Palabra de Dios para ti © 2020 Asociación Bíblica Latinoamericana. CC BY 4.0."
    ),
    entry!(
        "BES",
        "La Biblia en Español Sencillo",
        "es",
        "spabes",
        PD,
        true,
        "La Biblia en Español Sencillo. Dominio público."
    ),
    entry!(
        "RVG",
        "Reina Valera Gómez",
        "es",
        "sparvg",
        "Distribución gratuita sin cambios",
        false,
        "Reina Valera Gómez © 2004, 2010, 2023 Dr. Humberto Gómez Caballero."
    ),
    entry!(
        "V1602P",
        "Valera 1602 Purificada",
        "es",
        "spav1602p",
        "Sin fines de lucro y sin cambios",
        false,
        "Valera 1602 Purificada © 2007, 2019, 2024 Iglesia Bautista Bíblica de la Gracia."
    ),
    entry!(
        "BLL",
        "Biblia libre Latinoamericano (borrador)",
        "es",
        "spabll",
        PD,
        true,
        "Santa Biblia libre Latinoamericano. Dominio público."
    ),
    entry!(
        "BLM",
        "Biblia libre para el mundo (borrador)",
        "es",
        "spablm",
        PD,
        true,
        "Santa Biblia libre para el mundo. Dominio público."
    ),
    entry!(
        "WEB",
        "World English Bible",
        "en",
        "engwebp",
        PD,
        true,
        "World English Bible. Public Domain."
    ),
    entry!(
        "ASV",
        "American Standard Version (1901)",
        "en",
        "eng-asv",
        PD,
        true,
        "American Standard Version (1901). Public Domain."
    ),
];

#[must_use]
pub fn downloadable(code: &str) -> Option<&'static Downloadable> {
    DOWNLOADABLE.iter().find(|d| d.code == code)
}

/// Joins per-book USFM files into one document, keeping only the books of the 66-book canon:
/// downloads also carry forewords, introductions, glossaries and deuterocanonical books.
#[must_use]
pub fn join_canon_usfm<'a>(files: impl IntoIterator<Item = &'a str>) -> String {
    let mut out = String::new();
    for file in files {
        let text = file.trim_start_matches('\u{feff}');
        let book = text
            .strip_prefix("\\id ")
            .and_then(|rest| rest.split_whitespace().next())
            .and_then(book_by_usfm);
        if book.is_some_and(|b| b.testament != Testament::Deutero) {
            out.push_str(text);
            out.push('\n');
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::import::{import_auto, ImportMeta};

    #[test]
    fn only_canon_books_survive_the_join() {
        let joined = join_canon_usfm([
            "\u{feff}\\id FRT\n\\mt Prólogo\n",
            "\\id GEN x\n\\c 1\n\\v 1 En el principio\n",
            "\\id DAG\n\\c 1\n\\v 1 Deutero\n",
            "\\id GLO\n\\p glosario\n",
        ]);
        let bible = import_auto(joined.as_bytes(), ImportMeta::default().with_code("T")).unwrap();
        assert_eq!(bible.verses.len(), 1);
        assert_eq!(bible.verses[0].text, "En el principio");
    }

    #[test]
    fn codes_are_unique_and_short_enough() {
        for (i, d) in DOWNLOADABLE.iter().enumerate() {
            assert!(d.code.len() <= 12, "{}", d.code);
            assert!(
                DOWNLOADABLE[..i].iter().all(|o| o.code != d.code),
                "{}",
                d.code
            );
        }
    }
}
