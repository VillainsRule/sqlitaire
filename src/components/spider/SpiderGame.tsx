import { useState, useCallback, useRef, useEffect } from 'react';

import { CircleQuestionMark, Icon, Plus, Settings, Undo2 } from 'lucide-react';
import { spider } from '@lucide/lab';

import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '../ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { Switch } from '../ui/switch';
import { ToggleGroup, ToggleGroupItem } from '../ui/toggle-group';

import { CardDown, CardFace, type Card } from '../Cards';

import { generate, applyMove, applyDeckDeal, isWon, isMovableGroup, computeAutocompleteMoves, type SpiderState } from './SpiderController';

interface DragState {
    fromPile: number;
    fromIdx: number;
    cards: Card[];
    x: number;
    y: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
}

const isSelectable = (cards: Card[], fromIdx: number): boolean =>
    cards[fromIdx].faceUp ? isMovableGroup(cards.slice(fromIdx)) : false;

const fixFloatingPoint = (num: number) => Math.round(num * 10000) / 10000;

const CARD_ASPECT = 7 / 5;
const CARD_WIDTH = 22;
const CARD_HEIGHT = fixFloatingPoint(CARD_WIDTH * CARD_ASPECT);
const CARD_SPACING = fixFloatingPoint(CARD_HEIGHT * 1.1);
const CARD_STYLE = { width: `${fixFloatingPoint(CARD_WIDTH * 4)}px`, height: `${fixFloatingPoint(CARD_HEIGHT * 4)}px` };

function PileColumn({
    cards,
    pileIdx,
    drag,
    onPointerDown,
    colRef,
}: {
    cards: Card[];
    pileIdx: number;
    drag: DragState | null;
    onPointerDown: (e: React.PointerEvent, pileIdx: number, cardIdx: number) => void;
    colRef: (el: HTMLDivElement | null) => void;
}) {
    const actuallyDragging = drag != null && (Math.abs(drag.x - drag.startX) > 5 || Math.abs(drag.y - drag.startY) > 5);
    const isDraggingFrom = actuallyDragging && drag?.fromPile === pileIdx;
    const visibleCards = isDraggingFrom ? cards.slice(0, drag!.fromIdx) : cards;

    if (visibleCards.length === 0) return (
        <div
            ref={colRef}
            data-pile={pileIdx}
            className='rounded border-2 border-dashed border-white/20 shrink-0'
            style={{ ...CARD_STYLE }}
        />
    );

    return (
        <div
            ref={colRef}
            data-pile={pileIdx}
            className='relative shrink-0'
            style={{ width: `${CARD_WIDTH * 4}px`, height: `${(cards.length - 1) * 36 + 96}px` }}
        >
            {cards.map((card, i) => {
                const hiddenByDrag = isDraggingFrom && i >= drag!.fromIdx;

                if (!card.faceUp) return (
                    <CardDown key={i} icon={spider} i={i} style={{ top: i * CARD_SPACING, ...CARD_STYLE }} />
                );

                const selectable = isSelectable(cards, i);

                return (
                    <div
                        key={i}
                        className={[
                            'absolute rounded border border-gray-300 z-1',
                            selectable ? 'cursor-grab bg-white' : 'cursor-default bg-gray-200',
                            hiddenByDrag ? 'invisible' : '',
                        ].join(' ')}
                        style={{ top: i * CARD_SPACING, ...CARD_STYLE }}
                        onPointerDown={selectable ? (e) => onPointerDown(e, pileIdx, i) : undefined}
                    >
                        <CardFace card={card} />
                    </div>
                );
            })}
        </div>
    );
}

function DragGhost({ drag }: { drag: DragState }) {
    return (
        <div
            className='fixed pointer-events-none z-50'
            style={{ left: drag.x - drag.offsetX, top: drag.y - drag.offsetY }}
        >
            {drag.cards.map((card, i) => (
                <div key={i} className='absolute rounded border bg-white border-gray-300 shadow-xl' style={{ top: i * 36, ...CARD_STYLE }}>
                    <CardFace card={card} />
                </div>
            ))}
        </div>
    );
}

const hasMouse = window.matchMedia('(pointer: fine)').matches;

function CardDealerDisplay({ dealsLeft, onDeal, canDeal }: { dealsLeft: number; onDeal: () => void; canDeal: boolean }) {
    return (
        <div className='relative h-28 w-72'>
            {new Array(dealsLeft).fill(0).map((_, i) => (
                <Tooltip key={i}>
                    <TooltipTrigger asChild>
                        <CardDown
                            icon={spider}
                            i={i}
                            onClick={() => i === dealsLeft - 1 ? onDeal() : undefined}
                            style={{
                                width: CARD_STYLE.width,
                                height: `${28 * 4}px`,
                                right: i * 24,
                                cursor: (i === dealsLeft - 1 && canDeal) ? 'pointer' : 'default',
                            }}
                        />
                    </TooltipTrigger>

                    {!canDeal && <TooltipContent>you have strict mode enabled, meaning you cannot have empty piles before dealing</TooltipContent>}
                </Tooltip>
            ))}
        </div>
    );
}

function CompletedCardDisplay({ setsCompleted }: { setsCompleted: Card['suit'][] }) {
    return (
        <div className='flex gap-1 h-28 bg-white/20 rounded-sm w-72'>
            {setsCompleted.map((suit, i) => (
                <div key={i} className='rounded border bg-white border-gray-300 shadow-md not-first:-ml-12' style={{ width: CARD_STYLE.width }}>
                    <CardFace card={{ suit, rank: 1, faceUp: true }} />
                </div>
            ))}
        </div>
    );
}

const localStateKey = 'spiderState';
const localHistoryKey = 'spiderHistory';
const localUndosKey = 'spiderUndos';
const localSuitsKey = 'spiderSuits';
const localWinsKey = 'spiderWins';
const localTempAntiInflate = 'spiderTempAntiInflate';
const localNotStrictKey = 'spiderNotStrict';
const localTapToMoveKey = 'spiderTapToMove';

export default function SpiderGame() {
    const [suits, setSuits] = useState<1 | 2 | 4>(() => {
        const ls = localStorage.getItem(localSuitsKey);
        if (ls === '1' || ls === '2' || ls === '4') return Number(ls) as 1 | 2 | 4;
        else return 2;
    });

    useEffect(() => { localStorage.setItem(localSuitsKey, suits.toString()); }, [suits]);

    const [state, setState] = useState<SpiderState>(() => {
        if (localStorage.getItem(localStateKey)) return JSON.parse(localStorage.getItem(localStateKey)!);
        else return generate(suits);
    });

    useEffect(() => { localStorage.setItem(localStateKey, JSON.stringify(state)); }, [state]);

    const [history, setHistory] = useState<SpiderState[]>(() => {
        if (localStorage.getItem(localHistoryKey)) return JSON.parse(localStorage.getItem(localHistoryKey)!);
        else return [];
    });

    useEffect(() => { localStorage.setItem(localHistoryKey, JSON.stringify(history)); }, [history]);

    const [numUndos, setNumUndos] = useState<number>(() => {
        if (localStorage.getItem(localUndosKey)) return JSON.parse(localStorage.getItem(localUndosKey)!);
        else return 0;
    });

    useEffect(() => { localStorage.setItem(localUndosKey, JSON.stringify(numUndos)); }, [numUndos]);

    const [gameWins, setGameWins] = useState<number>(() => {
        if (localStorage.getItem(localWinsKey)) return JSON.parse(localStorage.getItem(localWinsKey)!);
        else return 0;
    });

    useEffect(() => { localStorage.setItem(localWinsKey, JSON.stringify(gameWins)); }, [gameWins]);

    const [isStrictMode, setIsStrictMode] = useState<boolean>(() => !localStorage.getItem(localNotStrictKey));
    const [tapToMove, setTapToMove] = useState<boolean>(() => !!localStorage.getItem(localTapToMoveKey));

    const [drag, setDrag] = useState<DragState | null>(null);
    const pileRefs = useRef<(HTMLDivElement | null)[]>([]);

    useEffect(() => {
        const onVisible = () => {
            if (document.visibilityState === 'visible') {
                const savedState = localStorage.getItem(localStateKey);
                const savedHistory = localStorage.getItem(localHistoryKey);
                const savedUndos = localStorage.getItem(localUndosKey);
                if (savedState) setState(JSON.parse(savedState));
                if (savedHistory) setHistory(JSON.parse(savedHistory));
                if (savedUndos) setNumUndos(JSON.parse(savedUndos));
            }
        };

        document.addEventListener('visibilitychange', onVisible);

        return () => document.removeEventListener('visibilitychange', onVisible);
    }, []);

    const commit = useCallback((next: SpiderState) => {
        setHistory(h => [...h, state]);
        setState(next);
    }, [state]);

    const handlePointerDown = useCallback((e: React.PointerEvent, pileIdx: number, cardIdx: number) => {
        e.preventDefault();

        const cards = state.piles[pileIdx].slice(cardIdx);
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();

        setDrag({
            fromPile: pileIdx,
            fromIdx: cardIdx,
            cards,
            x: e.clientX,
            y: e.clientY,
            startX: e.clientX,
            startY: e.clientY,
            offsetX: e.clientX - rect.left,
            offsetY: e.clientY - rect.top,
        });

        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }, [state]);

    const handlePointerMove = useCallback((e: React.PointerEvent) => {
        if (drag) setDrag(d => d ? { ...d, x: e.clientX, y: e.clientY } : null);
    }, [drag]);

    const handlePointerUp = useCallback(() => {
        if (!drag) return;

        const moved = Math.abs(drag.x - drag.startX) > 5 || Math.abs(drag.y - drag.startY) > 5;

        if (!moved && tapToMove) {
            setDrag(null);
            if (isSelectable(state.piles[drag.fromPile], drag.fromIdx)) {
                const movingCard = state.piles[drag.fromPile][drag.fromIdx];
                const isRed = (suit: string) => suit === 'hearts' || suit === 'diamonds';
                const validTargets = state.piles
                    .map((_, i) => i)
                    .filter(i => i !== drag.fromPile && applyMove(state, drag.fromPile, drag.fromIdx, i) !== null);

                const passOf = (i: number) => {
                    const pile = state.piles[i];
                    if (pile.length === 0) return 4;
                    const top = pile[pile.length - 1];
                    if (top.suit === movingCard.suit) return 1;
                    if (isRed(top.suit) === isRed(movingCard.suit)) return 2;
                    return 3;
                };

                for (let pass = 1; pass <= 4; pass++) {
                    const candidates = validTargets.filter(i => passOf(i) === pass);
                    if (!candidates.length) continue;
                    const best = candidates.reduce((a, b) => Math.abs(b - drag.fromPile) < Math.abs(a - drag.fromPile) ? b : a);
                    commit(applyMove(state, drag.fromPile, drag.fromIdx, best)!);
                    break;
                }
            }
            return;
        }

        const ghostCx = drag.x - drag.offsetX + 32;
        let targetPile: number | null = null;
        let minDist = Infinity;

        for (let i = 0; i < pileRefs.current.length; i++) {
            if (i === drag.fromPile) continue;
            const el = pileRefs.current[i];
            if (!el) continue;
            const rect = el.getBoundingClientRect();
            const rectCx = (rect.left + rect.right) / 2;
            const dist = Math.abs(ghostCx - rectCx);
            if (dist < minDist) { minDist = dist; targetPile = i; }
        }

        if (targetPile !== null) {
            const next = applyMove(state, drag.fromPile, drag.fromIdx, targetPile);
            if (next) commit(next);
        }

        setDrag(null);
    }, [drag, state, commit, tapToMove]);

    const handleUndo = useCallback(() => {
        if (!history.length) return;

        setState(history[history.length - 1]);
        setHistory(h => h.slice(0, -1));
        setNumUndos(n => n + 1);
    }, [history]);

    const handleDeal = useCallback(() => {
        const canDeal = !(isStrictMode && state.piles.some(pile => pile.length === 0));
        if (!canDeal || !state.deck.length) return;

        const next = applyDeckDeal(state);
        if (next) commit(next);
    }, [state, commit, isStrictMode]);

    useEffect(() => {
        if (isWon(state) && !localStorage.getItem(localTempAntiInflate)) {
            localStorage.setItem(localTempAntiInflate, 'true');
            setGameWins(w => w + 1);
            localStorage.setItem(localWinsKey, JSON.stringify(gameWins + 1));
        }
    }, [state]);

    const handleNewGame = (suitChange?: 1 | 2 | 4) => {
        if (suitChange && suitChange !== suits) setSuits(suitChange);

        setState(generate(suitChange || suits));
        setHistory([]);
        setNumUndos(0);

        localStorage.removeItem(localTempAntiInflate);
    };

    const isAutoCompletable = state.deck.length === 0
        && state.piles.every(pile => pile.every(card => card.faceUp) && (pile.length === 0 || isSelectable(pile, 0)))
        && !isWon(state);

    const score = 500 + state.foundations.reduce((acc, f) => acc + f.length, 0) * 10 - history.length * 5 - numUndos * 20;
    const canDeal = !(isStrictMode && state.piles.some(pile => pile.length === 0));

    const [newSuit, setNewSuit] = useState<number>(suits);
    const [newGamePromptOpen, setNewGamePromptOpen] = useState(false);

    return (
        <div
            className='min-h-screen bg-green-900 px-12 py-7 flex flex-col gap-4'
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
        >
            <title>spider sqlitaire</title>

            <div className='flex items-center justify-between'>
                <CompletedCardDisplay setsCompleted={state.foundations.map(s => s[0].suit)} />
                <CardDealerDisplay dealsLeft={state.deck.length} onDeal={handleDeal} canDeal={canDeal} />
            </div>

            <div className='flex gap-2 items-start justify-center w-full pb-4 mt-6'>
                {state.piles.map((pile, i) => (
                    <PileColumn
                        key={i}
                        cards={pile}
                        pileIdx={i}
                        drag={drag}
                        onPointerDown={handlePointerDown}
                        colRef={el => { pileRefs.current[i] = el; }}
                    />
                ))}
            </div>

            {isAutoCompletable && (
                <Button size='lg' className='absolute right-20 bottom-20 mx-auto' onClick={() => {
                    const moves = computeAutocompleteMoves(state);
                    let s = state;
                    setHistory(h => [...h, s]);
                    for (const move of moves) {
                        const next = applyMove(s, move.fromPile, move.fromIdx, move.toPile);
                        if (next) s = next;
                    }
                    setState(s);
                }}>
                    auto-complete
                </Button>
            )}

            {isWon(state) && (
                <div className='absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-white p-8 flex items-center gap-16'>
                    <div className='flex flex-col items-center'>
                        <Icon iconNode={spider} className='w-12 h-12 rotate-315' />
                        <span className='text-2xl font-bold'>spider</span>
                        <span className='text-xl font-bold -mt-1'>solitaire</span>
                    </div>

                    <div className='flex flex-col w-40 text-lg font-semibold'>
                        <span className='flex justify-between'><span>score</span> <span>{score}</span></span>
                        <span className='flex justify-between'><span>moves</span> <span>{history.length}</span></span>
                        <span className='flex justify-between'><span>undos</span> <span>{numUndos}</span></span>
                        <span className='flex justify-between'><span>games won</span> <span>{gameWins.toLocaleString()}</span></span>
                    </div>
                </div>
            )}

            {drag && (Math.abs(drag.x - drag.startX) > 5 || Math.abs(drag.y - drag.startY) > 5) && <DragGhost drag={drag} />}

            <div className='fixed left-0 bottom-5 mx-auto w-full max-w-screen flex items-center justify-center gap-2 text-white z-0'>
                <Dialog onOpenChange={(newOpenState) => {
                    if (!newOpenState && newSuit !== suits) setNewGamePromptOpen(true);
                }}>
                    <DialogTrigger asChild>
                        <Button variant='ghost' size='lg' className='flex gap-2 items-center'>
                            <Settings className='w-5.5! h-5.5!' />
                            <span className='text-lg font-semibold'>Options</span>
                        </Button>
                    </DialogTrigger>

                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>options</DialogTitle>
                        </DialogHeader>

                        <div className='flex flex-col gap-4'>
                            <div className='flex justify-between items-center gap-2'>
                                <span className='flex items-center gap-1.5'>
                                    <span>strict mode</span>
                                    <Tooltip>
                                        <TooltipTrigger asChild><CircleQuestionMark className='w-4 h-4' /></TooltipTrigger>
                                        <TooltipContent>you must fill all spaces before dealing</TooltipContent>
                                    </Tooltip>
                                </span>
                                <Switch checked={isStrictMode} onCheckedChange={(checked) => {
                                    setIsStrictMode(checked);
                                    if (checked) localStorage.removeItem(localNotStrictKey);
                                    else localStorage.setItem(localNotStrictKey, 'true');
                                }} />
                            </div>

                            <div className='flex justify-between items-center gap-2'>
                                <span>{hasMouse ? 'click' : 'tap'} to move</span>
                                <Switch checked={tapToMove} onCheckedChange={(checked) => {
                                    setTapToMove(checked);
                                    if (checked) localStorage.setItem(localTapToMoveKey, 'true');
                                    else localStorage.removeItem(localTapToMoveKey);
                                }} />
                            </div>

                            <ToggleGroup type='single' variant='outline' className='w-full' value={newSuit.toString()} onValueChange={(v) => setNewSuit(Number(v) as 1 | 2 | 4)}>
                                <ToggleGroupItem value='1' className='flex-1'>1 Suit</ToggleGroupItem>
                                <ToggleGroupItem value='2' className='flex-1'>2 Suits</ToggleGroupItem>
                                <ToggleGroupItem value='4' className='flex-1'>4 Suits</ToggleGroupItem>
                            </ToggleGroup>
                        </div>
                    </DialogContent>
                </Dialog>

                <Dialog open={newGamePromptOpen} onOpenChange={setNewGamePromptOpen}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>new game?</DialogTitle>
                            <DialogDescription>start a new {newSuit}-suit game?</DialogDescription>
                        </DialogHeader>
                        <div className='flex justify-end gap-3'>
                            <Button variant='outline' onClick={() => setNewGamePromptOpen(false)}>no</Button>
                            <Button variant='outline' onClick={() => (setNewGamePromptOpen(false), handleNewGame(newSuit as 1 | 2 | 4))}>yes</Button>
                        </div>
                    </DialogContent>
                </Dialog>

                <Button variant='ghost' size='lg' className='flex gap-2 items-center' onClick={() => isWon(state) ? handleNewGame() : setNewGamePromptOpen(true)}>
                    <Plus className='w-5.5! h-5.5!' />
                    <span className='text-lg font-semibold'>New Game</span>
                </Button>

                <Button variant='ghost' size='lg' className='flex gap-2 items-center' onClick={handleUndo} disabled={history.length === 0 || isWon(state)}>
                    <Undo2 className='w-5.5! h-5.5!' />
                    <span className='text-lg font-semibold'>Undo</span>
                </Button>
            </div>
        </div>
    );
}