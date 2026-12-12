import { checkProjects, generateProjects as generate } from 'luqu/project';
import type { GenerationOptions } from 'luqu/project';
import { askWebConsent } from './options';

export { checkProjects };
export const generateProjects = (options: GenerationOptions = {}) =>
  generate({ ...options, onWebConsent: askWebConsent });
