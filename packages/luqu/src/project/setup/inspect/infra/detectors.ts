import type { Detector } from '../facts';
import { compose } from './compose';
import { docker } from './docker';
import { envFiles } from './env-files';
import { make } from './make';

/** The detectors of infrastructure files: Dockerfiles, Compose, Makefile, `.env` files. */
export const infraDetectors: readonly Detector[] = [docker, compose, make, envFiles];
