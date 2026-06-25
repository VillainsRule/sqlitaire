import { Icon, type IconNode, type LucideProps } from 'lucide-react';

export type Suit = 'spades' | 'hearts' | 'clubs' | 'diamonds';
export type Color = 'black' | 'red';

export interface Card {
    rank: number;
    suit: Suit;
    faceUp: boolean;
}

export const rankLabel = (rank: number): string => ({ 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }[rank] ?? String(rank));
export const suitSymbol = (suit: Card['suit']): string => ({ spades: '♠', hearts: '♥', clubs: '♣', diamonds: '♦' }[suit]);

export function CardFace({ card }: { card: Card }) {
    const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
    const sym = suitSymbol(card.suit);
    const rank = rankLabel(card.rank);

    return (
        <div className={`w-full h-full flex flex-col justify-between p-1.5 select-none ${isRed ? 'text-red-600' : 'text-gray-900'}`}>
            <div className='flex flex-col items-start leading-none'>
                <div className='flex justify-between w-full'>
                    <span className='text-xl font-bold'>{rank}</span>
                    <span className='text-xl'>{sym}</span>
                </div>

                <span className='text-5xl mt-1 text-center w-full'>{sym}</span>
            </div>
        </div>
    );
}

export function CardBack({ icon: PassedIcon, darker }: { icon: IconNode | React.ForwardRefExoticComponent<Omit<LucideProps, "ref"> & React.RefAttributes<SVGSVGElement>>; darker?: boolean }) {
    return (
        <div className={`w-full h-full flex items-center justify-center rounded bg-yellow-600 border border-yellow-500 ${darker ? 'opacity-50' : ''}`}>
            {PassedIcon instanceof Function ? <PassedIcon size={32} /> : <Icon iconNode={PassedIcon} className='w-10 h-10 text-white' />}
        </div>
    );
}

export function CardDown({ i, onClick, style, darker, icon }: { i: number; onClick?: () => void; style: React.CSSProperties; darker?: boolean; icon: IconNode }) {
    return (
        <div key={i} className='absolute' style={style} onClick={onClick}>
            <CardBack icon={icon} darker={darker} />
        </div>
    );
}