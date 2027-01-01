import type { MetaPublicEmbeddedSignupConfig } from '../../packages/shared/src/index.ts';

interface FacebookSdkLoginResponse {
  authResponse?: {
    code?: string;
    accessToken?: string;
  } | null;
  status?: string;
}

interface FacebookSdk {
  init: (params: {
    appId: string;
    autoLogAppEvents: boolean;
    xfbml: boolean;
    version: string;
  }) => void;
  login: (
    callback: (response: FacebookSdkLoginResponse) => void,
    options: {
      config_id: string;
      response_type: 'code';
      override_default_response_type: boolean;
      extras: {
        setup: Record<string, unknown>;
        sessionInfoVersion: string;
        version?: string;
        featureType?: string;
      };
    },
  ) => void;
}

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

const TRUSTED_META_ORIGINS = new Set(['https://www.facebook.com', 'https://web.facebook.com']);

let sdkLoadPromise: Promise<FacebookSdk> | null = null;
let initializedAppId: string | null = null;

export async function loadMetaSdk(
  config: MetaPublicEmbeddedSignupConfig,
): Promise<FacebookSdk> {
  if (!config.appId || !config.configId) {
    throw new Error('Meta App ID and Config ID are required before loading Embedded Signup.');
  }

  if (window.FB) {
    if (initializedAppId !== config.appId) {
      window.FB.init({
        appId: config.appId,
        autoLogAppEvents: true,
        xfbml: true,
        version: config.graphApiVersion || 'v21.0',
      });
      initializedAppId = config.appId;
    }
    return window.FB;
  }

  if (!sdkLoadPromise) {
    sdkLoadPromise = new Promise<FacebookSdk>((resolve, reject) => {
      const timeoutId = window.setTimeout(() => {
        sdkLoadPromise = null;
        reject(
          new Error(
            'Meta JavaScript SDK failed to load. Check your network connection or browser tracker blockers.',
          ),
        );
      }, 15000);

      window.fbAsyncInit = () => {
        if (!window.FB || !config.appId) {
          window.clearTimeout(timeoutId);
          sdkLoadPromise = null;
          reject(new Error('Meta JavaScript SDK initialized without window.FB.'));
          return;
        }
        window.FB.init({
          appId: config.appId,
          autoLogAppEvents: true,
          xfbml: true,
          version: config.graphApiVersion || 'v21.0',
        });
        initializedAppId = config.appId;
        window.clearTimeout(timeoutId);
        resolve(window.FB);
      };

      const existingScript = document.getElementById('facebook-jssdk');
      if (existingScript) {
        return;
      }

      const script = document.createElement('script');
      script.id = 'facebook-jssdk';
      script.async = true;
      script.defer = true;
      script.crossOrigin = 'anonymous';
      script.src = config.sdkUrl || 'https://connect.facebook.net/en_US/sdk.js';
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        sdkLoadPromise = null;
        reject(
          new Error(
            'Unable to download Meta JavaScript SDK (connect.facebook.net). Allow Meta scripts and try again.',
          ),
        );
      };
      document.head.appendChild(script);
    });
  }

  return sdkLoadPromise;
}

export type EmbeddedSignupFlowOutcome =
  | {
      outcome: 'finish';
      code: string;
      wabaId: string;
      phoneNumberId?: string;
      businessPortfolioId?: string;
      eventVersion?: string;
    }
  | {
      outcome: 'cancel';
      currentStep?: string;
    }
  | {
      outcome: 'error';
      errorMessage: string;
      currentStep?: string;
    };

export async function launchMetaEmbeddedSignupV4(params: {
  config: MetaPublicEmbeddedSignupConfig;
  featureType?: 'whatsapp_embedded_signup' | 'whatsapp_business_app_onboarding';
}): Promise<EmbeddedSignupFlowOutcome> {
  const { config, featureType = 'whatsapp_embedded_signup' } = params;
  if (!config.configId || !config.appId) {
    throw new Error('Meta Embedded Signup configuration is incomplete on the server.');
  }

  const fb = await loadMetaSdk(config);

  return new Promise<EmbeddedSignupFlowOutcome>((resolve) => {
    let settled = false;
    let authCode: string | null = null;
    let finishPayload: {
      wabaId: string;
      phoneNumberId?: string;
      businessPortfolioId?: string;
      eventVersion?: string;
    } | null = null;
    let cancelStep: string | undefined;
    let metaError: { errorMessage: string; currentStep?: string } | null = null;
    let waitTimer: number | null = null;

    const cleanup = () => {
      window.removeEventListener('message', handleMessage);
      if (waitTimer !== null) {
        window.clearTimeout(waitTimer);
        waitTimer = null;
      }
      window.clearTimeout(hardTimeout);
    };

    const settle = (result: EmbeddedSignupFlowOutcome) => {
      if (settled) return;
      settled = true;
      cleanup();
      // [TEMP DEBUG] remove once Embedded Signup connection is verified.
      console.info('[MetaES] settle', result);
      resolve(result);
    };

    const tryResolveCombined = () => {
      if (authCode && finishPayload) {
        settle({
          outcome: 'finish',
          code: authCode,
          wabaId: finishPayload.wabaId,
          phoneNumberId: finishPayload.phoneNumberId,
          businessPortfolioId: finishPayload.businessPortfolioId,
          eventVersion: finishPayload.eventVersion,
        });
      }
    };

    const handleMessage = (event: MessageEvent) => {
      // [TEMP DEBUG] remove once Embedded Signup connection is verified.
      console.info('[MetaES] postMessage', { origin: event.origin, data: event.data });

      if (!TRUSTED_META_ORIGINS.has(event.origin)) {
        return;
      }

      let parsed: {
        type?: string;
        event?: string;
        version?: string;
        data?: {
          phone_number_id?: string;
          waba_id?: string;
          business_id?: string;
          current_step?: string;
          error_message?: string;
        };
      };

      try {
        parsed = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }

      if (!parsed || typeof parsed !== 'object') {
        return;
      }

      if (parsed?.type !== 'WA_EMBEDDED_SIGNUP') {
        return;
      }

      if (
        parsed.event === 'FINISH' ||
        parsed.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'
      ) {
        if (parsed.data?.waba_id) {
          finishPayload = {
            wabaId: String(parsed.data.waba_id),
            phoneNumberId: parsed.data.phone_number_id
              ? String(parsed.data.phone_number_id)
              : undefined,
            businessPortfolioId: parsed.data.business_id
              ? String(parsed.data.business_id)
              : undefined,
            eventVersion: parsed.version ? String(parsed.version) : config.embeddedSignupVersion,
          };
          tryResolveCombined();
        } else {
          settle({
            outcome: 'error',
            errorMessage: 'Meta Embedded Signup completed without returning a WABA ID.',
          });
        }
        return;
      }

      if (parsed.event === 'CANCEL') {
        cancelStep = parsed.data?.current_step || 'USER_CANCELLED';
        settle({
          outcome: 'cancel',
          currentStep: cancelStep,
        });
        return;
      }

      if (parsed.event === 'ERROR') {
        metaError = {
          errorMessage:
            parsed.data?.error_message || 'Meta Embedded Signup encountered an error.',
          currentStep: parsed.data?.current_step,
        };
        settle({
          outcome: 'error',
          errorMessage: metaError.errorMessage,
          currentStep: metaError.currentStep,
        });
      }
    };

    const hardTimeout = window.setTimeout(() => {
      settle({
        outcome: 'error',
        errorMessage: 'Meta Embedded Signup timed out before completion.',
        currentStep: 'TIMEOUT',
      });
    }, 5 * 60 * 1000);

    window.addEventListener('message', handleMessage);

    try {
      fb.login(
        (response) => {
          // [TEMP DEBUG] remove once Embedded Signup connection is verified.
          console.info('[MetaES] fb.login response', response);
          if (settled) return;

          if (response?.authResponse?.code) {
            authCode = response.authResponse.code;
            tryResolveCombined();

            // Meta postMessage FINISH can arrive shortly before or after FB.login callback
            if (!settled) {
              waitTimer = window.setTimeout(() => {
                if (finishPayload && authCode) {
                  tryResolveCombined();
                } else if (metaError) {
                  settle({
                    outcome: 'error',
                    errorMessage: metaError.errorMessage,
                    currentStep: metaError.currentStep,
                  });
                } else {
                  settle({
                    outcome: 'error',
                    errorMessage:
                      'Authorization code received, but Meta did not confirm WhatsApp Business Account selection. Please complete all Embedded Signup steps.',
                    currentStep: 'MISSING_SESSION_INFO',
                  });
                }
              }, 3000);
            }
            return;
          }

          // No code returned — allow short window for CANCEL or ERROR postMessage
          waitTimer = window.setTimeout(() => {
            if (metaError) {
              settle({
                outcome: 'error',
                errorMessage: metaError.errorMessage,
                currentStep: metaError.currentStep,
              });
            } else {
              settle({
                outcome: 'cancel',
                currentStep: cancelStep || 'POPUP_CLOSED_OR_CANCELLED',
              });
            }
          }, 600);
        },
        {
          config_id: config.configId!,
          response_type: 'code',
          override_default_response_type: true,
          extras: {
            setup: {},
            sessionInfoVersion: config.sessionInfoVersion || '3',
            version: config.embeddedSignupVersion || 'v4',
            ...(featureType === 'whatsapp_business_app_onboarding'
              ? { featureType: 'whatsapp_business_app_onboarding' }
              : {}),
          },
        },
      );
    } catch (err) {
      settle({
        outcome: 'error',
        errorMessage:
          err instanceof Error ? err.message : 'Failed to open Meta Embedded Signup popup.',
      });
    }
  });
}
