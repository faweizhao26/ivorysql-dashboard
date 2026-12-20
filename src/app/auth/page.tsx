'use client';

import { useEffect, useState } from 'react';
import { safeReturnPath } from '@/lib/session-response';

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  admin_required: '该页面仅限管理员访问，请使用管理密码登录',
  server_not_configured: '服务端尚未配置访问密码，请联系管理员',
};

export default function AuthPage() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('error');
    if (code && AUTH_ERROR_MESSAGES[code]) {
      setError(AUTH_ERROR_MESSAGES[code]);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const data = await res.json();

      if (res.ok) {
        window.location.href = safeReturnPath(new URLSearchParams(window.location.search).get('redirect'), data.level);
      } else {
        setError(data.error || '密码错误');
      }
    } catch {
      setError('发生错误，请重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100dvh-96px)] flex items-center justify-center p-4">
      <div className="card p-8 sm:p-10 w-full max-w-md shadow-sm">
        <div className="text-center mb-8">
          <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-[var(--accent-solid)] flex items-center justify-center">
            <span className="text-white font-bold text-xl">I</span>
          </div>
          <h1 className="text-2xl font-bold text-primary mb-2">IvorySQL 数据中心</h1>
          <p className="text-secondary text-sm">请输入密码访问</p>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="mb-6">
            <input
              type="password"
              aria-label="访问密码"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="输入密码"
              className="w-full px-4 py-3 rounded-lg text-base transition-colors"
              autoFocus
            />
          </div>

          {error && (
            <div role="alert" className="bg-red-500/10 text-red-400 p-3 rounded-lg mb-4 text-sm text-center border border-red-500/20">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !password}
            className="w-full py-3 text-base font-semibold rounded-lg btn-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? '验证中...' : '进入面板'}
          </button>
        </form>

        <div className="mt-6 p-4 rounded-lg bg-[var(--field-bg)] border border-[var(--card-border)]">
          <p className="text-xs text-slate-500 mb-1">
            <span className="text-slate-400 font-medium">布道者密码：</span>仅查看布道者数据
          </p>
          <p className="text-xs text-slate-500 mb-1">
            <span className="text-slate-400 font-medium">全站查看密码：</span>只读，可查看公开运营看板（不含后台与运营报告）
          </p>
          <p className="text-xs text-slate-500">
            <span className="text-slate-400 font-medium">管理密码：</span>完整权限，可编辑数据
          </p>
        </div>
      </div>
    </div>
  );
}
