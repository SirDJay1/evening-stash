// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {GoodSavings} from "./goodbuild/GoodSavings.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ShortString, ShortStrings} from "@openzeppelin/contracts/utils/ShortStrings.sol";

contract CampusPot is GoodSavings {
    constructor(IERC20 gd_) GoodSavings(gd_) {}
}

error InvalidContribution();
error InvalidPublisher();
error AlreadySetUp();

abstract contract PooledCampusApp is ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC20 public immutable gd;
    CampusPot public pot;
    address public publisher;
    // A shared master copy (D252): deployed once with publisher_ = 0. Each person's app is then a tiny pointer to it
    // (EIP-1167), set up by setUp() while the pointer is being created, with its own fresh pointer to potTemplate.
    CampusPot public immutable potTemplate;
    ShortString private immutable goal;

    // The person's own wallet, passed in: the app is deployed by GoodBuild's daily contract (CREATE2), so
    // msg.sender here would be that contract, and nobody could ever use the publisher's functions.
    constructor(IERC20 gd_, string memory goal_, address publisher_) {
        gd = gd_;
        goal = ShortStrings.toShortString(goal_);
        if (publisher_ == address(0)) {
            potTemplate = new CampusPot(gd_);
        } else {
            _start(publisher_, new CampusPot(gd_));
        }
    }

    /// Runs only while a pointer to the master is being created: a contract has no code until its creation ends, so
    /// this can never run on the master itself, on a standalone app, on a pointer that is already live, or twice.
    /// pot_ must be a new, empty pointer to potTemplate (the pointer's creation code makes it just before).
    function setUp(address publisher_, CampusPot pot_) external {
        if (address(this).code.length != 0 || address(potTemplate) == address(0)) revert AlreadySetUp();
        bytes32 copy = keccak256(abi.encodePacked(hex"363d3d373d3d3d363d73", address(potTemplate), hex"5af43d82803e903d91602b57fd5bf3"));
        if (address(pot_).codehash != copy || pot_.goalCount() != 0) revert InvalidContribution();
        _start(publisher_, pot_);
    }

    function _start(address publisher_, CampusPot pot_) private {
        if (publisher_ == address(0)) revert InvalidPublisher();
        publisher = publisher_;
        pot = pot_;
        pot_.createGoal(ShortStrings.toString(goal), 0, 0);
        _begin();
    }

    /// A product's own starting values, for a standalone app and a pointer alike.
    function _begin() internal virtual {}

    function _collect(address from, uint256 amount) internal {
        if (amount == 0) revert InvalidContribution();
        gd.safeTransferFrom(from, address(this), amount);
        gd.forceApprove(address(pot), amount);
        pot.deposit(1, amount);
    }

    function _pay(address recipient, uint256 amount) internal {
        pot.withdraw(1, amount);
        gd.safeTransfer(recipient, amount);
    }
}

error SeatUnavailable();
error DepositWindowClosed();
error ShareUnavailable();
error NoActiveWeek();
error WeekStillOpen();
error NoShareToReclaim();

contract EveningStash1806 is PooledCampusApp {
    struct Entry {
        uint256 id;
        string title;
        address person;
        uint256 amount;
        uint8 state;
    }

    uint256 public constant SHARE = 200 ether;
    address[] public seats;
    mapping(address => uint256) public seatOf;
    mapping(uint256 => mapping(address => bool)) public paid;
    uint256 public week;
    uint256 public closes;
    uint256 public potAmount;
    bool public cancelled;

    constructor(IERC20 gd_, address publisher_) PooledCampusApp(gd_, "Three-seat hostel ajo", publisher_) {}

    function _begin() internal override {
        week = 1;
    }

    function join() external {
        if (!(seats.length < 3 && seatOf[msg.sender] == 0)) revert SeatUnavailable();
        seats.push(msg.sender);
        seatOf[msg.sender] = seats.length;
        if (seats.length == 3) closes = block.timestamp + 7 days;
    }

    function putIn() external nonReentrant {
        if (!(closes != 0 && block.timestamp >= closes - 7 days && block.timestamp < closes)) revert DepositWindowClosed();
        if (!(!cancelled && week <= 3 && seatOf[msg.sender] != 0 && !paid[week][msg.sender])) revert ShareUnavailable();
        paid[week][msg.sender] = true;
        potAmount += SHARE;
        _collect(msg.sender, SHARE);
    }

    function settle() external nonReentrant {
        if (!(closes != 0 && week <= 3 && !cancelled)) revert NoActiveWeek();
        if (potAmount == 3 * SHARE) {
            address recipient = seats[week - 1];
            potAmount = 0;
            ++week;
            closes = week <= 3 ? block.timestamp + 7 days : 0;
            _pay(recipient, 3 * SHARE);
        } else {
            if (block.timestamp < closes) revert WeekStillOpen();
            cancelled = true;
        }
    }

    function reclaim() external nonReentrant {
        if (!(cancelled && paid[week][msg.sender])) revert NoShareToReclaim();
        paid[week][msg.sender] = false;
        potAmount -= SHARE;
        _pay(msg.sender, SHARE);
    }

    function dashboard(address user) external view returns (uint256[4] memory m, Entry[] memory rows) {
        uint256 flags;
        if (seats.length < 3 && seatOf[user] == 0) flags |= 1;
        if (!cancelled && week <= 3 && closes != 0) {
            if (block.timestamp < closes && seatOf[user] != 0 && !paid[week][user]) flags |= 2;
            if (potAmount == 3 * SHARE || block.timestamp >= closes) flags |= 4;
        }
        if (cancelled && paid[week][user]) flags |= 8;
        m = [seats.length, potAmount, closes, flags];
        rows = new Entry[](seats.length);
        for (uint256 i; i < seats.length; ++i) {
            bool deposited = paid[week][seats[i]];
            rows[i] = Entry(i + 1, i + 1 == week ? "Next to collect" : "Ajo member", seats[i], deposited ? SHARE : 0, deposited ? 1 : 0);
        }
    }
}
