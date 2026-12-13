import { checkProjects, generateProjects as generate } from 'tinfra';
import type { GenerationOptions } from 'tinfra';
import { askWebConsent } from './options';

export { checkProjects };
export const generateProjects = (options: GenerationOptions = {}) =>
  generate({ ...options, onWebConsent: askWebConsent });
