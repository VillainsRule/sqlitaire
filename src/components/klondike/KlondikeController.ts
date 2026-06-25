import type { Card, Suit } from '../Cards';

export interface KlondikeState {
    tableau: Card[][];
    foundations: Card[][];
    stock: Card[];
    waste: Card[];
}

const ALL_SUITS: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];

const shuffle = <T>(arr: T[]): T[] => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

export const generate = (): KlondikeState => {
    const deck: Card[] = [];

    for (const suit of ALL_SUITS)
        for (let rank = 1; rank <= 13; rank++)
            deck.push({ rank, suit, faceUp: false });

    const shuffled = shuffle(deck);
    let idx = 0;

    const tableau: Card[][] = [];
    for (let i = 0; i < 7; i++) {
        const pile: Card[] = [];
        for (let j = 0; j <= i; j++) pile.push({ ...shuffled[idx++], faceUp: j === i });
        tableau.push(pile);
    }

    return {
        tableau,
        foundations: [[], [], [], []],
        stock: shuffled.slice(idx).map(c => ({ ...c, faceUp: false })),
        waste: []
    };
}

export const suitIndex = (suit: Suit): number => ALL_SUITS.indexOf(suit);
export const color = (suit: Suit): 'red' | 'black' => suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black';

export const isValidTableauMove = (cards: Card[], target: Card[]): boolean => {
    const bottom = cards[0];
    if (target.length === 0) return bottom.rank === 13;
    const top = target[target.length - 1];
    return top.faceUp && top.rank === bottom.rank + 1 && color(top.suit) !== color(bottom.suit);
}

export const isValidFoundationMove = (card: Card, foundation: Card[]): boolean => {
    if (foundation.length === 0) return card.rank === 1;
    const top = foundation[foundation.length - 1];
    return top.suit === card.suit && top.rank === card.rank - 1;
}

export const isMovableGroup = (cards: Card[]): boolean => {
    for (let i = 0; i < cards.length - 1; i++) {
        if (!cards[i].faceUp || !cards[i + 1].faceUp) return false;
        if (cards[i].rank !== cards[i + 1].rank + 1) return false;
        if (color(cards[i].suit) === color(cards[i + 1].suit)) return false;
    }

    return true;
}

const flipTop = (pile: Card[]): Card[] => {
    if (pile.length === 0) return pile;
    const last = pile[pile.length - 1];
    if (last.faceUp) return pile;
    return [...pile.slice(0, -1), { ...last, faceUp: true }];
}

export const applyTableauMove = (
    state: KlondikeState,
    fromPile: number,
    fromIdx: number,
    toPile: number
): KlondikeState | null => {
    const src = state.tableau[fromPile];
    const dst = state.tableau[toPile];
    const moving = src.slice(fromIdx);

    if (!isMovableGroup(moving)) return null;
    if (!isValidTableauMove(moving, dst)) return null;

    const newSrc = flipTop(src.slice(0, fromIdx));
    const newDst = [...dst, ...moving];

    return {
        ...state,
        tableau: state.tableau.map((p, i) => {
            if (i === fromPile) return newSrc;
            if (i === toPile) return newDst;
            return p;
        })
    };
}

export const applyWasteToTableau = (state: KlondikeState, toPile: number): KlondikeState | null => {
    if (state.waste.length === 0) return null;

    const card = state.waste[state.waste.length - 1];
    const dst = state.tableau[toPile];
    if (!isValidTableauMove([card], dst)) return null;

    return {
        ...state,
        waste: state.waste.slice(0, -1),
        tableau: state.tableau.map((p, i) => i === toPile ? [...p, { ...card, faceUp: true }] : p)
    };
}

export const applyWasteToFoundation = (state: KlondikeState): KlondikeState | null => {
    if (state.waste.length === 0) return null;

    const card = state.waste[state.waste.length - 1];
    const fi = suitIndex(card.suit);
    if (!isValidFoundationMove(card, state.foundations[fi])) return null;

    return {
        ...state,
        waste: state.waste.slice(0, -1),
        foundations: state.foundations.map((f, i) => i === fi ? [...f, { ...card, faceUp: true }] : f)
    };
}

export const applyTableauToFoundation = (state: KlondikeState, fromPile: number,): KlondikeState | null => {
    const src = state.tableau[fromPile];
    if (src.length === 0) return null;

    const card = src[src.length - 1];
    if (!card.faceUp) return null;

    const fi = suitIndex(card.suit);
    if (!isValidFoundationMove(card, state.foundations[fi])) return null;

    return {
        ...state,
        tableau: state.tableau.map((p, i) => i === fromPile ? flipTop(p.slice(0, -1)) : p),
        foundations: state.foundations.map((f, i) => i === fi ? [...f, { ...card, faceUp: true }] : f)
    };
}

export const applyFoundationToTableau = (state: KlondikeState, fi: number, toPile: number): KlondikeState | null => {
    const foundation = state.foundations[fi];
    if (foundation.length === 0) return null;

    const card = foundation[foundation.length - 1];
    const dst = state.tableau[toPile];
    if (!isValidTableauMove([card], dst)) return null;

    return {
        ...state,
        foundations: state.foundations.map((f, i) => i === fi ? f.slice(0, -1) : f),
        tableau: state.tableau.map((p, i) => i === toPile ? [...p, { ...card, faceUp: true }] : p)
    };
}

export const applyDraw = (state: KlondikeState, drawCount: 1 | 3): KlondikeState => {
    if (state.stock.length === 0) return {
        ...state,
        stock: [...state.waste].reverse().map(c => ({ ...c, faceUp: false })),
        waste: [],
    };

    const n = Math.min(drawCount, state.stock.length);
    const drawn = state.stock.slice(-n).map(c => ({ ...c, faceUp: true }));
    return {
        ...state,
        stock: state.stock.slice(0, -n),
        waste: [...state.waste, ...drawn]
    };
}

export const isWon = (state: KlondikeState): boolean => state.foundations.every(f => f.length === 13);

export const canAutoComplete = (state: KlondikeState): boolean => {
    if (state.stock.length > 0) return false;
    return state.tableau.every(pile => pile.every(card => card.faceUp));
}

export const autoCompleteStep = (state: KlondikeState): KlondikeState | null => {
    const wf = applyWasteToFoundation(state);
    if (wf) return wf;

    for (let i = 0; i < state.tableau.length; i++) {
        const r = applyTableauToFoundation(state, i);
        if (r) return r;
    }

    if (state.waste.length > 0 || state.stock.length > 0) return applyDraw(state, 1);

    return null;
}