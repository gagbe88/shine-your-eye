# Design notes

## The one decision everything follows from

Reveal the outcome, never the inputs. A lot opens exactly one encrypted byte, who won. A game opens exactly two numbers at the end, the profits. Bids, values and purses are never made publicly decryptable in any code path, including the timeout path. Read the contract and count the calls to `makePubliclyDecryptable`. There are three, and two of them are the final profits.

That matters beyond one game. Sealed bid auctions that publish bids at the end train your opponents. Here a year of games teaches a rival nothing except whether you won.

## Why a purse, and why it is encrypted

Without a purse, every lot is the same small decision. With 180 cowries across five lots worth 40 to 103 each, winning early has a real cost and the last lot is a fight over what is left. If purses were public, the endgame would be solved arithmetic. Encrypted, you are reading the person, which is the game.

## Why first price, not second price

Second price auctions make honest bidding optimal, which is elegant and boring. First price makes you shade your bid, guess the other person, and decide what the talk was worth. Fun won.

## Failure modes handled in the contract

1. Bidding more than you have. Capped homomorphically with `FHE.min`, so the transaction succeeds and leaks nothing.
2. Bidding past your value. Profit floors at zero, purse still pays. No free aggression.
3. Ties. Nobody wins, nobody pays. No coin flip to argue about.
4. A player disappearing. After one day the other player closes the game and the earned profits open.
5. Strangers, double bids, playing yourself, bidding after the end. All revert with named errors.
6. Overflow. Purses and profits are euint16 and bounded by construction. A purse only falls from 180, profit is at most five lots of under 103.

## Honest limits

1. Two players only. Three or four would be louder and better, and the encrypted comparison grows with every seat. Two is the version that is finished and tested.
2. Timing is public. When you bid, and what you said, is onchain. That is deliberate. The talk is meant to be heard.
3. Winning a lot tells your opponent your bid beat theirs. That single bit is the game itself, and it is all they get.
4. No rematch button or lobby yet. Games are cheap to create and the game number is the invite.
5. Practice mode is a simulation in the tab and says so on screen. It is there so people can learn the rules before touching a wallet.
6. Cowries are points. If this ever carried real value it would need an audit, a confidential token, and a much longer look at collusion.

## Next, if it lives

Four seats, a season table built only from final profits, lots drawn from a bigger deck, and a confidential token purse using ERC 7984 so the cowries can walk between games without ever being counted in public.
