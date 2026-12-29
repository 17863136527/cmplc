import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ApiError, fetchCurrentUser, redirectToLogin } from "./api";
import { DevLoginPage } from "./components/DevLoginPage";
import { AUTH_COOKIE_NAME, getCookieToken, isDevLoginEnabled } from "./devLogin";

type AuthState = {
  ready: boolean;
  canEdit: boolean;
  name: string;
  username: string;
  department: string;
};

const AuthContext = createContext<AuthState>({ ready: true, canEdit: true, name: "", username: "", department: "" });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ ready: false, canEdit: false, name: "", username: "", department: "" });
  const [showLogin, setShowLogin] = useState(false);
  const [session, setSession] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [denialMessage, setDenialMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (isDevLoginEnabled() && !getCookieToken(AUTH_COOKIE_NAME)) {
      setShowLogin(true);
      setState((current) => ({ ...current, ready: true, canEdit: false }));
      return;
    }
    fetchCurrentUser()
      .then((user) => {
        if (cancelled) return;
        setShowLogin(false);
        setState({
          ready: true,
          canEdit: user.can_edit,
          name: user.name || user.username,
          username: user.username,
          department: user.department || "",
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 403) {
          setDenialMessage(error.message || "当前账号没有本系统访问权限");
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          if (isDevLoginEnabled()) {
            setShowLogin(true);
            setState((current) => ({ ...current, ready: true, canEdit: false }));
          } else {
            redirectToLogin();
          }
          return;
        }
        setErrorMessage(error instanceof Error ? error.message : String(error));
      });
    return () => { cancelled = true; };
  }, [session]);

  if (denialMessage !== null) {
    return (
      <div role="alert" style={{ padding: 24 }}>
        <p><strong>没有访问权限</strong></p>
        <p>{denialMessage}</p>
      </div>
    );
  }
  if (errorMessage !== null) {
    return (
      <div role="alert" style={{ padding: 24 }}>
        <p>暂时无法确认登录状态，请重试。</p>
        <p>{errorMessage}</p>
        <button type="button" onClick={() => { setErrorMessage(null); setSession((current) => current + 1); }}>重试</button>
      </div>
    );
  }
  if (!state.ready) {
    return <div style={{ padding: 24 }}>正在确认登录状态…</div>;
  }
  if (showLogin) {
    return <DevLoginPage onSuccess={() => { setShowLogin(false); setState((current) => ({ ...current, ready: false })); setSession((current) => current + 1); }} />;
  }
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
