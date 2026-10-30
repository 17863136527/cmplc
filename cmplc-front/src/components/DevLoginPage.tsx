import { useEffect, useState, type FormEvent } from "react";
import { getCaptcha, getDevUserInfo, legacyLogin, loginChangePassword } from "../devLogin";
import "../App.css";
import "./DevLoginPage.css";

type DevLoginPageProps = {
  onSuccess: () => void;
};

export function DevLoginPage({ onSuccess }: DevLoginPageProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [captchaKey, setCaptchaKey] = useState("");
  const [captchaImage, setCaptchaImage] = useState("");
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [firstLogin, setFirstLogin] = useState(false);
  const [accessToken, setAccessToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const refreshCaptcha = async () => {
    setCaptchaLoading(true);
    try {
      const data = await getCaptcha();
      setCaptchaImage(data.image_base || "");
      setCaptchaKey(String(data.key ?? ""));
      setCaptcha("");
      if (!data.image_base) {
        setError("验证码数据为空");
      }
    } catch (err) {
      setCaptchaImage("");
      setCaptchaKey("");
      setError(err instanceof Error ? err.message : "验证码加载失败，请点击重试");
    } finally {
      setCaptchaLoading(false);
    }
  };

  useEffect(() => {
    void refreshCaptcha();
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const account = username.trim();
    const secret = password.trim();
    if (!account || !secret) {
      setError("请输入账号和密码");
      return;
    }
    if (!captcha.trim()) {
      setError("请输入验证码");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const tokens = await legacyLogin({
        username: account,
        password: secret,
        captcha: captcha.trim(),
        captchaKey,
      });
      const profile = await getDevUserInfo(tokens.access);
      if ((profile.pwd_change_count ?? 1) === 0) {
        setAccessToken(tokens.access);
        setFirstLogin(true);
        setError("首次登录请先修改密码");
        return;
      }
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败，请检查账号、密码和验证码");
      await refreshCaptcha();
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (event: FormEvent) => {
    event.preventDefault();
    const next = newPassword.trim();
    const again = confirmPassword.trim();
    if (!next || !again) {
      setError("请填写新密码");
      return;
    }
    if (next !== again) {
      setError("两次密码不一致");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await loginChangePassword({
        username: username.trim(),
        password: next,
        passwordRegain: again,
      }, accessToken);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "修改密码失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dev-login-page">
      <form className="dev-login-card" onSubmit={firstLogin ? handleChangePassword : handleSubmit}>
        <div className="dev-login-brand">
          <span className="brand-badge">DEV</span>
          <h1>农机认证法规开发登录</h1>
          <p>仅本地开发使用。账号走用户服务登录（MD5 密码 + 验证码）。正式环境请走门户登录。</p>
        </div>
        {error && <p className="dev-login-error">{error}</p>}
        {firstLogin ? (
          <>
            <label className="form-group">
              账号
              <input className="form-control" value={username} readOnly />
            </label>
            <label className="form-group">
              新密码
              <input className="form-control" type="password" value={newPassword} autoComplete="new-password" onChange={(event) => setNewPassword(event.target.value)} />
            </label>
            <label className="form-group">
              确认新密码
              <input className="form-control" type="password" value={confirmPassword} autoComplete="new-password" onChange={(event) => setConfirmPassword(event.target.value)} />
            </label>
            <button className="btn btn-primary dev-login-submit" type="submit" disabled={loading}>
              {loading ? "提交中…" : "提交并登录"}
            </button>
          </>
        ) : (
          <>
            <label className="form-group">
              账号
              <input className="form-control" value={username} autoComplete="username" onChange={(event) => setUsername(event.target.value)} />
            </label>
            <label className="form-group">
              密码
              <input className="form-control" type="password" value={password} autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} />
            </label>
            <label className="form-group">
              验证码
              <div className="captcha-row">
                <input className="form-control" value={captcha} maxLength={8} onChange={(event) => setCaptcha(event.target.value)} />
                <button className="captcha-trigger" type="button" title="点击刷新验证码" disabled={captchaLoading} onClick={() => void refreshCaptcha()}>
                  {captchaImage ? <img src={captchaImage} alt="验证码" /> : <span>{captchaLoading ? "加载中…" : "点击刷新"}</span>}
                </button>
              </div>
            </label>
            <button className="btn btn-primary dev-login-submit" type="submit" disabled={loading}>
              {loading ? "登录中…" : "登录"}
            </button>
          </>
        )}
      </form>
    </div>
  );
}
