/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BarChart3 } from 'lucide-react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminRoute } from './components/AdminRoute.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ProtectedRoute } from './components/ProtectedRoute.tsx';
import { AuthProvider } from './hooks/useAuth.tsx';
import { AdminPanelPage } from './pages/admin/AdminPanelPage.tsx';
import { AIBotEditorPage } from './pages/AIBotEditorPage.tsx';
import { AIBotsListPage } from './pages/AIBotsListPage.tsx';
import { ContactsPage } from './pages/ContactsPage.tsx';
import { ContactCustomFieldsPage } from './pages/contacts/ContactCustomFieldsPage.tsx';
import { ContactDetailPage } from './pages/contacts/ContactDetailPage.tsx';
import { ContactPipelinePage } from './pages/contacts/ContactPipelinePage.tsx';
import { ContactSegmentsPage } from './pages/contacts/ContactSegmentsPage.tsx';
import { ContactTagsPage } from './pages/contacts/ContactTagsPage.tsx';
import { ConversationsPage } from './pages/ConversationsPage.tsx';
import { CreateAIBotPage } from './pages/CreateAIBotPage.tsx';
import { DashboardOverviewPage } from './pages/DashboardOverviewPage.tsx';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { PrivacyPolicyPage } from './pages/legal/PrivacyPolicyPage.tsx';
import { TermsOfServicePage } from './pages/legal/TermsOfServicePage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { RegisterPage } from './pages/RegisterPage.tsx';
import { VerifyEmailPage } from './pages/VerifyEmailPage.tsx';
import { WhatsAppAccountsPage } from './pages/WhatsAppAccountsPage.tsx';
import { KnowledgeBasePage } from './pages/KnowledgeBasePage.tsx';
import { KnowledgeBaseDetailPage } from './pages/KnowledgeBaseDetailPage.tsx';
import { AcceptInvitePage } from './pages/AcceptInvitePage.tsx';
import { TeamPage } from './pages/TeamPage.tsx';
import { InboxPage } from './pages/InboxPage.tsx';
import { TeamAnalyticsPage } from './pages/analytics/TeamAnalyticsPage.tsx';
import { BillingSettingsPage } from './pages/settings/BillingSettingsPage.tsx';
import { BusinessSettingsPage } from './pages/settings/BusinessSettingsPage.tsx';
import { NotificationSettingsPage } from './pages/settings/NotificationSettingsPage.tsx';
import { ProfileSettingsPage } from './pages/settings/ProfileSettingsPage.tsx';
import { SecuritySettingsPage } from './pages/settings/SecuritySettingsPage.tsx';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public & Auth Routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/auth/accept-invite" element={<AcceptInvitePage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsOfServicePage />} />

            {/* Protected Dashboard Routes */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardOverviewPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/whatsapp-accounts"
              element={
                <ProtectedRoute>
                  <WhatsAppAccountsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/accounts"
              element={<Navigate to="/dashboard/whatsapp-accounts" replace />}
            />
            <Route
              path="/dashboard/whatsapp"
              element={<Navigate to="/dashboard/whatsapp-accounts" replace />}
            />
            <Route
              path="/dashboard/ai-bots"
              element={
                <ProtectedRoute>
                  <AIBotsListPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/ai-bots/new"
              element={
                <ProtectedRoute>
                  <CreateAIBotPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/ai-bots/:botId"
              element={
                <ProtectedRoute>
                  <AIBotEditorPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/bots"
              element={<Navigate to="/dashboard/ai-bots" replace />}
            />
            <Route
              path="/dashboard/knowledge-base"
              element={
                <ProtectedRoute>
                  <KnowledgeBasePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/knowledge-base/:id"
              element={
                <ProtectedRoute>
                  <KnowledgeBaseDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/contacts"
              element={
                <ProtectedRoute>
                  <ContactsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/contacts/tags"
              element={
                <ProtectedRoute>
                  <ContactTagsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/contacts/custom-fields"
              element={
                <ProtectedRoute>
                  <ContactCustomFieldsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/contacts/pipeline"
              element={
                <ProtectedRoute>
                  <ContactPipelinePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/contacts/segments"
              element={
                <ProtectedRoute>
                  <ContactSegmentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/contacts/:contactId"
              element={
                <ProtectedRoute>
                  <ContactDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/conversations"
              element={
                <ProtectedRoute>
                  <ConversationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/inbox"
              element={
                <ProtectedRoute>
                  <InboxPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/inbox/:conversationId"
              element={
                <ProtectedRoute>
                  <InboxPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/team"
              element={
                <ProtectedRoute>
                  <TeamPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/team-analytics"
              element={
                <ProtectedRoute>
                  <TeamAnalyticsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/analytics"
              element={<Navigate to="/dashboard/team-analytics" replace />}
            />

            {/* Structured Settings Routes */}
            <Route
              path="/dashboard/settings"
              element={<Navigate to="/dashboard/settings/profile" replace />}
            />
            <Route
              path="/dashboard/settings/profile"
              element={
                <ProtectedRoute>
                  <ProfileSettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/settings/business"
              element={
                <ProtectedRoute>
                  <BusinessSettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/settings/billing"
              element={
                <ProtectedRoute>
                  <BillingSettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/settings/security"
              element={
                <ProtectedRoute>
                  <SecuritySettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/settings/notifications"
              element={
                <ProtectedRoute>
                  <NotificationSettingsPage />
                </ProtectedRoute>
              }
            />

            {/* Platform Super Admin Console */}
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminPanelPage />
                </AdminRoute>
              }
            />
            <Route path="/dashboard/admin" element={<Navigate to="/admin" replace />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
