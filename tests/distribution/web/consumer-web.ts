import type { generateWebModel, ArtifactInputs } from '@luqu/codegen';
import type { decodeWebContract, WebContract } from '@luqu/contracts';
import type {
  resolveWebDiscovery,
  FrontendAdapter,
  FrontendDiagnostic,
  FrontendEvidence,
  FrontendManager,
  StartPlan,
  StartPlanResult,
  WebDiscoveryAdapter,
  WebDiscoveryContext,
  WebDiscoveryDiagnostic,
  WebDiscoveryLevel,
  WebDiscoveryResult,
  WebEvidence,
  WebEvidenceConflict,
  WebEvidenceValue,
} from '@luqu/discovery';
import type { nextAppRouter, reactRouterFramework } from '@luqu/discovery-ts';
import type {
  observeWebAdapter,
  webClient,
  WebClient,
  WebClientPage,
  WebModels,
  WebDriver,
  WebObservationLimits,
  WebObservationNotice,
  WebObservationOptions,
  WebPage,
  WebPageFactLimits,
  WebPageFacts,
} from '@luqu/web';

declare module '@luqu/web' {
  interface WebModels {
    distributionFixture: { readonly home: { readonly elements: { readonly login: {} } } };
  }
}

type Equal<TActual, TExpected> = 0 extends 1 & TActual
  ? false
  : [TActual] extends [TExpected]
    ? [TExpected] extends [TActual]
      ? true
      : false
    : false;
type Assert<TValue extends true> = TValue;

export type WebModelExports = [
  Assert<Equal<ReturnType<typeof decodeWebContract>, WebContract>>,
  Assert<Equal<WebContract['protocol'], 'web'>>,
  Assert<Equal<WebContract['pages'][number]['path'], string>>,
  Assert<Equal<ReturnType<typeof generateWebModel>, ArtifactInputs>>,
  Assert<Equal<Parameters<typeof generateWebModel>[0]['bytes'], Uint8Array>>,
];

export type WebClientExports = [
  Assert<
    Equal<Parameters<typeof webClient<'distributionFixture'>>[0]['model'], 'distributionFixture'>
  >,
  Assert<Equal<Parameters<typeof webClient<'distributionFixture'>>[0]['root'], URL>>,
  Assert<Equal<WebModels['distributionFixture']['home']['elements'], { readonly login: {} }>>,
  Assert<
    Equal<
      ReturnType<WebClient<WebModels['distributionFixture']>['open']>,
      Promise<WebClientPage<'login'>>
    >
  >,
  Assert<Equal<Parameters<WebClientPage<'login'>['fill']>, [element: 'login', value: string]>>,
  Assert<Equal<ReturnType<WebClientPage<'login'>['text']>, Promise<string>>>,
];
export type WebDiscoveryExports = [
  Assert<Equal<ReturnType<typeof resolveWebDiscovery>, Promise<WebDiscoveryResult>>>,
  Assert<Equal<ReturnType<typeof nextAppRouter>, WebDiscoveryAdapter & FrontendAdapter>>,
  Assert<Equal<ReturnType<typeof reactRouterFramework>, WebDiscoveryAdapter & FrontendAdapter>>,
  Assert<Equal<FrontendEvidence['managers'][number]['name'], FrontendManager>>,
  Assert<Equal<FrontendEvidence['diagnostics'], readonly FrontendDiagnostic[]>>,
  Assert<Equal<ReturnType<FrontendAdapter['planStart']>, StartPlanResult>>,
  Assert<Equal<Extract<StartPlanResult, { ok: true }>['plan'], StartPlan>>,
  Assert<Equal<WebDiscoveryAdapter['level'], WebDiscoveryLevel>>,
  Assert<Equal<Parameters<WebDiscoveryAdapter['detect']>[0], WebDiscoveryContext>>,
  Assert<Equal<WebDiscoveryResult['diagnostics'], readonly WebDiscoveryDiagnostic[]>>,
  Assert<Equal<WebDiscoveryResult['evidence'], readonly WebEvidence[]>>,
  Assert<Equal<WebDiscoveryResult['conflicts'], readonly WebEvidenceConflict[]>>,
  Assert<Equal<WebEvidence['value'], WebEvidenceValue>>,
];

export type WebObservationExports = [
  Assert<Equal<Parameters<typeof observeWebAdapter>, [WebDriver, WebObservationOptions]>>,
  Assert<Equal<ReturnType<typeof observeWebAdapter>, WebDiscoveryAdapter>>,
  Assert<Equal<Parameters<WebPage['enumerate']>[0], WebPageFactLimits>>,
  Assert<Equal<ReturnType<WebPage['enumerate']>, Promise<WebPageFacts>>>,
  Assert<Equal<WebPageFacts['links'], readonly string[]>>,
  Assert<Equal<WebPageFactLimits['elements'], number>>,
  Assert<Equal<WebObservationOptions['limits'], WebObservationLimits | undefined>>,
  Assert<Equal<Parameters<WebObservationOptions['consent']>[0], WebObservationNotice>>,
  Assert<Equal<WebObservationNotice['limits'], Required<WebObservationLimits>>>,
];
