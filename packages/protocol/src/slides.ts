import type { Slide } from "./generated";

/** Must equal `TITLE_SLIDE_PREFIX` in crates/app/src/show.rs (checked by a test). */
export const TITLE_SLIDE_PREFIX = "#title:";

/** The slide a song starts on, which shows its title and belongs to no section. */
export const isTitleSlide = (slide: Pick<Slide, "id">): boolean =>
  slide.id.startsWith(TITLE_SLIDE_PREFIX);
