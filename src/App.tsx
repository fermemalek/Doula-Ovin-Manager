import { useAlarms } from './useAlarms';
import { useState, useEffect } from 'react';
import { initCloudSync } from './cloud/cloudSync';
import { runSafeV12Migration } from './utils/migration';
import { NewPurchaseForm } from './purchase/NewPurchaseForm';
import { BirthDeclarationForm } from './birth/BirthDeclarationForm';
import { DashboardHome } from './DashboardHome';
import { StockList } from './StockList';
import { CreateLotForm } from './lot/CreateLotForm';
import { LotListView } from './lot/LotListView';
import { GrowthTrackingView } from './birth/GrowthTrackingView';
import { RemindersView } from './RemindersView';
import { IngredientLibrary } from './nutrition/IngredientLibrary';
import { FormulaFactory } from './nutrition/FormulaFactory';
import { DailyTasksView } from './DailyTasksView';
import { VetSpaceView } from './vet/VetSpaceView';
import { StatsView } from './StatsView';
import { ObservationsView } from './vet/ObservationsView';
import { FeedStockAndBoardingView } from './stock/FeedStockAndBoardingView';

import { LanguageProvider, useLanguage } from './context/LanguageContext';

type ViewType = 'home' | 'achat' | 'naissance' | 'stock' | 'lot' | 'lots' | 'growth' | 'reminders' | 'nutrition-lib' | 'formula-factory' | 'daily-tasks' | 'vet' | 'stats' | 'observations' | 'feed-stock';

export default function App() {
  return (
    <LanguageProvider>
      <MainApp />
    </LanguageProvider>
  );
}

function MainApp() {
  const [currentView, setCurrentView] = useState<ViewType>('home');
  const [feedStockInitialTab, setFeedStockInitialTab] = useState<'stocks' | 'sorties' | 'pensions'>('stocks');
  const [growthTarget, setGrowthTarget] = useState<{ animalId: string; targetPesee: 'P30' | 'P90' } | null>(null);
  const [birthMotherId, setBirthMotherId] = useState<string | null>(null);
  useAlarms((action) => {
    if (action?.targetView === 'naissance') {
      setBirthMotherId(action.motherId ?? null);
      setCurrentView('naissance');
    } else {
      setCurrentView('reminders');
    }
  });
  useEffect(() => {
    void runSafeV12Migration().finally(() => {
      initCloudSync();
    });
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [currentView]);
  const { isRtl } = useLanguage();

  if (currentView === 'daily-tasks') {
    return (
      <div className="relative">
        <button onClick={() => setCurrentView('home')} className={`absolute top-4 ${isRtl ? 'right-4' : 'left-4'} z-50 bg-white p-2 rounded-full shadow-lg border border-gray-200 active:scale-95 transition-transform`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-800" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <DailyTasksView
          onOpenDailyDistribution={() => {
            setFeedStockInitialTab('sorties');
            setCurrentView('feed-stock');
          }}
        />
      </div>
    );
  }

  if (currentView === 'formula-factory') {
    return (
      <div className="relative">
        <button onClick={() => setCurrentView('home')} className={`absolute top-4 ${isRtl ? 'right-4' : 'left-4'} z-50 bg-white p-2 rounded-full shadow-lg border border-gray-200 active:scale-95 transition-transform`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-800" style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <FormulaFactory onNavigate={setCurrentView} />
      </div>
    );
  }

  // Si on est sur un formulaire, on affiche un petit bouton "Retour" fixe en haut pour revenir à l'accueil
  if (currentView === 'nutrition-lib') {
    return (
      <div className="relative">
        <button onClick={() => setCurrentView('home')} className={`absolute top-4 ${isRtl ? 'right-4' : 'left-4'} z-50 bg-white p-2 rounded-full shadow-lg border border-gray-200 active:scale-95 transition-transform`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-800" style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <IngredientLibrary onNavigate={setCurrentView} />
      </div>
    );
  }

  if (currentView === 'achat') {
    return (
      <div className="relative">
        <button onClick={() => setCurrentView('home')} className={`absolute top-4 ${isRtl ? 'right-4' : 'left-4'} z-50 bg-white p-2 rounded-full shadow-lg border border-gray-200 active:scale-95 transition-transform`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-800" style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <NewPurchaseForm />
      </div>
    );
  }

  if (currentView === 'naissance') {
    return (
      <div className="relative">
        <button onClick={() => { setBirthMotherId(null); setCurrentView('home'); }} className={`absolute top-4 ${isRtl ? 'right-4' : 'left-4'} z-50 bg-white p-2 rounded-full shadow-lg border border-gray-200 active:scale-95 transition-transform`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-800" style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <BirthDeclarationForm
          initialMotherId={birthMotherId}
          onConsumeInitialMother={() => setBirthMotherId(null)}
        />
      </div>
    );
  }

  if (currentView === 'stock') {
    return (
      <div className="relative">
        <button onClick={() => setCurrentView('home')} className={`absolute top-4 ${isRtl ? 'right-4' : 'left-4'} z-50 bg-white p-2 rounded-full shadow-lg border border-gray-200 active:scale-95 transition-transform`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-800" style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <StockList />
      </div>
    );
  }

  if (currentView === 'lot') {
    return (
      <div className="relative">
        <button onClick={() => setCurrentView('home')} className={`absolute top-4 ${isRtl ? 'right-4' : 'left-4'} z-50 bg-white p-2 rounded-full shadow-lg border border-gray-200 active:scale-95 transition-transform`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-800" style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <CreateLotForm />
      </div>
    );
  }
  if (currentView === 'lots') {
    return (
      <div className="relative">
        <button onClick={() => setCurrentView('home')} className={`absolute top-4 ${isRtl ? 'right-4' : 'left-4'} z-50 bg-white p-2 rounded-full shadow-lg border border-gray-200 active:scale-95 transition-transform`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-800" style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <LotListView />
      </div>
    );
  }
  if (currentView === 'growth') {
    return (
      <div className="relative">
        <button onClick={() => { setGrowthTarget(null); setCurrentView('home'); }} className={`absolute top-4 ${isRtl ? 'right-4' : 'left-4'} z-50 bg-white p-2 rounded-full shadow-lg border border-gray-200 active:scale-95 transition-transform`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-800" style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <GrowthTrackingView
          initialAnimalId={growthTarget?.animalId}
          initialFocusPesee={growthTarget?.targetPesee}
          onConsumeInitialTarget={() => setGrowthTarget(null)}
        />
      </div>
    );
  }
  if (currentView === 'reminders') {
    return (
      <div className="relative">
        <button onClick={() => setCurrentView('home')} className={`absolute top-4 ${isRtl ? 'right-4' : 'left-4'} z-50 bg-white p-2 rounded-full shadow-lg border border-gray-200 active:scale-95 transition-transform`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-800" style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <RemindersView
          onOpenGrowthForAnimal={(animalId, targetPesee) => {
            setGrowthTarget({ animalId, targetPesee });
            setCurrentView('growth');
          }}
          onOpenBirthForMother={(motherId) => {
            setBirthMotherId(motherId);
            setCurrentView('naissance');
          }}
          onOpenFeedStock={() => setCurrentView('feed-stock')}
        />
      </div>
    );
  }

  if (currentView === 'feed-stock') {
    return (
      <FeedStockAndBoardingView
        initialTab={feedStockInitialTab}
        onBack={() => {
          setFeedStockInitialTab('stocks');
          setCurrentView('home');
        }}
      />
    );
  }

  if (currentView === 'vet') {
    return <VetSpaceView onBack={() => setCurrentView('home')} />;
  }

  if (currentView === 'stats') {
    return <StatsView onBack={() => setCurrentView('home')} />;
  }

  if (currentView === 'observations') {
    return <ObservationsView onBack={() => setCurrentView('home')} />;
  }

  // Vue par défaut : l'Accueil
  return <DashboardHome onOpenForm={(type) => setCurrentView(type)} />;
}

