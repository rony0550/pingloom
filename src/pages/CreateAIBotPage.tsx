import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Bot } from 'lucide-react';
import {
  AI_BOT_PERSONALITIES,
  AI_BOT_TYPES,
  AI_SUPPORTED_LANGUAGES,
  DEFAULT_BOT_SYSTEM_PROMPT,
  type AIBotPersonality,
  type AIBotType,
  type AIModelDescriptor,
  type AIProviderId,
  type AIProviderPublicSummary,
  type AISupportedLanguage,
} from '../../packages/shared/src/index.ts';
import { DashboardLayout } from '../components/DashboardLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Input } from '../components/ui/input.tsx';
import { Label } from '../components/ui/label.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiClient, type AvailableBotPhoneNumber } from '../services/api.ts';

const BOT_TYPE_OPTIONS: Array<{ value: AIBotType; label: string }> = [
  { value: 'customer_support', label: 'Customer Support' },
  { value: 'sales_assistant', label: 'Sales Assistant' },
  { value: 'lead_generation', label: 'Lead Generation' },
  { value: 'appointment_assistant', label: 'Appointment Assistant' },
  { value: 'general_assistant', label: 'General Assistant' },
  { value: 'custom', label: 'Custom' },
];

export function CreateAIBotPage() {
  const { tenant } = useAuth();
  const navigate = useNavigate();

  const [providers, setProviders] = useState<AIProviderPublicSummary[]>([]);
  const [providersLoaded, setProvidersLoaded] = useState(false);
  const [models, setModels] = useState<AIModelDescriptor[]>([]);
  const [phones, setPhones] = useState<AvailableBotPhoneNumber[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [botType, setBotType] = useState<AIBotType>('customer_support');
  const [whatsappPhoneNumberId, setWhatsappPhoneNumberId] = useState<string>('');
  const [provider, setProvider] = useState<AIProviderId>('gemini');
  const [modelId, setModelId] = useState<string>('');
  const [language, setLanguage] = useState<AISupportedLanguage>('English');
  const [personality, setPersonality] = useState<AIBotPersonality>('professional');
  const [temperature, setTemperature] = useState<number>(0.4);
  const [maxOutputTokens, setMaxOutputTokens] = useState<number>(1024);
  const [systemPrompt, setSystemPrompt] = useState<string>(DEFAULT_BOT_SYSTEM_PROMPT);
  const [welcomeMessage, setWelcomeMessage] = useState<string>(
    'Hello! Thanks for messaging us. How can I assist you today?',
  );
  const [fallbackMessage, setFallbackMessage] = useState<string>(
    'I am not certain about that right now. Let me connect you with a member of our team.',
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!tenant?.id) return;
    let active = true;
    setLoadingMeta(true);
    setError(null);

    Promise.allSettled([
      apiClient.getAiProviders(tenant.id),
      apiClient.getAiModels(undefined, tenant.id),
      apiClient.getAvailableBotPhones(tenant.id),
    ])
      .then(([providerResult, modelResult, phoneResult]) => {
        if (!active) return;
        const errors: string[] = [];

        const loadedProviders =
          providerResult.status === 'fulfilled' ? providerResult.value.providers : [];
        const loadedModels =
          modelResult.status === 'fulfilled' ? modelResult.value.models : [];

        if (providerResult.status === 'fulfilled') {
          setProviders(loadedProviders);
          setProvidersLoaded(true);
        } else {
          setProvidersLoaded(false);
          errors.push(
            providerResult.reason instanceof Error
              ? providerResult.reason.message
              : 'Unable to load AI providers.',
          );
        }

        if (modelResult.status === 'fulfilled') {
          setModels(loadedModels);
        } else {
          errors.push(
            modelResult.reason instanceof Error
              ? modelResult.reason.message
              : 'Unable to load AI models.',
          );
        }

        if (phoneResult.status === 'fulfilled') {
          setPhones(phoneResult.value.phoneNumbers);
        } else {
          errors.push(
            phoneResult.reason instanceof Error
              ? phoneResult.reason.message
              : 'Unable to load WhatsApp phone numbers.',
          );
        }

        const firstConfigured = loadedProviders.find((p) => p.configured);
        if (firstConfigured) {
          setProvider(firstConfigured.id);
          const firstModel = loadedModels.find((m) => m.provider === firstConfigured.id);
          if (firstModel) setModelId(firstModel.modelId);
        }

        if (errors.length > 0) {
          setError(errors.join(' '));
        }
      })
      .finally(() => {
        if (active) setLoadingMeta(false);
      });

    return () => {
      active = false;
    };
  }, [tenant?.id]);

  const modelsForSelectedProvider = useMemo(
    () => models.filter((m) => m.provider === provider),
    [models, provider],
  );

  const selectedModel = useMemo(
    () => modelsForSelectedProvider.find((m) => m.modelId === modelId) ?? null,
    [modelsForSelectedProvider, modelId],
  );

  const eligiblePhones = useMemo(() => phones.filter((p) => p.eligible), [phones]);

  const handleProviderChange = (nextProvider: AIProviderId) => {
    setProvider(nextProvider);
    const matching = models.filter((m) => m.provider === nextProvider);
    setModelId(matching[0]?.modelId || '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id) return;
    setError(null);

    if (name.trim().length < 2) {
      setError('Bot name must be at least 2 characters.');
      return;
    }
    if (!modelId) {
      setError('Select an available AI model from a configured provider before creating the bot.');
      return;
    }
    if (systemPrompt.trim().length < 10) {
      setError('System prompt must be at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.createAiBot(
        {
          name: name.trim(),
          description: description.trim(),
          botType,
          whatsappPhoneNumberId: whatsappPhoneNumberId || null,
          provider,
          modelId,
          systemPrompt: systemPrompt.trim(),
          language,
          personality,
          temperature,
          maxOutputTokens,
          welcomeMessage: welcomeMessage.trim(),
          fallbackMessage: fallbackMessage.trim(),
          responseEnabled: true,
        },
        tenant.id,
      );
      navigate(`/dashboard/ai-bots/${res.bot.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create AI bot.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-6 max-w-4xl">
        <div>
          <Link
            to="/dashboard/ai-bots"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to AI Bots
          </Link>
          <h1 className="mt-2 sm:mt-3 font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
            Create AI Bot
          </h1>
          <p className="hidden sm:block mt-1 text-sm text-slate-600">
            New bots are saved in Draft status so you can refine instructions and test replies in the Playground before activating.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Identity &amp; WhatsApp Routing</CardTitle>
              <CardDescription>
                Define what this bot handles and optionally link it to a connected WhatsApp Business phone number.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="bot-name">Bot Name</Label>
                  <Input
                    id="bot-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Customer Support Assistant"
                    required
                    maxLength={120}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bot-type">Bot Type</Label>
                  <select
                    id="bot-type"
                    value={botType}
                    onChange={(e) => setBotType(e.target.value as AIBotType)}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  >
                    {BOT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bot-description">Description</Label>
                <Input
                  id="bot-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe what customer inquiries or tasks this bot handles"
                  maxLength={500}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bot-phone">Assigned WhatsApp Phone Number (Optional)</Label>
                <select
                  id="bot-phone"
                  value={whatsappPhoneNumberId}
                  onChange={(e) => setWhatsappPhoneNumberId(e.target.value)}
                  disabled={loadingMeta}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                >
                  <option value="">Leave unassigned for now (save as Draft)</option>
                  {eligiblePhones.map((phone) => (
                    <option key={phone.id} value={phone.id}>
                      {phone.displayPhoneNumber} — {phone.verifiedName}
                      {phone.activeBotName ? ` (Active bot: ${phone.activeBotName})` : ''}
                    </option>
                  ))}
                </select>
                {!loadingMeta && eligiblePhones.length === 0 && (
                  <p className="text-xs text-slate-500">
                    No connected WhatsApp Business phone numbers are currently available. You can still save this bot as a Draft and connect a number later on the{' '}
                    <Link to="/dashboard/whatsapp-accounts" className="text-emerald-700 underline">
                      WhatsApp Accounts
                    </Link>{' '}
                    page.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>AI Provider, Model &amp; Voice</CardTitle>
              <CardDescription>
                Only providers configured on the backend server expose selectable models.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="bot-provider">AI Provider</Label>
                  <select
                    id="bot-provider"
                    value={provider}
                    onChange={(e) => handleProviderChange(e.target.value as AIProviderId)}
                    disabled={loadingMeta}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  >
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.configured ? '(Configured)' : '(Not Configured)'}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="bot-model">AI Model</Label>
                  <select
                    id="bot-model"
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    disabled={loadingMeta || modelsForSelectedProvider.length === 0}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    {modelsForSelectedProvider.length === 0 ? (
                      <option value="">No configured models available</option>
                    ) : (
                      modelsForSelectedProvider.map((m) => (
                        <option key={m.modelId} value={m.modelId}>
                          {m.displayName} ({m.modelId})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              {!loadingMeta && providersLoaded && modelsForSelectedProvider.length === 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    {providers.find((p) => p.id === provider)?.missingConfigReason ||
                      'This AI provider is not configured on the backend server yet. Configure a provider API key or switch to a configured provider.'}
                  </span>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <Label htmlFor="bot-language">Language</Label>
                  <select
                    id="bot-language"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as AISupportedLanguage)}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  >
                    {AI_SUPPORTED_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="bot-personality">Personality / Tone</Label>
                  <select
                    id="bot-personality"
                    value={personality}
                    onChange={(e) => setPersonality(e.target.value as AIBotPersonality)}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 capitalize"
                  >
                    {AI_BOT_PERSONALITIES.map((p) => (
                      <option key={p} value={p} className="capitalize">
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="bot-temperature">
                    Temperature {selectedModel && !selectedModel.supportsTemperature ? '(Auto)' : ''}
                  </Label>
                  <Input
                    id="bot-temperature"
                    type="number"
                    min={selectedModel?.minTemperature ?? 0}
                    max={selectedModel?.maxTemperature ?? 2}
                    step="0.1"
                    value={temperature}
                    disabled={Boolean(selectedModel && !selectedModel.supportsTemperature)}
                    onChange={(e) => setTemperature(Number(e.target.value))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="bot-max-tokens">Max Output Tokens</Label>
                  <Input
                    id="bot-max-tokens"
                    type="number"
                    min={64}
                    max={selectedModel?.maxOutputTokens ?? 8192}
                    step={64}
                    value={maxOutputTokens}
                    onChange={(e) => setMaxOutputTokens(Number(e.target.value))}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>System Prompt &amp; Guardrail Messages</CardTitle>
              <CardDescription>
                Instruct the bot on business facts, tone, scope, and how to handle uncertainty without fabricating answers.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="bot-system-prompt">System Prompt</Label>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {systemPrompt.length} / 12,000
                  </span>
                </div>
                <textarea
                  id="bot-system-prompt"
                  rows={6}
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  maxLength={12000}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="bot-welcome">Welcome Message</Label>
                  <textarea
                    id="bot-welcome"
                    rows={3}
                    value={welcomeMessage}
                    onChange={(e) => setWelcomeMessage(e.target.value)}
                    maxLength={1000}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bot-fallback">Fallback Message</Label>
                  <textarea
                    id="bot-fallback"
                    rows={3}
                    value={fallbackMessage}
                    onChange={(e) => setFallbackMessage(e.target.value)}
                    maxLength={1000}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center justify-end gap-3">
            <Link to="/dashboard/ai-bots">
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </Link>
            <Button
              type="submit"
              disabled={submitting || loadingMeta || modelsForSelectedProvider.length === 0}
            >
              <Bot className="h-4 w-4" />
              {submitting ? 'Creating Draft...' : 'Save as Draft Bot'}
            </Button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
}
