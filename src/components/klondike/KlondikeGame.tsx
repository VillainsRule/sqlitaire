import { useState, useCallback, useRef, useEffect } from 'react';

import { CircleQuestionMark, Plus, Settings, Undo2 } from 'lucide-react';
import { Club } from 'lucide-react';

import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '../ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { Switch } from '../ui/switch';

import { CardBack, CardFace, type Card } from '../Cards';

import {
    generate,
    applyTableauMove,
    applyWasteToTableau,
    applyWasteToFoundation,
    applyTableauToFoundation,
    applyFoundationToTableau,
    applyDraw,
    isWon,
    canAutoComplete,
    autoCompleteStep,
    isMovableGroup,
    type KlondikeState,
} from './KlondikeController';

import { suitSymbol } from '../Cards';

import { cn } from '@/lib/utils';

type DragSource = {
    kind: 'tableau';
    pile: number;
    idx: number;
    cards: Card[];
} | {
    kind: 'waste';
    cards: Card[];
} | {
    kind: 'foundation';
    fi: number;
    cards: Card[];
};

interface DragState {
    source: DragSource;
    cards: Card[];
    x: number;
    y: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
}

const fixFP = (n: number) => Math.round(n * 10000) / 10000;

const CARD_ASPECT = 7 / 5;
const CARD_WIDTH = 22;
const CARD_HEIGHT = fixFP(CARD_WIDTH * CARD_ASPECT);
const CARD_STYLE = { width: `${fixFP(CARD_WIDTH * 4)}px`, height: `${fixFP(CARD_HEIGHT * 4)}px` };
const FACE_DOWN_SPACING = 16;
const FACE_UP_SPACING = 36;

const localStateKey = 'klondikeState';
const localHistoryKey = 'klondikeHistory';
const localUndosKey = 'klondikeUndos';
const localWinsKey = 'klondikeWins';
const localDrawKey = 'klondikeDrawCount';
const localTapToMoveKey = 'klondikeTapToMove';
const localTempAntiInflate = 'klondikeTempAntiInflate';

const hasMouse = window.matchMedia('(pointer: fine)').matches;

const pileHeight = (cards: Card[]): number => {
    if (cards.length === 0) return fixFP(CARD_HEIGHT * 4);

    let h = 0;
    for (let i = 0; i < cards.length - 1; i++) h += cards[i].faceUp ? FACE_UP_SPACING : FACE_DOWN_SPACING;
    return h + fixFP(CARD_HEIGHT * 4);
}

function TableauColumn({
    cards,
    pileIdx,
    drag,
    onPointerDown,
    colRef
}: {
    cards: Card[];
    pileIdx: number;
    drag: DragState | null;
    onPointerDown: (e: React.PointerEvent, pileIdx: number, cardIdx: number) => void;
    colRef: (el: HTMLDivElement | null) => void;
}) {
    const isDraggingFrom = drag?.source.kind === 'tableau' && drag.source.pile === pileIdx;
    const actuallyDragging = drag != null && (Math.abs(drag.x - drag.startX) > 5 || Math.abs(drag.y - drag.startY) > 5);
    const visibleUntil = isDraggingFrom && actuallyDragging ? (drag.source as Extract<DragSource, { kind: 'tableau' }>).idx : cards.length;

    if (cards.length === 0) return (
        <div
            ref={colRef}
            className='rounded border-2 border-dashed border-white/20 shrink-0'
            style={CARD_STYLE}
        />
    );

    return (
        <div
            ref={colRef}
            className='relative shrink-0'
            style={{ width: `${CARD_WIDTH * 4}px`, height: `${pileHeight(cards)}px` }}
        >
            {cards.map((card, i) => {
                const hidden = i >= visibleUntil && isDraggingFrom && actuallyDragging;
                let top = 0;
                for (let j = 0; j < i; j++) top += cards[j].faceUp ? FACE_UP_SPACING : FACE_DOWN_SPACING;

                if (!card.faceUp) return (
                    <div key={i} className='absolute' style={{ top, ...CARD_STYLE }}>
                        <CardBack icon={Club} />
                    </div>
                );

                const selectable = isMovableGroup(cards.slice(i));

                return (
                    <div
                        key={i}
                        className={[
                            'absolute rounded border border-gray-300 z-1',
                            selectable ? 'cursor-grab bg-white' : 'cursor-default bg-gray-200',
                            hidden ? 'invisible' : '',
                        ].join(' ')}
                        style={{ top, ...CARD_STYLE }}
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
        <div className='fixed pointer-events-none z-50' style={{ left: drag.x - drag.offsetX, top: drag.y - drag.offsetY }}>
            {drag.cards.map((card, i) => (
                <div key={i} className='absolute rounded border bg-white border-gray-300 shadow-xl' style={{ top: i * FACE_UP_SPACING, ...CARD_STYLE }}>
                    <CardFace card={card} />
                </div>
            ))}
        </div>
    );
}

function FoundationSlot({ cards, fi, onDrop }: { cards: Card[]; fi: number; onDrop: (fi: number) => void }) {
    const SUITS = ['spades', 'hearts', 'clubs', 'diamonds'] as const;
    const suit = SUITS[fi];
    const sym = suitSymbol(suit);
    const isRed = suit === 'hearts' || suit === 'diamonds';

    return (
        <div
            className={cn('rounded border-dashed border-white/20 shrink-0 relative cursor-pointer', cards.length > 0 ? 'border-0' : 'border-2')}
            style={CARD_STYLE}
            onClick={() => onDrop(fi)}
        >
            {cards.length === 0 ? (
                <span className={`absolute inset-0 flex items-center justify-center text-3xl opacity-30 ${isRed ? 'text-red-400' : 'text-white'}`}>{sym}</span>
            ) : (
                <div className='absolute inset-0 rounded border border-gray-300 bg-white'>
                    <CardFace card={cards[cards.length - 1]} />
                </div>
            )}
        </div>
    );
}

export default function KlondikeGame() {
    const [drawCount, setDrawCount] = useState<1 | 3>(() => {
        const ls = localStorage.getItem(localDrawKey);
        return ls === '3' ? 3 : 1;
    });

    const [state, setState] = useState<KlondikeState>(() => {
        const ls = localStorage.getItem(localStateKey);
        if (ls) return JSON.parse(ls);
        return generate();
    });

    const [history, setHistory] = useState<KlondikeState[]>(() => {
        const ls = localStorage.getItem(localHistoryKey);
        if (ls) return JSON.parse(ls);
        return [];
    });

    const [numUndos, setNumUndos] = useState<number>(() => {
        const ls = localStorage.getItem(localUndosKey);
        if (ls) return JSON.parse(ls);
        return 0;
    });

    const [gameWins, setGameWins] = useState<number>(() => {
        const ls = localStorage.getItem(localWinsKey);
        if (ls) return JSON.parse(ls);
        return 0;
    });

    const [tapToMove, setTapToMove] = useState<boolean>(() => !!localStorage.getItem(localTapToMoveKey));

    useEffect(() => { localStorage.setItem(localStateKey, JSON.stringify(state)); }, [state]);
    useEffect(() => { localStorage.setItem(localHistoryKey, JSON.stringify(history)); }, [history]);
    useEffect(() => { localStorage.setItem(localUndosKey, JSON.stringify(numUndos)); }, [numUndos]);
    useEffect(() => { localStorage.setItem(localWinsKey, JSON.stringify(gameWins)); }, [gameWins]);
    useEffect(() => { localStorage.setItem(localDrawKey, drawCount.toString()); }, [drawCount]);

    useEffect(() => {
        const onVisible = () => {
            if (document.visibilityState === 'visible') {
                const s = localStorage.getItem(localStateKey);
                const h = localStorage.getItem(localHistoryKey);
                const u = localStorage.getItem(localUndosKey);
                if (s) setState(JSON.parse(s));
                if (h) setHistory(JSON.parse(h));
                if (u) setNumUndos(JSON.parse(u));
            }
        };

        document.addEventListener('visibilitychange', onVisible);

        return () => document.removeEventListener('visibilitychange', onVisible);
    }, []);

    const [drag, setDrag] = useState<DragState | null>(null);
    const suppressNextWasteClick = useRef(false);
    const tableauRefs = useRef<(HTMLDivElement | null)[]>([]);
    const foundationRefs = useRef<(HTMLDivElement | null)[]>([]);

    const commit = useCallback((next: KlondikeState) => {
        setHistory(h => [...h, state]);
        setState(next);
    }, [state]);

    useEffect(() => {
        if (isWon(state) && !localStorage.getItem(localTempAntiInflate)) {
            localStorage.setItem(localTempAntiInflate, 'true');
            setGameWins(w => w + 1);
            localStorage.setItem(localWinsKey, JSON.stringify(gameWins + 1));
        }
    }, [state]);

    const handlePointerDownTableau = useCallback((e: React.PointerEvent, pileIdx: number, cardIdx: number) => {
        e.preventDefault();

        const cards = state.tableau[pileIdx].slice(cardIdx);
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();

        setDrag({
            source: { kind: 'tableau', pile: pileIdx, idx: cardIdx, cards },
            cards,
            x: e.clientX, y: e.clientY,
            startX: e.clientX, startY: e.clientY,
            offsetX: e.clientX - rect.left,
            offsetY: e.clientY - rect.top
        });

        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }, [state]);

    const handlePointerDownFoundation = useCallback((e: React.PointerEvent, fi: number) => {
        e.preventDefault();

        const foundation = state.foundations[fi];
        if (foundation.length === 0) return;

        const card = foundation[foundation.length - 1];
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();

        setDrag({
            source: { kind: 'foundation', fi, cards: [card] },
            cards: [card],
            x: e.clientX, y: e.clientY,
            startX: e.clientX, startY: e.clientY,
            offsetX: e.clientX - rect.left,
            offsetY: e.clientY - rect.top
        });

        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }, [state]);

    const handlePointerDownWaste = useCallback((e: React.PointerEvent) => {
        e.preventDefault();

        if (state.waste.length === 0) return;

        const card = state.waste[state.waste.length - 1];
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();

        setDrag({
            source: { kind: 'waste', cards: [card] },
            cards: [card],
            x: e.clientX, y: e.clientY,
            startX: e.clientX, startY: e.clientY,
            offsetX: e.clientX - rect.left,
            offsetY: e.clientY - rect.top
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
            if (drag.source.kind === 'waste') {
                const r = applyWasteToFoundation(state);
                if (r) return commit(r);

                for (let i = 0; i < 7; i++) {
                    const r2 = applyWasteToTableau(state, i);
                    if (r2) return commit(r2);
                }
            } else {
                const { pile, idx } = drag.source as Extract<DragSource, { kind: 'tableau' }>;
                const r = applyTableauToFoundation(state, pile);
                if (r) return commit(r);

                for (let i = 0; i < 7; i++) {
                    if (i === pile) continue;

                    const r2 = applyTableauMove(state, pile, idx, i);
                    if (r2) return commit(r2);
                }
            }

            return;
        }

        if (!moved) return setDrag(null);

        const ghostCx = drag.x - drag.offsetX + 44;
        const ghostCy = drag.y - drag.offsetY + 30;

        for (let fi = 0; fi < 4; fi++) {
            const el = foundationRefs.current[fi];
            if (!el) continue;

            const rect = el.getBoundingClientRect();
            if (ghostCx >= rect.left && ghostCx <= rect.right && ghostCy >= rect.top && ghostCy <= rect.bottom) {
                let result: KlondikeState | null = null;
                if (drag.source.kind === 'waste' && drag.cards.length === 1) {
                    result = applyWasteToFoundation(state);
                } else if (drag.source.kind === 'tableau' && drag.cards.length === 1) {
                    const { pile } = drag.source as Extract<DragSource, { kind: 'tableau' }>;
                    result = applyTableauToFoundation(state, pile);
                }

                if (result) {
                    commit(result);
                    setDrag(null);
                    return;
                }
            }
        }

        let targetPile: number | null = null;
        let minDist = Infinity;

        for (let i = 0; i < tableauRefs.current.length; i++) {
            if (drag.source.kind === 'tableau' && (drag.source as Extract<DragSource, { kind: 'tableau' }>).pile === i) continue;

            const el = tableauRefs.current[i];
            if (!el) continue;

            const rect = el.getBoundingClientRect();
            const cx = (rect.left + rect.right) / 2;
            const dist = Math.abs(ghostCx - cx);
            if (dist < minDist) {
                minDist = dist;
                targetPile = i;
            }
        }

        if (targetPile !== null) {
            let result: KlondikeState | null = null;

            if (drag.source.kind === 'waste') {
                result = applyWasteToTableau(state, targetPile);
                if (result) suppressNextWasteClick.current = true;
            } else if (drag.source.kind === 'foundation') {
                const { fi } = drag.source as Extract<DragSource, { kind: 'foundation' }>;
                result = applyFoundationToTableau(state, fi, targetPile);
            } else {
                const { pile, idx } = drag.source as Extract<DragSource, { kind: 'tableau' }>;
                result = applyTableauMove(state, pile, idx, targetPile);
            }

            if (result) commit(result);
        }

        setDrag(null);
    }, [drag, state, commit, tapToMove]);

    const handleUndo = useCallback(() => {
        if (!history.length) return;

        setState(history[history.length - 1]);
        setHistory(h => h.slice(0, -1));
        setNumUndos(n => n + 1);
    }, [history]);

    const handleDraw = useCallback(() => {
        commit(applyDraw(state, drawCount));
    }, [state, drawCount, commit]);

    const handleWasteClick = useCallback(() => {
        if (suppressNextWasteClick.current) { suppressNextWasteClick.current = false; return; }
        if (state.waste.length === 0) return;

        const r = applyWasteToFoundation(state);
        if (r) commit(r);
    }, [state, commit]);

    const handleFoundationDrop = useCallback(() => {
        if (drag) return;

        const r = applyWasteToFoundation(state);
        if (r) commit(r);
    }, [drag, state, commit]);

    const handleNewGame = (dc?: 1 | 3) => {
        if (dc && dc !== drawCount) setDrawCount(dc);

        setState(generate());
        setHistory([]);
        setNumUndos(0);

        localStorage.removeItem(localTempAntiInflate);
    };

    const [newDraw, setNewDraw] = useState<1 | 3>(drawCount);
    const [newGamePromptOpen, setNewGamePromptOpen] = useState(false);

    const score = state.foundations.reduce((acc, f) => acc + f.length * 10, 0) - numUndos * 20;

    return (
        <div
            className='min-h-screen bg-green-900 px-12 py-7 flex flex-col gap-4'
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
        >
            <title>klondike sqlitaire</title>

            <div className='flex items-start justify-between'>
                <div className='flex gap-2'>
                    {state.foundations.map((f, fi) => (
                        <div key={fi} ref={el => { foundationRefs.current[fi] = el; }} onPointerDown={f.length > 0 ? (e) => handlePointerDownFoundation(e, fi) : undefined}>
                            <FoundationSlot cards={f} fi={fi} onDrop={handleFoundationDrop} />
                        </div>
                    ))}
                </div>

                <div className='flex gap-3 items-start'>
                    <div
                        className={cn('relative shrink-0 rounded border-dashed border-white/20 cursor-pointer', state.stock.length === 0 ? 'border-2' : 'border-0')}
                        style={CARD_STYLE}
                        onClick={handleDraw}
                    >
                        {state.stock.length > 0 ? (
                            <CardBack icon={Club} />
                        ) : (
                            <span className='absolute inset-0 flex items-center justify-center text-white/40 text-3xl'>↺</span>
                        )}
                    </div>

                    <div
                        className='relative shrink-0'
                        style={CARD_STYLE}
                        onPointerDown={state.waste.length > 0 ? handlePointerDownWaste : undefined}
                        onClick={handleWasteClick}
                    >
                        {state.waste.length > 0 ? (
                            <>
                                {drawCount === 3 && state.waste.length >= 3 && (
                                    <div className='absolute rounded border border-gray-300 bg-white' style={{ ...CARD_STYLE, left: -16, top: 0, zIndex: 0 }}>
                                        <CardFace card={state.waste[state.waste.length - 3]} />
                                    </div>
                                )}

                                {drawCount === 3 && state.waste.length >= 2 && (
                                    <div className='absolute rounded border border-gray-300 bg-white' style={{ ...CARD_STYLE, left: -8, top: 0, zIndex: 1 }}>
                                        <CardFace card={state.waste[state.waste.length - 2]} />
                                    </div>
                                )}

                                <div
                                    className='absolute rounded border border-gray-300 bg-white cursor-grab'
                                    style={{ ...CARD_STYLE, left: 0, top: 0, zIndex: 2 }}
                                >
                                    <CardFace card={state.waste[state.waste.length - 1]} />
                                </div>
                            </>
                        ) : (
                            <div className='rounded border-2 border-dashed border-white/20 w-full h-full' />
                        )}
                    </div>
                </div>
            </div>

            <div className='flex gap-2 items-start justify-center w-full pb-4 mt-4'>
                {state.tableau.map((pile, i) => (
                    <TableauColumn
                        key={i}
                        cards={pile}
                        pileIdx={i}
                        drag={drag}
                        onPointerDown={handlePointerDownTableau}
                        colRef={el => { tableauRefs.current[i] = el; }}
                    />
                ))}
            </div>

            {canAutoComplete(state) && !isWon(state) && (
                <Button variant='outline' size='lg' className='absolute right-20 bottom-20 mx-auto' onClick={() => {
                    let s = state;
                    setHistory(h => [...h, s]);
                    let next = autoCompleteStep(s);
                    while (next && !isWon(next)) { s = next; next = autoCompleteStep(s); }
                    if (next) s = next;
                    setState(s);
                }}>
                    auto-complete
                </Button>
            )}

            {isWon(state) && (
                <div className='absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-white p-8 flex items-center gap-16'>
                    <div className='flex flex-col items-center'>
                        <Club className='w-12 h-12' />
                        <span className='text-2xl font-bold'>klondike</span>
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
                <Dialog onOpenChange={(open) => {
                    if (!open && newDraw !== drawCount) setNewGamePromptOpen(true);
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
                                <span>{hasMouse ? 'click' : 'tap'} to move</span>
                                <Switch checked={tapToMove} onCheckedChange={(checked) => {
                                    setTapToMove(checked);
                                    if (checked) localStorage.setItem(localTapToMoveKey, 'true');
                                    else localStorage.removeItem(localTapToMoveKey);
                                }} />
                            </div>

                            <div className='flex justify-between items-center gap-2'>
                                <span className='flex items-center gap-1.5'>
                                    <span>draw 3</span>
                                    <Tooltip>
                                        <TooltipTrigger asChild><CircleQuestionMark className='w-4 h-4' /></TooltipTrigger>
                                        <TooltipContent>draw 3 cards at a time instead of 1</TooltipContent>
                                    </Tooltip>
                                </span>
                                <Switch checked={newDraw === 3} onCheckedChange={(checked) => setNewDraw(checked ? 3 : 1)} />
                            </div>
                        </div>
                    </DialogContent>
                </Dialog>

                <Dialog open={newGamePromptOpen} onOpenChange={setNewGamePromptOpen}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>new game?</DialogTitle>
                            <DialogDescription>start a new draw-{newDraw} game?</DialogDescription>
                        </DialogHeader>
                        <div className='flex justify-end gap-3'>
                            <Button variant='outline' onClick={() => setNewGamePromptOpen(false)}>no</Button>
                            <Button variant='outline' onClick={() => (setNewGamePromptOpen(false), handleNewGame(newDraw))}>yes</Button>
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
