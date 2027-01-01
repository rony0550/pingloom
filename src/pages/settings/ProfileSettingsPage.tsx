import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { SettingsShell } from '../../components/SettingsShell.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card.tsx';
import { Input } from '../../components/ui/input.tsx';
import { Label } from '../../components/ui/label.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { requestVerifiedEmailUpdate } from '../../lib/supabase.ts';
import { apiClient } from '../../services/api.ts';

export function ProfileSettingsPage() {
  const { userProfile, authUser, refreshWorkspace } = useAuth();
  const [fullName, setFullName] = useState(userProfile?.fullName || '');
  const [avatarUrl, setAvatarUrl] = useState(userProfile?.avatarUrl || '');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  const [emailMessage, setEmailMessage] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  useEffect(() => {
    if (userProfile) {
      setFullName(userProfile.fullName);
      setAvatarUrl(userProfile.avatarUrl || '');
    }
  }, [userProfile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      await apiClient.updateMe({
        fullName: fullName.trim(),
        avatarUrl: avatarUrl.trim() || null,
      });
      await refreshWorkspace();
      setSaveMessage('Profile updated successfully.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailSending(true);
    setEmailMessage(null);
    setEmailError(null);
    try {
      await requestVerifiedEmailUpdate(newEmail.trim());
      setEmailMessage(
        `Verification link sent to ${newEmail.trim()}. Your email updates automatically once confirmed.`,
      );
      setNewEmail('');
    } catch (err) {
      setEmailError(
        err instanceof Error
          ? err.message
          : 'Unable to initiate email update. Recent authentication may be required.',
      );
    } finally {
      setEmailSending(false);
    }
  };

  return (
    <SettingsShell>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Profile Details</CardTitle>
            <CardDescription>
              Update your display name and profile avatar URL.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="profile-fullname">Full Name</Label>
                <Input
                  id="profile-fullname"
                  type="text"
                  required
                  minLength={1}
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="profile-email">Current Email</Label>
                <Input
                  id="profile-email"
                  type="email"
                  readOnly
                  disabled
                  value={userProfile?.email || authUser?.email || ''}
                  className="bg-slate-50"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="profile-avatar">Avatar URL</Label>
                <Input
                  id="profile-avatar"
                  type="url"
                  placeholder="https://example.com/avatar.png"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                />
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

              <Button type="submit" disabled={saving || !fullName.trim()}>
                {saving ? 'Updating...' : 'Update Profile'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Change Account Email</CardTitle>
            <CardDescription>
              Uses Supabase verified email update. Your current email remains active until you
              confirm the new address.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleEmailChange(e)} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="profile-new-email">New Email Address</Label>
                <Input
                  id="profile-new-email"
                  type="email"
                  required
                  placeholder="new-address@company.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                />
              </div>

              {emailMessage && (
                <p className="text-sm text-emerald-700">{emailMessage}</p>
              )}

              {emailError && (
                <p role="alert" className="text-sm text-red-700">
                  {emailError}
                </p>
              )}

              <Button type="submit" variant="outline" disabled={emailSending || !newEmail.trim()}>
                {emailSending ? 'Sending verification...' : 'Send Verification to New Email'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </SettingsShell>
  );
}
