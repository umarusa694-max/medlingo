import React, { useState } from 'react';
import { 
  Globe, 
  Sun,  
  Moon,
  LayoutGrid, 
  Camera, 
  Search, 
  Languages,
  History as HistoryIcon, 
  Settings as SettingsIcon,
  ClipboardCheck,
  Menu, 
  X, 
  LogIn,
  LogOut,
  Wifi,
  WifiOff,
  RefreshCw,
  Download
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useConnectivity } from '../../context/ConnectivityContext';
import { LanguageModal } from './LanguageModal';
import { SignOutModal } from './SignOutModal';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ activeTab, setActiveTab }) => {
  const { language, setLanguage, currentLanguageName, currentLanguageNative, t, isRTL } = useLanguage();
  const { user, logout } = useAuth();
  const { theme, isDark, toggleTheme } = useTheme();
  const { status: connectivityStatus, canInstallPwa, promptPwaInstall, checkConnection } = useConnectivity();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLangModalOpen, setIsLangModalOpen] = useState(false);
  const [isSignOutModalOpen, setIsSignOutModalOpen] = useState(false);

  const isAuthenticated = Boolean(user && !user.isGuest && user.emailVerified);

  const navItems = isAuthenticated
    ? [
        { id: 'dashboard', label: t('navDashboard'), icon: LayoutGrid },
        { id: 'scanner', label: t('navPrescriptions'), icon: Camera },
        { id: 'search', label: t('navSearch'), icon: Search },
        { id: 'translator', label: t('navTranslate'), icon: Languages },
        { id: 'history', label: t('navHistory'), icon: HistoryIcon },
        ...(user?.role === 'pharmacist'
          ? [{ id: 'pharmacist', label: t('navPharmacistQueue'), icon: ClipboardCheck }]
          : []),
        { id: 'settings', label: t('navSettings'), icon: SettingsIcon },
      ]
    : [];

  const handleNavClick = (id: string) => {
    setActiveTab(id);
    setMobileMenuOpen(false);
  };

  const handleLogout = () => {
    setMobileMenuOpen(false);
    setIsSignOutModalOpen(true);
  };

  const confirmLogout = async () => {
    await logout();
    setIsSignOutModalOpen(false);
    setMobileMenuOpen(false);
    setActiveTab('login');
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-white/95 dark:bg-[#0b1224]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3)] transition-colors duration-200">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            
            {/* LEFT SIDE: Brand Logo + Language Button + Theme Button */}
            <div className="flex items-center gap-2.5 sm:gap-3.5">
              
              {/* MedLingo AI Logo & Title */}
              <div 
                onClick={() => handleNavClick(isAuthenticated ? 'dashboard' : 'login')} 
                className="flex items-center gap-2.5 cursor-pointer select-none group"
              >
                {/* Custom 3D MedLingo AI App Icon */}
                <div className="relative w-10 h-10 rounded-xl flex items-center justify-center group-hover:scale-105 transition-transform duration-300 shrink-0">
                  <img
                    src="/icons/icon-192.png"
                    alt="MedLingo AI"
                    width={40}
                    height={40}
                    className="w-10 h-10 rounded-xl object-contain drop-shadow-[0_2px_8px_rgba(29,97,242,0.35)]"
                  />
                </div>

                {/* Text branding */}
                <div className="flex flex-col justify-center">
                  <div className="flex items-center">
                    <span className="font-extrabold text-base text-slate-900 dark:text-white tracking-tight leading-none">
                      MedLingo <span className="text-[#1d61f2]">AI</span>
                    </span>
                  </div>
                  <span className="text-[9px] font-bold tracking-wider text-slate-400 dark:text-slate-400 uppercase mt-0.5 leading-none">
                    {t('clinicalTranslator')}
                  </span>
                </div>
              </div>

              {/* Language Selector Button */}
              <button
                type="button"
                onClick={() => setIsLangModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200/70 dark:bg-slate-800/90 dark:hover:bg-slate-700/80 border border-slate-200/90 dark:border-slate-700/80 transition-colors cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200"
                title={t('selectAppLanguage')}
              >
                <Globe className="w-3.5 h-3.5 text-[#1d61f2] shrink-0" />
                <span className="text-[12px]">
                  {language === 'en' ? 'English' : `${currentLanguageName} (${currentLanguageNative})`}
                </span>
              </button>

              {/* Theme Button */}
              <button
                type="button"
                onClick={toggleTheme}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200/70 dark:bg-slate-800/90 dark:hover:bg-slate-700/80 border border-slate-200/90 dark:border-slate-700/80 flex items-center justify-center transition-colors cursor-pointer text-slate-600 dark:text-amber-400 shrink-0"
                title={t('toggleTheme')}
              >
                {isDark ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-slate-600" />
                )}
              </button>

              {/* Compact Connectivity Status Indicator */}
              <button
                type="button"
                onClick={() => {
                  checkConnection();
                }}
                data-testid="connectivity-badge"
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer shrink-0 ${
                  connectivityStatus === 'online'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                    : connectivityStatus === 'reconnecting'
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
                }`}
                title={t('connectivityCheckTitle')}
              >
                {connectivityStatus === 'online' ? (
                  <Wifi className="w-3 h-3" />
                ) : connectivityStatus === 'reconnecting' ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : (
                  <WifiOff className="w-3 h-3" />
                )}
                <span>
                  {connectivityStatus === 'online'
                    ? t('statusOnline')
                    : connectivityStatus === 'reconnecting'
                      ? t('statusReconnecting')
                      : t('statusOffline')}
                </span>
              </button>

              {/* Optional PWA Install Button */}
              {canInstallPwa && (
                <button
                  type="button"
                  onClick={() => {
                    promptPwaInstall();
                  }}
                  className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                  title={t('pwaInstallBtn')}
                >
                  <Download className="w-3 h-3" />
                  <span>{t('pwaInstallBtn')}</span>
                </button>
              )}
            </div>

            {/* RIGHT SIDE: Navigation Pill Container (Desktop) */}
            <nav className="hidden lg:flex items-center">
              {isAuthenticated && (
                <div className="bg-slate-100/80 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-full p-1 flex items-center gap-1 shadow-inner dark:shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)]">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => handleNavClick(item.id)}
                        className={`relative flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs transition-all duration-200 cursor-pointer ${
                          isActive
                            ? 'bg-white dark:bg-[#1e293b] text-[#1d61f2] dark:text-blue-400 font-semibold shadow-sm border border-slate-200/60 dark:border-slate-700'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-slate-800/60 font-medium'
                        }`}
                      >
                        <Icon className={`w-3.5 h-3.5 transition-transform duration-200 ${isActive ? 'text-[#1d61f2] scale-110' : 'text-slate-400'}`} />
                        <span>{item.label}</span>
                        {isActive && (
                          <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-blue-500 animate-scale-in" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Sign In / Logout */}
              {!isAuthenticated ? (
                <div className="flex items-center gap-2 ml-3">
                  <button
                    onClick={() => handleNavClick('login')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === 'login' || activeTab === 'signup' || activeTab === 'forgot-password'
                        ? 'bg-[#1d61f2] text-white'
                        : 'bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700'
                    }`}
                    title={t('navLogin')}
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{t('navLogin')}</span>
                  </button>
                  {user && !user.isGuest && (
                    <button
                      onClick={handleLogout}
                      className="p-1.5 rounded-full text-slate-400 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      title={`${t('navLogout')} (${user.displayName || user.email})`}
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleLogout}
                  data-testid="navbar-logout-btn"
                  className="ml-3 p-1.5 rounded-full text-slate-400 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  title={`${t('navLogout')} (${user?.displayName || user?.email})`}
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </nav>

            {/* Mobile Hamburger Toggle Button */}
            <div className="flex items-center lg:hidden">
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label={t('toggleMenu')}
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>

          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0b1224]/95 px-4 pt-3 pb-5 space-y-1.5 shadow-xl animate-fade-in">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-[#1d61f2] dark:text-blue-400 border border-blue-100 dark:border-blue-900/50'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-[#1d61f2]' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between px-3.5 py-2 rounded-xl text-xs bg-slate-100 dark:bg-slate-800/80">
                <span className="text-slate-600 dark:text-slate-300 font-medium">{t('connectionStatusLabel')}</span>
                <button
                  type="button"
                  onClick={() => checkConnection()}
                  className={`inline-flex items-center gap-1 font-bold ${
                    connectivityStatus === 'online'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : connectivityStatus === 'reconnecting'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {connectivityStatus === 'online' ? (
                    <Wifi className="w-3.5 h-3.5" />
                  ) : connectivityStatus === 'reconnecting' ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <WifiOff className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {connectivityStatus === 'online'
                      ? t('statusOnline')
                      : connectivityStatus === 'reconnecting'
                        ? t('statusReconnecting')
                        : t('statusOffline')}
                  </span>
                </button>
              </div>
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  setIsLangModalOpen(true);
                }}
                className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl text-xs text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-700/80"
              >
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#1d61f2]" />
                  <span>{t('selectAppLanguage')}</span>
                </div>
                <span className="text-[#1d61f2] dark:text-blue-400 font-bold">
                  {language === 'en' ? 'English' : `${currentLanguageName} (${currentLanguageNative})`}
                </span>
              </button>
            </div>

            {!isAuthenticated ? (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between px-2 text-xs">
                <button
                  onClick={() => handleNavClick('login')}
                  className="inline-flex items-center gap-1.5 text-[#1d61f2] dark:text-blue-400 hover:underline font-semibold cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{t('navLogin')}</span>
                </button>
                {user && !user.isGuest && (
                  <button
                    onClick={handleLogout}
                    className="text-red-500 hover:underline font-semibold cursor-pointer"
                  >
                    {t('navLogout')}
                  </button>
                )}
              </div>
            ) : (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between px-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">{user?.displayName || user?.email}</span>
                <button
                  type="button"
                  onClick={handleLogout}
                  data-testid="mobile-logout-btn"
                  className="text-red-500 hover:underline font-semibold cursor-pointer"
                >
                  {t('navLogout')}
                </button>
              </div>
            )}
          </div>
        )}
      </header>


      {/* Glassmorphism Language Selection Modal */}
      <LanguageModal
        isOpen={isLangModalOpen}
        onClose={() => setIsLangModalOpen(false)}
        selectedLanguage={language}
        onSelectLanguage={(code) => setLanguage(code)}
        t={t}
      />

      {/* Sign Out Confirmation Modal */}
      <SignOutModal
        isOpen={isSignOutModalOpen}
        onCancel={() => setIsSignOutModalOpen(false)}
        onConfirm={confirmLogout}
      />
    </>
  );
};
