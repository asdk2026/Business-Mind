import React, { useState, useRef, useEffect } from 'react';
import {
  CloudCheck,
  CloudAlert,
  Bell,
  Languages,
  X,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Product } from '../../types';

interface HeaderProps {
  onSelectProduct?: (product: Product) => void;
}

export const Header: React.FC<HeaderProps> = () => {
  const {
    t,
    isOnline,
    syncStatus,
    triggerSyncNow,
    notifications,
    dismissNotification,
    language,
    setLanguage,
    currentUser,
    setShowLoginModal,
  } = useApp();

  const [showNotifications, setShowNotifications] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  // Close notifications popover on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="sticky top-0 z-30 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 px-4 py-2.5 flex items-center justify-between gap-3 text-slate-100">
      {/* Zone 1: Logo & Store Name */}
      <div className="flex items-center gap-2.5 min-w-0 shrink-0">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white font-bold text-sm shadow-sm shrink-0">
          BM
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${
                isOnline ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {isOnline ? t('syncStatusOnline') : t('syncStatusOffline')}
            </span>
          </div>
        </div>
      </div>

      {/* Zone 3: Account, Sync Button, Language Switcher, Notifications */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Firebase Account & Permissions Button */}
        <button
          onClick={() => setShowLoginModal(true)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-white border border-slate-700/60 transition-colors"
          title={
            currentUser
              ? `Signed in as ${currentUser.name} (${currentUser.role})`
              : 'Account & Access'
          }
        >
          {currentUser ? (
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 font-bold text-[9px] flex items-center justify-center border border-emerald-500/40">
                {currentUser.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="font-semibold text-white max-w-[90px] truncate hidden sm:inline">
                {currentUser.name}
              </span>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono">
                {currentUser.role}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1 text-slate-400 hover:text-white">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Account</span>
            </div>
          )}
        </button>

        {/* Sync Status Button */}
        <button
          onClick={triggerSyncNow}
          disabled={syncStatus === 'syncing'}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-white border border-slate-700/60 transition-colors disabled:opacity-50"
          title="Cloud Synchronization"
        >
          {syncStatus === 'synced' ? (
            <CloudCheck className="w-4 h-4 text-emerald-400" />
          ) : (
            <CloudAlert className="w-4 h-4 text-amber-400" />
          )}
          <span className="hidden sm:inline">
            {syncStatus === 'syncing' ? 'Syncing...' : syncStatus === 'synced' ? t('syncStatusSynced') : t('syncNow')}
          </span>
        </button>

        {/* Language switcher */}
        <button
          onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}
          className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/60 transition-colors flex items-center gap-1"
          title="Switch Language (ভাষা পরিবর্তন)"
        >
          <Languages className="w-3.5 h-3.5 text-emerald-400" />
          <span className="font-semibold">{language === 'en' ? 'বাং' : 'EN'}</span>
        </button>

        {/* Notifications Icon & Drawer */}
        <div ref={notifRef} className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 relative transition-colors"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" />
            {notifications.length > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500" />
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 top-full mt-2 w-80 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-3 z-50">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800 mb-2">
                <span className="text-xs font-semibold text-white">{t('notifications')}</span>
                <span className="text-[10px] text-slate-400">{notifications.length} alerts</span>
              </div>
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center">No new notifications</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className="p-2 rounded-lg bg-slate-800/80 border border-slate-700/50 flex items-start justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="text-slate-200 leading-tight">{n.title}</p>
                        <span className="text-[10px] text-slate-500 mt-1 block">{n.time}</span>
                      </div>
                      <button
                        onClick={() => dismissNotification(n.id)}
                        className="text-slate-400 hover:text-white p-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
