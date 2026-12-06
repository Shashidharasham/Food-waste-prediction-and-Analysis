import { useEffect, useState } from 'react';
import {
  BarChart3,
  Calculator,
  Database,
  History,
  LayoutDashboard,
  Menu,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import DashboardPage from './pages/DashboardPage.tsx';
import DatasetPage from './pages/DatasetPage.tsx';
import AnalyticsPage from './pages/AnalyticsPage.tsx';
import PredictPage from './pages/PredictPage.tsx';
import SimulatorPage from './pages/SimulatorPage.tsx';
import HistoryPage from './pages/HistoryPage.tsx';

type RouteKey =
  | 'dashboard'
  | 'dataset'
  | 'analytics'
  | 'predict'
  | 'simulator'
  | 'history';

const ROUTE_META: Record<
  RouteKey,
  { path: string; navLabel: string; pageTitle: string }
> = {
  dashboard: {
    path: '/',
    navLabel: 'Overview',
    pageTitle: 'Overview Dashboard',
  },
  dataset: {
    path: '/dataset',
    navLabel: 'Dataset',
    pageTitle: 'Dataset (20,000 Rows)',
  },
  analytics: {
    path: '/analytics',
    navLabel: 'Exploratory Trends',
    pageTitle: 'Exploratory Trends',
  },
  predict: {
    path: '/predict',
    navLabel: 'Live Predictor',
    pageTitle: 'Live Waste Predictor',
  },
  simulator: {
    path: '/simulator',
    navLabel: 'Policy Simulator',
    pageTitle: 'Intervention Simulator',
  },
  history: {
    path: '/history',
    navLabel: 'Prediction History',
    pageTitle: 'Prediction History',
  },
};

function resolveRouteFromPath(pathname: string): RouteKey {
  if (pathname.startsWith('/dataset')) return 'dataset';
  if (pathname.startsWith('/analytics')) return 'analytics';
  if (pathname.startsWith('/predict')) return 'predict';
  if (pathname.startsWith('/simulator')) return 'simulator';
  if (pathname.startsWith('/history')) return 'history';
  return 'dashboard';
}

export default function App() {
  const [route, setRoute] = useState<RouteKey>(() =>
    resolveRouteFromPath(window.location.pathname)
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    const onPopState = () => {
      setRoute(resolveRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigate(nextRoute: RouteKey) {
    const targetPath = ROUTE_META[nextRoute].path;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(nextRoute);
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  const navItems: Array<{ key: RouteKey; icon: typeof LayoutDashboard }> = [
    { key: 'dashboard', icon: LayoutDashboard },
    { key: 'dataset', icon: Database },
    { key: 'analytics', icon: BarChart3 },
    { key: 'predict', icon: Calculator },
    { key: 'simulator', icon: SlidersHorizontal },
    { key: 'history', icon: History },
  ];

  const activeMeta = ROUTE_META[route];

  return (
    <div className="min-h-screen bg-[#F7F9F8] text-[#11181C]">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Fixed Left Navigation Rail */}
      <aside
        aria-label="Primary navigation"
        className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col justify-between bg-[#0F1714] px-3.5 py-5 text-white transition-transform duration-200 lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="flex items-center justify-between px-2.5 pb-6">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('dashboard');
              }}
              className="font-semibold tracking-tight text-white"
              style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}
            >
              Food Waste Platform
            </a>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="rounded-md p-1 text-slate-300 hover:bg-white/10 lg:hidden"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav className="space-y-1">
            {navItems.map(({ key, icon: Icon }) => {
              const item = ROUTE_META[key];
              const isActive = route === key;
              return (
                <a
                  key={key}
                  href={item.path}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(key);
                  }}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#0F766E] text-white'
                      : 'text-[#C7D4CE] hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.navLabel}</span>
                </a>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-white/10 px-2.5 pt-4 text-[11px] leading-relaxed text-[#9BAEA6]">
          <p>India 28-State Dataset · 20,000 Rows</p>
          <p className="font-mono">SQLite DB · Plotly · SHAP</p>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex min-h-screen flex-col lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#E4E7EC] bg-white px-4 sm:px-7">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg border border-[#E4E7EC] p-1.5 text-[#11181C] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-[#526066]">Food Waste Platform</span>
              <span className="text-[#526066]" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#11181C]">
                {activeMeta.pageTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {route === 'dataset' ? (
              <a
                href="/api/dataset/download"
                download="indian_state_food_waste_20000.csv"
                className="inline-flex items-center rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#115E59]"
              >
                Download CSV
              </a>
            ) : route === 'history' ? (
              <a
                href="/api/export"
                className="inline-flex items-center rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#115E59]"
              >
                Export CSV
              </a>
            ) : (
              <button
                type="button"
                onClick={() => navigate('predict')}
                className="inline-flex items-center rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#115E59]"
              >
                Run Prediction
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 p-4 sm:p-7">
          {route === 'dashboard' && <DashboardPage />}
          {route === 'dataset' && <DatasetPage />}
          {route === 'analytics' && <AnalyticsPage />}
          {route === 'predict' && <PredictPage />}
          {route === 'simulator' && <SimulatorPage />}
          {route === 'history' && <HistoryPage />}
        </main>
      </div>
    </div>
  );
}
