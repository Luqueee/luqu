import type { Detector } from '../facts';
import { go } from './go';
import { node } from './node';
import { python } from './python';
import { rust } from './rust';

/** The detectors of language projects: Node, Go, Python and Rust. */
export const languageDetectors: readonly Detector[] = [node, go, python, rust];
