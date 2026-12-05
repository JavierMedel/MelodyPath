import { describe, expect, it } from 'vitest';
import { bothHands, rightHand } from '../content/curriculum/helpers';
import { compileArrangement } from '../music/compile';
import { isSpecificRequest, practiceOptionsFromQuery } from './practiceQuery';

const meta = { title: 'Test', arrangementTitle: 'Query', tempo: 90 };
// Three measures: valid measure indices are 0–2.
const BOTH = compileArrangement(bothHands('test.query', meta, 'C4/w | D4/w | E4/w', 'C3/w | C3/w | C3/w'));
const RIGHT_ONLY = compileArrangement(rightHand('test.query-rh', meta, 'C4/w | D4/w | E4/w'));

const parse = (arr: typeof BOTH, query: string) => practiceOptionsFromQuery(arr, new URLSearchParams(query));

describe('practiceOptionsFromQuery', () => {
  it('reads a valid request', () => {
    expect(parse(BOTH, 'mode=section&hands=left&from=1&to=2')).toEqual({ mode: 'section', hands: 'left', fromMeasure: 1, toMeasure: 2 });
    expect(parse(BOTH, '')).toEqual({});
  });

  it('ignores modes, hands and measures that are invalid for the arrangement', () => {
    expect(parse(BOTH, 'mode=perform&hands=feet')).toEqual({});
    expect(parse(RIGHT_ONLY, 'hands=left')).toEqual({});
    expect(parse(RIGHT_ONLY, 'hands=right')).toEqual({ hands: 'right' });
    for (const from of ['3', '-1', '1.5', '1e1', '99999', 'abc', '']) {
      expect(parse(BOTH, `from=${from}`)).toEqual({});
    }
  });

  it('falls back to the last measure when the end is missing or invalid', () => {
    expect(parse(BOTH, 'from=1')).toEqual({ fromMeasure: 1, toMeasure: 2 });
    expect(parse(BOTH, 'from=1&to=0')).toEqual({ fromMeasure: 1, toMeasure: 2 });
    expect(parse(BOTH, 'from=0&to=7')).toEqual({ fromMeasure: 0, toMeasure: 2 });
    expect(parse(BOTH, 'from=1&to=1')).toEqual({ fromMeasure: 1, toMeasure: 1 });
    // An end without a start is ignored.
    expect(parse(BOTH, 'to=1')).toEqual({});
  });
});

describe('isSpecificRequest', () => {
  it('is true only when the link asks for a mode or a start measure', () => {
    expect(isSpecificRequest(new URLSearchParams('mode=wait'))).toBe(true);
    expect(isSpecificRequest(new URLSearchParams('from=2'))).toBe(true);
    expect(isSpecificRequest(new URLSearchParams('hands=right&to=3'))).toBe(false);
  });
});
