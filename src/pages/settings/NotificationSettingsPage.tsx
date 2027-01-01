import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { SettingsShell } from '../../components/SettingsShell.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiClient } from '../../services/api.ts';

export function NotificationSettingsPage() {
  const { notificationPreferences, refreshWorkspace } = useAuth();

  const [emailNotifications, setEmailNotifications] = useState(true);
  const [whatsappNotifications, setWhatsappNotifications] = useState(true);
  const [automationAlerts, setAutomationAlerts] = useState(true);
  const [billingAlerts, setBillingAlerts] = useState(true);

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!notificationPreferences) return;
    setEmailNotifications(notificationPreferences.emailNotifications);
    setWhatsappNotifications(notificationPreferences.whatsappNotifications);
    setAutomationAlerts(notificationPreferences.automationAlerts);
    setBillingAlerts(notificationPreferences.billingAlerts);
  }, [notificationPreferences]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      await apiClient.updateNotificationPreferences({
        emailNotifications,
        whatsappNotifications,
        automationAlerts,
        billingAlerts,
      });
      await refreshWorkspace();
      setSaveMessage('Notification preferences saved.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save preferences');
    } finally {
      setSaving(false);
    }
  };

  const items = [
    {
      id: 'pref-email',
      label: 'Email notifications',
      description: 'Receive account, security, and workspace updates via email.',
      checked: emailNotifications,
      onChange: setEmailNotifications,
    },
    {
      id: 'pref-whatsapp',
      label: 'WhatsApp notifications',
      description: 'Receive WhatsApp Business Account connection status and delivery alerts.',
      checked: whatsappNotifications,
      onChange: setWhatsappNotifications,
    },
    {
      id: 'pref-billing',
      label: 'Usage & workspace alerts',
      description: 'Receive usage threshold notices and workspace account updates.',
      checked: billingAlerts,
      onChange: setBillingAlerts,
    },
  ];

  return (
    <SettingsShell>
      <Card>
        <CardHeader>
          <CardTitle>Notification Preferences</CardTitle>
          <CardDescription>
            Choose which alerts are delivered to your account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
            <div className="divide-y divide-slate-200">
              {items.map((item) => (
                <label
                  key={item.id}
                  htmlFor={item.id}
                  className="py-4 flex items-start justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{item.label}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{item.description}</p>
                  </div>
                  <input
                    id={item.id}
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.onChange(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                  />
                </label>
              ))}
            </div>

            {saveMessage && (
              <p className="flex items-center gap-2 text-sm text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                <span>{saveMessage}</span>
              </p>
            )}

            {saveError && (
              <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
                <AlertCircle className="h-4 w-4" />
                <span>{saveError}</span>
              </p>
            )}

            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Preferences'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </SettingsShell>
  );
}
