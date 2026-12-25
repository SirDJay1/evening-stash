// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, Actor} from "@goodbuild/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

interface PaymentObserver { function onFixturePayment() external; }

contract CallbackDollar is ERC20 {
    PaymentObserver private observer;
    uint256 public callbacks;

    constructor() ERC20("Test Dollar", "TEST") {}
    function mint(address to, uint256 amount) external { _mint(to, amount); }
    function observe(PaymentObserver next) external { observer = next; }

    function _update(address from, address to, uint256 amount) internal override {
        super._update(from, to, amount);
        PaymentObserver next = observer;
        if (address(next) != address(0)) {
            delete observer;
            ++callbacks;
            next.onFixturePayment();
        }
    }
}

import {EveningStash1806} from "../EveningStash1806.sol";

contract EveningStash1806Test is Test, PaymentObserver {
    CallbackDollar private gd;
    EveningStash1806 private app;
    Actor private guest;
    Actor private another;
    bool private nestedBlocked;

    function setUp() public {
        gd = new CallbackDollar();
        app = new EveningStash1806(gd, address(this));
        guest = newActor();
        another = newActor();
        gd.mint(address(this), 10000 ether);
        gd.mint(address(guest), 10000 ether);
        gd.approve(address(app), 10000 ether);
        app.join();
        guest.exec(address(app), abi.encodeCall(app.join, ()));
        another.exec(address(app), abi.encodeCall(app.join, ()));
    }

    function testExploitUnauthorizedCall() public {
        app.putIn();
        expectRevert(guest, address(app.pot()), abi.encodeWithSignature("withdraw(uint256,uint256)", 1, 200 ether), "a member cannot take custody directly");
        assertEq(app.potAmount(), 200 ether, "the share remains in the pot");
    }

    function testExploitReentrancy() public {
        gd.observe(this);
        app.putIn();
        assertEq(gd.callbacks(), 1, "ERC20 observer ran during payment");
        assertTrue(nestedBlocked, "the nested operation was blocked");
        assertEq(app.potAmount(), 200 ether, "same member credited once");
    }

    function onFixturePayment() external {
        require(msg.sender == address(gd));
        try app.putIn() {} catch { nestedBlocked = true; }
    }

    function testOwnerIsTheWalletPassedIn() public {
        assertEq(app.publisher(), address(this), "the wallet passed in is the publisher");
    }

    
}
