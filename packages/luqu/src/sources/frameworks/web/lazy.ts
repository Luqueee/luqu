import type { FrontendAdapter, WebDiscoveryAdapter } from '../../core';
import { planStart } from './start-plan';
// React Router analysis needs TypeScript, but planning does not.
export function reactRouterFramework(): WebDiscoveryAdapter & FrontendAdapter {
  return {
    id: 'react-router-framework',
    level: 'N1',
    planStart,
    detect: async (context) =>
      (await import('./route-config')).reactRouterFramework().detect(context),
    discover: async (context) =>
      (await import('./route-config')).reactRouterFramework().discover(context),
  };
}
