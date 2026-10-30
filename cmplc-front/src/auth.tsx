import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { fetchCurrentUser, redirectToLogin } from "./api";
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

  useEffect(() => {
    if (isDevLoginEnabled() && !getCookieToken(AUTH_COOKIE_NAME)) {
      setShowLogin(true);
      setState((current) => ({ ...current, ready: true, canEdit: false }));
      return;
    }
    fetchCurrentUser()
      .then((user) => {
        setShowLogin(false);
        setState({
          ready: true,
          canEdit: user.can_edit,
          name: user.name || user.username,
          username: user.username,
          department: user.department || "",
        });
      })
      .catch(() => {
        if (isDevLoginEnabled()) {
          setShowLogin(true);
          setState((current) => ({ ...current, ready: true, canEdit: false }));
          return;
        }
        redirectToLogin();
        setState((current) => ({ ...current, ready: true }));
      });
  }, [session]);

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
