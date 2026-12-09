import type { Detector } from '../facts';
import { go } from './go/detector';
import { frontend, node } from './node/detector';
import { python } from './python/detector';
import { rust } from './rust/detector';

/** The detectors of language projects: Node, Go, Python and Rust. */
export const languageDetectors: readonly Detector[] = [node, frontend, go, python, rust];
