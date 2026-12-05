import type { Song } from '../types';
import { blueDanube } from './blue-danube';
import { brahmsLullaby } from './brahms-lullaby';
import { canonInD } from './canon-in-d';
import { furElise } from './fur-elise';
import { gymnopedie1 } from './gymnopedie-1';
import { minuetInG } from './minuet-in-g';
import { moonlightSonata } from './moonlight-sonata';
import { odeToJoy } from './ode-to-joy';
import { preludeInC } from './prelude-in-c';
import { preludeInEMinor } from './prelude-in-e-minor';
import { spring } from './spring';

/** The song library, roughly from easiest to hardest. */
export const SONGS: Song[] = [
  odeToJoy,
  spring,
  brahmsLullaby,
  canonInD,
  minuetInG,
  blueDanube,
  gymnopedie1,
  furElise,
  preludeInC,
  preludeInEMinor,
  moonlightSonata,
];
