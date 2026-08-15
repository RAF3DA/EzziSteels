// The curated spelling winning a collision is the whole reason the location
// field stopped being free text. Pinned here, because the feature that adds used
// places to the list is exactly the thing that could undo it.

import { matchLocations, mergeLocations } from '../deliveryLocations';

const CURATED = ['Mhow', 'Naya Mhow', 'Badgonda'];

describe('mergeLocations', () => {
  it('keeps the curated list when nothing has been used', () => {
    expect(mergeLocations(CURATED, [])).toEqual(['Badgonda', 'Mhow', 'Naya Mhow']);
  });

  it('adds a place that is only on a bill', () => {
    expect(mergeLocations(CURATED, ['Chandrakona'])).toContain('Chandrakona');
  });

  it('does NOT add a second spelling of a curated place', () => {
    // The bug this whole file exists to prevent: typing "mhow" in a hurry must
    // not put a second Mhow beside the list's, or the Vehicle screen gets two
    // rows for one village again.
    const merged = mergeLocations(CURATED, ['mhow', 'MHOW', '  Mhow  ']);
    expect(merged.filter(place => place.toLowerCase() === 'mhow')).toEqual(['Mhow']);
  });

  it('keeps the curated SPELLING when only the case differs', () => {
    expect(mergeLocations(['Dongergaon'], ['DONGERGAON'])).toEqual(['Dongergaon']);
    expect(mergeLocations(['Dongergaon'], ['  dongergaon  '])).toEqual(['Dongergaon']);
  });

  it('does NOT fold a genuinely different spelling, and must not', () => {
    // "Dongargoan" and "Dongergaon" differ by more than case, so this cannot
    // tell them apart from two real villages with similar names. Merging on
    // fuzzy similarity is precisely the machinery that was deleted when
    // customers became a table — it guesses, and a wrong guess here would put a
    // delivery on the wrong village's row. Curating the list stays a human job.
    expect(mergeLocations(['Dongergaon'], ['dongargoan'])).toEqual(['dongargoan', 'Dongergaon']);
  });

  it('folds two used spellings of the same new place into one', () => {
    expect(mergeLocations([], ['Ghatal', 'ghatal'])).toEqual(['Ghatal']);
  });

  it('ignores blanks and whitespace-only entries', () => {
    expect(mergeLocations(['Mhow'], ['', '   ', 'Moira'])).toEqual(['Mhow', 'Moira']);
  });

  it('sorts case-insensitively, so used places are not appended in a block', () => {
    expect(mergeLocations(['Mhow'], ['ambachandan', 'Zeta'])).toEqual(['ambachandan', 'Mhow', 'Zeta']);
  });
});

describe('matchLocations', () => {
  const PLACES = ['Badgonda', 'Mhow', 'Mhow Gaon', 'Naya Mhow'];

  it('offers nothing until something is typed', () => {
    expect(matchLocations(PLACES, '', 6)).toEqual([]);
    expect(matchLocations(PLACES, '   ', 6)).toEqual([]);
  });

  it('matches the MIDDLE of a name, which a prefix match would miss', () => {
    expect(matchLocations(PLACES, 'gaon', 6)).toEqual(['Mhow Gaon']);
  });

  it('drops an exact hit, which is already in the box', () => {
    expect(matchLocations(PLACES, 'mhow', 6)).toEqual(['Mhow Gaon', 'Naya Mhow']);
  });

  it('caps the number offered', () => {
    expect(matchLocations(PLACES, 'a', 2)).toHaveLength(2);
  });

  it('finds a place that only got here from a bill', () => {
    expect(matchLocations(mergeLocations(PLACES, ['Chandrakona']), 'chand', 6)).toEqual(['Chandrakona']);
  });
});
