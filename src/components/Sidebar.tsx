import React from 'react';
import { 
  Home,
  Users,
  Sprout,
  HeartPulse,
  Settings,
  Printer
} from 'lucide-react';
import type { TabId } from '../types';

interface SidebarProps {
  currentTab: TabId;
  setCurrentTab: (tab: TabId) => void;
  onPrint: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ currentTab, setCurrentTab, onPrint }) => {
  const menuItems = [
    { id: 'accueil' as TabId, name: 'Accueil', icon: Home },
    { id: 'moutons' as TabId, name: 'Moutons', icon: Users },
    { id: 'rations' as TabId, name: 'Rations', icon: Sprout },
    { id: 'sante' as TabId, name: 'Santé', icon: HeartPulse },
    { id: 'parametres' as TabId, name: 'Paramètres', icon: Settings },
  ];

  return (
    <aside className="w-80 bg-slate-900 text-slate-100 flex flex-col min-h-screen border-r border-slate-800 no-print">
      {/* Brand Header */}
      <div className="p-6 border-b border-slate-800 bg-slate-955 bg-slate-950 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-white shadow-md shadow-primary/20">
          <span className="text-xl">🐑</span>
        </div>
        <div>
          <h1 className="font-bold text-lg leading-tight tracking-wide text-white">Doula Ovin-Manager</h1>
          <span className="text-xs font-semibold text-emerald-500 uppercase tracking-wider">Flock & Nutrition Engine</span>
        </div>
      </div>

      {/* Navigation Groups */}
      <div className="flex-1 p-4 overflow-y-auto space-y-6">
        <div>
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest px-3">Menu Principal</span>
          <nav className="mt-2 space-y-1">
            {menuItems.map(item => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setCurrentTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                    isActive 
                      ? 'bg-primary text-white shadow-lg shadow-primary/20' 
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                  {item.name}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Action Footer */}
      <div className="p-4 border-t border-slate-800 bg-slate-950/60">
        <button 
          onClick={onPrint}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-slate-850 hover:bg-slate-800 text-slate-200 font-medium text-sm transition-all border border-slate-700 hover:border-slate-650"
        >
          <Printer className="w-4 h-4 text-emerald-400" />
          Imprimer le Rapport
        </button>
      </div>
    </aside>
  );
};
