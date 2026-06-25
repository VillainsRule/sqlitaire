import type { Card, Suit } from '../Cards';

export interface SpiderState {
    piles: Card[][];
    deck: Card[][];
    foundations: Card[][];
}

const SUITS_1: Suit[] = ['spades'];
const SUITS_2: Suit[] = ['spades', 'hearts'];
const SUITS_4: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];

const shuffle = <T>(arr: T[]): T[] => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

export const isCompletedRun = (cards: Card[]): boolean => {
    if (cards.length !== 13) return false;

    const suit = cards[0].suit;

    for (let i = 0; i < 13; i++) {
        const expectedRank = 13 - i;
        if (!cards[i].faceUp) return false;
        if (cards[i].suit !== suit) return false;
        if (cards[i].rank !== expectedRank) return false;
    }

    return true;
}

const buildSolvedPiles = (suits: Suit[]): Card[][] => {
    const piles: Card[][] = [];
    const decksNeeded = 8 / suits.length;
    for (let d = 0; d < decksNeeded; d++) {
        for (const suit of suits) {
            const pile: Card[] = [];
            for (let rank = 13; rank >= 1; rank--) pile.push({ rank, suit, faceUp: true });
            piles.push(pile);
        }
    }
    return piles;
}

export const generate = (suits: 1 | 2 | 4 = 2): SpiderState => {
    const suitList = suits === 1 ? SUITS_1 : suits === 2 ? SUITS_2 : SUITS_4;

    const solvedPiles = buildSolvedPiles(suitList);
    const piles: Card[][] = Array.from({ length: 10 }, () => []);
    const pileSizes = [6, 6, 6, 6, 5, 5, 5, 5, 5, 5];

    const flatCards: Card[] = [];
    for (const pile of solvedPiles) {
        for (const c of pile) flatCards.push({ ...c });
    }
    const shuffled = shuffle(flatCards);

    let idx = 0;
    for (let i = 0; i < 10; i++) {
        for (let j = 0; j < pileSizes[i]; j++) piles[i].push({ ...shuffled[idx++], faceUp: false });
        piles[i][piles[i].length - 1].faceUp = true;
    }

    const remaining = shuffled.slice(idx);
    const deckChunks: Card[][] = [];
    for (let i = 0; i < remaining.length; i += 10)
        deckChunks.push(remaining.slice(i, i + 10).map(c => ({ ...c, faceUp: false })));

    return {
        piles,
        deck: deckChunks,
        foundations: [],
    };
}

export const isValidMove = (cards: Card[], targetPile: Card[]): boolean => {
    if (targetPile.length === 0) return true;
    const top = targetPile[targetPile.length - 1];
    return top.rank === cards[0].rank + 1;
}

export const isMovableGroup = (cards: Card[]): boolean => {
    for (let i = 0; i < cards.length - 1; i++) {
        if (cards[i].rank !== cards[i + 1].rank + 1) return false;
        if (cards[i].suit !== cards[i + 1].suit) return false;
    }

    return true;
}

export const applyDeckDeal = (state: SpiderState): SpiderState | null => {
    if (state.deck.length === 0) return null;

    const chunk = state.deck[state.deck.length - 1];
    const newPiles = state.piles.map((pile, i) => {
        const c = { ...chunk[i], faceUp: true };
        return [...pile, c];
    });

    return {
        ...state,
        piles: newPiles,
        deck: state.deck.slice(0, -1),
    };
}

export const applyMove = (
    state: SpiderState,
    fromPile: number,
    fromIdx: number,
    toPile: number
): SpiderState | null => {
    const src = state.piles[fromPile];
    const dst = state.piles[toPile];
    const moving = src.slice(fromIdx);

    if (!isMovableGroup(moving)) return null;
    if (!isValidMove(moving, dst)) return null;

    const newSrc = src.slice(0, fromIdx);
    if (newSrc.length > 0) newSrc[newSrc.length - 1] = { ...newSrc[newSrc.length - 1], faceUp: true };

    const newDst = [...dst, ...moving];

    const newPiles = state.piles.map((p, i) => {
        if (i === fromPile) return newSrc;
        if (i === toPile) return newDst;
        return p;
    });

    let newFoundations = [...state.foundations];
    const updatedPiles = newPiles.map(pile => {
        if (pile.length >= 13) {
            const tail = pile.slice(pile.length - 13);
            if (isCompletedRun(tail)) {
                newFoundations = [...newFoundations, tail];
                return pile.slice(0, pile.length - 13);
            }
        }

        return pile;
    });

    const finalPiles = updatedPiles.map(pile => {
        if (pile.length > 0 && !pile[pile.length - 1].faceUp) {
            const copy = [...pile];
            copy[copy.length - 1] = { ...copy[copy.length - 1], faceUp: true };
            return copy;
        }

        return pile;
    });

    return {
        piles: finalPiles,
        deck: state.deck,
        foundations: newFoundations
    };
}

export const isWon = (state: SpiderState): boolean => state.foundations.length === 8;

export const computeAutocompleteMoves = (state: SpiderState): { fromPile: number; fromIdx: number; toPile: number }[] => {
    const moves: { fromPile: number; fromIdx: number; toPile: number }[] = [];
    let s: SpiderState = { piles: state.piles.map(p => [...p]), deck: state.deck, foundations: [...state.foundations] };

    const visited = new Set<string>();
    visited.add(JSON.stringify(s));

    let iter = 0;

    while (!isWon(s) && iter < 2000) {
        iter++;
        let foundMove = false;

        for (let i = 0; i < 10 && !foundMove; i++) {
            const pile = s.piles[i];
            if (pile.length === 0) continue;

            for (let j = 0; j < pile.length && !foundMove; j++) {
                if (!pile[j].faceUp) continue;
                if (!isMovableGroup(pile.slice(j))) continue;

                const movingCard = pile[j];
                for (let k = 0; k < 10 && !foundMove; k++) {
                    if (k === i || s.piles[k].length === 0) continue;
                    const targetTop = s.piles[k][s.piles[k].length - 1];
                    if (targetTop.suit === movingCard.suit && targetTop.rank === movingCard.rank + 1) {
                        const next = applyMove(s, i, j, k);
                        if (next) {
                            const key = JSON.stringify(next);
                            if (!visited.has(key)) {
                                visited.add(key);
                                moves.push({ fromPile: i, fromIdx: j, toPile: k });
                                s = next;
                                foundMove = true;
                            }
                        }
                    }
                }
            }
        }

        if (!foundMove) break;
    }

    return moves;
}

export const getValidMoves = (state: SpiderState): { fromPile: number; fromIdx: number; toPile: number }[] => {
    const moves: { fromPile: number; fromIdx: number; toPile: number }[] = [];

    for (let i = 0; i < state.piles.length; i++) {
        const src = state.piles[i];
        for (let j = src.length - 1; j >= 0; j--) {
            if (!src[j].faceUp) break;
            const moving = src.slice(j);
            if (!isMovableGroup(moving)) continue;

            for (let k = 0; k < state.piles.length; k++) {
                if (k === i) continue;
                if (isValidMove(moving, state.piles[k])) moves.push({ fromPile: i, fromIdx: j, toPile: k });
            }
        }
    }

    return moves;
}