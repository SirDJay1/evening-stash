// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// GoodBuild template: savings goals in one ERC-20 such as G$. Each person makes goals with a target and an optional unlock date; anyone can add to a goal (a gift), and only its owner can take money out, after the unlock date. Nobody else, the deployer included, can move anyone's savings.
/// Built from audited OpenZeppelin parts and tested by GoodBuild. Inherit it; don't copy or edit it.

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

abstract contract GoodSavings is ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Goal {
        address owner;
        uint64 unlockAt;
        uint256 target;
        uint256 saved;
        string name;
    }

    uint256 public constant MAX_NAME = 64;

    IERC20 public immutable token;
    uint256 public goalCount;
    mapping(uint256 => Goal) private goals;
    mapping(address => uint256[]) private goalsOfUser;

    error ZeroAmount();
    error ZeroAddress();
    error BadName();
    error NoSuchGoal();
    error NotGoalOwner();
    error StillLocked();
    error NotEnoughSaved();
    error NotSavingsToken();

    event GoalCreated(uint256 indexed id, address indexed owner, string name, uint256 target, uint64 unlockAt);
    event Deposited(uint256 indexed id, address indexed from, uint256 amount);
    event Withdrawn(uint256 indexed id, address indexed owner, uint256 amount);

    constructor(IERC20 token_) {
        if (address(token_) == address(0)) revert ZeroAddress();
        token = token_;
    }

    /// target 0 means no target; unlockAt 0 means the money can come out any time.
    function createGoal(string calldata name, uint256 target, uint64 unlockAt) external returns (uint256 id) {
        if (bytes(name).length == 0 || bytes(name).length > MAX_NAME) revert BadName();
        id = ++goalCount;
        goals[id] = Goal(msg.sender, unlockAt, target, 0, name);
        goalsOfUser[msg.sender].push(id);
        emit GoalCreated(id, msg.sender, name, target, unlockAt);
    }

    /// Approve token for amount first, or use G$'s one step: gd.transferAndCall(address(this), amount, abi.encode(id)).
    function deposit(uint256 id, uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (goals[id].owner == address(0)) revert NoSuchGoal();
        token.safeTransferFrom(msg.sender, address(this), amount);
        _credit(id, msg.sender, amount);
    }

    function onTokenTransfer(address from, uint256 amount, bytes calldata data) external nonReentrant returns (bool) {
        if (msg.sender != address(token)) revert NotSavingsToken();
        if (amount == 0) revert ZeroAmount();
        uint256 id = abi.decode(data, (uint256));
        if (goals[id].owner == address(0)) revert NoSuchGoal();
        _credit(id, from, amount);
        return true;
    }

    function withdraw(uint256 id, uint256 amount) external nonReentrant {
        Goal storage g = goals[id];
        if (g.owner != msg.sender) revert NotGoalOwner();
        if (block.timestamp < g.unlockAt) revert StillLocked();
        if (amount == 0) revert ZeroAmount();
        if (g.saved < amount) revert NotEnoughSaved();
        g.saved -= amount;
        token.safeTransfer(msg.sender, amount);
        emit Withdrawn(id, msg.sender, amount);
    }

    function getGoal(uint256 id) external view returns (Goal memory) {
        return goals[id];
    }

    function goalsOf(address user) external view returns (uint256[] memory) {
        return goalsOfUser[user];
    }

    function _credit(uint256 id, address from, uint256 amount) private {
        goals[id].saved += amount;
        emit Deposited(id, from, amount);
    }
}
