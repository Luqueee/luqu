import { checkProjects, generateProjects as generate } from 'luqu';
import type { GenerationOptions } from 'luqu';
import { askWebConsent } from './options';

export { checkProjects };
export const generateProjects = (options: GenerationOptions = {}) =>
  generate({ ...options, onWebConsent: askWebConsent });
