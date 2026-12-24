import React, { useState } from 'react';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  AlertCircle,
  Languages,
  Cloud,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { isSupabaseConfigured } from '../../utils/supabaseClient';

export const FirebaseAuthGate: React.FC = () => {
  const {
    loginWithEmail,
    authError,
    clearAuthError,
    language,
    setLanguage,
    settings,
    isOnline,
  } = useApp();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const supabaseConfigured = isSupabaseConfigured();
  const displayError = localError || authError;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    if (!supabaseConfigured) {
      setLocalError(
        language === 'bn'
          ? 'Supabase এখনো কনফিগার করা হয়নি। VITE_SUPABASE_URL ও VITE_SUPABASE_ANON_KEY সেট করুন।'
          : 'Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
      );
      return;
    }

    if (!email.trim() || !password) {
      setLocalError(
        language === 'bn'
          ? 'ইমেইল এবং পাসওয়ার্ড দিন।'
          : 'Please enter both email and password.'
      );
      return;
    }

    setSubmitting(true);
    const res = await loginWithEmail(email, password);
    setSubmitting(false);
    if (!res.success && res.error) {
      setLocalError(res.error);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4 relative overflow-y-auto">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.08),transparent_60%)]" />

      <div className="fixed top-4 right-4 z-20">
        <button
          type="button"
          onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors"
        >
          <Languages className="w-3.5 h-3.5 text-emerald-400" />
          <span>{language === 'en' ? 'বাংলা' : 'English'}</span>
        </button>
      </div>

      <div className="w-full max-w-md relative z-10 space-y-5 my-8">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center text-slate-950 font-black text-xl shadow-lg shadow-emerald-500/20">
            BM
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            {settings.business_name || 'Business Mind'}
          </h1>
          <p className="text-xs text-slate-400">
            {language === 'bn'
              ? 'Supabase ক্লাউড অ্যাকাউন্ট দিয়ে সাইন ইন করুন'
              : 'Sign in with your Supabase Cloud Account'}
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-slate-900/95 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
          <div className="px-5 py-3 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center gap-2.5 text-xs">
            <Cloud className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="text-slate-300 leading-relaxed">
              <strong className="text-emerald-300 block">
                {language === 'bn' ? 'Supabase Auth লগইন' : 'Supabase Authentication'}
              </strong>
              <span className="text-[11px] text-slate-400">
                {language === 'bn'
                  ? 'লোকাল লগইন ও পিন বন্ধ করা হয়েছে। আপনার Supabase ইমেইল ও পাসওয়ার্ড ব্যবহার করুন।'
                  : 'Use the email and password registered in Supabase Authentication.'}
              </span>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4 text-xs">
            {!supabaseConfigured && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  {language === 'bn'
                    ? 'VITE_SUPABASE_URL এবং VITE_SUPABASE_ANON_KEY এনভায়রনমেন্ট ভ্যারিয়েবল সেট করা নেই।'
                    : 'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not configured yet.'}
                </span>
              </div>
            )}

            {!isOnline && supabaseConfigured && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  {language === 'bn'
                    ? 'ইন্টারনেট সংযোগ নেই। প্রথমবার সাইন ইন করতে অনলাইনে আসুন।'
                    : 'You are currently offline. Connect to the internet to sign in.'}
                </span>
              </div>
            )}

            {displayError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{displayError}</span>
              </div>
            )}

            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label className="block text-slate-300 font-medium mb-1.5">
                  {language === 'bn' ? 'ইমেইল এড্রেস' : 'Email Address'}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white font-mono focus:border-emerald-500 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1.5">
                  {language === 'bn' ? 'পাসওয়ার্ড' : 'Password'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-10 py-2.5 text-sm text-white font-mono focus:border-emerald-500 focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !supabaseConfigured || !isOnline}
                className="w-full py-2.5 px-4 rounded-xl font-bold text-sm bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 shadow-lg shadow-emerald-500/20 transition-all flex items-center justify-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                <span>
                  {submitting
                    ? language === 'bn'
                      ? 'যাচাই করা হচ্ছে...'
                      : 'Signing In...'
                    : language === 'bn'
                    ? 'সাইন ইন করুন'
                    : 'Sign In'}
                </span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
