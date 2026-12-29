import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { Route, Switch, useLocation } from 'wouter-preact'

import { Button } from './components/ui/button';
import { TooltipProvider } from './components/ui/tooltip';

import './index.css'

const SpiderGame = lazy(() => import('./components/spider/SpiderGame'));
const KlondikeGame = lazy(() => import('./components/klondike/KlondikeGame'));

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');

function Landing() {
    const [, navigate] = useLocation();

    return (
        <div className='flex flex-col gap-1.5 w-full h-screen justify-center items-center'>
            <h1 className='text-7xl font-extrabold tracking-tight text-primary drop-shadow-sm'>sqlitaire</h1>
            <h2 className='text-2xl text-center'>a solitaire game collection</h2>
            <div className='flex flex-col gap-2'>
                <Button variant='outline' className='w-72' onClick={() => navigate('/spider')}>Spider Solitare</Button>
                <Button variant='outline' className='w-72' onClick={() => navigate('/klondike')}>Klondike Solitare</Button>
            </div>
        </div>
    );
}

function App() {
    return <TooltipProvider>
        <Suspense fallback={null}>
            <Switch>
                <Route path='/' component={Landing} />

                <Route path='/spider' component={SpiderGame} />
                <Route path='/klondike' component={KlondikeGame} />

                <Route>
                    <div className='flex flex-col justify-center items-center gap-2 h-screen w-screen'>
                        <h1 className='text-4xl font-extrabold tracking-tight text-primary drop-shadow-sm'>sqlitaire</h1>
                        <h2>404 not found</h2>
                    </div>
                </Route>
            </Switch>
        </Suspense>
    </TooltipProvider>
};

createRoot(document.getElementById('root')!).render(<App />);