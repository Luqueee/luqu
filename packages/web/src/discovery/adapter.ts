import { Data, Effect } from 'effect';
import type { WebDiscoveryAdapter, WebDiscoveryDiagnostic } from '@luqu/discovery';
import type { WebDriver } from '../driver';
import { crawlWeb, publicUrl } from './crawl';
import type { WebObservationLimits, WebObservationNotice, WebObservationOptions } from './model';

class WebObservationError extends Data.TaggedError('WebObservationError')<{
  readonly message: string;
}> {}

function observationTarget(target: string): URL {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    throw new WebObservationError({ message: 'Observation target must be an absolute HTTP URL.' });
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password)
    throw new WebObservationError({
      message: 'Observation target must be an HTTP URL without credentials.',
    });
  url.hash = '';
  return url;
}

function observationLimits(options: WebObservationOptions): Required<WebObservationLimits> {
  const defaults: Required<WebObservationLimits> = {
    pages: 25,
    depth: 2,
    timeMs: 30_000,
    elements: 200,
    links: 100,
  };
  const limits = { ...defaults, ...options.limits };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value < (key === 'depth' ? 0 : 1))
      throw new WebObservationError({ message: `Invalid observation limit: ${key}` });
  }
  return limits;
}

function noticeFor(options: WebObservationOptions): WebObservationNotice {
  const url = observationTarget(options.target);
  const limits = observationLimits(options);
  if (typeof options.consent !== 'function')
    throw new WebObservationError({ message: 'Explicit observation consent is required.' });
  return {
    target: publicUrl(url.href),
    limits,
    risks:
      'Normal JavaScript and browser requests of any method, including third-party requests, can cause real effects or disclose data. Visible names and URL path segments in results may contain sensitive data. Luqu does not restrict traffic, click, fill or submit controls.',
    coverage:
      'Only selected anchor links on the initial origin are explored. External redirects can reach their destination but are not inspected. A conservative subset of native controls and explicit roles is enumerated; unsupported names and dynamic content may be missed. URL query parameters and fragments are omitted from the notice and results but preserved for navigation. This is not network or host containment.',
  };
}

function noticeDiagnostic(notice: WebObservationNotice): WebDiscoveryDiagnostic {
  return {
    code: 'WEB-OBSERVATION-NOTICE',
    source: notice.target,
    message: `${notice.risks} ${notice.coverage} Limits: ${JSON.stringify(notice.limits)}`,
  };
}

/**
 * Creates an explicitly authorized N0 adapter for a borrowed running application.
 *
 * The consent callback receives the target, risks and effective limits before any browser starts.
 * JavaScript and browser traffic run normally and may cause effects or disclose data; no controls
 * are clicked, filled or submitted. Results omit URL credentials, query and fragment, but paths
 * and visible names can contain sensitive data. The application is never stopped.
 *
 * @param driver - Portable browser driver; both built-in drivers implement the same contract.
 * @param options - Target, bounds and explicit consent callback.
 * @returns An uncached discovery adapter; its evidence is observed, never authoritative.
 * @throws If the target, limits or consent callback are invalid. Discovery can also reject on
 * browser failure or cancellation through the resolver's signal.
 * @example
 * ```ts
 * const adapter = observeWebAdapter(playwright(), {
 *   target: 'http://localhost:3000/',
 *   consent: (notice) => askForConsent(notice),
 * });
 * ```
 */
export function observeWebAdapter(
  driver: WebDriver,
  options: WebObservationOptions,
): WebDiscoveryAdapter {
  const notice = noticeFor(options);
  const authorized = new WeakSet<object>();
  return {
    id: 'web-observation',
    level: 'N0',
    detect: async (context) => {
      const consent = await Effect.runPromise(
        Effect.tryPromise(() => Promise.resolve(options.consent(notice))),
        { signal: context.signal },
      );
      const approved = Object.is(consent, true);
      if (approved) authorized.add(context);
      return {
        matched: approved,
        diagnostics: approved
          ? []
          : [
              noticeDiagnostic(notice),
              { code: 'WEB-CONSENT-DENIED', message: 'Live observation was not authorized.' },
            ],
      };
    },
    discover: async (context) => {
      if (!authorized.delete(context))
        throw new WebObservationError({
          message: 'Observation consent has not been granted for this discovery.',
        });
      const result = await Effect.runPromise(crawlWeb(driver, notice, options.target), {
        signal: context.signal,
      });
      return {
        evidence: result.evidence,
        diagnostics: [noticeDiagnostic(notice), ...result.diagnostics],
      };
    },
  };
}
