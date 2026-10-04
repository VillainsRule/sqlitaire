import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom'

import { Button } from './components/ui/button';
import { TooltipProvider } from './components/ui/tooltip';

import SpiderGame from './components/spider/SpiderGame';
import KlondikeGame from './components/klondike/KlondikeGame';

import './index.css'

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');

function Landing() {
    const navigate = useNavigate();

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
        <BrowserRouter>
            <Routes>
                <Route path='/spider' element={<SpiderGame />} />
                <Route path='/klondike' element={<KlondikeGame />} />

                <Route path='/' element={<Landing />} />

                <Route path='*' element={<div className='flex flex-col justify-center items-center gap-2 h-screen w-screen'>
                    <h1 className='text-4xl font-extrabold tracking-tight text-primary drop-shadow-sm'>sqlitaire</h1>
                    <h2>404 not found</h2>
                </div>} />
            </Routes>
        </BrowserRouter>
    </TooltipProvider>
};

createRoot(document.getElementById('root')!).render(<App />);