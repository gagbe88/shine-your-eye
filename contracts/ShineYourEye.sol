// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint8, euint16, externalEuint16} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Shine Your Eye
/// @notice A two player sealed bid night market. Five lots, one hidden purse each,
///         and a lot of confident talk that may or may not be true.
/// @dev What the chain never learns: either player's resale value for a lot,
///      either bid, or how much money either player has left. The contract compares
///      the sealed bids while they are still encrypted, takes the winner's bid out
///      of the winner's encrypted purse, and adds the winner's encrypted profit.
///      After each lot only the winner is made publicly decryptable. After the
///      fifth lot only the two final profits are. Bids and values stay sealed
///      for good, so nobody can study how you play and use it against you later.
///
///      Rules in full:
///      1. Both players start with an encrypted purse of 180 cowries.
///      2. Each lot, the contract draws a private resale value for each player,
///         from 40 to 103, using encrypted onchain randomness. Your lot is worth
///         a different amount to you than it is to the person across the table,
///         which is exactly how a real market works.
///      3. Each player picks a public stance (the talk) and seals one bid.
///         A bid above your remaining purse is quietly cut down to your purse.
///      4. The higher bid takes the lot and pays their own bid. Profit is resale
///         value minus bid, and never below zero, so overbidding wastes your
///         purse without buying you points. Equal bids mean nobody takes it.
///      5. Highest total profit after five lots wins.
///
///      There are no tokens, no admin, no fees and no funds at stake. Cowries are
///      points that live and die inside one game.
contract ShineYourEye is ZamaEthereumConfig {
    uint8 public constant LOTS = 5;
    uint16 public constant STARTING_PURSE = 180;
    uint16 public constant VALUE_FLOOR = 40;
    /// @dev Values are 40 plus an encrypted draw below 64, so 40 to 103.
    uint16 public constant VALUE_SPREAD = 64;
    uint256 public constant STALL_TIMEOUT = 1 days;

    enum Phase {
        WaitingForOpponent,
        Bidding,
        Finished
    }

    struct Game {
        address host;
        address guest;
        Phase phase;
        uint8 lot; // 0 to 4 while playing
        bool hostBidIn;
        bool guestBidIn;
        uint8 hostTalk; // public bluff, 0 to 3
        uint8 guestTalk;
        uint64 lastAction;
        euint16 hostValue;
        euint16 guestValue;
        euint16 hostBid;
        euint16 guestBid;
        euint16 hostPurse;
        euint16 guestPurse;
        euint16 hostProfit;
        euint16 guestProfit;
    }

    uint256 public nextGameId;
    mapping(uint256 => Game) private _games;
    /// @dev gameId => lot => encrypted winner code. 0 nobody, 1 host, 2 guest.
    mapping(uint256 => mapping(uint8 => euint8)) private _winnerCode;

    event GameCreated(uint256 indexed gameId, address indexed host);
    event GameJoined(uint256 indexed gameId, address indexed guest);
    event LotOpened(uint256 indexed gameId, uint8 lot);
    event BidSealed(uint256 indexed gameId, uint8 lot, address indexed player, uint8 talk);
    event LotSettled(uint256 indexed gameId, uint8 lot);
    event GameFinished(uint256 indexed gameId, bool byTimeout);

    error NoSuchGame();
    error WrongPhase();
    error NotAPlayer();
    error AlreadyBid();
    error CannotPlayYourself();
    error TalkOutOfRange();
    error TooSoon();

    // ------------------------------------------------------------------ setup

    /// @notice Open a stall and wait for one opponent.
    function createGame() external returns (uint256 gameId) {
        gameId = nextGameId++;
        Game storage g = _games[gameId];
        g.host = msg.sender;
        g.phase = Phase.WaitingForOpponent;
        g.lastAction = uint64(block.timestamp);
        emit GameCreated(gameId, msg.sender);
    }

    /// @notice Take the seat across the table. This deals the first lot.
    function joinGame(uint256 gameId) external {
        Game storage g = _game(gameId);
        if (g.phase != Phase.WaitingForOpponent) revert WrongPhase();
        if (msg.sender == g.host) revert CannotPlayYourself();
        g.guest = msg.sender;
        g.phase = Phase.Bidding;
        g.hostPurse = FHE.asEuint16(STARTING_PURSE);
        g.guestPurse = FHE.asEuint16(STARTING_PURSE);
        g.hostProfit = FHE.asEuint16(0);
        g.guestProfit = FHE.asEuint16(0);
        _allowPurses(g);
        emit GameJoined(gameId, msg.sender);
        _dealLot(gameId, g);
    }

    // ------------------------------------------------------------------ play

    /// @notice Seal your bid for the current lot and say your piece in public.
    /// @param talk 0 quiet, 1 "this one is mine", 2 "take it, I no want am",
    ///        3 "last price?" The talk is free and it binds nobody. That is the point.
    /// @dev When the second bid lands the lot settles in the same transaction,
    ///      so a round never needs a keeper and nobody can sit on a result.
    function sealBid(uint256 gameId, externalEuint16 encryptedBid, bytes calldata inputProof, uint8 talk) external {
        Game storage g = _game(gameId);
        if (g.phase != Phase.Bidding) revert WrongPhase();
        if (talk > 3) revert TalkOutOfRange();
        bool isHost = msg.sender == g.host;
        if (!isHost && msg.sender != g.guest) revert NotAPlayer();
        if (isHost ? g.hostBidIn : g.guestBidIn) revert AlreadyBid();

        euint16 bid = FHE.fromExternal(encryptedBid, inputProof);
        // You cannot bid cowries you no longer have. The cut happens on encrypted
        // numbers, so a capped bid does not tell anyone what your purse holds.
        bid = FHE.min(bid, isHost ? g.hostPurse : g.guestPurse);
        FHE.allowThis(bid);
        FHE.allow(bid, msg.sender);

        if (isHost) {
            g.hostBid = bid;
            g.hostBidIn = true;
            g.hostTalk = talk;
        } else {
            g.guestBid = bid;
            g.guestBidIn = true;
            g.guestTalk = talk;
        }
        g.lastAction = uint64(block.timestamp);
        emit BidSealed(gameId, g.lot, msg.sender, talk);

        if (g.hostBidIn && g.guestBidIn) _settle(gameId, g);
    }

    /// @notice If the other player walks away for a day, close the stall and
    ///         open the profits earned so far. Nobody's game hangs forever.
    function closeStalledGame(uint256 gameId) external {
        Game storage g = _game(gameId);
        if (g.phase != Phase.Bidding) revert WrongPhase();
        if (msg.sender != g.host && msg.sender != g.guest) revert NotAPlayer();
        if (block.timestamp < uint256(g.lastAction) + STALL_TIMEOUT) revert TooSoon();
        _finish(gameId, g, true);
    }

    // ------------------------------------------------------------------ inside

    function _dealLot(uint256 gameId, Game storage g) private {
        g.hostBidIn = false;
        g.guestBidIn = false;
        g.hostTalk = 0;
        g.guestTalk = 0;
        g.hostValue = FHE.add(FHE.asEuint16(VALUE_FLOOR), FHE.randEuint16(VALUE_SPREAD));
        g.guestValue = FHE.add(FHE.asEuint16(VALUE_FLOOR), FHE.randEuint16(VALUE_SPREAD));
        FHE.allowThis(g.hostValue);
        FHE.allow(g.hostValue, g.host);
        FHE.allowThis(g.guestValue);
        FHE.allow(g.guestValue, g.guest);
        g.lastAction = uint64(block.timestamp);
        emit LotOpened(gameId, g.lot);
    }

    function _settle(uint256 gameId, Game storage g) private {
        ebool hostWins = FHE.gt(g.hostBid, g.guestBid);
        ebool guestWins = FHE.gt(g.guestBid, g.hostBid);
        euint16 zero = FHE.asEuint16(0);

        // Profit is what the lot is worth to you minus what you paid, floored at
        // zero. Bid past your own value and you have simply burned your purse.
        euint16 hostGain = FHE.select(
            hostWins,
            FHE.select(FHE.gt(g.hostValue, g.hostBid), FHE.sub(g.hostValue, g.hostBid), zero),
            zero
        );
        euint16 guestGain = FHE.select(
            guestWins,
            FHE.select(FHE.gt(g.guestValue, g.guestBid), FHE.sub(g.guestValue, g.guestBid), zero),
            zero
        );

        g.hostProfit = FHE.add(g.hostProfit, hostGain);
        g.guestProfit = FHE.add(g.guestProfit, guestGain);
        g.hostPurse = FHE.sub(g.hostPurse, FHE.select(hostWins, g.hostBid, zero));
        g.guestPurse = FHE.sub(g.guestPurse, FHE.select(guestWins, g.guestBid, zero));
        _allowPurses(g);

        // The one thing the market gets to see: who carried the lot home.
        euint8 code = FHE.select(
            hostWins,
            FHE.asEuint8(1),
            FHE.select(guestWins, FHE.asEuint8(2), FHE.asEuint8(0))
        );
        FHE.allowThis(code);
        FHE.makePubliclyDecryptable(code);
        _winnerCode[gameId][g.lot] = code;
        emit LotSettled(gameId, g.lot);

        if (g.lot + 1 >= LOTS) {
            _finish(gameId, g, false);
        } else {
            g.lot += 1;
            _dealLot(gameId, g);
        }
    }

    function _finish(uint256 gameId, Game storage g, bool byTimeout) private {
        g.phase = Phase.Finished;
        g.lastAction = uint64(block.timestamp);
        FHE.makePubliclyDecryptable(g.hostProfit);
        FHE.makePubliclyDecryptable(g.guestProfit);
        emit GameFinished(gameId, byTimeout);
    }

    /// @dev A player may always look inside their own purse and their own profit.
    ///      Nobody else can, and the contract keeps its own access to keep playing.
    function _allowPurses(Game storage g) private {
        FHE.allowThis(g.hostPurse);
        FHE.allow(g.hostPurse, g.host);
        FHE.allowThis(g.guestPurse);
        FHE.allow(g.guestPurse, g.guest);
        FHE.allowThis(g.hostProfit);
        FHE.allow(g.hostProfit, g.host);
        FHE.allowThis(g.guestProfit);
        FHE.allow(g.guestProfit, g.guest);
    }

    function _game(uint256 gameId) private view returns (Game storage g) {
        if (gameId >= nextGameId) revert NoSuchGame();
        g = _games[gameId];
    }

    // ------------------------------------------------------------------ views

    /// @notice Everything about a game that is safe for anyone to know.
    function getGame(
        uint256 gameId
    )
        external
        view
        returns (
            address host,
            address guest,
            Phase phase,
            uint8 lot,
            bool hostBidIn,
            bool guestBidIn,
            uint8 hostTalk,
            uint8 guestTalk,
            uint64 lastAction
        )
    {
        Game storage g = _game(gameId);
        return (g.host, g.guest, g.phase, g.lot, g.hostBidIn, g.guestBidIn, g.hostTalk, g.guestTalk, g.lastAction);
    }

    /// @notice Your encrypted resale value for the current lot. Only you can decrypt it.
    function myValue(uint256 gameId) external view returns (euint16) {
        Game storage g = _game(gameId);
        if (msg.sender == g.host) return g.hostValue;
        if (msg.sender == g.guest) return g.guestValue;
        revert NotAPlayer();
    }

    /// @notice Your encrypted purse. Only you can decrypt it.
    function myPurse(uint256 gameId) external view returns (euint16) {
        Game storage g = _game(gameId);
        if (msg.sender == g.host) return g.hostPurse;
        if (msg.sender == g.guest) return g.guestPurse;
        revert NotAPlayer();
    }

    /// @notice Your encrypted profit so far. Only you can decrypt it while playing.
    function myProfit(uint256 gameId) external view returns (euint16) {
        Game storage g = _game(gameId);
        if (msg.sender == g.host) return g.hostProfit;
        if (msg.sender == g.guest) return g.guestProfit;
        revert NotAPlayer();
    }

    /// @notice Encrypted winner code for a settled lot, publicly decryptable.
    ///         0 nobody, 1 host, 2 guest. The bids behind it stay sealed.
    function winnerCode(uint256 gameId, uint8 lot) external view returns (euint8) {
        _game(gameId);
        return _winnerCode[gameId][lot];
    }

    /// @notice Final encrypted profits. Publicly decryptable only once finished.
    function finalProfits(uint256 gameId) external view returns (euint16 hostProfit, euint16 guestProfit) {
        Game storage g = _game(gameId);
        return (g.hostProfit, g.guestProfit);
    }
}
