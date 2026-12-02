import { lazy, useEffect, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ApiError, api } from './api';
import { InventoryProvider } from './app/inventory-store';
import { CompanySettingsProvider, useCompanySettingsStatus } from './app/company-settings-store';
import { FeatureBoundary } from './components/feature-boundary';
const RoleWorkspace = lazy(() => import('./app/role-workspace').then(m => ({ default: m.RoleWorkspace })));
import { useAuth } from './auth-context';
import { StockLedgerMark } from './components/stockledger-mark';
import { WorkspaceErrorState } from './components/workspace-error-state';
import { LoginPage } from './features/auth/login-page';
import { ForgotPasswordPage } from './features/auth/forgot-password-page';
import { AcceptInvitationPage } from './features/auth/accept-invitation-page';
import { ResetPasswordPage } from './features/auth/reset-password-page';
import { SignupPage } from './features/auth/signup-page';
import { VerifyEmailPage } from './features/auth/verify-email-page';
import { LandingPage } from './features/marketing/landing-page';
import { PrivacyPage, TermsPage } from './features/legal/legal-pages';
const OnboardingPage = lazy(() => import('./features/onboarding/onboarding-page').then(m => ({ default: m.OnboardingPage })));
import type { OnboardingStatus } from './types';
import { workspaceError, type UserFacingError } from './lib/user-facing-error';

export function App() {
  return <Routes>
    {import.meta.env.DEV && <Route path="/__preview/workspace-error" element={<WorkspaceErrorPreview />} />}
    <Route path="/reset-password" element={<ResetPasswordPage />} />
    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    <Route path="/verify-email" element={<VerifyEmailPage />} />
    <Route path="/accept-invitation" element={<AcceptInvitationPage />} />
    <Route path="/signup" element={<SignupRoute />} />
    <Route path="/privacy" element={<PrivacyPage />} />
    <Route path="/terms" element={<TermsPage />} />
    <Route path="*" element={<AuthenticatedApp />} />
  </Routes>;
}

function SignupRoute() {
  const { accessToken, restoring, user } = useAuth();

  if (restoring || (accessToken && !user)) return <AppLoader />;
  if (accessToken && !user?.isDemo) return <Navigate to="/" replace />;

  return <SignupPage />;
}

function WorkspaceErrorPreview() {
  const { signOut } = useAuth();
  return <WorkspaceErrorState
    error={{
      title: "We couldn't open your workspace.",
      description: 'Try again in a moment.',
    }}
    onRetry={() => window.location.reload()}
    onSignOut={signOut}
  />;
}

function AuthenticatedApp() {
  const { accessToken, restoring, user, refreshState, resumeSession, signOut } = useAuth();

  if (restoring || (accessToken && !user) || (!accessToken && refreshState === 'refreshing')) return <AppLoader />;

  if (!accessToken && refreshState === 'error') return <WorkspaceErrorState
    error={{ title: 'We could not restore your session.', description: 'The server may be waking up or your connection may be offline. Try again to continue where you left off.' }}
    onRetry={() => void resumeSession()} onSignOut={signOut} />;

  if (!accessToken) {
    return <Routes>
      <Route index element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>;
  }

  if (user?.role === 'administrator') return <OwnerGate accessToken={accessToken} />;

  return <WorkspaceProviders><FeatureBoundary><RoleWorkspace /></FeatureBoundary></WorkspaceProviders>;
}

function OwnerGate({ accessToken }: { accessToken: string }) {
  const { signOut } = useAuth();
  const [status, setStatus] = useState<OnboardingStatus | null>(null);
  const [error, setError] = useState<UserFacingError | null>(null);

  const load = async () => {
    try {
      setStatus(await api.onboardingStatus(accessToken));
      setError(null);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) signOut();
      else setError(workspaceError(caught));
    }
  };

  useEffect(() => {
    let cancelled = false;
    void api.onboardingStatus(accessToken)
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (caught instanceof ApiError && caught.status === 401) signOut();
        else setError(workspaceError(caught));
      });
    return () => { cancelled = true; };
  }, [accessToken, signOut]);

  if (error) return <WorkspaceErrorState error={error} onRetry={() => { setError(null); void load(); }} onSignOut={signOut} />;
  if (!status) return <AppLoader />;

  if (!status.completed) {
    return <Routes>
      <Route path="/onboarding" element={<FeatureBoundary><OnboardingPage initialStatus={status} onComplete={setStatus} /></FeatureBoundary>} />
      <Route path="*" element={<Navigate to="/onboarding" replace />} />
    </Routes>;
  }

  return <WorkspaceProviders><FeatureBoundary><RoleWorkspace /></FeatureBoundary></WorkspaceProviders>;
}

function WorkspaceProviders({ children }: { children: ReactNode }) {
  return <CompanySettingsProvider><CompanyWorkspace>{children}</CompanyWorkspace></CompanySettingsProvider>;
}

// Forms must mount after the company time zone is known so their default day is correct.
function CompanyWorkspace({ children }: { children: ReactNode }) {
  const { loading, settings, error, refresh } = useCompanySettingsStatus();
  const { signOut } = useAuth();
  return <>
    {error && <WorkspaceErrorState error={{ title: 'Business settings could not load.', description: 'Retry to use the correct currency and business dates. Your entries are kept.' }} onRetry={() => void refresh()} onSignOut={signOut} />}
    <div hidden={!!error}>{loading ? <AppLoader /> : settings ? <InventoryProvider>{children}</InventoryProvider> : null}</div>
  </>;
}

function AppLoader() {
  return <div className="app-loader" role="status">
    <span className="brand-mark"><StockLedgerMark animated size={48} /></span>
    <span className="sr-only">Restoring session</span>
  </div>;
}
